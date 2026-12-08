import { Link } from "@tanstack/react-router";
import type { ElementType } from "react";
import readingTimes from "virtual:article-reading-times";

import { ArticleCover } from "@/components/articles/article-cover";
import { formatArticleDate, type Article } from "@/content/articles";


function Meta({ article }: { article: Article }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
      <span className="text-xs font-medium tracking-[0.04em] text-brand-accent uppercase">
        {article.tags[0]}
      </span>
      <span aria-hidden className="text-raycast-hairline-strong">
        ·
      </span>
      <span className="text-raycast-mute">
        <time dateTime={article.date}>{formatArticleDate(article.date)}</time> ·{" "}
        {readingTimes[article.slug]} min read
      </span>
    </p>
  );
}

type CardProps = { article: Article; Heading: ElementType };

function FeatureCard({ article, Heading }: CardProps) {
  return (
    <Link
      to="/articles/$slug"
      params={{ slug: article.slug }}
      className="group flex min-w-0 flex-col overflow-clip rounded-xl border border-brand-accent/30 bg-[#101419] transition-colors hover:border-brand-accent/60"
    >
      <ArticleCover slug={article.slug} />
      <div className="flex flex-col gap-3 p-5 sm:p-8">
        <Meta article={article} />
        <Heading className="text-xl font-semibold tracking-tight text-balance text-raycast-ink md:text-2xl">
          {article.title}
        </Heading>
        <p className="text-md leading-6 text-[#C4C7CE]">{article.description}</p>
      </div>
    </Link>
  );
}

function CompactCard({ article, Heading }: CardProps) {
  return (
    <Link
      to="/articles/$slug"
      params={{ slug: article.slug }}
      className="group flex min-w-0 flex-1 flex-col justify-between gap-6 rounded-xl border border-raycast-hairline-soft bg-raycast-surface p-5 transition-colors hover:border-raycast-hairline-strong hover:bg-raycast-surface-elevated sm:p-7"
    >
      <div className="flex flex-col gap-3">
        <Meta article={article} />
        <Heading className="text-[20px] leading-7 font-semibold tracking-[-0.015em] text-raycast-ink md:text-[22px]">
          {article.title}
        </Heading>
        <p className="text-md leading-6 text-[#B4B4B8]">{article.description}</p>
      </div>
      <span className="flex items-center gap-2 text-base font-medium text-raycast-ink">
        Read article
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-brand-accent transition-transform group-hover:translate-x-0.5"
          aria-hidden
        >
          <path d="M5 12h14" />
          <path d="m12 5 7 7-7 7" />
        </svg>
      </span>
    </Link>
  );
}

/**
 * The newest article as a large card with two compact cards beside it; any
 * further articles follow in a grid. Used on the landing page and /articles.
 * `heading` is the level of the card titles, one below the section heading.
 */
export function ArticleGrid({
  articles,
  heading: Heading = "h3",
}: {
  articles: readonly Article[];
  heading?: "h2" | "h3";
}) {
  const [featured, ...rest] = articles;
  if (!featured) return null;
  const beside = rest.slice(0, 2);
  const below = rest.slice(2);

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div
        className={`grid grid-cols-1 gap-4 md:gap-5 ${beside.length ? "lg:grid-cols-[1.45fr_1fr]" : ""}`}
      >
        <FeatureCard article={featured} Heading={Heading} />
        {beside.length > 0 && (
          <div className="flex flex-col gap-4 md:gap-5">
            {beside.map((article) => (
              <CompactCard key={article.slug} article={article} Heading={Heading} />
            ))}
          </div>
        )}
      </div>
      {below.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 lg:grid-cols-3">
          {below.map((article) => (
            <CompactCard key={article.slug} article={article} Heading={Heading} />
          ))}
        </div>
      )}
    </div>
  );
}
