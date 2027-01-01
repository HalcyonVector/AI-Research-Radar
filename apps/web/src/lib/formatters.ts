export function formatCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "0";
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1).replace(/\.0$/, "") + "B";
  if (abs >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (abs >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "K";
  return String(Math.round(n));
}

export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "0";
  return n.toLocaleString("en-US");
}

export function formatScore(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "n/a";
  return Math.round(n).toString();
}

export function formatPercent(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "0%";
  return `${(n * 100).toFixed(digits)}%`;
}

export function formatDelta(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "0";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(1).replace(/\.0$/, "")}`;
}

export function formatDate(input: string | Date | null | undefined): string {
  if (!input) return "n/a";
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "n/a";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatDateShort(input: string | Date | null | undefined): string {
  if (!input) return "n/a";
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "n/a";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function relativeTime(input: string | Date | null | undefined): string {
  if (!input) return "n/a";
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "n/a";
  const diff = Date.now() - d.getTime();
  const sec = Math.round(diff / 1000);
  const min = Math.round(sec / 60);
  const hr = Math.round(min / 60);
  const day = Math.round(hr / 24);
  if (sec < 60) return "just now";
  if (min < 60) return `${min}m ago`;
  if (hr < 24) return `${hr}h ago`;
  if (day < 30) return `${day}d ago`;
  const mo = Math.round(day / 30);
  if (mo < 12) return `${mo}mo ago`;
  return `${Math.round(mo / 12)}y ago`;
}

export function truncate(str: string | null | undefined, max = 160): string {
  if (!str) return "";
  if (str.length <= max) return str;
  return str.slice(0, max).trimEnd() + "…";
}

export function authorList(authors: { name: string }[] | undefined, max = 3): string {
  if (!authors || authors.length === 0) return "Unknown authors";
  const names = authors.map((a) => a.name);
  if (names.length <= max) return names.join(", ");
  return `${names.slice(0, max).join(", ")} +${names.length - max}`;
}

// "reasoning-models" -> "Reasoning Models". Used wherever a raw category slug
// needs to be shown without a lookup match (e.g. the static CATEGORIES list
// lagging the real backend-seeded categories).
export function prettifySlug(slug: string): string {
  return slug.replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

const SUPERSCRIPT: Record<string, string> = Object.fromEntries(
  [..."0123456789+-n"].map((c, i) => [c, [..."⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ"][i]]),
);

/** arXiv titles carry a little LaTeX ("$π^2$"). Show simple cases as text. */
export function plainTitle(title: string): string {
  return title
    .replace(/\$([^$]+)\$/g, "$1")
    .replace(/\^\{?([0-9+\-n]+)\}?/g, (whole, power: string) =>
      [...power].map((c) => SUPERSCRIPT[c] ?? c).join(""),
    )
    .replace(/\\(?:text|mathrm|mathbf|mathcal)\{([^}]*)\}/g, "$1");
}

/** Snippets are cut at a fixed length, often mid-word. End on a whole word instead. */
export function wholeWords(snippet: string): string {
  const text = snippet.trim();
  if (!text || /[.!?]$/.test(text)) return text;
  return `${text.slice(0, text.lastIndexOf(" ") + 1).trimEnd()}…`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}
