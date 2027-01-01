"use client";

import Link from "@/components/ui/Link";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchJson } from "@/lib/client";
import { plural } from "@/lib/formatters";
import type { WhatsNewData } from "@/hooks/useDashboard";

const STORAGE_KEY = "radar-last-visit";
// Reloads within this window don't count as a new visit, so the banner
// doesn't reset to "0 new" every time the page is refreshed.
const SAME_VISIT_MS = 30 * 60_000;
const DAY_MS = 86_400_000;

/** Days since the previous visit (1-30), or null on a first visit. */
function useDaysSinceLastVisit(): number | null {
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    try {
      const now = Date.now();
      const raw = localStorage.getItem(STORAGE_KEY);
      const [prev, current] = raw ? raw.split(",").map(Number) : [NaN, NaN];
      // Stored as "<previous visit>,<current visit start>".
      const sameVisit = now - current < SAME_VISIT_MS;
      const last = sameVisit ? prev : current;
      if (!sameVisit)
        localStorage.setItem(STORAGE_KEY, `${Number.isFinite(current) ? current : ""},${now}`);
      if (Number.isFinite(last))
        setDays(Math.min(30, Math.max(1, Math.ceil((now - last) / DAY_MS))));
    } catch {
      /* storage blocked: just don't show the banner */
    }
  }, []);
  return days;
}

export function SinceLastVisit() {
  const days = useDaysSinceLastVisit();
  const { data } = useQuery({
    queryKey: ["dashboard-whats-new", days],
    queryFn: () => fetchJson<WhatsNewData>("/api/dashboard/whats-new", { days: days ?? 1 }),
    enabled: days !== null,
  });

  if (days === null || !data) return null;
  const { papers, models, repos } = data.counts;
  if (papers + models + repos === 0) return null;

  const ago = days === 1 ? "yesterday" : `${days} days ago`;
  return (
    <p>
      Since you were here {ago}:{" "}
      <Link href={`/papers?days=${days}`} className="underline underline-offset-4">
        {plural(papers, "paper")}
      </Link>
      ,{" "}
      <Link href="/models" className="underline underline-offset-4">
        {plural(models, "model")}
      </Link>{" "}
      and {plural(repos, "repository", "repositories")}.
    </p>
  );
}
