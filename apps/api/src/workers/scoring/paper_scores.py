"""Nightly paper scoring (spec 3.3)."""

from datetime import date

from sqlalchemy import Date, DateTime, cast, exists, func, insert, literal, select, text, update
from sqlalchemy.dialects.postgresql import aggregate_order_by

from src.celery_app import celery_app
from src.database import session_scope
from src.models import Paper, PaperMetricsHistory
from src.utils.scoring import composite_score, impact_score, innovation_score, momentum_score

CENTROID_PAPERS = 500  # newest embedded papers per category that form its centroid

# Cosine distance from each paper's embedding to its category's centroid,
# computed in Postgres so only (id, distance) pairs cross the wire instead of
# every 384-dim embedding (about 9MB a run).
_NOVELTY_SQL = text("""
    WITH recent AS (
        SELECT id, primary_category_id, abstract_embedding FROM papers
        ORDER BY published_at DESC LIMIT :limit
    ), ranked AS (
        SELECT primary_category_id, abstract_embedding, row_number() OVER (
            PARTITION BY primary_category_id ORDER BY published_at DESC) AS rn
        FROM papers WHERE abstract_embedding IS NOT NULL AND primary_category_id IS NOT NULL
    ), centroids AS (
        SELECT primary_category_id, avg(abstract_embedding) AS c
        FROM ranked WHERE rn <= :per_cat GROUP BY primary_category_id
    )
    SELECT r.id, r.abstract_embedding <=> c.c
    FROM recent r JOIN centroids c USING (primary_category_id)
    WHERE r.abstract_embedding IS NOT NULL
""")


def _novelty(db, limit: int) -> dict:
    rows = db.execute(_NOVELTY_SQL, {"limit": limit, "per_cat": CENTROID_PAPERS})
    return {pid: max(0.0, float(d)) for pid, d in rows if d is not None}


def _recent_ids(limit: int):
    return select(Paper.id).order_by(Paper.published_at.desc()).limit(limit).scalar_subquery()


def _citation_histories(db, limit: int) -> dict:
    """Daily citation counts per paper, oldest first. Papers with under a week of
    history, or whose count never moved, have zero momentum and are left out."""
    count = PaperMetricsHistory.citation_count
    rows = db.execute(
        select(
            PaperMetricsHistory.paper_id,
            func.array_agg(aggregate_order_by(count, PaperMetricsHistory.recorded_at)),
        )
        .where(PaperMetricsHistory.paper_id.in_(_recent_ids(limit)))
        .group_by(PaperMetricsHistory.paper_id)
        .having(func.count() >= 7, func.min(count) != func.max(count))
    )
    return {paper_id: counts for paper_id, counts in rows}


def _add_daily_snapshots(db, limit: int) -> None:
    """One history row per paper per day, copied from the scores just written
    without leaving Postgres."""
    day = cast(literal(date.today(), Date), DateTime(timezone=True))
    has_today = exists().where(PaperMetricsHistory.paper_id == Paper.id, PaperMetricsHistory.recorded_at == day)
    history_columns = [
        "id",
        "paper_id",
        "recorded_at",
        "citation_count",
        "github_impl_count",
        "hf_model_count",
        "impact_score",
        "momentum_score",
    ]
    today = select(
        func.gen_random_uuid(),
        Paper.id,
        day,
        Paper.citation_count,
        Paper.github_impl_count,
        Paper.hf_model_count,
        Paper.impact_score,
        Paper.momentum_score,
    ).where(Paper.id.in_(_recent_ids(limit)), ~has_today)
    db.execute(insert(PaperMetricsHistory).from_select(history_columns, today, include_defaults=False))


@celery_app.task(name="workers.scoring.paper_scores.run_all")
def run_all(limit: int = 2000):
    db = session_scope()
    try:
        papers = db.execute(
            select(
                Paper.id,
                Paper.published_at,
                Paper.citation_count,
                Paper.github_impl_count,
                Paper.social_mentions,
                Paper.hf_model_count,
                Paper.impact_score,
                Paper.momentum_score,
                Paper.innovation_score,
                Paper.composite_score,
            )
            .order_by(Paper.published_at.desc())
            .limit(limit)
        ).all()
        novelty = _novelty(db, limit)
        histories = _citation_histories(db, limit)
        changes = []
        for p in papers:
            imp = impact_score(p.citation_count, p.github_impl_count, p.social_mentions, p.hf_model_count)
            age = (date.today() - p.published_at.date()).days if p.published_at else 1
            mom = momentum_score(histories.get(p.id, []), age)
            # default moderate novelty when the paper or its category has no embedding
            inn = innovation_score(novelty.get(p.id, 0.4), 0, False)
            new = {
                "impact_score": imp,
                "momentum_score": mom,
                "innovation_score": inn,
                "composite_score": composite_score(imp, mom, inn),
            }
            if any(getattr(p, column) != value for column, value in new.items()):
                changes.append({"id": p.id, **new})
        if changes:
            db.execute(update(Paper), changes)
        _add_daily_snapshots(db, limit)
        db.commit()
        return {"scored": len(papers), "updated": len(changes)}
    finally:
        db.close()
