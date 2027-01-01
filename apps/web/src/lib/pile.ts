/** Where a reader is in a pile of papers and what they kept. Pure, so it is easy to test. */

/** Moves through the pile; one past the last paper is the end of it. */
export const step = (at: number, by: number, length: number) =>
  Math.min(length, Math.max(0, at + by));

/** Keeps a paper once, or takes it off again. */
export const setKept = <T extends { id: string }>(kept: T[], paper: T, keep: boolean): T[] => {
  const others = kept.filter((k) => k.id !== paper.id);
  return keep ? [...others, paper] : others;
};
