"use client";

import { useEffect, type CSSProperties } from "react";
import { Cover } from "@/components/covers/Cover";
import Link from "@/components/ui/Link";
import { Button } from "@/components/ui/Button";
import { PaperActions } from "@/components/papers/PaperActions";
import { PaperSheet } from "@/components/papers/PaperSheet";
import { useSavedPapers } from "@/hooks/useSavedPapers";
import { hasRoomForPreview, useSheetPreview } from "@/hooks/useSheetPreview";
import { authorList, formatDateShort, plainTitle, plural } from "@/lib/formatters";
import { isTyping } from "@/lib/keys";
import { paperColor } from "@/lib/paperColors";
import type { Paper } from "@/types/paper";
import styles from "./PaperList.module.css";

interface PaperListProps {
  papers: Paper[];
  updating: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
}

/** Titles on the left, the chosen paper on the right. On a phone a title opens its page. */
export function PaperList({ papers, updating, hasMore, loadingMore, onMore }: PaperListProps) {
  const { chosen, setChosen, onLinkClick } = useSheetPreview();
  const { isSaved } = useSavedPapers();
  const index = Math.max(
    0,
    papers.findIndex((p) => p.id === chosen),
  );
  const open = papers[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || (e.key !== "j" && e.key !== "k")) return;
      if (!hasRoomForPreview()) return;
      const next = papers[index + (e.key === "j" ? 1 : -1)];
      if (!next) return;
      setChosen(next.id);
      document.getElementById(`row-${next.id}`)?.scrollIntoView({ block: "nearest" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [papers, index, setChosen]);

  return (
    <div className={styles.split} aria-busy={updating}>
      <div>
        <ol className={styles.rows}>
          {papers.map((paper) => (
            <li
              key={paper.id}
              id={`row-${paper.id}`}
              style={{ "--stock": paperColor(paper.primary_category?.slug) } as CSSProperties}
              data-open={paper.id === open.id}
              data-saved={isSaved(paper.id)}
            >
              <Link
                href={`/papers/${paper.id}`}
                onClick={(e) => onLinkClick(e, paper.id)}
                aria-current={paper.id === open.id ? "true" : undefined}
              >
                <Cover paper={paper} small />
                <strong>{plainTitle(paper.title)}</strong>
                <span>{authorList(paper.authors, 2)}</span>
                <span>
                  {paper.primary_category?.name}, {formatDateShort(paper.published_at)}
                  {paper.metrics.citations > 0 &&
                    `, ${plural(paper.metrics.citations, "citation")}`}
                </span>
              </Link>
            </li>
          ))}
        </ol>
        {hasMore && (
          <Button variant="outline" className="mt-6 w-full" onClick={onMore} disabled={loadingMore}>
            {loadingMore ? "Fetching more" : "Show more papers"}
          </Button>
        )}
      </div>
      <div className={styles.pane}>
        <PaperSheet key={open.id} paper={open} as="h2" />
        <PaperActions paper={open} />
        <p className={styles.keys}>
          Press <kbd>j</kbd> and <kbd>k</kbd> to move down and up the list.
        </p>
      </div>
    </div>
  );
}
