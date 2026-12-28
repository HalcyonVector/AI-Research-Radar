"""Knowledge-graph edge builder (spec 2.2 Graph Service)."""

from sqlalchemy import func, literal, select
from sqlalchemy.dialects.postgresql import insert

from src.celery_app import celery_app
from src.database import session_scope
from src.models import Author, KnowledgeGraphEdge, Model, Paper, PaperAuthor, Repository

_COLUMNS = ["id", "source_type", "source_id", "target_type", "target_id", "relation", "source", "weight"]


def _add_edges(db, source: tuple, target: tuple, relation: str, origin: str, *conditions) -> int:
    """Insert the missing (source)-[relation]->(target) edges and return how many
    were new. `source` and `target` are (node type, id column) pairs.

    The whole step runs inside Postgres. It used to download every edge in the
    table on each run, only to find the few that were missing."""
    source_type, source_id = source
    target_type, target_id = target
    rows = select(
        func.gen_random_uuid(),
        literal(source_type),
        source_id,
        literal(target_type),
        target_id,
        literal(relation),
        literal(origin),
        literal(1.0),
    ).where(*conditions)
    statement = insert(KnowledgeGraphEdge).from_select(_COLUMNS, rows, include_defaults=False)
    # SQLAlchemy reports -1 for this kind of insert unless asked to keep the count
    result = db.execute(statement.on_conflict_do_nothing(), execution_options={"preserve_rowcount": True})
    return result.rowcount


@celery_app.task(name="workers.graph.edge_builder.rebuild")
def rebuild(limit: int = 2000):
    """Turn the foreign keys that ingestion and enrichment fill in into graph
    edges, so every kind of node (paper, author, category, org, model, repo) is
    connected on the graph page."""
    db = session_scope()
    try:
        recent = select(Paper.id).order_by(Paper.published_at.desc()).limit(limit).scalar_subquery()
        added = [
            _add_edges(
                db,
                ("paper", PaperAuthor.paper_id),
                ("author", PaperAuthor.author_id),
                "authored_by",
                "ingest",
                PaperAuthor.paper_id.in_(recent),
            ),
            _add_edges(
                db,
                ("paper", Paper.id),
                ("category", Paper.primary_category_id),
                "belongs_to",
                "ingest",
                Paper.id.in_(recent),
                Paper.primary_category_id.isnot(None),
            ),
            # from OpenAlex-enriched affiliations
            _add_edges(
                db,
                ("author", Author.id),
                ("org", Author.primary_org_id),
                "affiliated_with",
                "enrichment",
                Author.primary_org_id.isnot(None),
            ),
            _add_edges(
                db,
                ("paper", Model.linked_paper_id),
                ("model", Model.id),
                "implemented_by",
                "ingest",
                Model.linked_paper_id.isnot(None),
            ),
            _add_edges(
                db, ("model", Model.id), ("org", Model.org_id), "published_by", "ingest", Model.org_id.isnot(None)
            ),
            _add_edges(
                db,
                ("paper", Repository.linked_paper_id),
                ("repo", Repository.id),
                "has_implementation",
                "ingest",
                Repository.linked_paper_id.isnot(None),
            ),
            _add_edges(
                db,
                ("repo", Repository.id),
                ("model", Repository.linked_model_id),
                "packaged_as",
                "ingest",
                Repository.linked_model_id.isnot(None),
            ),
        ]
        db.commit()
        return {"edges_touched": sum(added)}
    finally:
        db.close()
