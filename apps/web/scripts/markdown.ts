import { NodeHtmlMarkdown } from "node-html-markdown";
import { ARTICLES, ARTICLES_DESCRIPTION, articlePath } from "../src/content/articles.ts";
import { SITE_URL, markdownPath } from "../src/lib/site.ts";

/**
 * Markdown for a prerendered page: the elements marked `data-markdown`
 * (title block and article), with root-relative links made absolute.
 */
export function pageToMarkdown(html: string, pageUrl: string): string {
  const blocks = [...html.matchAll(/<(header|article)\b[^>]*\bdata-markdown\b[^>]*>[\s\S]*?<\/\1>/g)];
  if (blocks.length === 0) throw new Error(`No data-markdown content in ${pageUrl}`);

  const content = blocks
    .map(([block]) => block)
    .join("\n")
    // Section numbers are decoration: "<span class=legal-num>1.</span>Title".
    .replace(/<span class="legal-num">[\s\S]*?<\/span>/g, "")
    .replace(/href="([#/][^"]*)"/g, (_, href: string) => `href="${new URL(href, pageUrl).href}"`);

  const markdown = NodeHtmlMarkdown.translate(content, { bulletMarker: "-" }).trim();
  // Drop the small eyebrow label ("Legal", "Help") above the title.
  const title = markdown.search(/^# /m);
  if (title < 0) throw new Error(`No title in ${pageUrl}`);
  return `${markdown.slice(title)}\n`;
}

/** Markdown version of /articles, from the article list. */
export function articlesIndexMarkdown(): string {
  const list = ARTICLES.map(
    ({ slug, title, date, description }) =>
      `- [${title}](${SITE_URL}${markdownPath(articlePath(slug))}) (${date}): ${description}`,
  ).join("\n");
  return `# Articles\n\n${ARTICLES_DESCRIPTION}\n\n${list}\n`;
}

/** An article's own source, with root-relative links and images made absolute. */
export function articleMarkdown(source: string): string {
  return source.replace(/\]\(\/(?!\/)/g, `](${SITE_URL}/`);
}
