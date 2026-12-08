import { cloudflare } from "@cloudflare/vite-plugin";
import mdx from "@mdx-js/rollup";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { defineConfig } from "vite";
import { articleReadingTimes } from "./scripts/reading-time";
import { MARKDOWN_ROUTES, PAGES } from "./src/lib/site";

export default defineConfig({
  server: { port: 3001 },
  resolve: { tsconfigPaths: true },
  plugins: [
    // Articles are Markdown files compiled to React components at build time.
    {
      enforce: "pre",
      ...mdx({
        include: /src\/content\/articles\/.*\.md$/,
        remarkPlugins: [remarkGfm],
        rehypePlugins: [rehypeSlug],
      }),
    },
    articleReadingTimes(new URL("./src/content/articles/", import.meta.url)),
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tailwindcss(),
    tanstackStart({
      // The site is static: prerender every page at build time.
      // Emit /support.html rather than /support/index.html so canonical
      // no-trailing-slash URLs are served directly without a trailing-slash redirect.
      // Only `pages` below: route discovery would also write articles/index.html
      // next to articles.html.
      prerender: {
        enabled: true,
        crawlLinks: false,
        autoSubfolderIndex: false,
        autoStaticPathsDiscovery: false,
      },
      pages: [...PAGES.map(({ path }) => path), "/sitemap.xml", ...MARKDOWN_ROUTES].map(
        (path) => ({ path }),
      ),
    }),
    viteReact(),
  ],
});
