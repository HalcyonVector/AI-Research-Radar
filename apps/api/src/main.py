"""FastAPI application factory (spec 2.1)."""

import logging
import os
import time

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from src.config import settings
from src.database import is_up as db_up
from src.middleware.rate_limit import rate_limit_middleware
from src.redis_client import is_up as redis_up
from src.routers import (
    authors,
    bookmarks,
    briefings,
    dashboard,
    graph,
    intelligence,
    internal,
    models,
    organizations,
    papers,
    search,
    trends,
    watches,
)

logger = logging.getLogger(__name__)


# /health is hit constantly (Render's own health check every few seconds, plus the
# keep-warm crons), and every call used to run a Redis PING + a Redis cache read +
# the middleware's rate-limit INCR/EXPIRE -- ~25k Upstash commands a day from health
# probes alone, i.e. the whole 500k/month free quota by the ~20th. Real Redis/DB
# round-trips (which still keep Upstash and Supabase from pausing) now happen at most
# once per HEALTH_CHECK_TTL; calls in between answer from this in-process snapshot.
HEALTH_CHECK_TTL = 300
_health_state: dict = {"ts": 0.0, "redis": False, "database": False}


def _health_status() -> tuple[bool, bool]:
    """Return (redis_ok, db_ok)."""
    now = time.monotonic()
    if now - _health_state["ts"] < HEALTH_CHECK_TTL:
        return _health_state["redis"], _health_state["database"]
    _health_state.update(ts=now, redis=redis_up(), database=db_up())
    return _health_state["redis"], _health_state["database"]


def create_app() -> FastAPI:
    app = FastAPI(title="AI Research Radar API", version="1.1.0", docs_url="/docs")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(BaseHTTPMiddleware, dispatch=rate_limit_middleware)

    @app.get("/health")
    @app.head("/health")
    def health():
        # Both checks matter independently: Redis (Upstash) has its own free-tier
        # command quota, and the DB (Supabase) has its own 7-day inactivity
        # auto-pause -- neither keeps the other awake, so both need a real touch
        # on every ping, not just Render's dyno staying warm.
        # RENDER_GIT_COMMIT is set automatically by Render on every deploy --
        # exposing it here so a caller can confirm which commit is actually
        # live before drawing conclusions from a test, instead of assuming a
        # 200 here means the code just pushed is the code running. A redeploy
        # in flight can tear down and restart the container mid-request,
        # producing a clean 502 that has nothing to do with application
        # logic -- confirmed happening at least once during this project's
        # own debugging (see git history around the arxiv ingestion fixes).
        redis_ok, db_ok = _health_status()
        return {
            "status": "ok",
            "environment": settings.environment,
            "redis": redis_ok,
            "database": db_ok,
            "git_commit": os.environ.get("RENDER_GIT_COMMIT", "unknown"),
        }

    api = "/api/v1"
    app.include_router(papers.router, prefix=api)
    app.include_router(trends.router, prefix=api)
    app.include_router(models.router, prefix=api)
    app.include_router(search.router, prefix=api)
    app.include_router(dashboard.router, prefix=api)
    app.include_router(graph.router, prefix=api)
    app.include_router(briefings.router, prefix=api)
    app.include_router(intelligence.router, prefix=api)
    app.include_router(internal.router, prefix=api)
    app.include_router(authors.router, prefix=api)
    app.include_router(organizations.router, prefix=api)
    app.include_router(bookmarks.router, prefix=api)
    app.include_router(watches.router, prefix=api)

    @app.exception_handler(Exception)
    async def unhandled(request: Request, exc: Exception):  # noqa: ARG001
        return JSONResponse(
            status_code=500,
            content={
                "type": "https://radar.ai/errors/internal",
                "title": "Internal Server Error",
                "status": 500,
                "detail": str(exc),
                "instance": str(request.url.path),
            },
        )

    return app


app = create_app()
