/** What has been decided about each paper in the pile, in order. Pure, so undo is easy to test. */

export interface Decision {
  id: string;
  title: string;
  kept: boolean;
}

export const decide = (made: Decision[], decision: Decision): Decision[] => [...made, decision];

export const undo = (made: Decision[]): { made: Decision[]; undone: Decision | undefined } => ({
  made: made.slice(0, -1),
  undone: made.at(-1),
});

export const keptOnes = (made: Decision[]): Decision[] => made.filter((d) => d.kept);
