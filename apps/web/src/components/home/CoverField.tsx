"use client";

import { useState, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { Cover } from "@/components/covers/Cover";
import Link from "@/components/ui/Link";
import { fetchJson } from "@/lib/client";
import { mixAreas } from "@/lib/cover";
import { formatNumber, plainTitle, plural } from "@/lib/formatters";
import { paperColor, paperPalette } from "@/lib/paperColors";
import { areaWeekHref, shareWord, weekStacks } from "@/lib/stacks";
import type { PaginatedResponse, Paper } from "@/types/paper";
import type { Trend } from "@/types/trend";
import styles from "./CoverField.module.css";

const COLUMNS = 6;
const SHOWN = 36;

/** This week's papers for the field. The date is rounded to the day so the CDN can cache it. */
function useWeekPapers() {
  const dateFrom = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  return useQuery({
    queryKey: ["cover-field", dateFrom],
    queryFn: () =>
      fetchJson<PaginatedResponse<Paper>>("/api/papers", { limit: SHOWN, date_from: dateFrom }),
    staleTime: 10 * 60 * 1000,
  });
}

function FieldCover({ paper, active }: { paper: Paper; active: string | null }) {
  const area = paper.primary_category?.slug;
  return (
    <Link
      href={`/papers/${paper.id}`}
      className={styles.book}
      data-dimmed={active !== null && active !== area}
      aria-label={plainTitle(paper.title)}
      // the same papers are in the list, so the keyboard is not sent through three dozen covers
      tabIndex={-1}
      style={{ "--spine": paperPalette(area).ground } as CSSProperties}
    >
      <span className={styles.face}>
        <Cover paper={paper} />
      </span>
    </Link>
  );
}

function Field({ papers, active }: { papers: Paper[]; active: string | null }) {
  const columns = Array.from({ length: COLUMNS }, (_, c) =>
    papers.filter((_, i) => i % COLUMNS === c),
  );
  return (
    <div className={styles.view}>
      <div className={styles.field}>
        {columns.map((column, i) => (
          <div key={i} className={styles.column}>
            {column.map((paper) => (
              <FieldCover key={paper.id} paper={paper} active={active} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CoverField({ trends, loading }: { trends: Trend[] | undefined; loading: boolean }) {
  const [active, setActive] = useState<string | null>(null);
  const [still, setStill] = useState(false);
  const week = useWeekPapers();
  const papers = mixAreas(week.data?.data ?? []);
  const areas = weekStacks(trends ?? []);
  const total = areas.reduce((sum, a) => sum + a.count, 0);

  return (
    <section>
      <div className={styles.hero} data-still={still}>
        <Field papers={papers} active={active} />
        <div className={styles.words}>
          <h1>
            {total ? `${formatNumber(total)} new AI papers` : "New AI papers"}, each with a cover
          </h1>
          <p>
            {loading || total
              ? "The pattern is drawn from the paper's number, the colour from its field."
              : "The weekly count could not be loaded, but the papers are here."}
          </p>
          <div className={styles.actions}>
            <Link href="/papers?days=7&mode=pile" className={styles.action}>
              Start flipping through
            </Link>
            <button type="button" className={styles.pause} onClick={() => setStill(!still)}>
              {still ? "Let the covers move" : "Hold the covers still"}
            </button>
          </div>
        </div>
      </div>
      <ul className={styles.areas} aria-label="Papers this week by area">
        {areas.map((area) => (
          <li key={area.slug} style={{ "--stock": paperColor(area.slug) } as CSSProperties}>
            <Link
              href={areaWeekHref(area.slug)}
              aria-label={`${area.name}: ${plural(area.count, "paper")}. ${shareWord(area)}.`}
              title={shareWord(area)}
              onPointerEnter={() => setActive(area.slug)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(area.slug)}
              onBlur={() => setActive(null)}
            >
              <span>{area.name}</span> <b>{formatNumber(area.count)}</b>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
