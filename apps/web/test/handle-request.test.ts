import { describe, expect, it } from "vitest";
import { handleRequest, type Deps } from "@/lib/handle-request";

const files: Record<string, [string, string]> = {
  "/": ["text/html; charset=utf-8", "<html>home</html>"],
  "/support": ["text/html; charset=utf-8", "<html>support</html>"],
  "/index.md": ["text/markdown", "# Amie"],
  "/support.md": ["text/markdown", "# Support"],
  "/llms.txt": ["text/plain", "# Amie"],
  "/og.png": ["image/png", "png"],
};

/** Stand-ins for the asset store and the app, behaving like the real ones. */
const deps: Deps = {
  assets: (request) => {
    const file = files[new URL(request.url).pathname];
    if (!file) return new Response(null, { status: 404 });
    const headers = { "content-type": file[0], etag: '"v1"' };
    if (request.headers.get("if-none-match") === '"v1"') {
      return new Response(null, { status: 304, headers });
    }
    return new Response(request.method === "HEAD" ? null : file[1], { headers });
  },
  app: (request) => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) return new Response("api", { status: 202 });
    if (!/\*\/\*|text\/html/.test(request.headers.get("accept") ?? "*/*")) {
      return Response.json({ error: "Only HTML requests are supported here" }, { status: 406 });
    }
    return new Response("<html>not found</html>", {
      status: 404,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  },
};

const get = (path: string, accept?: string, init: RequestInit = {}, origin = "http://localhost") =>
  handleRequest(
    new Request(`${origin}${path}`, {
      ...init,
      headers: { ...(accept ? { accept } : {}), ...init.headers },
    }),
    deps,
  );

describe("pages", () => {
  it("serves Markdown when preferred", async () => {
    const res = await get("/", "text/markdown");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(res.headers.get("vary")).toBe("Accept");
    expect(res.headers.get("link")).toContain('<https://getamie.app/>; rel="canonical"');
    expect(await res.text()).toBe("# Amie");
  });

  it("maps a subpage to its .md file", async () => {
    expect(await (await get("/support", "text/markdown")).text()).toBe("# Support");
  });

  it("serves HTML otherwise, advertising the alternate", async () => {
    const res = await get("/", "text/html");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("vary")).toBe("Accept");
    expect(res.headers.get("link")).toBe(
      '</index.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"',
    );
    expect(await res.text()).toBe("<html>home</html>");
  });

  it("answers 406 when neither type is acceptable", async () => {
    const res = await get("/", "application/pdf");
    expect(res.status).toBe(406);
    expect(res.headers.get("vary")).toBe("Accept");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toContain("text/markdown");
  });

  it.each(["text/markdown", "text/html"])("answers HEAD for %s without a body", async (accept) => {
    const res = await get("/", accept, { method: "HEAD" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain(accept);
    expect(res.headers.get("vary")).toBe("Accept");
    expect(await res.text()).toBe("");
  });

  it.each(["text/markdown", "text/html"])("keeps Vary on a 304 for %s", async (accept) => {
    const res = await get("/", accept, { headers: { "if-none-match": '"v1"' } });
    expect(res.status).toBe(304);
    expect(res.headers.get("vary")).toBe("Accept");
  });
});

describe("unknown paths", () => {
  it("answers 404 with a Markdown body", async () => {
    const res = await get("/nope", "text/markdown");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(res.headers.get("vary")).toBe("Accept");
    const body = await res.text();
    expect(body).toContain("https://getamie.app/llms.txt");
    expect(body).toContain("https://getamie.app/sitemap.xml");
  });

  it.each(["text/html", "*/*", "application/json"])("answers an HTML 404 for %s", async (accept) => {
    const res = await get("/nope", accept);
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("vary")).toBe("Accept");
  });
});

describe("files and other requests", () => {
  it("sets the charset and canonical link on a direct .md request", async () => {
    const res = await get("/support.md");
    expect(res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(res.headers.get("link")).toContain("<https://getamie.app/support>");
  });

  it("serves llms.txt as UTF-8 text", async () => {
    const res = await get("/llms.txt", "text/markdown");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  });

  it("passes other assets through untouched", async () => {
    const res = await get("/og.png", "image/*");
    expect(res.status).toBe(200);
    expect(res.headers.get("vary")).toBeNull();
  });

  it("leaves API routes and POSTs to the app", async () => {
    expect((await get("/api/track", "text/markdown")).status).toBe(202);
    expect((await get("/api/track", undefined, { method: "POST" })).status).toBe(202);
  });
});

describe("canonical redirects", () => {
  it.each([
    ["http://getamie.app", "/support", "https://getamie.app/support"],
    ["https://www.getamie.app", "/", "https://getamie.app/"],
    ["https://getamie.app", "/mcp/?a=1", "https://getamie.app/mcp?a=1"],
  ])("%s%s -> %s", async (origin, path, location) => {
    const res = await get(path, "text/markdown", {}, origin);
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(location);
  });

  it("does not redirect the canonical URL", async () => {
    expect((await get("/", "text/html", {}, "https://getamie.app")).status).toBe(200);
  });
});
