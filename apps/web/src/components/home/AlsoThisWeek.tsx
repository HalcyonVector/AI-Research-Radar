"use client";

import type { ReactNode } from "react";
import Link from "@/components/ui/Link";
import { useReached } from "@/hooks/useReached";
import { useWhatsNew, type DashboardData } from "@/hooks/useDashboard";
import {
  formatCompact,
  formatDate,
  formatDelta,
  formatNumber,
  plainTitle,
  plural,
  wholeWords,
} from "@/lib/formatters";
import type { Model } from "@/types/model";
import type { Trend } from "@/types/trend";
import styles from "./AlsoThisWeek.module.css";

/** The briefing is markdown; take its first real paragraph as the preview. */
function firstParagraph(markdown: string): string {
  const paragraph = markdown.split(/\n\s*\n/).find((block) => block.trim() && !/^\s*#/.test(block));
  return wholeWords((paragraph ?? "").replace(/[*`_>]/g, "").replace(/\s+/g, " "));
}

export function EarlySigns({ giants }: { giants: DashboardData["sleeping_giants"] }) {
  if (giants.length === 0) return null;
  return (
    <section className={styles.early} aria-labelledby="early-title">
      <div>
        <h2 id="early-title">Could matter later</h2>
        <p>
          Still lightly cited, but citations, code or discussion are climbing. A hint, not a
          forecast.
        </p>
        <Link href="/intelligence/sleeping-giants">See more of them</Link>
      </div>
      <ol>
        {giants.slice(0, 4).map(({ paper }) => (
          <li key={paper.id}>
            <Link href={`/papers/${paper.id}`}>{plainTitle(paper.title)}</Link>
            <span>{plural(paper.citation_count, "citation")}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Shelf({
  title,
  more,
  children,
}: {
  title: string;
  more?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.shelf}>
      <h3>{title}</h3>
      <ul>{children}</ul>
      {more}
    </div>
  );
}

function ModelRow({ model, figure }: { model: Model; figure: string }) {
  return (
    <li>
      <Link href={`/models/${model.id}`}>{model.name}</Link>
      <span>{figure}</span>
    </li>
  );
}

/** Growth scores stop at 100 either way, so 100 means "at least this much". */
const growthFigure = (growth: number | null) => {
  if (growth === null) return "too new to score";
  return growth >= 100 ? "growth score 100 or more" : `growth score ${formatDelta(growth)}`;
};

/** What the radar took in over the last seven days, beside the paper count at the top. */
function WeekTotals({ stats }: { stats: DashboardData["stats"] }) {
  return (
    <p className={styles.totals}>
      Also in the last seven days: <b>{plural(stats.models, "new model")}</b>,{" "}
      <b>{formatNumber(stats.repos)}</b> new code{" "}
      {stats.repos === 1 ? "repository" : "repositories"} and{" "}
      <b>{plural(stats.summarized, "paper")}</b> explained in plain words.
    </p>
  );
}

function GrowingAreas({ trends }: { trends: Trend[] }) {
  return (
    <Shelf title="Areas growing fastest" more={<Link href="/trends">All areas</Link>}>
      {trends.slice(0, 5).map((t) => (
        <li key={t.category.slug}>
          <Link href={`/trends/${t.category.slug}`}>{t.category.name}</Link>
          <span>
            {growthFigure(t.scores.growth)}, {plural(t.papers_7d, "paper")}
          </span>
        </li>
      ))}
    </Shelf>
  );
}

export function WeekNotes({ data }: { data: DashboardData }) {
  const { ref, reached } = useReached<HTMLElement>();
  const { data: added, isError } = useWhatsNew(7, reached);
  const repos = [...(added?.repos ?? [])].sort((a, b) => b.stars - a.stars).slice(0, 5);
  const briefing = data.latest_briefing_preview;

  return (
    <section className={styles.notes} ref={ref} aria-labelledby="notes-title">
      {briefing && (
        <div className={styles.briefing}>
          <h2 id="notes-title">The week in words</h2>
          <blockquote>{firstParagraph(briefing.excerpt)}</blockquote>
          <p>
            Written by a language model for the week of {formatDate(briefing.week_start)}.{" "}
            <Link href={`/briefings/${briefing.week_start}`}>Read the whole briefing</Link>
          </p>
        </div>
      )}
      <WeekTotals stats={data.stats} />
      <div className={styles.shelves}>
        <GrowingAreas trends={data.emerging_categories} />
        <Shelf title="Models taking off" more={<Link href="/models">All models</Link>}>
          {data.breakout_models.slice(0, 5).map((m) => (
            <ModelRow
              key={m.id}
              model={m}
              figure={`${formatCompact(m.downloads_7d)} downloads in 7 days`}
            />
          ))}
        </Shelf>
        <Shelf title="Models just added">
          {data.recently_added_models.slice(0, 5).map((m) => (
            <ModelRow
              key={m.id}
              model={m}
              figure={m.model_type?.replace(/-/g, " ") || "type not given"}
            />
          ))}
        </Shelf>
        <Shelf title="New code for papers">
          {isError && <li>The repositories could not be loaded.</li>}
          {!isError && added && repos.length === 0 && <li>No new repositories this week.</li>}
          {repos.map((r) => (
            <li key={r.id}>
              <a
                href={`https://github.com/${r.github_full_name}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {r.name}
              </a>
              <span>
                {plural(r.stars, "star")}
                {r.primary_language ? `, ${r.primary_language}` : ""}
              </span>
            </li>
          ))}
        </Shelf>
      </div>
    </section>
  );
}
