/** Arithmetic for the weekly counts per area. Pure, so it can be tested without a browser. */

import type { Trend } from "@/types/trend";

export interface AreaStack {
  slug: string;
  name: string;
  count: number;
  growth: number | null;
}

/** This week's papers per area, largest first. Areas with nothing new are left out. */
export function weekStacks(trends: Trend[]): AreaStack[] {
  return trends
    .filter((t) => t.papers_7d > 0)
    .map((t) => ({
      slug: t.category.slug,
      name: t.category.name,
      count: t.papers_7d,
      growth: t.scores.growth,
    }))
    .sort((a, b) => b.count - a.count);
}

const SMALLEST_TO_JUDGE = 20;
const STEADY = 3;

/** What the growth score says in words. A handful of papers swings too much to call. */
export function shareWord(stack: Pick<AreaStack, "count" | "growth">): string {
  if (stack.count < SMALLEST_TO_JUDGE) return "Too few papers to call";
  if (stack.growth === null) return "Not enough history yet";
  if (stack.growth > STEADY) return "Taking a bigger share";
  if (stack.growth < -STEADY) return "Taking a smaller share";
  return "Holding its share";
}

/** The week a count belongs to, as columns for one area, oldest first. */
export function weeklyCounts(
  cells: { category_slug: string; date: string; count: number }[],
): { slug: string; weeks: { date: string; count: number }[] }[] {
  const areas = new Map<string, { date: string; count: number }[]>();
  for (const { category_slug, date, count } of cells) {
    areas.set(category_slug, [...(areas.get(category_slug) ?? []), { date, count }]);
  }
  return [...areas.entries()]
    .map(([slug, weeks]) => ({
      slug,
      weeks: [...weeks].sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .sort((a, b) => (b.weeks.at(-1)?.count ?? 0) - (a.weeks.at(-1)?.count ?? 0));
}

/** The address that opens one area's papers from the last seven days. */
export const areaWeekHref = (slug: string) => `/papers?area=${encodeURIComponent(slug)}&days=7`;
