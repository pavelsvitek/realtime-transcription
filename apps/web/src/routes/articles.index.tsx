import { createFileRoute, Link } from "@tanstack/react-router";

import { ArticleShell, Byline } from "@/components/articles/article-shell";
import { ARTICLES, ARTICLES_DESCRIPTION, formatArticleDate } from "@/content/articles";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/articles/")({
  head: () =>
    seo({ title: "Articles — Amie", description: ARTICLES_DESCRIPTION, path: "/articles" }),
  component: ArticlesPage,
});

function ArticlesPage() {
  return (
    <ArticleShell>
      <div className="mx-auto w-full max-w-[1120px] px-4 pt-16 sm:px-8 md:pt-24">
        <h1 className="text-3xl font-semibold tracking-tight text-raycast-ink md:text-4xl">
          Articles
        </h1>
        <p className="mt-4 text-lg text-raycast-body">{ARTICLES_DESCRIPTION}</p>

        <ul className="mt-12 grid gap-4 md:grid-cols-2 md:[&>li:first-child]:col-span-2">
          {ARTICLES.map((article) => (
            <li key={article.slug}>
              <Link
                to="/articles/$slug"
                params={{ slug: article.slug }}
                className="group flex h-full flex-col justify-between gap-6 rounded-xl border border-raycast-hairline bg-raycast-surface p-6 transition-colors hover:border-raycast-hairline-strong hover:bg-raycast-surface-card"
              >
                <div className="flex flex-col gap-2">
                  <time dateTime={article.date} className="text-sm text-raycast-mute">
                    {formatArticleDate(article.date)}
                  </time>
                  <h2 className="text-xl font-semibold tracking-tight text-balance text-raycast-ink group-hover:text-brand-accent-ink">
                    {article.title}
                  </h2>
                  <p className="text-md text-raycast-body">{article.description}</p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Byline author={article.author} />
                  <span className="flex flex-wrap gap-2">
                    {article.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-raycast-hairline-strong px-2.5 py-0.5 text-xs text-raycast-mute"
                      >
                        #{tag}
                      </span>
                    ))}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </ArticleShell>
  );
}
