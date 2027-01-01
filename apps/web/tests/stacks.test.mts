import assert from "node:assert/strict";
import { test } from "node:test";

import { coverShapes, mixAreas } from "../src/lib/cover.ts";
import { plainTitle, plural, wholeWords } from "../src/lib/formatters.ts";
import { setKept, step } from "../src/lib/pile.ts";
import { areaWeekHref, shareWord, weekStacks, weeklyCounts } from "../src/lib/stacks.ts";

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

test("a paper always gets the same cover, and its own", () => {
  const areas = [
    "llms",
    "reasoning-models",
    "computer-vision",
    "robotics",
    "ai-agents",
    "new-area",
  ];
  for (const area of [...areas, "reinforcement-learning", undefined]) {
    const cover = JSON.stringify(coverShapes("2612.01234", area));
    assert.equal(cover, JSON.stringify(coverShapes("2612.01234", area)));
    assert.notEqual(cover, JSON.stringify(coverShapes("2612.01235", area)));
    assert.doesNotMatch(cover, /NaN|null/);
  }
});

test("covers are mixed by area without losing a paper", () => {
  const paper = (id: string, slug: string) => ({ id, primary_category: { slug } });
  const mixed = mixAreas([paper("a", "x"), paper("b", "x"), paper("c", "x"), paper("d", "y")]);
  assert.deepEqual(
    mixed.map((p) => p.id),
    ["a", "d", "b", "c"],
  );
});

test("flipping stops at both ends, and a paper is kept once", () => {
  assert.deepEqual([step(0, -1, 3), step(0, 1, 3), step(3, 1, 3)], [0, 1, 3]);
  const a = { id: "a", title: "A" };
  const twice = setKept(setKept([], a, true), a, true);
  assert.deepEqual(twice, [a]);
  assert.deepEqual(setKept(twice, a, false), []);
});
