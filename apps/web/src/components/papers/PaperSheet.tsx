"use client";

import type { CSSProperties } from "react";
import { Cover } from "@/components/covers/Cover";
import Link from "@/components/ui/Link";
import { AuthorLinks } from "@/components/papers/AuthorLinks";
import { PaperFacts } from "@/components/papers/PaperFacts";
import { useSavedPapers } from "@/hooks/useSavedPapers";
import { formatDate, plainTitle } from "@/lib/formatters";
import { paperColor } from "@/lib/paperColors";
import type { Paper } from "@/types/paper";
import styles from "./PaperSheet.module.css";

interface PaperProps {
  paper: Paper;
  as?: "h2" | "h3";
}

/** Title, authors, area, date and arXiv number. */
export function PaperHeading({ paper, as: Heading = "h3" }: PaperProps) {
  return (
    <div style={{ "--stock": paperColor(paper.primary_category?.slug) } as CSSProperties}>
      <Heading className={styles.title}>
        <Link href={`/papers/${paper.id}`}>{plainTitle(paper.title)}</Link>
      </Heading>
      <AuthorLinks authors={paper.authors} max={6} className={styles.authors} />
      <p className={styles.stamp}>
        <b>{paper.primary_category?.name}</b>
        <span>{formatDate(paper.published_at)}</span>
        <span>arXiv:{paper.arxiv_id}</span>
      </p>
    </div>
  );
}

/** One paper in full: its cover beside the heading, the abstract under them. */
export function PaperSheet({ paper, as }: PaperProps) {
  const { isSaved } = useSavedPapers();
  return (
    <article className={styles.sheet}>
      <div className={styles.head}>
        <div className={styles.cover}>
          <Cover paper={paper} />
          {isSaved(paper.id) && <p>On your watchlist</p>}
        </div>
        <PaperHeading paper={paper} as={as} />
      </div>
      <PaperFacts paper={paper} />
    </article>
  );
}
