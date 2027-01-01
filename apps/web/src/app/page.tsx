"use client";

import { ErrorState } from "@/components/layout/ErrorState";
import { FreshnessStatus } from "@/components/dashboard/FreshnessStatus";
import { SinceLastVisit } from "@/components/dashboard/SinceLastVisit";
import { EarlySigns, WeekNotes } from "@/components/home/AlsoThisWeek";
import { EightWeeks } from "@/components/home/EightWeeks";
import { CoverField } from "@/components/home/CoverField";
import { ReadingDesk } from "@/components/home/ReadingDesk";
import { useDashboard } from "@/hooks/useDashboard";
import { useTrends } from "@/hooks/useTrends";

export default function ThisWeekPage() {
  const { data, isLoading, isError, refetch } = useDashboard();
  const trends = useTrends();
  const areas = trends.data?.data ?? [];

  return (
    <>
      <CoverField trends={trends.data?.data} loading={trends.isLoading} />
      <div className="flex flex-wrap justify-between gap-x-8 gap-y-1 border-y border-[var(--rule)] px-[max(var(--gutter),(100%-var(--page))/2)] py-3 text-[15px] text-[var(--text-secondary)]">
        <FreshnessStatus freshness={data?.freshness} />
        <SinceLastVisit />
      </div>
      {isError ? (
        <div className="px-[var(--gutter)] py-16">
          <ErrorState
            title="The rest of this page could not be loaded"
            message="The server may still be waking up, which can take a minute. Try again shortly."
            onRetry={() => refetch()}
          />
        </div>
      ) : (
        <>
          <ReadingDesk month={data?.trending_papers ?? []} loading={isLoading} />
          <EightWeeks cells={data?.heatmap_data ?? []} trends={areas} />
          <EarlySigns giants={data?.sleeping_giants ?? []} />
          {data && <WeekNotes data={data} />}
        </>
      )}
    </>
  );
}
