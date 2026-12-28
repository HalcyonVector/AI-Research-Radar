"""Emerging Breakthrough + Influence scores (spec 1.4.8.3, 1.4.8.8)."""

from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import aggregate_order_by, insert

from src.celery_app import celery_app
from src.database import session_scope
from src.models import KnowledgeGraphEdge, Paper, PaperMetricsHistory
from src.models.intelligence.paper_intelligence_scores import PaperIntelligenceScores
from src.utils.scoring import emerging_breakthrough_score, influence_score

UPSERT_BATCH = 500


def _growth(window: tuple[int, int]) -> float:
    """Normalized 0-1 growth from the first count of the window to the last."""
    start, end = window
    if start <= 0:
        return min(end / 10.0, 1.0)
    return min(max((end - start) / max(start, 1), 0), 1.0)


NO_GROWTH = {"citations": (0, 0), "implementations": (0, 0), "hf_models": (0, 0)}


def _history_windows(db, recent) -> dict:
    """The first and last recorded count of each metric per paper, which is all
    that growth needs. Papers whose counts never moved are left out."""

    def first_and_last(column):
        value = func.coalesce(column, 0)
        oldest = func.array_agg(aggregate_order_by(value, PaperMetricsHistory.recorded_at))[1]
        newest = func.array_agg(aggregate_order_by(value, PaperMetricsHistory.recorded_at.desc()))[1]
        return oldest, newest

    citations = first_and_last(PaperMetricsHistory.citation_count)
    implementations = first_and_last(PaperMetricsHistory.github_impl_count)
    hf_models = first_and_last(PaperMetricsHistory.hf_model_count)
    rows = db.execute(
        select(PaperMetricsHistory.paper_id, *citations, *implementations, *hf_models)
        .where(PaperMetricsHistory.paper_id.in_(recent))
        .group_by(PaperMetricsHistory.paper_id)
        .having(or_(*(oldest != newest for oldest, newest in (citations, implementations, hf_models))))
    )
    return {
        row[0]: {"citations": row[1:3], "implementations": row[3:5], "hf_models": row[5:7]} for row in rows.tuples()
    }


def _save_scores(db, records: list[dict]) -> None:
    """Insert or update in batches. An existing rationale stays when a paper no
    longer has a new one."""
    for i in range(0, len(records), UPSERT_BATCH):
        statement = insert(PaperIntelligenceScores).values(records[i : i + UPSERT_BATCH])
        new = statement.excluded
        updates = {column: new[column] for column in records[0] if column not in ("paper_id", "ai_rationale")}
        updates["ai_rationale"] = func.coalesce(new.ai_rationale, PaperIntelligenceScores.ai_rationale)
        db.execute(statement.on_conflict_do_update(index_elements=["paper_id"], set_=updates))


@celery_app.task(name="workers.intelligence.breakthrough.compute_breakthrough_scores")
def compute_breakthrough_scores(limit: int = 2000):
    db = session_scope()
    try:
        # Everything the loop needs, in 3 queries that return only the counts.
        papers = db.execute(
            select(
                Paper.id,
                Paper.citation_count,
                Paper.github_impl_count,
                Paper.hf_model_count,
                Paper.social_mentions,
            )
            .order_by(Paper.published_at.desc())
            .limit(limit)
        ).all()
        recent = select(Paper.id).order_by(Paper.published_at.desc()).limit(limit).scalar_subquery()
        windows = _history_windows(db, recent)
        derived_counts = dict(
            db.execute(
                select(KnowledgeGraphEdge.target_id, func.count())
                .where(KnowledgeGraphEdge.relation == "derived_from", KnowledgeGraphEdge.target_id.in_(recent))
                .group_by(KnowledgeGraphEdge.target_id)
            ).all()
        )
        records = []
        for p in papers:
            window = windows.get(p.id, NO_GROWTH)
            impl_g = _growth(window["implementations"])
            hf_g = _growth(window["hf_models"])
            cit_g = _growth(window["citations"])
            disc_g = min((p.social_mentions or 0) / 50.0, 1.0)
            eb = emerging_breakthrough_score(p.citation_count, impl_g, disc_g, cit_g, hf_g)
            drivers = {"implementations": impl_g, "discussion": disc_g, "citations": cit_g, "hf_models": hf_g}
            driver = max(drivers, key=drivers.get) if eb > 0 else None
            # influence
            deriv = derived_counts.get(p.id, 0)
            impl_norm = min((p.github_impl_count or 0) / 50, 1.0)
            hf_norm = min((p.hf_model_count or 0) / 20, 1.0)
            deriv_norm = min(deriv / 10, 1.0)
            # placeholder signal - spec 1.4.8.8 defines cross-domain reach but no
            # real cross-domain citation/field-diversity analysis exists yet
            cross_domain = 0.2
            infl = influence_score(cit_g, impl_norm, hf_norm, disc_g, deriv_norm, cross_domain)
            rationale = None
            if eb > 0 and driver:
                rationale = (
                    f"Citations still low ({p.citation_count}), but {driver} are the dominant growth signal this month."
                )
            records.append(
                {
                    "paper_id": p.id,
                    "emerging_breakthrough_score": eb,
                    "breakthrough_driver": driver,
                    "influence_score": infl,
                    # keys/scale must match InfluenceComponents on the frontend, which
                    # renders every value directly as a 0-100 bar (no /100 or *100 there)
                    "influence_components": {
                        "citation_velocity": round(cit_g * 100, 1),
                        "implementation_count": round(impl_norm * 100, 1),
                        "hf_model_count": round(hf_norm * 100, 1),
                        "discussion": round(disc_g * 100, 1),
                        "derivative_papers": round(deriv_norm * 100, 1),
                        "cross_domain_spread": round(cross_domain * 100, 1),
                    },
                    "ai_rationale": rationale,
                    "computed_at": datetime.now(UTC),
                }
            )
        _save_scores(db, records)
        db.commit()
        return {"scored": len(records)}
    finally:
        db.close()


@celery_app.task(name="workers.intelligence.influence.compute_influence_scores")
def compute_influence_scores(limit: int = 2000):
    # Influence is computed alongside breakthrough; expose a standalone entry too.
    return compute_breakthrough_scores(limit)
