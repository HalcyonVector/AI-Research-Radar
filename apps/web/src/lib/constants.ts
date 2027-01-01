import {
  Brain,
  Bot,
  Lightbulb,
  Eye,
  Layers,
  Cpu,
  Gamepad2,
  Server,
  Database,
  Mic,
  Code2,
  Plug,
  Sparkles,
  ClipboardCheck,
  Network,
  type LucideIcon,
} from "lucide-react";

export interface CategoryDef {
  slug: string;
  name: string;
  color: string;
  icon: LucideIcon;
}

// Slugs/names/colors must match the real backend-seeded ResearchCategory rows
// (see infra/scripts/seed_categories.py) — this list previously used made-up
// slugs like "reasoning"/"agents"/"coding" that matched nothing, silently
// breaking category-seeded features (Graph page, search filters) for 12 of 14
// categories even though the categories themselves had plenty of real data.
export const CATEGORIES: CategoryDef[] = [
  { slug: "llms", name: "LLMs", color: "#4a82c3", icon: Brain },
  { slug: "reasoning-models", name: "Reasoning Models", color: "#5f68c4", icon: Lightbulb },
  { slug: "ai-agents", name: "AI Agents", color: "#f3a04e", icon: Bot },
  { slug: "coding-agents", name: "Coding Agents", color: "#efd57a", icon: Code2 },
  { slug: "robotics", name: "Robotics", color: "#ec7a45", icon: Cpu },
  { slug: "computer-vision", name: "Computer Vision", color: "#b865ae", icon: Eye },
  { slug: "speech-ai", name: "Speech AI", color: "#de7f9b", icon: Mic },
  { slug: "ai-infrastructure", name: "AI Infrastructure", color: "#62a77d", icon: Server },
  { slug: "rag-systems", name: "RAG Systems", color: "#3c8fa6", icon: Database },
  { slug: "multi-agent-systems", name: "Multi-Agent Systems", color: "#f5bd5c", icon: Network },
  { slug: "multimodal-ai", name: "Multimodal AI", color: "#8a63bf", icon: Layers },
  {
    slug: "reinforcement-learning",
    name: "Reinforcement Learning",
    color: "#d84b32",
    icon: Gamepad2,
  },
  { slug: "synthetic-data", name: "Synthetic Data", color: "#3a9488", icon: Sparkles },
  { slug: "mcp-ecosystem", name: "MCP Ecosystem", color: "#cfd076", icon: Plug },
  {
    slug: "evaluation-frameworks",
    name: "Evaluation Frameworks",
    color: "#9dbf73",
    icon: ClipboardCheck,
  },
];

export const CATEGORY_MAP: Record<string, CategoryDef> = Object.fromEntries(
  CATEGORIES.map((c) => [c.slug, c]),
);

export function getCategory(slug: string | undefined | null): CategoryDef {
  if (slug && CATEGORY_MAP[slug]) return CATEGORY_MAP[slug];
  return { slug: slug || "unknown", name: slug || "Unknown", color: "#6b7280", icon: Layers };
}

// Mono ramp: contrast with the page encodes the score. The shades are set per
// theme in globals.css, since white is the strongest on black but unreadable on white.
export function scoreColor(score: number): string {
  if (score >= 80) return "var(--score-top)";
  if (score >= 60) return "var(--score-high)";
  if (score >= 40) return "var(--score-mid)";
  return "var(--score-low)";
}

export const SORT_OPTIONS = [
  { value: "composite", label: "Overall score" },
  { value: "impact", label: "Impact" },
  { value: "momentum", label: "Momentum" },
  { value: "innovation", label: "Novelty" },
  { value: "recent", label: "Newest" },
  { value: "citations", label: "Citations" },
];

export const MODEL_SORT_OPTIONS = [
  { value: "growth_score", label: "Growth" },
  { value: "popularity_score", label: "Popularity" },
  { value: "downloads_7d", label: "Downloads (7d)" },
  { value: "downloads_total", label: "Total Downloads" },
  { value: "likes", label: "Likes" },
];

export const MODEL_TYPES = [
  "text-generation",
  "text-to-image",
  "automatic-speech-recognition",
  "image-classification",
  "feature-extraction",
  "reinforcement-learning",
];
