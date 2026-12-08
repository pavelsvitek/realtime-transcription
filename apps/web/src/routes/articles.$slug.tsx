import { createFileRoute, Link, notFound } from "@tanstack/react-router";

import { ArticleBody } from "@/components/articles/article-body";
import { ArticleShell, Byline } from "@/components/articles/article-shell";
import { articlePath, formatArticleDate, getArticle } from "@/content/articles";
import { articleJsonLd } from "@/lib/json-ld";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/articles/$slug")({
  loader: ({ params }) => {
    const article = getArticle(params.slug);
    if (!article) throw notFound();
    return article;
  },
  head: ({ loaderData: article }) =>
    article
      ? {
          ...seo({
            title: article.title,
            description: article.description,
            path: articlePath(article.slug),
            article,
          }),
          scripts: [
            { type: "application/ld+json", children: JSON.stringify(articleJsonLd(article)) },
          ],
        }
      : {},
  component: ArticlePage,
});

function ArticlePage() {
  const article = Route.useLoaderData();

  return (
    <ArticleShell>
      <div className="mx-auto w-full max-w-[784px] px-4 pt-10 sm:px-8 md:pt-16">
        <Link
          to="/articles"
          className="text-sm text-raycast-mute transition-colors hover:text-raycast-ink"
        >
          ← All articles
        </Link>
        <div className="mt-8 mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Byline author={article.author} />
          <time dateTime={article.date} className="text-sm text-raycast-mute">
            {formatArticleDate(article.date)}
          </time>
        </div>
        <ArticleBody slug={article.slug} />
      </div>
    </ArticleShell>
  );
}
