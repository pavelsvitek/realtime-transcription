import { ARTICLES, articlePath } from "../content/articles.ts";

export const SITE_URL = "https://getamie.app";
export const SUPPORT_EMAIL = "support@getamie.app";
export const SITE_NAME = "Amie";
export const GITHUB_URL = "https://github.com/pavelsvitek/realtime-transcription";
export const OG_IMAGE = {
  url: `${SITE_URL}/og.png`,
  width: 1200,
  height: 630,
  alt: "Amie — your meetings, transcribed on your Mac. Names every speaker. Works with Google Meet, Zoom and Microsoft Teams.",
};

/** Every public page. Drives prerendering, /sitemap.xml and Markdown negotiation. */
export const PAGES: readonly {
  path: string;
  changefreq: "weekly" | "monthly" | "yearly";
  priority: number;
  lastmod?: string;
}[] = [
  { path: "/", changefreq: "weekly", priority: 1.0 },
  { path: "/mcp", changefreq: "monthly", priority: 0.8 },
  { path: "/articles", changefreq: "weekly", priority: 0.7, lastmod: ARTICLES[0]?.date },
  ...ARTICLES.map(({ slug, date }) => ({
    path: articlePath(slug),
    changefreq: "monthly" as const,
    priority: 0.7,
    lastmod: date,
  })),
  { path: "/support", changefreq: "monthly", priority: 0.6 },
  { path: "/privacy", changefreq: "yearly", priority: 0.3 },
  { path: "/terms", changefreq: "yearly", priority: 0.3 },
];

/** URL of a page's Markdown version. */
export function markdownPath(path: string): string {
  return path === "/" ? "/index.md" : `${path}.md`;
}

/** Markdown written by a server route. Other pages are converted from HTML after the build. */
export const MARKDOWN_ROUTES = ["/index.md"];
