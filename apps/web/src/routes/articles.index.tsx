import { createFileRoute } from "@tanstack/react-router";

import { ArticleGrid } from "@/components/articles/article-grid";
import { ArticleShell } from "@/components/articles/article-shell";
import { ARTICLES, ARTICLES_DESCRIPTION } from "@/content/articles";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/articles/")({
  head: () =>
    seo({ title: "Articles — Amie", description: ARTICLES_DESCRIPTION, path: "/articles" }),
  component: ArticlesPage,
});

function ArticlesPage() {
  return (
    <ArticleShell>
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-10 px-5 pt-16 sm:px-8 md:gap-12 md:pt-24 xl:px-16">
        <div className="flex flex-col gap-4">
          <h1 className="section-title font-semibold tracking-tight text-raycast-ink">Articles</h1>
          <p className="max-w-[640px] text-lg text-raycast-body">{ARTICLES_DESCRIPTION}</p>
        </div>
        <ArticleGrid articles={ARTICLES} heading="h2" />
      </div>
    </ArticleShell>
  );
}
