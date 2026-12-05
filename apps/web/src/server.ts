import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { env } from "cloudflare:workers";
import { handleRequest } from "@/lib/handle-request";

export default createServerEntry({
  async fetch(request) {
    return handleRequest(request, {
      assets: env.ASSETS ? (r) => env.ASSETS.fetch(r) : undefined,
      app: (r) => handler.fetch(r),
    });
  },
});
