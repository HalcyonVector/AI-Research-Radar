"""Internal admin endpoints (spec 4.2). Bearer SECRET_KEY required."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.database import get_db
from src.middleware.auth import require_admin
from src.services import apikey_service
from src.utils.joblock import JobLockedError, job_lock
from src.utils.memcleanup import release_job_memory
from src.utils.subjob import run_isolated

router = APIRouter(prefix="/internal", tags=["internal"], dependencies=[Depends(require_admin)])


class ApiKeyCreate(BaseModel):
    name: str


def _locked_conflict(e: JobLockedError) -> HTTPException:
    return HTTPException(
        409,
        f"{e} - CELERY_EAGER runs these in-process; wait for it to "
        "finish (check GET /internal/jobs/status) before retrying.",
    )


@router.post("/ingest/trigger")
def ingest_trigger():
    """Bundled manual/admin trigger - kept for convenience. The ingest-cron
    workflow calls POST /ingest/trigger/{job} once per pipeline instead (see
    that endpoint's docstring for why)."""
    from src.workers.ingestion import arxiv, github, huggingface

    try:
        with job_lock("ingest_trigger"):
            run_isolated(arxiv.run)
            run_isolated(huggingface.run)
            run_isolated(github.run)
    except JobLockedError as e:
        raise _locked_conflict(e) from e
    finally:
        release_job_memory()
    return {"status": "queued", "pipelines": ["arxiv", "huggingface", "github"]}


INGEST_TRIGGER_JOBS = ["arxiv", "huggingface", "github"]


@router.post("/ingest/trigger/{job}")
def ingest_trigger_job(job: str):
    """Run exactly one ingestion pipeline (see INGEST_TRIGGER_JOBS)."""
    from src.workers.ingestion import arxiv, github, huggingface

    jobs = {"arxiv": arxiv.run, "huggingface": huggingface.run, "github": github.run}
    if job not in jobs:
        raise HTTPException(404, f"unknown ingest job '{job}', expected one of {INGEST_TRIGGER_JOBS}")
    try:
        with job_lock(f"ingest_trigger_{job}"):
            run_isolated(jobs[job])
    except JobLockedError as e:
        raise _locked_conflict(e) from e
    finally:
        release_job_memory()
    return {"status": "queued", "job": job}


@router.post("/ingest/enrich")
def ingest_enrich():
    """Bundled manual/admin trigger - kept for convenience, but do NOT wire
    this back into a cron: backfill citations + affiliations + social
    mentions + graph edges + rescore + daily Layer 3, all chained in one
    ~30min request, is exactly the pattern that caused the recurring
    "exceeded its memory limit" restarts (same root cause as
    orchestrate.run_weekly - see routers.internal.intelligence_weekly_job).
    Use POST /ingest/enrich/{job} once per job instead; the ingest-cron
    workflow already does."""
    from src.workers.graph import edge_builder
    from src.workers.ingestion import openalex, semantic_scholar, social
    from src.workers.intelligence import orchestrate
    from src.workers.scoring import model_scores, paper_scores, trend_scores

    try:
        with job_lock("ingest_enrich"):
            run_isolated(semantic_scholar.run)
            run_isolated(openalex.run)
            run_isolated(social.run)
            run_isolated(paper_scores.run_all)
            run_isolated(trend_scores.run)
            run_isolated(model_scores.run)
            run_isolated(edge_builder.rebuild)
            run_isolated(orchestrate.run_daily)
    except JobLockedError as e:
        raise _locked_conflict(e) from e
    finally:
        release_job_memory()
    return {
        "status": "queued",
        "jobs": [
            "semantic_scholar",
            "openalex_affiliations",
            "social",
            "paper_scores",
            "trend_scores",
            "model_scores",
            "graph_edges",
            "intelligence_daily",
        ],
    }


INGEST_ENRICH_JOBS = [
    "ai-backfill",
    "semantic-scholar",
    "openalex",
    "social",
    "paper-scores",
    "trend-scores",
    "model-scores",
    "graph-edges",
    "intelligence-daily",
]


@router.post("/ingest/enrich/{job}")
def ingest_enrich_job(job: str):
    """Run exactly one enrich/rescore job (see INGEST_ENRICH_JOBS).

    This chain runs every 6 hours (far more often than the weekly
    intelligence chain), and every job in it has the same unbounded-query
    shape that caused the weekly OOM - it just hadn't been split yet. Call
    this once per job so each gets its own request and its garbage is
    collected before the next one starts."""
    from src.workers.ai import backfill
    from src.workers.graph import edge_builder
    from src.workers.ingestion import openalex, semantic_scholar, social
    from src.workers.intelligence import orchestrate
    from src.workers.scoring import model_scores, paper_scores, trend_scores

    jobs = {
        "ai-backfill": backfill.run,
        "semantic-scholar": semantic_scholar.run,
        "openalex": openalex.run,
        "social": social.run,
        "paper-scores": paper_scores.run_all,
        "trend-scores": trend_scores.run,
        "model-scores": model_scores.run,
        "graph-edges": edge_builder.rebuild,
        "intelligence-daily": orchestrate.run_daily,
    }
    if job not in jobs:
        raise HTTPException(404, f"unknown enrich job '{job}', expected one of {INGEST_ENRICH_JOBS}")
    try:
        with job_lock(f"ingest_enrich_{job}"):
            run_isolated(jobs[job])
    except JobLockedError as e:
        raise _locked_conflict(e) from e
    finally:
        release_job_memory()
    return {"status": "queued", "job": job}


CRAWL_JOBS = ["huggingface", "github"]


@router.post("/ingest/crawl/{job}")
def ingest_crawl_job(job: str, target: int | None = None):
    """One-shot deep pull for huggingface or github (see CRAWL_JOBS).

    The recurring `/ingest/trigger/{job}` only calls each source's *light*
    run() — page 1 of a few queries/sorts, which keeps already-tracked rows'
    stats fresh but (per those modules' own docstrings) "barely grows the
    corpus" since the same top results dominate page 1 run after run. crawl()
    paginates deep enough to actually grow the tracked set; it just was never
    wired to an endpoint before, which is the direct explanation for why so
    few new repos/models were showing up despite ingestion "working". Meant
    to be triggered manually/occasionally (e.g. once after a long ingestion
    gap), not added to the recurring 6-hourly schedule -- it's a much bigger,
    slower pull than the light run().

    Optional `target` overrides each module's own default (huggingface:
    target total models; github: target_per_query) -- omit to use those
    defaults.
    """
    from src.workers.ingestion import github, huggingface

    jobs = {"huggingface": huggingface.crawl, "github": github.crawl}
    if job not in jobs:
        raise HTTPException(404, f"unknown crawl job '{job}', expected one of {CRAWL_JOBS}")
    kwargs = {}
    if target is not None:
        kwargs = {"target": target} if job == "huggingface" else {"target_per_query": target}
    try:
        with job_lock(f"ingest_crawl_{job}"):
            run_isolated(jobs[job], **kwargs)
    except JobLockedError as e:
        raise _locked_conflict(e) from e
    finally:
        release_job_memory()
    return {"status": "queued", "job": f"{job}_crawl"}


@router.post("/categories/backfill")
def categories_backfill():
    """Recompute primary_category for existing papers with the current
    category_for_arxiv() logic (fixes e.g. Multi-Agent Systems / MCP Ecosystem
    / Reinforcement Learning papers mis-filed before that logic existed).
    Runs synchronously under CELERY_EAGER - expect this to take a while for a
    large corpus; safe to re-trigger if the request times out client-side."""
    from src.workers.maintenance import backfill_categories

    try:
        with job_lock("categories_backfill"):
            run_isolated(backfill_categories.run)
            return {"status": "done", "job": "categories_backfill"}
    except JobLockedError as e:
        raise _locked_conflict(e) from e
    finally:
        release_job_memory()


@router.post("/scores/recompute")
def scores_recompute():
    from src.workers.scoring import paper_scores, trend_scores

    try:
        with job_lock("scores_recompute"):
            run_isolated(paper_scores.run_all)
            run_isolated(trend_scores.run)
    except JobLockedError as e:
        raise _locked_conflict(e) from e
    finally:
        release_job_memory()
    return {"status": "queued", "jobs": ["paper_scores", "trend_scores"]}


@router.post("/briefing/generate")
def briefing_generate():
    from src.workers.ai import briefing

    try:
        with job_lock("briefing_generate"):
            run_isolated(briefing.generate)
    except JobLockedError as e:
        raise _locked_conflict(e) from e
    finally:
        release_job_memory()
    return {"status": "queued", "job": "weekly_briefing"}


@router.post("/intelligence/recompute")
def intelligence_recompute():
    """Daily Layer-3 only (DNA, breakthrough) - light enough to run as one job.
    For the weekly jobs (propagation, genealogy, cross-pollination, evolution,
    collaboration, frontier) use POST /intelligence/weekly/{job} once each, not
    this endpoint - see the module docstring on why they're no longer chained
    together here."""
    from src.workers.intelligence import orchestrate

    try:
        with job_lock("intelligence_recompute"):
            run_isolated(orchestrate.run_daily)
    except JobLockedError as e:
        raise _locked_conflict(e) from e
    finally:
        release_job_memory()
    return {"status": "queued", "job": "intelligence_daily"}


WEEKLY_INTELLIGENCE_JOBS = [
    "propagation",
    "genealogy",
    "cross-pollination",
    "evolution",
    "collaboration",
    "frontier",
]


@router.post("/intelligence/weekly/{job}")
def intelligence_weekly_job(job: str):
    """Run exactly one weekly Layer-3 job (see WEEKLY_INTELLIGENCE_JOBS).

    These used to be chained in one process via orchestrate.run_weekly() -
    under CELERY_EAGER that meant 6 heavy jobs (one of which builds a
    networkx graph, another trains a model) executing back-to-back inside a
    single ~30min HTTP request on this 512MB free-tier dyno, with no gap for
    garbage collection between them. That's what was causing the periodic
    "exceeded its memory limit" restarts. Call this endpoint once per job
    (the ingest-cron workflow now does exactly that) so each job gets its own
    request and its garbage is collected before the next one starts."""
    from src.workers.intelligence import (
        collaboration,
        cross_pollination,
        evolution,
        frontier,
        genealogy,
        propagation,
    )

    jobs = {
        "propagation": propagation.build_idea_propagation_chains,
        "genealogy": genealogy.build_research_genealogy,
        "cross-pollination": cross_pollination.detect_cross_pollination,
        "evolution": evolution.update_evolution_timelines,
        "collaboration": collaboration.detect_collaboration_clusters,
        "frontier": frontier.train_and_score_frontier_predictor,
    }
    if job not in jobs:
        raise HTTPException(404, f"unknown weekly job '{job}', expected one of {WEEKLY_INTELLIGENCE_JOBS}")
    try:
        with job_lock(f"intelligence_weekly_{job}"):
            run_isolated(jobs[job])
    except JobLockedError as e:
        raise _locked_conflict(e) from e
    finally:
        release_job_memory()
    return {"status": "queued", "job": job}


@router.post("/api-keys")
def create_api_key(body: ApiKeyCreate, db: Session = Depends(get_db)):
    """Issue a new API key. The raw key is returned ONCE and never stored in plaintext."""
    return apikey_service.create(db, body.name)


@router.get("/api-keys")
def list_api_keys(db: Session = Depends(get_db)):
    """List API keys (no secret material)."""
    return apikey_service.list_keys(db)


@router.post("/api-keys/{key_id}/revoke")
def revoke_api_key(key_id: str, db: Session = Depends(get_db)):
    """Revoke an API key."""
    if not apikey_service.revoke(db, key_id):
        raise HTTPException(404, "API key not found")
    return {"status": "revoked", "id": key_id}


@router.get("/jobs/status")
def jobs_status():
    from src.celery_app import celery_app

    try:
        i = celery_app.control.inspect(timeout=1)
        active = i.active() or {}
        return {"workers": list(active.keys()), "active_tasks": {k: len(v) for k, v in active.items()}}
    except Exception as e:
        return {"workers": [], "error": str(e)}


@router.get("/jobs/lock")
def jobs_lock_status():
    """Who (if anyone) currently holds the global job_lock, and whether it's
    just a normal in-flight job or one that's likely stuck (a crashed/OOM-killed
    process never reaches job_lock's own `finally` release, so its lock just
    sits there until the 40-min TTL expires on its own -- see utils/joblock.py).
    This endpoint only reports; use POST /internal/jobs/unlock to actually
    clear it."""
    from src.redis_client import redis_client
    from src.utils.joblock import LOCK_KEY

    try:
        holder = redis_client.get(LOCK_KEY)
        ttl = redis_client.ttl(LOCK_KEY) if holder else None
    except Exception as e:
        return {"locked": None, "error": str(e)}
    return {"locked": bool(holder), "holder": holder, "ttl_seconds": ttl}


@router.post("/jobs/unlock")
def jobs_unlock():
    """Force-clear the global job_lock. Only use this once you're confident the
    holder shown by GET /internal/jobs/lock actually crashed rather than being
    a legitimately long-running job (a wrongly-cleared lock lets two heavy jobs
    stack in the same 512MB process, the exact thing the lock exists to
    prevent) -- e.g. check ttl_seconds is still close to the 2400s default
    (meaning it was acquired recently) vs. a genuinely stuck one from several
    minutes ago with no sign of the corresponding GH Actions step ever
    completing."""
    from src.redis_client import redis_client
    from src.utils.joblock import LOCK_KEY

    try:
        holder = redis_client.get(LOCK_KEY)
        redis_client.delete(LOCK_KEY)
    except Exception as e:
        raise HTTPException(500, f"could not clear lock: {e}") from e
    return {"status": "unlocked", "previous_holder": holder}
