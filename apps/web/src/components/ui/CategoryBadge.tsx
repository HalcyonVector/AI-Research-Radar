"use client";

import Link from "@/components/ui/Link";
import { getCategory } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface CategoryBadgeProps {
  slug: string;
  name?: string;
  color?: string;
  withIcon?: boolean;
  href?: string;
  className?: string;
}

export function CategoryBadge({ slug, name, href, className }: CategoryBadgeProps) {
  const cat = getCategory(slug);
  const label = name || cat.name;

  const content = (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)]",
        className,
      )}
    >
      <span className="h-2 w-2 shrink-0" style={{ backgroundColor: cat.color }} />
      <span className="min-w-0 truncate">{label}</span>
    </span>
  );

  if (href) {
    return (
      <Link href={href} className="inline-flex transition-colors hover:text-[var(--text-primary)]">
        {content}
      </Link>
    );
  }
  return content;
}
