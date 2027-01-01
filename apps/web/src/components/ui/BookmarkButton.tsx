"use client";

import { cn } from "@/lib/utils";
import { useSavedPapers } from "@/hooks/useSavedPapers";

interface BookmarkButtonProps {
  entityId: string;
  entityType?: string;
  className?: string;
  /** stop the click from bubbling to a parent Link */
  stopPropagation?: boolean;
}

export function BookmarkButton({
  entityId,
  entityType = "paper",
  className,
  stopPropagation = false,
}: BookmarkButtonProps) {
  const { isSaved, setSaved } = useSavedPapers();
  const saved = isSaved(entityId);

  const onClick = (e: React.MouseEvent) => {
    if (stopPropagation) {
      e.preventDefault();
      e.stopPropagation();
    }
    setSaved(entityId, !saved, entityType);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      title={saved ? "Remove from your watchlist" : "Keep it on your watchlist"}
      className={cn(
        "inline-flex min-h-9 shrink-0 items-center rounded border px-3 text-sm font-medium transition-colors",
        saved
          ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-base)]"
          : "border-[var(--rule-strong)] text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]",
        className,
      )}
    >
      {saved ? "Saved" : "Save"}
    </button>
  );
}
