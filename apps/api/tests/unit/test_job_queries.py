"""The scoring and graph jobs do their heavy work in SQL, so these run them for
real on a few rows.

They use DATABASE_URL (CI provides one) but only a schema of their own, inside a
transaction that is rolled back. They skip when no Postgres is reachable.
"""

import os
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.orm import Session
from src.database import Base
from src.models import (
    Author,
    KnowledgeGraphEdge,
    Model,
    ModelDownloadHistory,
    Paper,
    PaperAuthor,
    PaperIntelligenceScores,
    PaperMetricsHistory,
    ResearchCategory,
)
from src.services import dashboard_service
from src.services import serializers as S
from src.services.list_columns import PAPER_LIST
from src.workers.graph import edge_builder
from src.workers.ingestion import semantic_scholar
from src.workers.intelligence import breakthrough
from src.workers.scoring import model_scores, paper_scores

TODAY = date.today()


@pytest.fixture
def db(monkeypatch):
    url = os.environ.get("DATABASE_URL", "")
    if not url.startswith("postgresql"):
        pytest.skip("needs a Postgres DATABASE_URL")
    engine = create_engine(url)
    try:
        conn = engine.connect()
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Postgres not reachable: {exc}")
    trans = conn.begin()
    conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    conn.execute(text("CREATE SCHEMA job_queries_test"))
    conn.execute(text("SET LOCAL search_path TO job_queries_test, public"))
    Base.metadata.create_all(conn)

    def session():
        return Session(conn, expire_on_commit=False, join_transaction_mode="create_savepoint")

    for module in (model_scores, paper_scores, edge_builder, breakthrough, semantic_scholar):
        monkeypatch.setattr(module, "session_scope", session)
    try:
        yield session()
    finally:
        trans.rollback()
        conn.close()
        engine.dispose()


def add_paper(db, number: int, **columns) -> Paper:
    published = datetime.now(UTC) - timedelta(days=number)
    paper = Paper(
        arxiv_id=f"2612.{number:05}",
        title=f"Paper {number}",
        abstract="word " * 200,
        published_at=published,
        source="arxiv",
        created_at=published,
        **columns,
    )
    db.add(paper)
    db.flush()
    return paper


def add_model(db, name: str, total: int, history: dict[int, int], **columns) -> Model:
    """`history` maps days ago to total downloads on that day."""
    model = Model(hf_model_id=name, name=name, downloads_total=total, **columns)
    db.add(model)
    db.flush()
    for days_ago, downloads in history.items():
        day = TODAY - timedelta(days=days_ago)
        db.add(ModelDownloadHistory(model_id=model.id, recorded_at=day, downloads_total=downloads))
    db.flush()
    return model


class TestModelScores:
    def test_gains_use_the_newest_snapshot_old_enough(self, db):
        history = {0: 1000, 6: 900, 9: 700, 20: 600, 31: 400}
        model = add_model(db, "org/busy", 1000, history)
        db.commit()

        model_scores.run()
        db.refresh(model)

        assert model.downloads_7d == 1000 - 700
        assert model.downloads_30d == 1000 - 400
        assert model.popularity_score > 0

    def test_no_gain_without_an_old_snapshot(self, db):
        model = add_model(db, "org/new", 1000, {0: 1000, 2: 100})
        db.commit()

        model_scores.run()
        db.refresh(model)

        assert (model.downloads_7d, model.downloads_30d) == (0, 0)

    def test_quiet_models_are_not_read_again(self, db):
        add_model(db, "org/quiet", 500, {40: 500, 60: 100})
        db.commit()

        assert model_scores.run() == {"models": 1, "updated": 1}  # its stored gains were out of date
        assert model_scores.run() == {"models": 0, "updated": 0}
        assert model_scores.run(everything=True) == {"models": 1, "updated": 0}


class TestPaperScores:
    def test_scores_papers_and_adds_one_snapshot_a_day(self, db):
        paper = add_paper(db, 1, citation_count=50)
        db.commit()

        assert paper_scores.run_all() == {"scored": 1, "updated": 1}
        assert paper_scores.run_all() == {"scored": 1, "updated": 0}

        db.refresh(paper)
        snapshots = db.execute(select(PaperMetricsHistory)).scalars().all()
        assert len(snapshots) == 1
        assert snapshots[0].citation_count == 50
        assert snapshots[0].impact_score == paper.impact_score > 0

    def test_histories_are_oldest_first_and_skip_flat_ones(self, db):
        rising, flat = add_paper(db, 1), add_paper(db, 2)
        for days_ago in range(8):
            day = datetime.now(UTC) - timedelta(days=days_ago)
            db.add(PaperMetricsHistory(paper_id=rising.id, recorded_at=day, citation_count=10 - days_ago))
            db.add(PaperMetricsHistory(paper_id=flat.id, recorded_at=day, citation_count=4))
        db.commit()

        assert paper_scores._citation_histories(db, 10) == {rising.id: [3, 4, 5, 6, 7, 8, 9, 10]}


class TestBreakthrough:
    def test_growth_runs_from_the_first_count_to_the_last(self, db):
        paper = add_paper(db, 1, citation_count=3)
        for days_ago, count in ((5, 2), (3, 9), (0, 3)):
            day = datetime.now(UTC) - timedelta(days=days_ago)
            db.add(PaperMetricsHistory(paper_id=paper.id, recorded_at=day, citation_count=count))
        db.commit()

        windows = breakthrough._history_windows(db, select(Paper.id).scalar_subquery())
        assert tuple(windows[paper.id]["citations"]) == (2, 3)
        assert breakthrough._growth(windows[paper.id]["citations"]) == 0.5

    def test_keeps_an_earlier_rationale(self, db):
        paper = add_paper(db, 1)
        db.add(PaperIntelligenceScores(paper_id=paper.id, ai_rationale="earlier"))
        db.commit()

        breakthrough.compute_breakthrough_scores()

        saved = db.execute(select(PaperIntelligenceScores).execution_options(populate_existing=True)).scalar_one()
        assert saved.ai_rationale == "earlier"
        assert saved.influence_components is not None


def test_edges_are_added_once(db):
    category = ResearchCategory(slug="nlp", name="NLP")
    author = Author(name="A", name_normalized="a")
    db.add_all([category, author])
    db.flush()
    paper = add_paper(db, 1, primary_category_id=category.id)
    db.add(PaperAuthor(paper_id=paper.id, author_id=author.id, position=1))
    add_model(db, "org/linked", 1, {}, linked_paper_id=paper.id)
    db.commit()

    assert edge_builder.rebuild() == {"edges_touched": 3}
    assert edge_builder.rebuild() == {"edges_touched": 0}
    relations = db.execute(select(KnowledgeGraphEdge.relation).order_by(KnowledgeGraphEdge.relation)).scalars().all()
    assert relations == ["authored_by", "belongs_to", "implemented_by"]


def test_citations_are_added_once(db, monkeypatch):
    newer, older = add_paper(db, 1), add_paper(db, 2)
    db.commit()
    references = [{"externalIds": {"ArXiv": older.arxiv_id}}, {"externalIds": {"ArXiv": "unknown"}}]
    answers = {newer.arxiv_id: {"citationCount": 4, "references": references * 2}, older.arxiv_id: None}
    monkeypatch.setattr(semantic_scholar, "_fetch_batch", lambda ids: [answers[i] for i in ids])

    first, second = semantic_scholar.run.run(), semantic_scholar.run.run()

    assert (first["citations_inserted"], first["counts_updated"]) == (1, 1)
    assert (second["citations_inserted"], second["counts_updated"]) == (0, 0)


def test_paper_lists_leave_the_large_columns_in_postgres(db):
    add_paper(db, 1, ai_summary={"significance": "s"})
    db.commit()
    db.expunge_all()

    paper = db.execute(select(Paper).options(*PAPER_LIST)).scalar_one()
    listed = S.paper_list_item(paper)

    assert listed["abstract_snippet"] == ("word " * 200)[:280]
    assert listed["has_ai_summary"] is True
    assert "abstract" not in paper.__dict__
    assert "ai_summary" not in paper.__dict__


def test_whats_new_windows_match_separate_queries(db):
    for number in range(1, 26):
        add_paper(db, number)
    db.commit()
    newest = dashboard_service.newest_items(db)

    for days in (1, 7, 30):
        shown = dashboard_service.whats_new(db, days, newest)["papers"]
        since = datetime.now(UTC) - timedelta(days=days)
        added = db.scalar(select(func.count(Paper.id)).where(Paper.created_at >= since))
        assert len(shown) == min(added, dashboard_service.NEWEST_SHOWN)
