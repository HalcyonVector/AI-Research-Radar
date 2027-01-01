"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Cover } from "@/components/covers/Cover";
import Link from "@/components/ui/Link";
import { PaperActions } from "@/components/papers/PaperActions";
import { PaperSheet } from "@/components/papers/PaperSheet";
import { useSheetPreview } from "@/hooks/useSheetPreview";
import { fetchJson } from "@/lib/client";
import { plainTitle, plural } from "@/lib/formatters";
import type { PaginatedResponse, Paper } from "@/types/paper";
import styles from "./ReadingDesk.module.css";

type Window = "week" | "month" | "all";
const WINDOWS: { value: Window; label: string; days: number | null }[] = [
  { value: "week", label: "This week", days: 7 },
  { value: "month", label: "This month", days: 30 },
  { value: "all", label: "All time", days: null },
];
const SHOWN = 7;

/** Top papers for a window other than the dashboard's own (30 days). date_from is
 * rounded to the day so the CDN can cache it. */
function useWindowPapers(window: Window) {
  const days = WINDOWS.find((w) => w.value === window)?.days;
  const dateFrom = days
    ? new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
    : undefined;
  return useQuery({
    queryKey: ["trending-papers", window, dateFrom],
    queryFn: () =>
      fetchJson<PaginatedResponse<Paper>>("/api/papers", {
        sort: "composite",
        limit: SHOWN,
        date_from: dateFrom,
      }),
    enabled: window !== "month",
    staleTime: 10 * 60 * 1000,
  });
}

export function ReadingDesk({ month, loading }: { month: Paper[]; loading: boolean }) {
  const [window, setWindow] = useState<Window>("month");
  const { chosen, onLinkClick } = useSheetPreview();
  const other = useWindowPapers(window);
  const papers = (window === "month" ? month : (other.data?.data ?? [])).slice(0, SHOWN);
  const busy = window === "month" ? loading : other.isLoading;
  const failed = window !== "month" && other.isError;
  const open = papers.find((p) => p.id === chosen) ?? papers[0];

  return (
    <section className={styles.desk} aria-labelledby="desk-title">
      <div className={styles.list}>
        <h2 id="desk-title">Getting noticed</h2>
        <p className={styles.lead}>Ranked by citations, discussion and how new the idea is.</p>
        <div className={styles.windows} role="group" aria-label="Published">
          {WINDOWS.map((w) => (
            <button
              key={w.value}
              type="button"
              aria-pressed={window === w.value}
              onClick={() => setWindow(w.value)}
            >
              {w.label}
            </button>
          ))}
        </div>
        {busy && <p role="status">Fetching papers.</p>}
        {failed && (
          <p role="alert">
            These papers could not be loaded.{" "}
            <button type="button" className={styles.retry} onClick={() => other.refetch()}>
              Try again
            </button>
          </p>
        )}
        {!busy && !failed && papers.length === 0 && <p>No papers in this window yet.</p>}
        <ol>
          {papers.map((paper) => (
            <li key={paper.id}>
              <Link
                href={`/papers/${paper.id}`}
                aria-current={paper.id === open?.id ? "true" : undefined}
                onClick={(e) => onLinkClick(e, paper.id)}
              >
                <Cover paper={paper} small />
                <strong>{plainTitle(paper.title)}</strong>
                <small>
                  {paper.primary_category?.name}, {plural(paper.metrics.citations, "citation")}
                </small>
              </Link>
            </li>
          ))}
        </ol>
        {open && (
          <Link href="/papers" className={styles.more}>
            See the full ranking
          </Link>
        )}
      </div>
      <div className={styles.page}>
        {open && (
          <>
            <PaperSheet key={open.id} paper={open} />
            <PaperActions paper={open} />
          </>
        )}
      </div>
    </section>
  );
}
