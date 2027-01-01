"use client";

import { useRef, type CSSProperties } from "react";
import { Cover } from "@/components/covers/Cover";
import { plainTitle } from "@/lib/formatters";
import { paperPalette } from "@/lib/paperColors";
import type { Paper } from "@/types/paper";
import styles from "./CoverRow.module.css";

const EACH_SIDE = 6;
/** The row starts at the left margin and is centred once this many covers are behind you. */
const CENTRED_AFTER = 3;
const SWIPE_PX = 40;

/** Where a cover stands: the open one faces you, the others lean away to both sides. */
function place(offset: number): CSSProperties {
  const side = Math.sign(offset);
  const far = Math.abs(offset);
  return {
    "--shift": side === 0 ? 0 : side * (0.62 + far * 0.43),
    "--turn": `${-side * 52}deg`,
    "--back": `${far === 0 ? 120 : far * -26}px`,
    zIndex: 2 * EACH_SIDE + 1 - far,
  } as CSSProperties;
}

interface CoverRowProps {
  papers: Paper[];
  at: number;
  isSaved: (id: string) => boolean;
  onPick: (index: number) => void;
  onFlip: (by: number) => void;
}

/** The papers as a row of standing books. The buttons under it do the same by keyboard. */
export function CoverRow({ papers, at, isSaved, onPick, onFlip }: CoverRowProps) {
  const pressedAt = useRef<number | null>(null);
  const first = Math.max(0, at - EACH_SIDE);
  const lead = Math.max(0, CENTRED_AFTER - at) / CENTRED_AFTER;
  const last = at + EACH_SIDE + Math.round(lead * EACH_SIDE);
  return (
    <div
      className={styles.row}
      onPointerDown={(e) => {
        pressedAt.current = e.pointerType === "mouse" ? null : e.clientX;
      }}
      onPointerUp={(e) => {
        if (pressedAt.current === null) return;
        const moved = e.clientX - pressedAt.current;
        pressedAt.current = null;
        if (Math.abs(moved) > SWIPE_PX) onFlip(moved < 0 ? 1 : -1);
      }}
    >
      <div className={styles.track} style={{ "--lead": lead } as CSSProperties}>
        {papers.slice(first, last + 1).map((paper, i) => {
          const index = first + i;
          return (
            <button
              key={paper.id}
              type="button"
              className={styles.book}
              style={
                {
                  ...place(index - at),
                  "--spine": paperPalette(paper.primary_category?.slug).ground,
                } as CSSProperties
              }
              data-open={index === at}
              aria-label={`Go to ${plainTitle(paper.title)}`}
              tabIndex={-1}
              onClick={() => onPick(index)}
            >
              <Cover paper={paper} />
              {isSaved(paper.id) && <span className={styles.kept}>Kept</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
