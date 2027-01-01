/** Geometry and arithmetic for the paper stacks. Pure, so it can be tested without a browser. */

import type { Trend } from "@/types/trend";

export interface AreaStack {
  slug: string;
  name: string;
  count: number;
  growth: number | null;
}

/** This week's papers per area, tallest first. Areas with nothing new have no stack. */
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

/** Small seeded generator: the same area always gets the same untidy stack. */
function seeded(text: string): () => number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** How far each sheet sits from square, in percent of a sheet's width. Sheets move
 * in bundles, because that is how paper is put down, and a few stick out alone. */
export function sheetOffsets(count: number, seed: string): number[] {
  const random = seeded(seed);
  const offsets: number[] = [];
  let bundle = 0;
  let left = 0;
  for (let i = 0; i < count; i++) {
    if (left === 0) {
      bundle = (random() - 0.5) * 5;
      left = 6 + Math.floor(random() * 30);
    }
    left--;
    const stray = random() > 0.97 ? (random() - 0.5) * 7 : 0;
    offsets.push(Math.round((bundle + stray + (random() - 0.5) * 0.8) * 10) / 10);
  }
  return offsets;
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
