import assert from "node:assert/strict";
import { test } from "node:test";

import { EVERYTHING, readSelection, writeSelection } from "../src/lib/selection.ts";

const known = {
  areas: ["robotics", "llms"],
  sorts: ["composite", "recent"],
  now: Date.parse("2027-01-02T10:00:00Z"),
};
const read = (search: string) => readSelection(new URLSearchParams(search), known);

test("the plain page has a plain address", () => {
  assert.equal(writeSelection(EVERYTHING), "");
  assert.deepEqual(read(""), EVERYTHING);
});

test("a selection survives the trip through the address", () => {
  const selection = {
    query: "tool use & agents",
    categories: ["robotics", "llms"],
    dateFrom: "2026-12-01",
    dateTo: "2026-12-31",
    sort: "recent",
    hasSummary: true,
    mode: "pile" as const,
  };
  assert.deepEqual(read(writeSelection(selection)), selection);
});

test("a stack's link means the last seven days", () => {
  assert.equal(read("area=robotics&days=7").dateFrom, "2026-12-26");
});

test("unknown values are ignored", () => {
  const odd = read("area=robotics,nonsense&sort=bogus&from=yesterday&days=-3&mode=x");
  assert.deepEqual(odd, { ...EVERYTHING, categories: ["robotics"] });
});
