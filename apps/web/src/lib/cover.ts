/** Draws a cover from a paper's own number: same paper, same cover, every time. */

import { paperOrder, paperPalette } from "./paperColors.ts";

export const COVER_WIDTH = 600;
export const ART_HEIGHT = 520;

export type Shape =
  | { kind: "dot"; x: number; y: number; r: number; fill: string }
  | { kind: "area"; d: string; fill: string }
  | { kind: "line"; d: string; stroke: string; width: number };

type Random = () => number;
interface Ink {
  ground: string;
  pattern: string;
  accent: string;
}

/** Small seeded generator (mulberry32) fed with the digits of the arXiv number. */
function seeded(arxivId: string): Random {
  let state = Number(arxivId.replace(/\D/g, "").slice(0, 12)) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n: number) => Math.round(n * 10) / 10;

function waves(random: Random, { pattern, accent }: Ink): Shape[] {
  return Array.from({ length: 22 }, (_, i) => {
    const width = round(5 + random() * 12);
    const height = (30 + random() * 70) / 2;
    const pace = (0.6 + random() * 1.2) / 110;
    const start = random() * 6;
    const points = Array.from({ length: 33 }, (_, step) => {
      const x = step * 20 - 20;
      return `${x} ${round(i * 25 + Math.sin(x * pace + start) * height)}`;
    });
    return {
      kind: "line",
      d: `M${points.join("L")}`,
      stroke: i % 7 === 3 ? accent : pattern,
      width,
    };
  });
}

function rings(random: Random, { ground, pattern, accent }: Ink): Shape[] {
  const x = 150 + random() * 300;
  const y = 130 + random() * 260;
  const drift = random() * 5 - 1;
  return Array.from({ length: 16 }, (_, i) => {
    const size = 16 - i;
    const fill = size === 3 ? accent : size % 2 ? pattern : ground;
    return { kind: "dot", x: round(x + i * drift), y: round(y), r: size * 36, fill };
  });
}

function quarters(random: Random, { pattern, accent }: Ink): Shape[] {
  const across = 5 + Math.floor(random() * 3);
  const size = COVER_WIDTH / across;
  const r = round(size * 0.96);
  return Array.from({ length: across * across }, (_, i) => {
    const fill = random() > 0.8 ? accent : pattern;
    const left = (i % across) * size;
    const top = Math.floor(i / across) * size;
    // the corner the quarter circle grows from, and the way it opens
    const right = random() > 0.5;
    const bottom = random() > 0.5;
    const x = round(right ? left + size : left);
    const y = round(bottom ? top + size : top);
    const sideways = right ? -r : r;
    const upright = bottom ? -r : r;
    const sweep = right === bottom ? 1 : 0;
    return {
      kind: "area",
      d: `M${x} ${y}h${sideways}A${r} ${r} 0 0 ${sweep} ${x} ${round(y + upright)}z`,
      fill,
    };
  });
}

function arm(random: Random, { ground, pattern, accent }: Ink): Shape[] {
  let x = 60 + random() * 60;
  let path = `M${round(x)} 480`;
  const joints = Array.from({ length: 4 }, () => {
    x += 70 + random() * 65;
    const y = 70 + random() * 380;
    path += `L${round(x)} ${round(y)}`;
    return { x: round(x), y: round(y) };
  });
  return [
    { kind: "line", d: path, stroke: pattern, width: 62 },
    ...joints.map((joint, i): Shape => ({
      kind: "dot",
      ...joint,
      r: 20,
      fill: i === 3 ? accent : ground,
    })),
  ];
}

function dots(random: Random, { pattern, accent }: Ink): Shape[] {
  return Array.from({ length: 72 }, (_, i) => {
    const r = round((6 + random() * random() * 40) * 0.75);
    const fill = random() > 0.88 ? accent : pattern;
    return { kind: "dot", x: 36 + (i % 9) * 66, y: 40 + Math.floor(i / 9) * 63, r, fill };
  });
}

function pillars(random: Random, { pattern, accent }: Ink): Shape[] {
  return Array.from({ length: 9 }, (_, i) => {
    const width = round(32 + random() * 54);
    const height = round(60 + random() * 380);
    const r = width / 2;
    const x = i * 68 - 10;
    return {
      kind: "area",
      d: `M${x} ${ART_HEIGHT}V${ART_HEIGHT - height}a${r} ${r} 0 0 1 ${width} 0V${ART_HEIGHT}z`,
      fill: i % 4 === 1 ? accent : pattern,
    };
  });
}

const KINDS = [waves, rings, quarters, arm, dots, pillars];

export function coverShapes(arxivId: string, area: string | undefined): Shape[] {
  return KINDS[paperOrder(area) % KINDS.length](seeded(arxivId), paperPalette(area));
}

/** Takes one paper from each area in turn, so neighbouring covers rarely match. */
export function mixAreas<T extends { primary_category?: { slug: string } }>(papers: T[]): T[] {
  const queues = new Map<string, T[]>();
  for (const paper of papers) {
    const slug = paper.primary_category?.slug ?? "";
    queues.set(slug, [...(queues.get(slug) ?? []), paper]);
  }
  const mixed: T[] = [];
  for (let turn = 0; mixed.length < papers.length; turn++) {
    for (const queue of queues.values()) if (queue[turn]) mixed.push(queue[turn]);
  }
  return mixed;
}
