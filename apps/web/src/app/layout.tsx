import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ThemeProvider, THEME_INIT_SCRIPT } from "@/components/providers/ThemeProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { ToastProvider } from "@/components/providers/ToastProvider";
import { CommandPaletteProvider } from "@/components/providers/CommandPaletteProvider";
import { AppShell } from "@/components/layout/AppShell";

// Bundled (OFL, latin subset, variable weight) rather than next/font/google,
// so builds don't fail when the Google Fonts download hiccups.
const grotesk = localFont({
  src: "./fonts/HankenGrotesk-Variable.woff2",
  weight: "100 900",
  variable: "--font-grotesk",
  display: "swap",
});

const jetbrains = localFont({
  src: "./fonts/JetBrainsMono-Variable.woff2",
  weight: "100 800",
  variable: "--font-jetbrains",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ece6dd" },
    { media: "(prefers-color-scheme: dark)", color: "#191613" },
  ],
};

export const metadata: Metadata = {
  title: "AI Research Radar",
  description:
    "Which parts of AI research are growing, and which new papers are starting to matter, from the week's arXiv papers.",
  alternates: {
    types: {
      "application/rss+xml": [{ url: "/rss.xml", title: "AI Research Radar: Weekly Briefings" }],
    },
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={`${grotesk.variable} ${jetbrains.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <ThemeProvider>
          <QueryProvider>
            <ToastProvider>
              <CommandPaletteProvider>
                <AppShell>{children}</AppShell>
              </CommandPaletteProvider>
            </ToastProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
