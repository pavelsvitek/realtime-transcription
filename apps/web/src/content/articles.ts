// The list of published articles. Each one's text is in ./articles/<slug>.md and
// starts with "# <title>". Imported by vite.config.ts and the build scripts, so
// keep it free of imports.

export type Article = {
  slug: string;
  title: string;
  description: string;
  /** Publication date, YYYY-MM-DD. */
  date: string;
  author: string;
  tags: string[];
};

const articles: Article[] = [
  {
    slug: "amie-vs-jamie",
    title: "Amie vs. Jamie (2026): On-Device Mac Transcription vs. EU Cloud Meeting Intelligence",
    description:
      "Two bot-free AI meeting note apps compared: privacy, speaker names, summaries, MCP, platforms and pricing.",
    date: "2026-12-08",
    author: "Pavel Svitek",
    tags: ["comparison", "privacy", "mcp"],
  },
];

export const ARTICLES_DESCRIPTION =
  "Comparisons and guides on meeting transcription, privacy and AI agents.";

/** Newest first. */
export const ARTICLES = [...articles].sort((a, b) => b.date.localeCompare(a.date));

export const articlePath = (slug: string) => `/articles/${slug}`;

export const getArticle = (slug: string) => ARTICLES.find((article) => article.slug === slug);

/** "December 8, 2026", the same in every time zone. */
export const formatArticleDate = (date: string) =>
  new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
