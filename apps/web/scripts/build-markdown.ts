// Writes the Markdown version of each page that has no server route, so the text
// has a single source: articles from their .md files, other pages from their
// prerendered HTML. Runs after `vite build`.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { MARKDOWN_ROUTES, PAGES, SITE_URL, markdownPath } from "../src/lib/site.ts";
import { ARTICLES, articlePath } from "../src/content/articles.ts";
import { articleMarkdown, articlesIndexMarkdown, pageToMarkdown } from "./markdown.ts";

const outDir = new URL("../dist/client", import.meta.url).pathname;
const articlesDir = new URL("../src/content/articles", import.meta.url).pathname;

const fromSource = new Map([
  ["/articles", articlesIndexMarkdown()],
  ...ARTICLES.map(({ slug }): [string, string] => [
    articlePath(slug),
    articleMarkdown(readFileSync(`${articlesDir}/${slug}.md`, "utf8")),
  ]),
]);

for (const { path } of PAGES) {
  const target = markdownPath(path);
  if (MARKDOWN_ROUTES.includes(target)) {
    if (!existsSync(`${outDir}${target}`)) throw new Error(`Prerender did not write ${target}`);
    continue;
  }
  const markdown =
    fromSource.get(path) ??
    pageToMarkdown(readFileSync(`${outDir}${path}.html`, "utf8"), `${SITE_URL}${path}`);
  writeFileSync(`${outDir}${target}`, markdown);
  console.log(`[markdown] ${target}`);
}
