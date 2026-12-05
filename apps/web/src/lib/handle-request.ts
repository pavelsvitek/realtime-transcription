import { NOT_FOUND_MARKDOWN } from "@/content/not-found";
import { HTML, MARKDOWN, negotiate } from "./negotiate";
import { MARKDOWN_ROUTES, PAGES, SITE_URL, markdownPath } from "./site";

export type Fetcher = (request: Request) => Response | Promise<Response>;

export type Deps = {
  /** Static assets (prerendered pages and public files). */
  assets?: Fetcher;
  /** The TanStack Start app. */
  app: Fetcher;
};

const CANONICAL = new URL(SITE_URL);
const PRODUCTION_HOSTS = new Set([CANONICAL.hostname, `www.${CANONICAL.hostname}`]);
const MARKDOWN_TYPE = `${MARKDOWN}; charset=utf-8`;
const DESCRIBED_BY = `</llms.txt>; rel="describedby"`;

const PAGE_PATHS: ReadonlySet<string> = new Set(PAGES.map((page) => page.path));
/** Markdown URL -> the HTML page it mirrors. */
const MARKDOWN_PAGES = new Map(PAGES.map((page) => [markdownPath(page.path), page.path]));
/** Paths the app renders itself when there is no asset (dev and prerendering). */
const APP_FILES = new Set(["/sitemap.xml", ...MARKDOWN_ROUTES]);

const isApiOrMetrics = (pathname: string) =>
  pathname.startsWith("/api/") || pathname.startsWith("/metrics/");

/**
 * Canonicalize production requests in a single 301 hop:
 * - http:// -> https://
 * - www.getamie.app -> getamie.app
 * - /support/ -> /support (except root "/")
 *
 * Scoped to GET/HEAD on production hostnames so local dev, preview servers,
 * build-time prerendering, and API/metrics endpoints are unaffected.
 */
function canonicalRedirect(url: URL): Response | null {
  if (!PRODUCTION_HOSTS.has(url.hostname)) return null;

  const normalizedPath =
    !isApiOrMetrics(url.pathname) && url.pathname.length > 1 && url.pathname.endsWith("/")
      ? url.pathname.replace(/\/+$/, "") || "/"
      : url.pathname;

  if (
    url.protocol !== CANONICAL.protocol ||
    url.hostname !== CANONICAL.hostname ||
    normalizedPath !== url.pathname
  ) {
    return Response.redirect(`${CANONICAL.origin}${normalizedPath}${url.search}`, 301);
  }
  return null;
}

/** Copy of a response (asset headers are immutable) with headers changed. */
function withHeaders(response: Response, change: (headers: Headers) => void): Response {
  const headers = new Headers(response.headers);
  change(headers);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function varyOnAccept(headers: Headers) {
  const vary = headers.get("vary");
  if (!vary) headers.set("vary", "Accept");
  else if (!vary.split(",").some((v) => v.trim().toLowerCase() === "accept")) {
    headers.set("vary", `${vary}, Accept`);
  }
}

function markdownResponse(response: Response, pagePath: string): Response {
  return withHeaders(response, (headers) => {
    if (response.ok) headers.set("content-type", MARKDOWN_TYPE);
    headers.set("link", `<${SITE_URL}${pagePath}>; rel="canonical", ${DESCRIBED_BY}`);
  });
}

/** An asset if there is one, otherwise whatever the app says. */
async function serve(request: Request, { assets, app }: Deps): Promise<Response> {
  if (assets) {
    const response = await assets(request);
    if (response.status !== 404) return response;
  }
  return app(request);
}

async function servePage(request: Request, url: URL, deps: Deps): Promise<Response> {
  const type = negotiate(request.headers.get("accept"));

  if (type === null) {
    const body = `406 Not Acceptable\n\nThis resource is available in:\n- ${HTML}\n- ${MARKDOWN}\n`;
    return new Response(request.method === "HEAD" ? null : body, {
      status: 406,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        vary: "Accept",
      },
    });
  }

  if (type === MARKDOWN) {
    const target = new URL(markdownPath(url.pathname) + url.search, url);
    const response = await serve(new Request(target, request), deps);
    return withHeaders(markdownResponse(response, url.pathname), varyOnAccept);
  }

  const response = await serve(request, deps);
  return withHeaders(response, (headers) => {
    varyOnAccept(headers);
    headers.set(
      "link",
      `<${markdownPath(url.pathname)}>; rel="alternate"; type="${MARKDOWN}", ${DESCRIBED_BY}`,
    );
  });
}

async function serveNotFound(request: Request, { app }: Deps): Promise<Response> {
  if (negotiate(request.headers.get("accept")) === MARKDOWN) {
    return new Response(request.method === "HEAD" ? null : NOT_FOUND_MARKDOWN, {
      status: 404,
      headers: { "content-type": MARKDOWN_TYPE, vary: "Accept" },
    });
  }
  // The app answers 406 to anything that does not ask for HTML, which would hide the 404.
  const headers = new Headers(request.headers);
  headers.set("accept", HTML);
  const response = await app(new Request(request, { headers }));
  return withHeaders(response, varyOnAccept);
}

export async function handleRequest(request: Request, deps: Deps): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return deps.app(request);

  const url = new URL(request.url);
  const redirect = canonicalRedirect(url);
  if (redirect) return redirect;

  const { pathname } = url;
  if (isApiOrMetrics(pathname)) return deps.app(request);
  if (PAGE_PATHS.has(pathname)) return servePage(request, url, deps);

  if (deps.assets) {
    const asset = await deps.assets(request);
    if (asset.status !== 404) {
      const page = MARKDOWN_PAGES.get(pathname);
      if (page) return markdownResponse(asset, page);
      if (pathname === "/llms.txt") {
        return withHeaders(asset, (h) => h.set("content-type", "text/plain; charset=utf-8"));
      }
      return asset;
    }
  }

  if (APP_FILES.has(pathname)) return deps.app(request);
  return serveNotFound(request, deps);
}
