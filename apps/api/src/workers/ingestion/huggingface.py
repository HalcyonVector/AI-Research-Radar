"""Hugging Face model ingestion (spec 5.3)."""

import logging
from datetime import date, datetime

import requests
from sqlalchemy import func, select
from sqlalchemy.orm import load_only

from src.celery_app import celery_app
from src.config import settings
from src.database import session_scope
from src.models import Model, ModelDownloadHistory, Paper
from src.services.list_columns import paper_columns
from src.utils.text import extract_arxiv_ids

logger = logging.getLogger(__name__)

HF_API = "https://huggingface.co/api/models"
SORT_BY = ["downloads", "likes", "lastModified"]
LIMIT = 200  # page size for the recurring (light) run
PAGE_LIMIT = 1000  # page size for the big paginated crawl

# Quality gate: only spend an AI summary on models with real traction. Everything
# is still tracked/ingested; low-traction rows just don't get a (costly) summary.
SUMMARY_MIN_DOWNLOADS = 100
SUMMARY_MIN_LIKES = 3


# What upsert_model compares and changes; nothing else needs to be read back.
UPDATED_COLUMNS = (
    Model.model_type,
    Model.downloads_total,
    Model.likes,
    Model.hf_created_at,
    Model.tags,
    Model.linked_paper_id,
)


def _worth_summarizing(downloads: int, likes: int) -> bool:
    return (downloads or 0) >= SUMMARY_MIN_DOWNLOADS or (likes or 0) >= SUMMARY_MIN_LIKES


def _headers():
    return {"Authorization": f"Bearer {settings.hf_api_token}"} if settings.hf_api_token else {}


def _next_link(resp) -> str | None:
    """Extract the rel="next" cursor URL from an HF API Link header, if any."""
    link = resp.headers.get("Link", "")
    for part in link.split(","):
        segs = part.split(";")
        if len(segs) >= 2 and 'rel="next"' in segs[1]:
            return segs[0].strip().strip("<>")
    return None


def fetch_models(sort: str, limit: int = LIMIT) -> list[dict]:
    r = requests.get(
        HF_API, params={"sort": sort, "direction": -1, "limit": limit, "full": "true"}, headers=_headers(), timeout=60
    )
    r.raise_for_status()
    return r.json()


def _fetch_page(sort: str | None = None, url: str | None = None, limit: int = PAGE_LIMIT):
    """Fetch one page; returns (models, next_url). Follow next_url for the next page."""
    if url:
        r = requests.get(url, headers=_headers(), timeout=60)
    else:
        r = requests.get(
            HF_API,
            params={"sort": sort, "direction": -1, "limit": limit, "full": "true"},
            headers=_headers(),
            timeout=60,
        )
    r.raise_for_status()
    return r.json(), _next_link(r)


def upsert_model(db, md: dict, seen: set) -> bool:
    """Upsert one HF model row (+ download snapshot, paper link) and enqueue its
    summary if missing. Returns True if a row was processed, False if skipped."""
    mid = md.get("id") or md.get("modelId")
    if not mid or mid in seen:
        return False
    seen.add(mid)
    m = db.execute(
        select(Model).options(load_only(*UPDATED_COLUMNS)).where(Model.hf_model_id == mid)
    ).scalar_one_or_none()
    downloads = md.get("downloads", 0) or 0
    likes = md.get("likes", 0) or 0
    if not m:
        m = Model(hf_model_id=mid, name=mid.split("/")[-1], hf_org_name=mid.split("/")[0] if "/" in mid else None)
        db.add(m)
    m.model_type = md.get("pipeline_tag")
    m.downloads_total = downloads
    m.likes = likes
    if md.get("createdAt"):
        m.hf_created_at = datetime.fromisoformat(md["createdAt"].replace("Z", "+00:00"))
    m.tags = md.get("tags", [])[:40]
    db.flush()
    # link to paper via arxiv tags
    for tag in md.get("tags", []):
        ids = extract_arxiv_ids(str(tag))
        if ids:
            p = db.execute(
                select(Paper).options(*paper_columns(Paper.hf_model_count)).where(Paper.arxiv_id == ids[0])
            ).scalar_one_or_none()
            if p:
                m.linked_paper_id = p.id
                db.flush()
                # recompute fresh (not increment) so repeat ingestion runs stay
                # idempotent instead of drifting upward - mirrors citation_count/
                # social_mentions, which are recomputed the same way.
                p.hf_model_count = db.scalar(select(func.count(Model.id)).where(Model.linked_paper_id == p.id)) or 0
            break
    # download snapshot
    today = date.today()
    snap = db.execute(
        select(ModelDownloadHistory.id).where(
            ModelDownloadHistory.model_id == m.id, ModelDownloadHistory.recorded_at == today
        )
    ).scalar_one_or_none()
    if not snap:
        db.add(
            ModelDownloadHistory(
                model_id=m.id, recorded_at=today, downloads_total=downloads, downloads_30d=downloads, likes=likes
            )
        )
    db.commit()
    # Summaries are filled later by workers.ai.backfill, under a per-run cap.
    return True


@celery_app.task(name="workers.ingestion.huggingface.run", bind=True, max_retries=3)
def run(self, limit: int = LIMIT):
    """Recurring light ingest: top-`limit` by downloads/likes/lastModified.

    Per-sort retry is a plain bounded loop with a real sleep, not
    self.retry() -- see workers.ingestion.github.crawl's docstring for why."""
    import time

    seen, upserted = set(), 0
    db = session_scope()
    try:
        for sort in SORT_BY:
            models = None
            for attempt in range(3):
                try:
                    models = fetch_models(sort, limit)
                    break
                except Exception as exc:
                    if attempt == 2:
                        logger.warning("huggingface.run: giving up on sort %r after 3 attempts: %s", sort, exc)
                        models = []
                        break
                    time.sleep(min(2 * 2**attempt, 30))
            for md in models:
                if upsert_model(db, md, seen):
                    upserted += 1
        return {"upserted": upserted}
    finally:
        db.close()


@celery_app.task(name="workers.ingestion.huggingface.crawl", bind=True, max_retries=3)
def crawl(self, target: int = 25000, sort: str = "downloads"):
    """One-shot big crawl: paginate `sort` order until `target` models are tracked.
    Upserts each and enqueues its summary. Safe to re-run (idempotent upserts).

    Per-page retry is a plain bounded loop with a real sleep, not self.retry()
    -- same fix as github.crawl() (see its docstring for why): this whole
    free-tier deployment runs Celery in CELERY_EAGER (in-process, synchronous)
    mode with no real worker/broker behind it, so self.retry()'s
    queue-requeue semantics don't apply cleanly here, and calling it from a
    request handler produced an unexplained 502 in github.crawl()'s case.
    Also adds a small delay between pages, matching github.py's rate-limit
    spacing -- this crawl had none at all before."""
    import time

    seen, upserted = set(), 0
    db = session_scope()
    try:
        url = None
        first = True
        while upserted < target:
            if not first:
                time.sleep(1)
            first = False
            page = None
            for attempt in range(3):
                try:
                    page, nxt = _fetch_page(sort=sort, url=url)
                    break
                except Exception as exc:
                    if attempt == 2:
                        logger.warning("huggingface.crawl: giving up after 3 attempts: %s", exc)
                        page, nxt = [], None
                        break
                    time.sleep(min(5 * 2**attempt, 60))
            if not page:
                break
            for md in page:
                if upsert_model(db, md, seen):
                    upserted += 1
                    if upserted >= target:
                        break
            if not nxt:
                break
            url = nxt
        return {"upserted": upserted, "target": target, "sort": sort}
    finally:
        db.close()
