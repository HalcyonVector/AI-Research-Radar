"use client";

import { useState, type CSSProperties } from "react";
import Link from "@/components/ui/Link";
import { useCreateWatch } from "@/hooks/useWatches";
import { CATEGORIES, SORT_OPTIONS, getCategory } from "@/lib/constants";
import { formatDate, plural } from "@/lib/formatters";
import { paperColor } from "@/lib/paperColors";
import { useFilterStore } from "@/stores/filters";
import styles from "./SearchBand.module.css";

export type ReadingMode = "list" | "pile";

const MODES: { value: ReadingMode; label: string }[] = [
  { value: "list", label: "As a list" },
  { value: "pile", label: "One at a time" },
];

/** Saves the current search and areas as a topic watch. Dates, order and the
 * summary filter aren't part of a watch, so they're not carried over. */
function WatchSearch({ query, categories }: { query: string; categories: string[] }) {
  const create = useCreateWatch();
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const areas = categories.join(",");
  const key = `${query}|${areas}`;

  if (!query && !areas) return null;
  if (savedKey === key) return <Link href="/watchlist">Watching. Open your watchlist</Link>;
  return (
    <>
      <button
        type="button"
        disabled={create.isPending || areas.length > 50}
        title="Counts new matching papers in the menu after each update"
        onClick={() =>
          create.mutate(
            {
              label: query || categories.map((s) => getCategory(s).name).join(" + "),
              query: query || undefined,
              category_slug: areas || undefined,
            },
            { onSuccess: () => setSavedKey(key) },
          )
        }
      >
        Watch for new matches
      </button>
      {create.isError && <span role="alert">That watch could not be saved.</span>}
    </>
  );
}

/** "1,934 papers in Robotics since Dec 25, 2026" */
function describe(
  total: number | undefined,
  areas: string[],
  from: string | null,
  to: string | null,
) {
  const count = total === undefined ? "Papers" : plural(total, "paper");
  const where = areas.length ? ` in ${areas.map((s) => getCategory(s).name).join(" and ")}` : "";
  const since = from ? ` from ${formatDate(`${from}T12:00:00`)}` : "";
  const until = to ? ` up to ${formatDate(`${to}T12:00:00`)}` : "";
  return count + where + since + until;
}

export function SearchBand({
  total,
  mode,
  onMode,
}: {
  total?: number;
  mode: ReadingMode;
  onMode: (mode: ReadingMode) => void;
}) {
  const f = useFilterStore();
  const [showFilters, setShowFilters] = useState(false);
  const filtered = f.query || f.categories.length || f.dateFrom || f.dateTo || f.hasSummary;

  return (
    <section className={styles.band} data-mode={mode} data-filters={showFilters}>
      <div className={styles.inner}>
        <h1 aria-live="polite">{describe(total, f.categories, f.dateFrom, f.dateTo)}</h1>

        <div className={styles.search}>
          <label htmlFor="paper-search">Search titles and abstracts</label>
          <input
            id="paper-search"
            type="search"
            name="q"
            autoComplete="off"
            value={f.query}
            onChange={(e) => f.setQuery(e.target.value)}
            placeholder="diffusion, tool use, protein…"
          />
          <div className={styles.modes} role="group" aria-label="How to read">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={mode === m.value}
                onClick={() => onMode(m.value)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className={styles.toggle}
          aria-expanded={showFilters}
          aria-controls="paper-filters"
          onClick={() => setShowFilters((shown) => !shown)}
        >
          {showFilters ? "Hide areas and filters" : "Areas and filters"}
        </button>
        <div id="paper-filters" className={styles.filters}>
          <div className={styles.areas} role="group" aria-label="Areas">
            {CATEGORIES.map((c) => (
              <button
                key={c.slug}
                type="button"
                aria-pressed={f.categories.includes(c.slug)}
                style={{ "--stock": paperColor(c.slug) } as CSSProperties}
                onClick={() => f.toggleCategory(c.slug)}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className={styles.rest}>
            <label>
              Order by
              <select value={f.sort} onChange={(e) => f.setSort(e.target.value)}>
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              From
              <input
                type="date"
                value={f.dateFrom ?? ""}
                onChange={(e) => f.setDateRange(e.target.value || null, f.dateTo)}
              />
            </label>
            <label>
              To
              <input
                type="date"
                value={f.dateTo ?? ""}
                onChange={(e) => f.setDateRange(f.dateFrom, e.target.value || null)}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={f.hasSummary}
                onChange={(e) => f.setHasSummary(e.target.checked)}
              />
              Only with a plain summary
            </label>
            <WatchSearch query={f.query.trim()} categories={f.categories} />
            {filtered && (
              <button type="button" onClick={f.reset}>
                Clear the filters
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
