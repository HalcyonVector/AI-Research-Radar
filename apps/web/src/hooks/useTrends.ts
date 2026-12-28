"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchJson } from "@/lib/client";
import type { Trend, TrendsResponse, TrendHistoryResponse } from "@/types/trend";

export function useTrends() {
  return useQuery({
    queryKey: ["trends"],
    queryFn: () => fetchJson<TrendsResponse>("/api/trends"),
  });
}

export function useTrend(slug: string) {
  return useQuery({
    queryKey: ["trend", slug],
    queryFn: () => fetchJson<Trend>(`/api/trends/${slug}`),
    enabled: !!slug,
  });
}

// "weekly" is the only kind of snapshot the API stores: one point a day, each
// covering the week before it.
export function useTrendHistory(slug: string) {
  return useQuery({
    queryKey: ["trend-history", slug],
    queryFn: () =>
      fetchJson<TrendHistoryResponse>(`/api/trends/${slug}/history`, { period: "weekly" }),
    select: (response) => response.data,
    enabled: !!slug,
  });
}
