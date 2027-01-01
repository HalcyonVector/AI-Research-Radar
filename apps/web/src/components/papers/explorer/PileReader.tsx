"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import Link from "@/components/ui/Link";
import { Button } from "@/components/ui/Button";
import { PaperSheet } from "@/components/papers/PaperSheet";
import { useSavedPapers } from "@/hooks/useSavedPapers";
import { formatNumber, plainTitle, plural } from "@/lib/formatters";
import { isTyping } from "@/lib/keys";
import { decide, keptOnes, undo, type Decision } from "@/lib/pile";
import type { Paper } from "@/types/paper";
import styles from "./PileReader.module.css";

const FETCH_WHEN_LEFT = 5;
const THICKEST_PX = 72;

interface PileReaderProps {
  papers: Paper[];
  total: number;
  hasMore: boolean;
  loadingMore: boolean;
  loadFailed: boolean;
  onMore: () => void;
  onLeave: () => void;
}

/** One paper at a time: keep it on the watchlist or put it aside. */
export function PileReader(props: PileReaderProps) {
  const { papers, total, hasMore, loadingMore, loadFailed, onMore, onLeave } = props;
  const [made, setMade] = useState<Decision[]>([]);
  const [leaving, setLeaving] = useState<{ paper: Paper; kept: boolean } | null>(null);
  const { isSaved, setSaved } = useSavedPapers();
  const paper = papers[made.length];
  const left = Math.max(0, total - made.length);
  const kept = keptOnes(made);

  useEffect(() => {
    if (hasMore && !loadingMore && !loadFailed && papers.length - made.length <= FETCH_WHEN_LEFT) {
      onMore();
    }
  }, [hasMore, loadingMore, loadFailed, papers.length, made.length, onMore]);

  const choose = useCallback(
    (keep: boolean) => {
      if (!paper) return;
      if (keep && !isSaved(paper.id)) setSaved(paper.id, true);
      setMade((m) => decide(m, { id: paper.id, title: paper.title, kept: keep }));
      setLeaving({ paper, kept: keep });
    },
    [paper, isSaved, setSaved],
  );

  const back = useCallback(() => {
    const { made: rest, undone } = undo(made);
    if (!undone) return;
    if (undone.kept) setSaved(undone.id, false);
    setLeaving(null);
    setMade(rest);
  }, [made, setSaved]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.repeat) return;
      if (e.key === "ArrowRight") choose(true);
      else if (e.key === "ArrowLeft") choose(false);
      else if (e.key === "z") back();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose, back]);

  return (
    <div className={styles.room}>
      <div
        className={styles.pile}
        style={{ "--thick": `${Math.min(left, THICKEST_PX)}px` } as CSSProperties}
      >
        {paper ? (
          <div className={styles.current} key={paper.id}>
            <PaperSheet paper={paper} as="h2" />
          </div>
        ) : loadFailed ? (
          <div className={styles.end}>
            <h2>The next papers could not be fetched</h2>
            <Button onClick={onMore}>Try again</Button>
          </div>
        ) : hasMore ? (
          <p role="status" className={styles.end}>
            Fetching the next papers.
          </p>
        ) : (
          <div className={styles.end}>
            <h2>That was the whole pile</h2>
            <p>
              You went through {plural(made.length, "paper")} and kept {formatNumber(kept.length)}.
            </p>
            <Button onClick={onLeave}>Back to the list</Button>
          </div>
        )}
        {leaving && (
          <div
            key={leaving.paper.id}
            className={styles.leaving}
            data-kept={leaving.kept}
            onAnimationEnd={(e) => e.target === e.currentTarget && setLeaving(null)}
            aria-hidden
            inert
          >
            <PaperSheet paper={leaving.paper} />
          </div>
        )}
      </div>

      <aside className={styles.side}>
        <div className={styles.choices}>
          <button
            type="button"
            className={styles.keep}
            aria-keyshortcuts="ArrowRight"
            onClick={() => choose(true)}
            disabled={!paper}
          >
            Keep <kbd aria-hidden>right arrow</kbd>
          </button>
          <button
            type="button"
            aria-keyshortcuts="ArrowLeft"
            onClick={() => choose(false)}
            disabled={!paper}
          >
            Put aside <kbd aria-hidden>left arrow</kbd>
          </button>
          <button type="button" aria-keyshortcuts="z" onClick={back} disabled={made.length === 0}>
            Undo <kbd aria-hidden>z</kbd>
          </button>
        </div>
        <p role="status">{formatNumber(left)} left in the pile</p>
        {kept.length > 0 && (
          <>
            <h3>Kept so far</h3>
            <ol>
              {[...kept].reverse().map((d) => (
                <li key={d.id}>
                  <Link href={`/papers/${d.id}`}>{plainTitle(d.title)}</Link>
                </li>
              ))}
            </ol>
            <Link href="/watchlist" className={styles.all}>
              Open your watchlist
            </Link>
          </>
        )}
      </aside>
    </div>
  );
}
