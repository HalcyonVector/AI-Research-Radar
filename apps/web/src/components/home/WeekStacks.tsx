"use client";

import type { CSSProperties } from "react";
import Link from "@/components/ui/Link";
import { formatNumber, plural } from "@/lib/formatters";
import { areaWeekHref, shareWord, sheetOffsets, weekStacks, type AreaStack } from "@/lib/stacks";
import type { Trend } from "@/types/trend";
import styles from "./WeekStacks.module.css";

/** Where the two longest words may break, since not every browser can hyphenate. */
const withBreaks = (name: string) =>
  name
    .replace("Reinforcement", "Reinforce\u00adment")
    .replace("Infrastructure", "Infra\u00adstructure");

/** One sheet is one unit tall, so a stack of 368 papers really has 368 lines. */
function StackDrawing({ stack }: { stack: AreaStack }) {
  const offsets = sheetOffsets(stack.count, stack.slug);
  const sheets = offsets.map((o, y) => `M${3 + o} ${y}H${97 + o}V${y + 1.05}H${3 + o}Z`).join("");
  const gaps = offsets.map((o, y) => `M${3 + o} ${y + 1}H${97 + o}`).join("");
  return (
    <span className={styles.drawing} aria-hidden>
      <svg className={styles.top} viewBox="0 0 100 14" preserveAspectRatio="none">
        <path className={styles.face} d={`M${3 + offsets[0]} 14L9 0H91L${97 + offsets[0]} 14Z`} />
        <path className={styles.print} d="M34 3.5H66M22 7H78M20 10H80" />
      </svg>
      <svg className={styles.front} viewBox={`0 0 100 ${stack.count}`} preserveAspectRatio="none">
        <path className={styles.sheets} d={sheets} />
        <path className={styles.gaps} d={gaps} />
      </svg>
    </span>
  );
}

function Stack({ stack, index }: { stack: AreaStack; index: number }) {
  return (
    <li style={{ "--n": stack.count, "--i": index } as CSSProperties}>
      <Link
        href={areaWeekHref(stack.slug)}
        className={styles.stack}
        title={shareWord(stack)}
        aria-label={`${stack.name}: ${plural(stack.count, "paper")} this week. ${shareWord(stack)}.`}
      >
        <span className={styles.count}>{stack.count}</span>
        <StackDrawing stack={stack} />
        <span className={styles.name}>{withBreaks(stack.name)}</span>
      </Link>
    </li>
  );
}

export function WeekStacks({ trends, loading }: { trends: Trend[]; loading: boolean }) {
  const stacks = weekStacks(trends);
  const total = stacks.reduce((sum, s) => sum + s.count, 0);
  const tallest = stacks[0]?.count ?? 1;
  // The headline stands over the short stacks, so it starts where the tall ones end.
  const tall = stacks.filter((s) => s.count > tallest * 0.4).length;
  const room = stacks.length > 0 && tall / stacks.length <= 0.5;

  return (
    <section className={styles.hero} data-room={room || loading}>
      <div
        className={styles.scene}
        style={
          { "--tallest": tallest, "--tall-share": tall / (stacks.length || 1) } as CSSProperties
        }
      >
        <div className={styles.words}>
          <h1>
            {total ? `${formatNumber(total)} new AI papers this week` : "This week in AI papers"}
          </h1>
          <p>
            {total
              ? "Every line in these stacks is one paper. Pick a stack to read it."
              : loading
                ? "Counting this week's papers."
                : "The weekly count could not be loaded."}
          </p>
          <div className={styles.actions}>
            <Link href="/papers?days=7&mode=pile" className={styles.primary}>
              Go through the pile
            </Link>
            <Link href="/papers" className={styles.secondary}>
              Search all papers
            </Link>
          </div>
        </div>
        <ul className={styles.stacks}>
          {stacks.map((stack, i) => (
            <Stack key={stack.slug} stack={stack} index={i} />
          ))}
        </ul>
      </div>
    </section>
  );
}
