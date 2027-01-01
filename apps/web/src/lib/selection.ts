/** What the papers page is showing, kept in its address so Back, refresh and sharing work. */

export interface Selection {
  query: string;
  categories: string[];
  dateFrom: string | null;
  dateTo: string | null;
  sort: string;
  hasSummary: boolean;
  mode: "list" | "pile";
}

export const EVERYTHING: Selection = {
  query: "",
  categories: [],
  dateFrom: null,
  dateTo: null,
  sort: "composite",
  hasSummary: false,
  mode: "list",
};

const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

interface Known {
  areas: string[];
  sorts: string[];
  /** epoch milliseconds, for links that say "the last 7 days" */
  now: number;
}

const date = (value: string | null) => (value && DATE.test(value) ? value : null);

/** Anything in the address that isn't known is ignored rather than sent to the API. */
export function readSelection(params: URLSearchParams, known: Known): Selection {
  const days = Number(params.get("days"));
  const recent = Number.isInteger(days) && days > 0 && days <= 365;
  const sort = params.get("sort") ?? "";
  return {
    query: params.get("q") ?? "",
    categories: (params.get("area") ?? "").split(",").filter((a) => known.areas.includes(a)),
    dateFrom: recent
      ? new Date(known.now - days * DAY_MS).toISOString().slice(0, 10)
      : date(params.get("from")),
    dateTo: date(params.get("to")),
    sort: known.sorts.includes(sort) ? sort : EVERYTHING.sort,
    hasSummary: params.get("summary") === "1",
    mode: params.get("mode") === "pile" ? "pile" : "list",
  };
}

/** Only what differs from the plain page, so the address stays short. */
export function writeSelection(s: Selection): string {
  const params = new URLSearchParams();
  if (s.query) params.set("q", s.query);
  if (s.categories.length) params.set("area", s.categories.join(","));
  if (s.dateFrom) params.set("from", s.dateFrom);
  if (s.dateTo) params.set("to", s.dateTo);
  if (s.sort !== EVERYTHING.sort) params.set("sort", s.sort);
  if (s.hasSummary) params.set("summary", "1");
  if (s.mode !== EVERYTHING.mode) params.set("mode", s.mode);
  return params.toString();
}
