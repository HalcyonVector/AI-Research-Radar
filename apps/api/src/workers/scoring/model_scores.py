"""Model popularity/growth scoring (spec 1.4.4)."""

import math

from sqlalchemy import text, update

from src.celery_app import celery_app
from src.database import session_scope
from src.models import Model
from src.utils.scoring import model_growth

# Download gains come from the daily history, worked out in Postgres. Each model
# is compared with its newest snapshot at or before the lookback point; with no
# snapshot that old the gain is 0, rather than a 1-day gain shown as a 7-day one.
#
# Only models that can have changed are returned: a snapshot in the last week, or
# a stored gain that no longer matches. Reading all 48K models and their history
# on every run was one of the largest shares of the database's egress.
_CANDIDATES_SQL = text("""
    WITH latest AS (
        SELECT model_id, max(recorded_at) AS day FROM model_download_history GROUP BY model_id
    ), gains AS (
        SELECT m.id, coalesce(m.downloads_total, 0) AS total,
               m.downloads_7d, m.downloads_30d, m.growth_score, m.popularity_score, l.day,
               coalesce(greatest(coalesce(m.downloads_total, 0) - week.total, 0), 0) AS gained_7d,
               coalesce(greatest(coalesce(m.downloads_total, 0) - month.total, 0), 0) AS gained_30d
        FROM models m
        LEFT JOIN latest l ON l.model_id = m.id
        LEFT JOIN LATERAL (
            SELECT coalesce(h.downloads_total, 0) AS total FROM model_download_history h
            WHERE h.model_id = m.id AND h.recorded_at <= l.day - 7
            ORDER BY h.recorded_at DESC LIMIT 1
        ) week ON true
        LEFT JOIN LATERAL (
            SELECT coalesce(h.downloads_total, 0) AS total FROM model_download_history h
            WHERE h.model_id = m.id AND h.recorded_at <= l.day - 30
            ORDER BY h.recorded_at DESC LIMIT 1
        ) month ON true
    )
    SELECT id, total, downloads_7d, downloads_30d, growth_score, popularity_score, gained_7d, gained_30d
    FROM gains
    WHERE :everything
       OR day >= current_date - 7
       OR downloads_7d IS DISTINCT FROM gained_7d
       OR downloads_30d IS DISTINCT FROM gained_30d
""")


def _scores(row) -> dict:
    return {
        "downloads_7d": row.gained_7d,
        "downloads_30d": row.gained_30d,
        "growth_score": model_growth(row.gained_7d, row.total),
        # popularity needs only total downloads, so every model gets ranked day 1
        "popularity_score": round(min(math.log1p(row.total) / math.log1p(50_000_000) * 100, 100), 2),
    }


@celery_app.task(name="workers.scoring.model_scores.run")
def run(everything: bool = False):
    """Score the models whose downloads may have changed, and write back only the
    scores that did. Pass everything=True once after changing a scoring formula,
    so models without recent history pick it up too."""
    db = session_scope()
    try:
        rows = db.execute(_CANDIDATES_SQL, {"everything": everything}).all()
        changes = []
        for row in rows:
            new = _scores(row)
            if any(getattr(row, column) != value for column, value in new.items()):
                changes.append({"id": row.id, **new})
        if changes:
            db.execute(update(Model), changes)
            db.commit()
        return {"models": len(rows), "updated": len(changes)}
    finally:
        db.close()
