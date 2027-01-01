"use client";

import Link from "@/components/ui/Link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, Moon, Search, Sun, X } from "lucide-react";
import { useCommandPalette } from "@/components/providers/CommandPaletteProvider";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useWatchUnread } from "@/hooks/useWatches";
import { cn } from "@/lib/utils";

/** New papers across the visitor's watches, shown beside "Watchlist". */
function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded bg-[var(--tab)] px-1 text-[13px] leading-5 text-[var(--sheet-ink)]"
      aria-label={`${count} new papers in your watches`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

const NAV = [
  { href: "/", label: "This week" },
  { href: "/papers", label: "Papers" },
  { href: "/trends", label: "Trends" },
  { href: "/models", label: "Models" },
  { href: "/graph", label: "Graph" },
  { href: "/intelligence", label: "Intelligence" },
  { href: "/briefings", label: "Briefings" },
  { href: "/compare", label: "Compare" },
  { href: "/watchlist", label: "Watchlist" },
  // Developers lives in the footer (AppShell); it's not a browsing destination.
];

export function TopNav() {
  const pathname = usePathname();
  const { setOpen } = useCommandPalette();
  const { theme, toggle } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const unread = useWatchUnread().data?.total ?? 0;
  const badgeFor = (href: string) =>
    href === "/watchlist" ? <UnreadBadge count={unread} /> : null;
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  // Close the mobile menu after navigating.
  useEffect(() => setMenuOpen(false), [pathname]);

  const iconButton =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded transition-colors hover:bg-[var(--blue-deep)]";

  return (
    <header className="sticky top-0 z-30 bg-[var(--blue)] text-[var(--on-blue)]">
      <div className="mx-auto max-w-[calc(var(--page)+2*var(--gutter))] px-[var(--gutter)]">
        <div className="flex h-16 items-center gap-x-2 sm:gap-x-6">
          <Link href="/" className="shrink-0 font-serif text-[19px] sm:text-[21px] font-bold">
            AI Research Radar
          </Link>

          <nav aria-label="Main" className="hidden flex-1 items-center gap-x-5 text-[15px] xl:flex">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={cn(
                  "flex h-16 items-center border-b-4 border-transparent pt-1 transition-colors",
                  isActive(item.href)
                    ? "border-[var(--tab)] font-semibold"
                    : "text-[var(--on-blue-soft)] hover:text-[var(--on-blue)]",
                )}
              >
                {item.label}
                {badgeFor(item.href)}
              </Link>
            ))}
          </nav>

          <div className="-mr-3 ml-auto flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className={iconButton}
              aria-label="Search everything"
              title="Search (Ctrl K)"
            >
              <Search size={20} />
            </button>
            <button
              type="button"
              onClick={toggle}
              className={iconButton}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
            >
              {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className={cn(iconButton, "xl:hidden")}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav aria-label="Main" className="grid grid-cols-2 gap-x-6 pb-4 sm:grid-cols-3 xl:hidden">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={cn(
                  "flex min-h-12 items-center border-t border-[var(--on-blue-soft)]",
                  isActive(item.href) &&
                    "font-semibold underline decoration-[var(--tab)] decoration-4 underline-offset-4",
                )}
              >
                {item.label}
                {badgeFor(item.href)}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </header>
  );
}
