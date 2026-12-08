import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pageToMarkdown } from "../scripts/markdown.ts";
import { homeMarkdown } from "@/content/home-markdown";
import { MCP_CLAUDE_CODE, MCP_TOOLS } from "@/content/mcp";
import { NOT_FOUND_MARKDOWN } from "@/content/not-found";
import { HOME_JSON_LD, PRODUCT_TERMS } from "@/lib/json-ld";
import { seo } from "@/lib/seo";
import { PAGES, SITE_URL, markdownPath } from "@/lib/site";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const llms = read("../public/llms.txt");
const markdownUrls = PAGES.map((page) => `${SITE_URL}${markdownPath(page.path)}`);

/** Absolute links to this site found in a Markdown file. */
const siteLinks = (markdown: string, base = SITE_URL) =>
  [...markdown.matchAll(/\]\(([^)]+)\)/g)]
    .map(([, href]) => new URL(href, `${base}/`).href)
    .filter((href) => href.startsWith(SITE_URL));

const KNOWN = new Set([...markdownUrls, `${SITE_URL}/llms.txt`, `${SITE_URL}/sitemap.xml`]);

describe("llms.txt", () => {
  const outsideCode = llms.replace(/```[\s\S]*?```/g, "");

  it("starts with one H1 and a blockquote summary", () => {
    expect(llms).toMatch(/^# Amie\n\n> \S/);
    expect(outsideCode.match(/^# /gm)).toHaveLength(1);
  });

  it("has only link lists in its H2 sections", () => {
    const sections = outsideCode.split(/^## .+$/m).slice(1);
    expect(sections.length).toBeGreaterThan(0);
    for (const section of sections) {
      for (const line of section.split("\n").filter((l) => l.trim())) {
        expect(line).toMatch(/^- \[[^\]]+\]\([^)]+\)(: .+)?$/);
      }
    }
  });

  it("says when to use Amie and how an agent calls it", () => {
    expect(llms).toContain("### When to use Amie");
    expect(llms).toContain("### How an agent calls Amie");
    expect(llms).toContain(MCP_CLAUDE_CODE);
  });

  // Single articles are reached through the articles index.
  it("links to every page's Markdown, and nothing that does not exist", () => {
    const links = siteLinks(llms);
    const expected = markdownUrls.filter((url) => !url.startsWith(`${SITE_URL}/articles/`));
    expect(new Set(links)).toEqual(new Set(expected));
  });
});

describe("Markdown content", () => {
  it.each([
    ["home", homeMarkdown()],
    ["404", NOT_FOUND_MARKDOWN],
  ])("%s links only to files that exist", (_, markdown) => {
    expect(markdown).toMatch(/^# /);
    for (const link of siteLinks(markdown)) expect(KNOWN).toContain(link);
  });

  it("converts the marked parts of a page", () => {
    const html = `<nav>Menu</nav><header data-markdown class="x"><p>Legal</p><h1>Terms</h1></header>
      <nav>On this page</nav><article data-markdown><section><h2><span class="legal-num">1.</span>Use</h2>
      <p>See <a href="/privacy">privacy</a> and <a href="#use">above</a>.</p></section></article><footer>Foot</footer>`;
    expect(pageToMarkdown(html, `${SITE_URL}/terms`)).toBe(
      `# Terms\n\n## Use\n\nSee [privacy](${SITE_URL}/privacy) and [above](${SITE_URL}/terms#use).\n`,
    );
  });

  it("fails loudly when a page has nothing marked", () => {
    expect(() => pageToMarkdown("<main>Hi</main>", `${SITE_URL}/x`)).toThrow();
  });
});

describe("MCP docs", () => {
  it("list exactly the tools the server registers", () => {
    const source = read("../../amie/src-tauri/src/mcp/mod.rs");
    const registered = [...source.matchAll(/#\[tool\([\s\S]*?\)\]\s*fn (\w+)/g)].map((m) => m[1]);
    expect(MCP_TOOLS.map((tool) => tool.name).sort()).toEqual(registered.sort());
  });
});

describe("metadata", () => {
  const visible = (
    read("../src/components/landing/hero.tsx") +
    read("../src/components/landing/mcp-section.tsx") +
    read("../src/content/faq.ts")
  )
    .toLowerCase()
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ");

  it("uses product terms that appear on the home page", () => {
    for (const term of PRODUCT_TERMS) expect(visible).toContain(term.toLowerCase());
    expect(JSON.stringify(HOME_JSON_LD)).toContain('"knowsAbout"');
    expect(JSON.stringify(HOME_JSON_LD)).toContain('"keywords"');
  });

  it("links each page to its Markdown version", () => {
    expect(seo({ title: "t", description: "d", path: "/mcp" }).links).toContainEqual({
      rel: "alternate",
      type: "text/markdown",
      href: `${SITE_URL}/mcp.md`,
    });
  });

  it("declares the agentic site type", () => {
    expect(read("../src/routes/__root.tsx")).toContain(
      '{ name: "is-agentic-site-type", content: "app" }',
    );
  });
});
