import type { CSSProperties } from "react";
import Link from "@/components/ui/Link";
import type { HeatmapCell } from "@/hooks/useDashboard";
import { getCategory } from "@/lib/constants";
import { formatDateShort, formatNumber } from "@/lib/formatters";
import { paperColor } from "@/lib/paperColors";
import { shareWord, weekStacks, weeklyCounts } from "@/lib/stacks";
import type { Trend } from "@/types/trend";
import styles from "./EightWeeks.module.css";

/** Papers per week for the eight areas the dashboard tracks, all to one scale. */
export function EightWeeks({ cells, trends }: { cells: HeatmapCell[]; trends: Trend[] }) {
  const areas = weeklyCounts(cells);
  if (areas.length === 0) return null;
  const most = Math.max(...areas.flatMap((a) => a.weeks.map((w) => w.count)), 1);
  const now = new Map(weekStacks(trends).map((s) => [s.slug, s]));
  const firstWeek = areas[0].weeks[0].date;
  const lastWeek = areas[0].weeks[areas[0].weeks.length - 1].date;

  return (
    <section className={styles.section} aria-labelledby="eight-weeks">
      <div className={styles.head}>
        <h2 id="eight-weeks">{areas[0].weeks.length} weeks of paper</h2>
        <p>
          Papers published each week, weeks starting {formatDateShort(firstWeek)} to{" "}
          {formatDateShort(lastWeek)}. Every area is drawn to the same scale.
        </p>
      </div>
      <ul className={styles.areas}>
        {areas.map(({ slug, weeks }) => {
          const stack = now.get(slug);
          return (
            <li key={slug} style={{ "--stock": paperColor(slug) } as CSSProperties}>
              <div
                className={styles.bars}
                style={
                  { "--tallest": Math.max(...weeks.map((w) => w.count)) / most } as CSSProperties
                }
                role="img"
                aria-label={weeks.map((w) => `${formatDateShort(w.date)}: ${w.count}`).join(", ")}
              >
                {weeks.map((w) => (
                  <span
                    key={w.date}
                    style={{ "--h": w.count / most } as CSSProperties}
                    title={`Week of ${formatDateShort(w.date)}: ${w.count} papers`}
                  />
                ))}
              </div>
              <Link href={`/trends/${slug}`}>{stack?.name ?? getCategory(slug).name}</Link>
              <p>
                {formatNumber(weeks[weeks.length - 1].count)} this week
                {stack ? `. ${shareWord(stack)}.` : ""}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
