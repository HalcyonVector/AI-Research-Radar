"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { TopNav } from "./TopNav";
import { Footer } from "./Footer";
import { CommandPalette } from "@/components/search/CommandPalette";
import { CompareBar } from "@/components/papers/CompareBar";
import { ServerWakeNotice } from "./ServerWakeNotice";

/** Pages that lay out their own full-width bands. */
const FULL_WIDTH = new Set(["/", "/papers"]);

export function AppShell({ children }: { children: ReactNode }) {
  const fullWidth = FULL_WIDTH.has(usePathname());
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#content"
        className="sr-only z-50 rounded bg-[var(--sheet)] px-4 py-3 text-[var(--sheet-ink)] focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <TopNav />
      <main
        id="content"
        tabIndex={-1}
        className={
          fullWidth ? "flex-1 outline-none" : "flex-1 px-[var(--gutter)] py-10 outline-none"
        }
      >
        {fullWidth ? children : <div className="mx-auto max-w-[var(--page)]">{children}</div>}
      </main>
      <Footer />
      <CommandPalette />
      <CompareBar />
      <ServerWakeNotice />
    </div>
  );
}
