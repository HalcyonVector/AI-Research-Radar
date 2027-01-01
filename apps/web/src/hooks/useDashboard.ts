"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchJson } from "@/lib/client";
import type { Paper } from "@/types/paper";
import type { Model } from "@/types/model";
import type { Trend } from "@/types/trend";
import type { SleepingGiant } from "@/types/intelligence";
import type { Freshness } from "@/components/dashboard/FreshnessStatus";

export interface HeatmapCell {
  category_slug: string;
  date: string;
  count: number;
}

export interface DashboardData {
  freshness?: Freshness;
  trending_papers: Paper[];
  emerging_categories: Trend[];
  breakout_models: Model[];
  latest_briefing_preview: {
    week_start: string;
    title: string;
    excerpt: string;
  } | null;
  heatmap_data: HeatmapCell[];
  stats: {
    papers: number;
    models: number;
    repos: number;
    summarized: number;
  };
  recently_added_models: Model[];
  sleeping_giants: SleepingGiant[];
}

export function useDashboard() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: () => fetchJson<DashboardData>("/api/dashboard"),
  });
}

export interface RepoSummary {
  id: string;
  github_full_name: string;
  name: string;
  stars: number;
  primary_language: string | null;
  has_ai_summary: boolean;
}

export interface WhatsNewData {
  window_days: number;
  since: string;
  counts: { papers: number; models: number; repos: number };
  papers: Paper[];
  models: Model[];
  repos: RepoSummary[];
}

/** `enabled` lets a section far down the page wait until it is reached. */
export function useWhatsNew(days = 7, enabled = true) {
  return useQuery({
    queryKey: ["dashboard-whats-new", days],
    queryFn: () => fetchJson<WhatsNewData>("/api/dashboard/whats-new", { days }),
    enabled,
  });
}
