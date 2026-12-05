import { describe, expect, it } from "vitest";
import { negotiate } from "@/lib/negotiate";

const CHROME =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8";

describe("negotiate", () => {
  it.each([
    [null, "text/html"],
    ["", "text/html"],
    ["*/*", "text/html"],
    ["text/*", "text/html"],
    ["text/html", "text/html"],
    [CHROME, "text/html"],
    ["text/markdown", "text/markdown"],
    ["TEXT/Markdown", "text/markdown"],
    ["text/markdown, text/html;q=0.8", "text/markdown"],
    ["text/markdown, text/html, */*", "text/markdown"],
    ["text/markdown, */*", "text/markdown"],
    ["text/html, text/markdown", "text/html"],
    ["text/html;q=0.5, text/markdown", "text/markdown"],
    ["text/markdown;q=0.5, text/html", "text/html"],
    ["text/markdown;q=0", "text/html"],
    ["text/markdown;q=0, */*", "text/html"],
    ["application/pdf", null],
    ["image/png, application/json", null],
    ["text/html;q=0, text/markdown;q=0", null],
  ])("%s -> %s", (accept, expected) => {
    expect(negotiate(accept)).toBe(expected);
  });
});
