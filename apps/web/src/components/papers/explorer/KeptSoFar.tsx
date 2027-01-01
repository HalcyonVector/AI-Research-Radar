import { Cover } from "@/components/covers/Cover";
import Link from "@/components/ui/Link";
import { plainTitle } from "@/lib/formatters";
import type { Paper } from "@/types/paper";
import styles from "./PileReader.module.css";

/** The papers kept in this sitting, newest first. */
export function KeptSoFar({ kept }: { kept: Paper[] }) {
  if (kept.length === 0) return null;
  return (
    <section className={styles.shelf}>
      <h3>Kept so far</h3>
      <ol>
        {[...kept].reverse().map((paper) => (
          <li key={paper.id}>
            <Link href={`/papers/${paper.id}`}>
              <Cover paper={paper} small />
              <span>{plainTitle(paper.title)}</span>
            </Link>
          </li>
        ))}
      </ol>
      <Link href="/watchlist" className={styles.all}>
        Open your watchlist
      </Link>
    </section>
  );
}
