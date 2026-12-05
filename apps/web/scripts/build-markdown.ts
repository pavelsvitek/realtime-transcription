// Writes the Markdown version of each page that has no server route, from its
// prerendered HTML, so the text has a single source. Runs after `vite build`.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { MARKDOWN_ROUTES, PAGES, SITE_URL, markdownPath } from "../src/lib/site.ts";
import { pageToMarkdown } from "./markdown.ts";

const outDir = new URL("../dist/client", import.meta.url).pathname;

for (const { path } of PAGES) {
  const target = markdownPath(path);
  if (MARKDOWN_ROUTES.includes(target)) {
    if (!existsSync(`${outDir}${target}`)) throw new Error(`Prerender did not write ${target}`);
    continue;
  }
  const html = readFileSync(`${outDir}${path}.html`, "utf8");
  writeFileSync(`${outDir}${target}`, pageToMarkdown(html, `${SITE_URL}${path}`));
  console.log(`[markdown] ${target}`);
}
