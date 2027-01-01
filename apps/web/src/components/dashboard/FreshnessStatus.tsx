"use client";

import { formatDateShort } from "@/lib/formatters";
import { nextArxivAnnouncement } from "@/lib/arxiv-schedule";

export interface Freshness {
  papers_ingested_at: string | null;
  newest_paper_published_at: string | null;
  models_updated_at: string | null;
  repos_updated_at: string | null;
  generated_at?: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
// arXiv skips weekends, so its newest paper is normally up to ~3.5 days old;
// models and repos refresh every ingest run (every 6h).
const PAPERS_STALE_MS = 5 * DAY_MS;
const SOURCES_STALE_MS = DAY_MS;

function olderThan(iso: string | null, ms: number): boolean {
  return !iso || Date.now() - new Date(iso).getTime() > ms;
}

/** When each source last delivered data; flags a stalled ingest. */
export function FreshnessStatus({ freshness }: { freshness?: Freshness }) {
  if (!freshness) return null;
  const papersStale = olderThan(freshness.newest_paper_published_at, PAPERS_STALE_MS);
  const modelsStale = olderThan(freshness.models_updated_at, SOURCES_STALE_MS);
  const reposStale = olderThan(freshness.repos_updated_at, SOURCES_STALE_MS);
  const late = [
    papersStale && "arXiv papers",
    modelsStale && "models",
    reposStale && "code repositories",
  ].filter(Boolean);
  const next = nextArxivAnnouncement().toLocaleString(undefined, {
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <p title="arXiv publishes Sunday to Thursday at 20:00 US Eastern. Models and code refresh every 6 to 9 hours.">
      Newest paper {formatDateShort(freshness.newest_paper_published_at)}.{" "}
      {late.length ? (
        <strong className="font-semibold text-[var(--warn-ink)]">
          Running late: {late.join(", ")}.
        </strong>
      ) : (
        `Next batch ${next}.`
      )}
    </p>
  );
}
