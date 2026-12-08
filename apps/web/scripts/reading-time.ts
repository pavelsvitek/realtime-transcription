// Reading time of each article, worked out at build time and served as the
// virtual module "virtual:article-reading-times" ({ [slug]: minutes }), so
// pages that show it don't load the article text.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const WORDS_PER_MINUTE = 230;
const MODULE_ID = "virtual:article-reading-times";
const RESOLVED_ID = `\0${MODULE_ID}`;

/** Whole minutes, at least 1. Counts tokens that contain a letter or digit. */
export function readingMinutes(markdown: string): number {
  const words = markdown.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

export function articleReadingTimes(dir: URL): Plugin {
  return {
    name: "article-reading-times",
    resolveId: (id) => (id === MODULE_ID ? RESOLVED_ID : undefined),
    load(id) {
      if (id !== RESOLVED_ID) return;
      const times: Record<string, number> = {};
      for (const file of readdirSync(dir).filter((name) => name.endsWith(".md"))) {
        const path = fileURLToPath(new URL(file, dir));
        this.addWatchFile(path);
        times[file.slice(0, -3)] = readingMinutes(readFileSync(path, "utf8"));
      }
      return `export default ${JSON.stringify(times)};`;
    },
  };
}
