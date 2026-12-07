import type { MetadataRoute } from "next";

// Crawlers may index the content pages, but not the JSON proxy routes or the
// interactive views (graph, compare, watchlist) that fan out into many API
// calls per visit. Bots that ignore this are handled by the Vercel firewall.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/graph", "/compare", "/watchlist"],
      crawlDelay: 10,
    },
  };
}
