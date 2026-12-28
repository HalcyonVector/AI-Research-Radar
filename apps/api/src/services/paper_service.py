from sqlalchemy import desc, func, select, text
from sqlalchemy.orm import Session

from src.models import Paper, PaperCategory, PaperConceptComposition, ResearchCategory
from src.services import serializers as S
from src.services.list_columns import PAPER_LIST
from src.utils.pagination import decode_cursor, encode_cursor

# frontend SORT_OPTIONS sends short semantic keys ("composite", "recent", ...);
# internal callers (e.g. watch_service.digest) pass real Paper column names
# directly - both forms are accepted here so neither breaks the other.
SORT_MAP = {
    "composite": "composite_score",
    "composite_score": "composite_score",
    "impact": "impact_score",
    "impact_score": "impact_score",
    "momentum": "momentum_score",
    "momentum_score": "momentum_score",
    "innovation": "innovation_score",
    "innovation_score": "innovation_score",
    "recent": "published_at",
    "published_at": "published_at",
    "citations": "citation_count",
    "citation_count": "citation_count",
}
DEFAULT_SORT = "composite_score"


def _apply_filters(stmt, q=None, category=None, date_from=None, date_to=None, has_summary=None, ingested_after=None):
    if category:
        # The explorer sends several picked categories comma-separated.
        slugs = [c.strip() for c in category.split(",") if c.strip()]
        in_category = (
            select(PaperCategory.paper_id)
            .join(ResearchCategory, ResearchCategory.id == PaperCategory.category_id)
            .where(ResearchCategory.slug.in_(slugs))
        )
        stmt = stmt.where(Paper.id.in_(in_category))
    if q:
        like = f"%{q}%"
        stmt = stmt.where(Paper.title.ilike(like) | Paper.abstract.ilike(like))
    if date_from:
        stmt = stmt.where(Paper.published_at >= date_from)
    if date_to:
        stmt = stmt.where(Paper.published_at <= date_to)
    if ingested_after:
        stmt = stmt.where(Paper.ingested_at > ingested_after)
    if has_summary is True:
        stmt = stmt.where(Paper.ai_summary.isnot(None))
    elif has_summary is False:
        stmt = stmt.where(Paper.ai_summary.is_(None))
    return stmt


def count_papers(db: Session, **filters) -> int:
    return db.scalar(_apply_filters(select(func.count(Paper.id)), **filters)) or 0


def list_papers(
    db: Session,
    q=None,
    category=None,
    date_from=None,
    date_to=None,
    sort="composite",
    has_summary=None,
    cursor=None,
    limit=20,
    ingested_after=None,
) -> dict:
    limit = max(1, min(limit, 100))
    sort = SORT_MAP.get(sort, DEFAULT_SORT)
    stmt = select(Paper).options(*PAPER_LIST)
    stmt = _apply_filters(stmt, q, category, date_from, date_to, has_summary, ingested_after)

    total = count_papers(
        db,
        q=q,
        category=category,
        date_from=date_from,
        date_to=date_to,
        has_summary=has_summary,
        ingested_after=ingested_after,
    )

    col = getattr(Paper, sort)
    cur = decode_cursor(cursor)
    if cur and "offset" in cur:
        offset = cur["offset"]
    else:
        offset = 0
    rows = db.execute(stmt.order_by(desc(col), Paper.id).offset(offset).limit(limit + 1)).scalars().all()
    has_more = len(rows) > limit
    rows = rows[:limit]
    next_cursor = encode_cursor({"offset": offset + limit}) if has_more else None
    return {
        "data": [S.paper_list_item(p) for p in rows],
        "pagination": {"cursor": next_cursor, "has_more": has_more, "total_count": total},
    }


def get_paper(db: Session, paper_id: str) -> dict | None:
    p = db.get(Paper, paper_id)
    return S.paper_detail(db, p) if p else None


def related_papers(db: Session, paper_id: str, limit=8) -> list[dict]:
    p = db.get(Paper, paper_id)
    if not p:
        return []
    # Ask Postgres rather than reading the (deferred, 4.7KB) embedding itself.
    has_embedding = db.execute(select(Paper.abstract_embedding.isnot(None)).where(Paper.id == p.id)).scalar()
    if has_embedding:
        stmt = text(
            "SELECT id FROM papers WHERE id <> :pid AND abstract_embedding IS NOT NULL "
            "ORDER BY abstract_embedding <=> (SELECT abstract_embedding FROM papers WHERE id=:pid) "
            "LIMIT :lim"
        )
        ids = [str(r[0]) for r in db.execute(stmt, {"pid": str(p.id), "lim": limit})]
        if not ids:
            return []
        rows = db.execute(select(Paper).options(*PAPER_LIST).where(Paper.id.in_(ids))).scalars().all()
        by_id = {str(x.id): x for x in rows}
        ordered = [by_id[i] for i in ids if i in by_id]  # preserve similarity-ranked order
        return [S.paper_list_item(x) for x in ordered]
    # fallback: same category, top composite
    if p.primary_category_id:
        rows = (
            db.execute(
                select(Paper)
                .options(*PAPER_LIST)
                .where(Paper.primary_category_id == p.primary_category_id, Paper.id != p.id)
                .order_by(desc(Paper.composite_score))
                .limit(limit)
            )
            .scalars()
            .all()
        )
        return [S.paper_list_item(x) for x in rows]
    return []


def compare(db: Session, ids: list[str]) -> dict:
    """Side-by-side comparison of papers + their research-DNA composition (feature: compare)."""
    papers = []
    dna: dict[str, list[dict]] = {}
    for pid in ids:
        p = db.get(Paper, pid)
        if not p:
            continue
        papers.append(S.paper_detail(db, p))
        comps = (
            db.execute(
                select(PaperConceptComposition)
                .where(PaperConceptComposition.paper_id == p.id)
                .order_by(desc(PaperConceptComposition.weight))
            )
            .scalars()
            .all()
        )
        dna[str(p.id)] = [{"concept": c.concept, "weight": c.weight, "rationale": c.rationale} for c in comps]
    return {"papers": papers, "dna": dna}


def metrics_history(db: Session, paper_id: str) -> list[dict]:
    from src.models import PaperMetricsHistory

    rows = (
        db.execute(
            select(PaperMetricsHistory)
            .where(PaperMetricsHistory.paper_id == paper_id)
            .order_by(PaperMetricsHistory.recorded_at)
        )
        .scalars()
        .all()
    )
    return [
        {
            "recorded_at": r.recorded_at,
            "citation_count": r.citation_count,
            "github_impl_count": r.github_impl_count,
            "hf_model_count": r.hf_model_count,
            "impact_score": r.impact_score,
            "momentum_score": r.momentum_score,
        }
        for r in rows
    ]
