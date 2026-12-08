import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { articleMarkdown, articlesIndexMarkdown } from "../scripts/markdown.ts";
import { readingMinutes } from "../scripts/reading-time.ts";
import { ARTICLES, articlePath } from "@/content/articles";
import { PAGES, SITE_URL } from "@/lib/site";

const dir = new URL("../src/content/articles/", import.meta.url);
const source = (slug: string) => readFileSync(new URL(`${slug}.md`, dir), "utf8");

describe("article list", () => {
  it("matches the Markdown files", () => {
    const files = readdirSync(dir).map((file) => file.replace(/\.md$/, ""));
    expect(ARTICLES.map((article) => article.slug).sort()).toEqual(files.sort());
  });

  it("has valid dates", () => {
    for (const { date } of ARTICLES) {
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(date))).toBe(false);
    }
  });

  it("is part of the site's pages", () => {
    const paths = PAGES.map((page) => page.path);
    for (const { slug } of ARTICLES) expect(paths).toContain(articlePath(slug));
  });
});

describe.each(ARTICLES)("article $slug", ({ slug, title }) => {
  it("starts with its title", () => {
    expect(source(slug).split("\n")[0]).toBe(`# ${title}`);
  });

  it("has every image it shows", () => {
    for (const [, path] of source(slug).matchAll(/!\[[^\]]*\]\((\/[^)\s]+)\)/g)) {
      expect(existsSync(new URL(`../public${path}`, import.meta.url)), path).toBe(true);
    }
  });

  it("is listed in the Markdown index", () => {
    expect(articlesIndexMarkdown()).toContain(`](${SITE_URL}${articlePath(slug)}.md)`);
  });
});

describe("article Markdown", () => {
  it("makes root-relative links absolute", () => {
    expect(articleMarkdown("![a](/images/a.svg) [b](https://x.test) [c](#d)")).toBe(
      `![a](${SITE_URL}/images/a.svg) [b](https://x.test) [c](#d)`,
    );
  });
});

describe("reading time", () => {
  it("counts words at 230 a minute, skipping Markdown symbols", () => {
    expect(readingMinutes(`# Title\n\n${"word ".repeat(690)}\n\n| --- | --- |\n- *`)).toBe(3);
    expect(readingMinutes("")).toBe(1);
  });
});
