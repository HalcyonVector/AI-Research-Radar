import { memo, type CSSProperties } from "react";
import { ART_HEIGHT, COVER_WIDTH, coverShapes, type Shape } from "@/lib/cover";
import { plainTitle } from "@/lib/formatters";
import { paperPalette } from "@/lib/paperColors";
import type { Paper } from "@/types/paper";
import styles from "./Cover.module.css";

function drawShape(shape: Shape, key: number) {
  if (shape.kind === "dot") {
    return <circle key={key} cx={shape.x} cy={shape.y} r={shape.r} fill={shape.fill} />;
  }
  if (shape.kind === "area") return <path key={key} d={shape.d} fill={shape.fill} />;
  return (
    <path
      key={key}
      d={shape.d}
      fill="none"
      stroke={shape.stroke}
      strokeWidth={shape.width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

interface CoverProps {
  paper: Pick<Paper, "arxiv_id" | "title" | "primary_category">;
  /** small covers leave the title out, as it would be too small to read */
  small?: boolean;
}

/** A paper's cover. Decorative: whatever shows it also gives the title as text. */
export const Cover = memo(function Cover({ paper, small }: CoverProps) {
  const area = paper.primary_category?.slug;
  const { ground, title } = paperPalette(area);
  return (
    <span
      className={styles.cover}
      style={{ "--ground": ground, "--title": title } as CSSProperties}
      aria-hidden
    >
      <svg viewBox={`0 0 ${COVER_WIDTH} ${small ? 800 : ART_HEIGHT}`} focusable="false">
        {coverShapes(paper.arxiv_id, area).map(drawShape)}
      </svg>
      {!small && <span className={styles.title}>{plainTitle(paper.title)}</span>}
    </span>
  );
});
