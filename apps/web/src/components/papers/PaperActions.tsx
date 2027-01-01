import Link from "@/components/ui/Link";
import { BookmarkButton } from "@/components/ui/BookmarkButton";
import { CompareToggle } from "@/components/ui/CompareToggle";
import type { Paper } from "@/types/paper";

const LINK =
  "inline-flex min-h-9 items-center rounded border border-[var(--rule-strong)] px-3 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]";

/** What you can do with the paper in front of you. */
export function PaperActions({ paper }: { paper: Paper }) {
  return (
    <div className="mt-5 flex flex-wrap gap-2">
      <BookmarkButton entityId={paper.id} />
      <CompareToggle paperId={paper.id} title={paper.title} />
      <Link href={`/papers/${paper.id}`} className={LINK}>
        Full record
      </Link>
      <a
        href={`https://arxiv.org/abs/${paper.arxiv_id}`}
        target="_blank"
        rel="noopener noreferrer"
        className={LINK}
      >
        Read on arXiv
      </a>
    </div>
  );
}
