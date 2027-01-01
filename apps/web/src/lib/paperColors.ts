/** Every research area has its own cover colours, and related covers share a kind of pattern. */
export interface Palette {
  ground: string;
  pattern: string;
  accent: string;
  /** colour of the title, readable on the ground */
  title: string;
}

const LIGHT = "#ffffff";
const DARK = "#2a1206";

const palette = (ground: string, pattern: string, accent: string, title = LIGHT): Palette => ({
  ground,
  pattern,
  accent,
  title,
});

const PALETTES = new Map<string, Palette>([
  ["llms", palette("#1f3fbf", "#9cc4ff", "#ffe9c7")],
  ["reasoning-models", palette("#3a1d6e", "#c49bff", "#ffcf5c")],
  ["computer-vision", palette("#d4336b", "#ffc1d3", "#2b0f2e")],
  ["robotics", palette("#ee6a1f", "#ffd9a0", "#3a1408", DARK)],
  ["reinforcement-learning", palette("#0f5f4e", "#a9e6bf", "#ffd24d")],
  ["ai-agents", palette("#f0b21c", "#fff0b8", "#7a2a12", DARK)],
  ["rag-systems", palette("#0b7188", "#bdeff0", "#ff7d5a")],
  ["multi-agent-systems", palette("#b5271f", "#ffb08a", "#2a0c12")],
  ["multimodal-ai", palette("#7030a0", "#ffb4ea", "#ffdf6b")],
  ["speech-ai", palette("#e77fa3", "#ffffff", "#6a1338", "#3a0a1e")],
  ["synthetic-data", palette("#14524f", "#8fe0cf", "#ffb25e")],
  ["ai-infrastructure", palette("#26334d", "#9fb4da", "#ff8f5c")],
  ["evaluation-frameworks", palette("#527119", "#e3f0b0", "#2a3a08")],
  ["coding-agents", palette("#1a1a1a", "#f2e9d8", "#ff5a36")],
  ["mcp-ecosystem", palette("#8a4b1c", "#ffd6a3", "#fff3dc")],
]);
const ORDER = [...PALETTES.keys()];
const PLAIN = palette("#39424e", "#d5dbe2", "#ffb347");

export const paperPalette = (slug: string | undefined) => PALETTES.get(slug ?? "") ?? PLAIN;

/** Position in the list above; unknown areas go last. */
export const paperOrder = (slug: string | undefined) => {
  const at = ORDER.indexOf(slug ?? "");
  return at < 0 ? ORDER.length : at;
};

/** An area's colour for small marks. `--lift` brightens the deep ones on the dark theme. */
export const paperColor = (slug: string | undefined) =>
  `color-mix(in oklab, ${paperPalette(slug).ground}, white var(--lift, 0%))`;
