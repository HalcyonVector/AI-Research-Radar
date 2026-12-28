"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/layout/EmptyState";
import { ErrorState } from "@/components/layout/ErrorState";
import { useTrendHistory } from "@/hooks/useTrends";
import type { TrendHistoryPoint } from "@/types/trend";

interface CategoryTimelineProps {
  slug: string;
}

const SERIES: { key: Exclude<keyof TrendHistoryPoint, "date">; name: string; color: string }[] = [
  { key: "growth", name: "Growth", color: "#6366f1" },
  { key: "momentum", name: "Momentum", color: "#10b981" },
  { key: "activity", name: "Activity", color: "#f59e0b" },
  { key: "adoption", name: "Adoption", color: "#ec4899" },
];

const DAYS_SHOWN = 90;
const DAY_MS = 86_400_000;
// Papers before this date are a partial, skewed sample (see the README), which
// makes the early scores swing between their limits.
const FULL_SAMPLE_FROM = Date.parse("2026-11-02");

interface TimelinePoint extends TrendHistoryPoint {
  time: number;
}

// Dates become timestamps so that the axis is to scale and days without a
// snapshot show as a gap in time instead of being closed up.
function recentPoints(history: TrendHistoryPoint[]): TimelinePoint[] {
  const points = history.map((p) => ({ ...p, time: Date.parse(p.date) }));
  const latest = points[points.length - 1]?.time ?? 0;
  return points.filter((p) => p.time > latest - DAYS_SHOWN * DAY_MS);
}

function dayLabel(time: number): string {
  return new Date(time).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

// Growth and momentum can be negative, so the axis grows past 0-100 in steps of
// 25 to hold every point.
function axisRange(points: TrendHistoryPoint[]): [number, number] {
  const values = points.flatMap((p) => SERIES.map((s) => p[s.key] ?? 0));
  const low = Math.min(0, ...values);
  const high = Math.max(100, ...values);
  return [Math.floor(low / 25) * 25, Math.ceil(high / 25) * 25];
}

export function CategoryTimeline({ slug }: CategoryTimelineProps) {
  const { data, isLoading, isError, refetch } = useTrendHistory(slug);
  const points = recentPoints(data ?? []);
  const hasPartialSample = points.length > 0 && points[0].time < FULL_SAMPLE_FROM;
  const [low, high] = axisRange(points);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Trend History, last {DAYS_SHOWN} days</CardTitle>
      </CardHeader>

      {isLoading ? (
        <Skeleton className="h-[280px] w-full rounded-lg" />
      ) : isError ? (
        <ErrorState compact onRetry={() => refetch()} />
      ) : points.length === 0 ? (
        <EmptyState
          compact
          title="No history yet"
          description="Historical signals will appear as data accumulates."
        />
      ) : (
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--border-base)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={dayLabel}
              tick={{ fill: "var(--text-tertiary)", fontSize: 11 }}
              stroke="var(--border-base)"
              minTickGap={24}
            />
            <YAxis
              domain={[low, high]}
              tick={{ fill: "var(--text-tertiary)", fontSize: 11 }}
              stroke="var(--border-base)"
              width={40}
            />
            {low < 0 && <ReferenceLine y={0} stroke="var(--border-strong)" />}
            <Tooltip
              labelFormatter={(v) => dayLabel(Number(v))}
              contentStyle={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-strong)",
                borderRadius: 8,
                fontSize: 12,
              }}
              labelStyle={{ color: "var(--text-secondary)" }}
              itemStyle={{ padding: 0 }}
            />
            <Legend
              wrapperStyle={{ fontSize: 12, color: "var(--text-secondary)" }}
              iconType="plainline"
            />
            {SERIES.map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.name}
                stroke={s.color}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
      {hasPartialSample && (
        <p className="mt-3 text-xs text-[var(--text-secondary)]">
          Scores before 2 November come from a partial sample of papers, so read their swings with
          care.
        </p>
      )}
    </Card>
  );
}
