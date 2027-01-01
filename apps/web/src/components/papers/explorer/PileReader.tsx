"use client";

import { useCallback, useEffect, useState } from "react";
import { Cover } from "@/components/covers/Cover";
import { PaperFacts } from "@/components/papers/PaperFacts";
import { PaperHeading } from "@/components/papers/PaperSheet";
import { Button } from "@/components/ui/Button";
import { useSavedPapers } from "@/hooks/useSavedPapers";
import { formatNumber, plainTitle, plural } from "@/lib/formatters";
import { isTyping } from "@/lib/keys";
import { setKept, step } from "@/lib/pile";
import type { Paper } from "@/types/paper";
import { CoverRow } from "./CoverRow";
import { KeptSoFar } from "./KeptSoFar";
import styles from "./PileReader.module.css";

const FETCH_WHEN_LEFT = 8;

interface PileReaderProps {
  papers: Paper[];
  total: number;
  hasMore: boolean;
  loadingMore: boolean;
  loadFailed: boolean;
  onMore: () => void;
  onLeave: () => void;
}

/** One paper at a time: flip through the covers and keep the ones worth reading. */
export function PileReader(props: PileReaderProps) {
  const { papers, total, hasMore, loadingMore, loadFailed, onMore, onLeave } = props;
  const [at, setAt] = useState(0);
  const [kept, setKeptList] = useState<Paper[]>([]);
  const { isSaved, setSaved } = useSavedPapers();
  const paper = papers[at];
  const saved = paper ? isSaved(paper.id) : false;

  useEffect(() => {
    if (hasMore && !loadingMore && !loadFailed && papers.length - at <= FETCH_WHEN_LEFT) onMore();
  }, [hasMore, loadingMore, loadFailed, papers.length, at, onMore]);

  const flip = useCallback(
    (by: number) => setAt((now) => step(now, by, papers.length)),
    [papers.length],
  );

  /** Keeping moves on to the next cover; taking a paper off again stays where it is. */
  const toggle = useCallback(() => {
    if (!paper) return;
    setSaved(paper.id, !saved);
    setKeptList((list) => setKept(list, paper, !saved));
    if (!saved) flip(1);
  }, [paper, saved, setSaved, flip]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight") flip(1);
      else if (e.key === "ArrowLeft") flip(-1);
      else if (e.key === "k" && !e.repeat) toggle();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flip, toggle]);

  return (
    <div className={styles.room}>
      <CoverRow papers={papers} at={at} isSaved={isSaved} onPick={setAt} onFlip={flip} />
      <div className={styles.choices}>
        <button type="button" onClick={() => flip(-1)} disabled={at === 0}>
          Back
        </button>
        <button type="button" className={styles.keep} onClick={toggle} disabled={!paper}>
          {saved ? "Take it off" : "Keep"}
        </button>
        <button type="button" onClick={() => flip(1)} disabled={!paper}>
          Next
        </button>
        <p>
          {formatNumber(Math.min(at + 1, total))} of {formatNumber(total)}
          <span>
            . Arrow keys flip, <kbd>k</kbd> keeps.
          </span>
        </p>
      </div>
      <p role="status" className="sr-only">
        {paper && `${plainTitle(paper.title)}${saved ? ", kept" : ""}`}
      </p>
      {paper ? (
        <article className={styles.paper}>
          <PaperHeading paper={paper} as="h2" />
          <div>
            <PaperFacts paper={paper} />
          </div>
        </article>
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
          <h2>That was the last cover</h2>
          <p>
            You went through {plural(at, "paper")} and kept {formatNumber(kept.length)}.
          </p>
          <Button onClick={onLeave}>Back to the list</Button>
        </div>
      )}
      <KeptSoFar kept={kept} />
    </div>
  );
}
