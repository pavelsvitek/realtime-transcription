import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { env } from "cloudflare:workers";
import { SITE_URL } from "@/lib/site";

const CANONICAL = new URL(SITE_URL);
const PRODUCTION_HOSTS = new Set([
  CANONICAL.hostname,
  `www.${CANONICAL.hostname}`,
]);

/**
 * Canonicalize production requests in a single 301 hop:
 * - http:// -> https://
 * - www.getamie.app -> getamie.app
 * - /support/ -> /support (except root "/")
 *
 * Scoped to GET/HEAD on production hostnames so local dev, preview servers,
 * build-time prerendering, and API/metrics endpoints are unaffected.
 */
function canonicalRedirect(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const url = new URL(request.url);
  if (!PRODUCTION_HOSTS.has(url.hostname)) return null;

  const isApiOrMetrics =
    url.pathname.startsWith("/api/") || url.pathname.startsWith("/metrics/");
  const normalizedPath =
    !isApiOrMetrics && url.pathname.length > 1 && url.pathname.endsWith("/")
      ? url.pathname.replace(/\/+$/, "") || "/"
      : url.pathname;

  if (
    url.protocol !== CANONICAL.protocol ||
    url.hostname !== CANONICAL.hostname ||
    normalizedPath !== url.pathname
  ) {
    return Response.redirect(
      `${CANONICAL.origin}${normalizedPath}${url.search}`,
      301,
    );
  }

  return null;
}

export default createServerEntry({
  async fetch(request) {
    const redirect = canonicalRedirect(request);
    if (redirect) return redirect;

    const url = new URL(request.url);
    const isApiOrMetrics =
      url.pathname.startsWith("/api/") || url.pathname.startsWith("/metrics/");

    if (
      (request.method === "GET" || request.method === "HEAD") &&
      !isApiOrMetrics &&
      env.ASSETS
    ) {
      const assetResponse = await env.ASSETS.fetch(request);
      if (assetResponse.status !== 404) {
        return assetResponse;
      }
    }

    return handler.fetch(request);
  },
});
