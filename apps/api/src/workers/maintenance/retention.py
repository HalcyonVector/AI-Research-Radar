"""Weekly retention: keep the database inside Supabase's 500MB free tier.

At 261MB and ~90MB/month of growth (Nov 2026) the database would fill in
about three months. Most of that was data nothing reads:

- model_card_raw on summarized models (~69MB): the card is only used to
  write the model's AI summary, and model_summary now clears it afterwards.
- Models nobody will look at: no summary, under MIN_DOWNLOADS downloads and
  MIN_LIKES likes, and not refreshed by ingest for STALE_AFTER. Anything a
  visitor or another table points at (bookmarks, linked papers or repos,
  social mentions, graph edges) is kept.
- Daily history older than DAILY_WINDOW: scoring reads at most the last 31
  daily snapshots, so older points are thinned to one per week, which is
  enough for the history charts.

Papers were kept forever, at ~2,250 a week and ~10.5KB each with their
indexes, author links and graph edges: ~100MB/month, which would fill the
free tier by mid-January 2027 (Dec 2026 measurement). So:

- Embeddings older than EMBED_KEEP (~3KB a paper with the HNSW index):
  novelty only reads the newest 500 papers, and related papers fall back to
  the same category when a paper has no embedding.
- Papers older than PAPER_KEEP that never showed any signal: fewer than
  MIN_CITATIONS citations, no code or model implementation, no HN/Reddit
  mention, nothing pointing at them (bookmarks, models, repos, mentions, or
  graph edges other than the author/category ones every paper has). About
  70% of papers past 30 days fit this. Authors left with no papers go too.

"Older than" means both published and ingested before the cutoff, so a paper
ingested late gets the full window. arXiv ingestion sorts by submission date,
so deleted papers don't come back.

Deleted rows free space for reuse; only VACUUM FULL (full=True, run by hand
once) shrinks the size Supabase reports.
"""

from sqlalchemy import text

from src.celery_app import celery_app
from src.database import engine, session_scope

MIN_DOWNLOADS = 100
MIN_LIKES = 5
STALE_AFTER = "30 days"
DAILY_WINDOW = "35 days"
DELETE_BATCH = 1000
EMBED_KEEP_DAYS = 30
EMBED_KEEP = f"{EMBED_KEEP_DAYS} days"
PAPER_KEEP = "60 days"
MIN_CITATIONS = 3
# Every paper gets these at ingest, so they don't count as signal.
_BASIC_EDGES = "('authored_by', 'belongs_to')"


def _older_than(window: str, alias: str = "p") -> str:
    return f"{alias}.published_at < now() - interval '{window}' AND {alias}.ingested_at < now() - interval '{window}'"


_OLD_EMBEDDINGS = f"SELECT p.id FROM papers p WHERE p.abstract_embedding IS NOT NULL AND {_older_than(EMBED_KEEP)}"

_DEAD_PAPERS = f"""
    SELECT p.id FROM papers p
    WHERE {_older_than(PAPER_KEEP)}
      AND coalesce(p.citation_count, 0) < {MIN_CITATIONS}
      AND coalesce(p.github_impl_count, 0) = 0
      AND coalesce(p.hf_model_count, 0) = 0
      AND coalesce(p.social_mentions, 0) = 0
      AND NOT EXISTS (SELECT 1 FROM bookmarks b WHERE b.entity_type = 'paper' AND b.entity_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM models m WHERE m.linked_paper_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM repositories r WHERE r.linked_paper_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM social_mentions s WHERE s.paper_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM knowledge_graph_edges e
                      WHERE e.relation NOT IN {_BASIC_EDGES}
                        AND ((e.source_type = 'paper' AND e.source_id = p.id)
                          OR (e.target_type = 'paper' AND e.target_id = p.id)))
"""


def _drop_edges(node_type: str) -> str:
    return (
        f"DELETE FROM knowledge_graph_edges WHERE (source_type = '{node_type}' AND source_id = ANY(:ids)) "
        f"OR (target_type = '{node_type}' AND target_id = ANY(:ids))"
    )


CLEAR_EMBEDDINGS = ["UPDATE papers SET abstract_embedding = NULL WHERE id = ANY(:ids)"]
# Graph edges have no foreign key, so they go first by hand; author links,
# scores, history and citations cascade with the paper.
DELETE_PAPERS = [_drop_edges("paper"), "DELETE FROM papers WHERE id = ANY(:ids)"]
DELETE_AUTHORS = [_drop_edges("author"), "DELETE FROM authors WHERE id = ANY(:ids)"]

_ORPHAN_AUTHORS = """
    SELECT a.id FROM authors a
    WHERE NOT EXISTS (SELECT 1 FROM paper_authors pa WHERE pa.author_id = a.id)
"""

_CLEAR_CARDS = "UPDATE models SET model_card_raw = NULL WHERE ai_summary IS NOT NULL AND model_card_raw IS NOT NULL"

_DEAD_MODELS = f"""
    SELECT m.id FROM models m
    WHERE m.ai_summary IS NULL
      AND coalesce(m.downloads_total, 0) < {MIN_DOWNLOADS}
      AND coalesce(m.likes, 0) < {MIN_LIKES}
      AND m.updated_at < now() - interval '{STALE_AFTER}'
      AND m.linked_paper_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM bookmarks b WHERE b.entity_type = 'model' AND b.entity_id = m.id)
      AND NOT EXISTS (SELECT 1 FROM repositories r WHERE r.linked_model_id = m.id)
      AND NOT EXISTS (SELECT 1 FROM social_mentions s WHERE s.model_id = m.id)
      AND NOT EXISTS (SELECT 1 FROM knowledge_graph_edges e
                      WHERE (e.source_type = 'model' AND e.source_id = m.id)
                         OR (e.target_type = 'model' AND e.target_id = m.id))
"""


def _thin(table: str, key: str) -> str:
    """Delete rows older than DAILY_WINDOW except the newest per key per week."""
    return f"DELETE FROM {table} WHERE id IN ({_thin_ids(table, key)})"


def _thin_ids(table: str, key: str) -> str:
    return f"""
        SELECT id FROM (
            SELECT id, row_number() OVER (
                PARTITION BY {key}, date_trunc('week', recorded_at)
                ORDER BY recorded_at DESC) AS rn
            FROM {table} WHERE recorded_at < now() - interval '{DAILY_WINDOW}'
        ) old WHERE rn > 1
    """


_DB_SIZE = "SELECT pg_size_pretty(pg_database_size(current_database()))"


def _count(db, sql: str) -> int:
    return db.execute(text(f"SELECT count(*) FROM ({sql}) q")).scalar() or 0


def _in_batches(db, select_ids: str, statements: list[str]) -> int:
    """Run statements over the selected ids in committed batches; returns
    the row count of the last statement (the one that names the rows)."""
    ids = [r[0] for r in db.execute(text(select_ids))]
    done = 0
    for i in range(0, len(ids), DELETE_BATCH):
        batch = {"ids": ids[i : i + DELETE_BATCH]}
        for sql in statements:
            n = db.execute(text(sql), batch).rowcount
        done += n
        db.commit()
    return done


@celery_app.task(name="workers.maintenance.retention.run")
def run(dry_run: bool = False, full: bool = False):
    db = session_scope()
    try:
        before = db.execute(text(_DB_SIZE)).scalar()
        if dry_run:
            return {
                "dry_run": True,
                "db_size": before,
                "cards_to_clear": _count(
                    db, "SELECT id FROM models WHERE ai_summary IS NOT NULL AND model_card_raw IS NOT NULL"
                ),
                "models_to_delete": _count(db, _DEAD_MODELS),
                "model_history_to_thin": _count(db, _thin_ids("model_download_history", "model_id")),
                "paper_history_to_thin": _count(db, _thin_ids("paper_metrics_history", "paper_id")),
                "embeddings_to_clear": _count(db, _OLD_EMBEDDINGS),
                "papers_to_delete": _count(db, _DEAD_PAPERS),
            }

        cards = db.execute(text(_CLEAR_CARDS)).rowcount
        db.commit()
        # In committed batches, so no single statement nears Supabase's
        # 2-minute statement timeout however many models have gone stale.
        models = _in_batches(
            db,
            _DEAD_MODELS,
            [
                "DELETE FROM model_download_history WHERE model_id = ANY(:ids)",
                "DELETE FROM models WHERE id = ANY(:ids)",
            ],
        )
        model_hist = db.execute(text(_thin("model_download_history", "model_id"))).rowcount
        paper_hist = db.execute(text(_thin("paper_metrics_history", "paper_id"))).rowcount
        db.commit()
        embeddings = _in_batches(db, _OLD_EMBEDDINGS, CLEAR_EMBEDDINGS)
        papers = _in_batches(db, _DEAD_PAPERS, DELETE_PAPERS)
        authors = _in_batches(db, _ORPHAN_AUTHORS, DELETE_AUTHORS)
    finally:
        db.close()

    # VACUUM can't run inside a transaction. Plain VACUUM makes the freed space
    # reusable; FULL rewrites the tables (briefly locking them) to shrink them.
    tables = (
        "models",
        "model_download_history",
        "paper_metrics_history",
        "papers",
        "knowledge_graph_edges",
        "paper_authors",
        "authors",
        "paper_intelligence_scores",
    )
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        for t in tables:
            conn.execute(text(f"VACUUM {'FULL ' if full else ''}ANALYZE {t}"))
        after = conn.execute(text(_DB_SIZE)).scalar()
    return {
        "db_size_before": before,
        "db_size_after": after,
        "cards_cleared": cards,
        "models_deleted": models,
        "model_history_thinned": model_hist,
        "paper_history_thinned": paper_hist,
        "embeddings_cleared": embeddings,
        "papers_deleted": papers,
        "authors_deleted": authors,
    }
