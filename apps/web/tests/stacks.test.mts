import assert from "node:assert/strict";
import { test } from "node:test";

import { plainTitle, plural, wholeWords } from "../src/lib/formatters.ts";
import { decide, keptOnes, undo, type Decision } from "../src/lib/pile.ts";
import {
  areaWeekHref,
  shareWord,
  sheetOffsets,
  weekStacks,
  weeklyCounts,
} from "../src/lib/stacks.ts";

const trend = (slug: string, papers_7d: number, growth: number | null = 0) =>
  ({ category: { slug, name: slug, color: "" }, papers_7d, scores: { growth } }) as never;

test("stacks run tallest first and leave out areas with nothing new", () => {
  const stacks = weekStacks([trend("a", 3), trend("b", 0), trend("c", 368)]);
  assert.deepEqual(
    stacks.map((s) => [s.slug, s.count]),
    [
      ["c", 368],
      ["a", 3],
    ],
  );
});

test("a stack has one sheet per paper and looks the same every time", () => {
  const sheets = sheetOffsets(368, "robotics");
  assert.equal(sheets.length, 368);
  assert.deepEqual(sheets, sheetOffsets(368, "robotics"));
  assert.notDeepEqual(sheets, sheetOffsets(368, "llms"));
  assert.ok(sheets.every((o) => Math.abs(o) < 7));
});

test("a handful of papers is never called growth", () => {
  assert.equal(shareWord({ count: 3, growth: 46.9 }), "Too few papers to call");
  assert.equal(shareWord({ count: 323, growth: 3.1 }), "Taking a bigger share");
  assert.equal(shareWord({ count: 336, growth: -14 }), "Taking a smaller share");
  assert.equal(shareWord({ count: 300, growth: null }), "Not enough history yet");
});

test("weekly counts are grouped by area with the weeks in order", () => {
  const cell = (category_slug: string, date: string, count: number) => ({
    category_slug,
    date,
    count,
  });
  const areas = weeklyCounts([
    cell("a", "2026-12-25", 2),
    cell("b", "2026-12-25", 9),
    cell("a", "2026-12-18", 5),
  ]);
  assert.deepEqual(
    areas.map((a) => a.slug),
    ["b", "a"],
  );
  assert.deepEqual(
    areas[1].weeks.map((w) => w.count),
    [5, 2],
  );
});

test("undo takes back only the last decision", () => {
  const a: Decision = { id: "a", title: "A", kept: true };
  const b: Decision = { id: "b", title: "B", kept: false };
  const made = decide(decide([], a), b);
  assert.deepEqual(keptOnes(made), [a]);
  assert.deepEqual(undo(made), { made: [a], undone: b });
  assert.deepEqual(undo([]), { made: [], undone: undefined });
});

test("titles and snippets read as plain text", () => {
  assert.equal(plainTitle("$π^2$: A Simple Framework"), "π²: A Simple Framework");
  assert.equal(plainTitle("Costs $5 and up"), "Costs $5 and up");
  assert.equal(wholeWords("persistent map consist"), "persistent map…");
  assert.equal(wholeWords("It ends here."), "It ends here.");
  assert.equal(plural(1, "citation"), "1 citation");
  assert.equal(plural(1934, "paper"), "1,934 papers");
});

test("a stack opens its own area and week", () => {
  assert.equal(areaWeekHref("rag-systems"), "/papers?area=rag-systems&days=7");
});
