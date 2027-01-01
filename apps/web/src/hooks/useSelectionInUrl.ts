"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useDebounced } from "@/hooks/useDebounced";
import { CATEGORIES, SORT_OPTIONS } from "@/lib/constants";
import { readSelection, writeSelection, type Selection } from "@/lib/selection";
import { useFilterStore } from "@/stores/filters";

const AREAS = CATEGORIES.map((c) => c.slug);
const SORTS = SORT_OPTIONS.map((o) => o.value);

/** Keeps the filters and the address in step, whichever of the two changes. */
export function useSelectionInUrl() {
  const address = useSearchParams().toString();
  const filters = useFilterStore();
  const { start } = filters;
  const [mode, setMode] = useState<Selection["mode"]>("list");
  const [ready, setReady] = useState(false);
  const written = useRef<string | null>(null);
  const query = useDebounced(filters.query.trim());

  // A link, Back or the menu changed the address: show what it says.
  useEffect(() => {
    if (address === written.current) return;
    const { mode: linkedMode, ...linked } = readSelection(new URLSearchParams(address), {
      areas: AREAS,
      sorts: SORTS,
      now: Date.now(),
    });
    written.current = address;
    start(linked);
    setMode(linkedMode);
    setReady(true);
  }, [address, start]);

  // The reader changed a filter: note it in the address, without a new history entry.
  const { categories, dateFrom, dateTo, sort, hasSummary } = filters;
  const settling = query !== filters.query.trim();
  const next = writeSelection({ query, categories, dateFrom, dateTo, sort, hasSummary, mode });
  useEffect(() => {
    if (!ready || settling || next === written.current) return;
    written.current = next;
    window.history.replaceState(null, "", next ? `/papers?${next}` : "/papers");
  }, [ready, settling, next]);

  return { ready, query, mode, setMode };
}
