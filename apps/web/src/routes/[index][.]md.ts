import { createFileRoute } from "@tanstack/react-router";
import { homeMarkdown } from "@/content/home-markdown";

export const Route = createFileRoute("/index.md")({
  server: {
    handlers: {
      GET: () =>
        new Response(homeMarkdown(), {
          headers: { "content-type": "text/markdown; charset=utf-8" },
        }),
    },
  },
});
