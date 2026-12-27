"""Paper retention: which embeddings get cleared and which papers get deleted.

Runs the real SQL against DATABASE_URL (CI provides a pgvector Postgres) with
the schema built from the models inside a transaction that is rolled back,
and skips when no Postgres is reachable.
"""

import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from src.database import Base
from src.models import Author, Bookmark, KnowledgeGraphEdge, Paper
from src.models.paper import PaperAuthor
from src.workers.maintenance import retention as R

NOW = datetime.now(timezone.utc)
OLD = NOW - timedelta(days=90)
MID = NOW - timedelta(days=45)
NEW = NOW - timedelta(days=5)


@pytest.fixture
def db():
    url = os.environ.get("DATABASE_URL", "")
    if not url.startswith("postgresql"):
        pytest.skip("needs a Postgres DATABASE_URL")
    try:
        engine = create_engine(url)
        conn = engine.connect()
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Postgres not reachable: {exc}")
    trans = conn.begin()
    try:
        conn.execute(text("CREATE SCHEMA retention_test"))
        conn.execute(text("SET LOCAL search_path TO retention_test, public"))
        for ext in ("vector", "pg_trgm"):
            conn.execute(text(f"CREATE EXTENSION IF NOT EXISTS {ext} SCHEMA public"))
        Base.metadata.create_all(conn)
        # _in_batches commits per batch; savepoints keep that inside the
        # outer transaction so the rollback still undoes everything.
        session = Session(bind=conn, join_transaction_mode="create_savepoint")
        yield session
        session.close()
    finally:
        trans.rollback()
        conn.close()
        engine.dispose()


def _paper(db, published, ingested=None, embedded=True, **counts):
    p = Paper(
        title="t",
        abstract="a",
        published_at=published,
        ingested_at=ingested or published,
        abstract_embedding=[0.1] * 384 if embedded else None,
        citation_count=counts.get("citations", 0),
        github_impl_count=counts.get("impls", 0),
        hf_model_count=counts.get("models", 0),
        social_mentions=counts.get("mentions", 0),
    )
    db.add(p)
    db.flush()
    return p.id


def _link(db, paper_id, author_id):
    db.add(PaperAuthor(paper_id=paper_id, author_id=author_id, position=1))
    db.flush()


def _author(db, paper_id, name):
    a = Author(name=name, name_normalized=name)
    db.add(a)
    db.flush()
    _link(db, paper_id, a.id)
    _edge(db, "paper", paper_id, "author", a.id, "authored_by")
    return a.id


def _edge(db, st, sid, tt, tid, relation):
    db.add(KnowledgeGraphEdge(source_type=st, source_id=sid, target_type=tt, target_id=tid, relation=relation))
    db.flush()


def _ids(db, sql):
    return {r[0] for r in db.execute(text(sql))}


def test_old_embeddings_cleared_recent_kept(db):
    old = _paper(db, MID)
    new = _paper(db, NEW)
    late = _paper(db, MID, ingested=NEW)  # published long ago, ingested this week
    assert _ids(db, R._OLD_EMBEDDINGS) == {old}
    R._in_batches(db, R._OLD_EMBEDDINGS, R.CLEAR_EMBEDDINGS)
    embedded = _ids(db, "SELECT id FROM papers WHERE abstract_embedding IS NOT NULL")
    assert embedded == {new, late}


def test_only_old_papers_without_signal_are_deleted(db):
    dead = _paper(db, OLD, citations=2)
    young = _paper(db, MID)
    late = _paper(db, OLD, ingested=MID)
    cited = _paper(db, OLD, citations=3)
    coded = _paper(db, OLD, impls=1)
    modelled = _paper(db, OLD, models=1)
    mentioned = _paper(db, OLD, mentions=1)
    bookmarked = _paper(db, OLD)
    db.add(Bookmark(client_key="k", entity_type="paper", entity_id=bookmarked))
    chained = _paper(db, OLD)
    _edge(db, "paper", chained, "paper", young, "derived_from")
    plain = _paper(db, OLD)
    _edge(db, "paper", plain, "category", uuid.uuid4(), "belongs_to")

    assert _ids(db, R._DEAD_PAPERS) == {dead, plain}
    assert {young, late, cited, coded, modelled, mentioned, bookmarked, chained}.isdisjoint(_ids(db, R._DEAD_PAPERS))


def test_deleting_papers_cleans_edges_and_orphan_authors(db):
    dead = _paper(db, OLD)
    kept = _paper(db, OLD, citations=5)
    solo = _author(db, dead, "solo")
    shared = _author(db, dead, "shared")
    _link(db, kept, shared)
    _edge(db, "author", solo, "org", uuid.uuid4(), "affiliated_with")

    deleted = R._in_batches(db, R._DEAD_PAPERS, R.DELETE_PAPERS)
    assert deleted == 1
    assert _ids(db, R._ORPHAN_AUTHORS) == {solo}
    R._in_batches(db, R._ORPHAN_AUTHORS, R.DELETE_AUTHORS)

    assert _ids(db, "SELECT id FROM papers") == {kept}
    assert _ids(db, "SELECT id FROM authors") == {shared}
    assert db.execute(text("SELECT count(*) FROM knowledge_graph_edges")).scalar() == 0
