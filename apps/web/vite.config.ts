import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { MARKDOWN_ROUTES, PAGES } from "./src/lib/site";

export default defineConfig({
  server: { port: 3001 },
  resolve: { tsconfigPaths: true },
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tailwindcss(),
    tanstackStart({
      // The site is static: prerender every page at build time.
      // Emit /support.html rather than /support/index.html so canonical
      // no-trailing-slash URLs are served directly without a trailing-slash redirect.
      prerender: { enabled: true, crawlLinks: false, autoSubfolderIndex: false },
      pages: [...PAGES.map(({ path }) => path), "/sitemap.xml", ...MARKDOWN_ROUTES].map(
        (path) => ({ path }),
      ),
    }),
    viteReact(),
  ],
});
