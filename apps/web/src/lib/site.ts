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
export const PAGES = [
  { path: "/", changefreq: "weekly", priority: 1.0 },
  { path: "/mcp", changefreq: "monthly", priority: 0.8 },
  { path: "/support", changefreq: "monthly", priority: 0.6 },
  { path: "/privacy", changefreq: "yearly", priority: 0.3 },
  { path: "/terms", changefreq: "yearly", priority: 0.3 },
] as const;

/** URL of a page's Markdown version. */
export function markdownPath(path: string): string {
  return path === "/" ? "/index.md" : `${path}.md`;
}

/** Markdown written by a server route. Other pages are converted from HTML after the build. */
export const MARKDOWN_ROUTES = ["/index.md"];
