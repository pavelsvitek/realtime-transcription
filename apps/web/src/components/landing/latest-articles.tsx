import { ArticleGrid } from "@/components/articles/article-grid";
import { SiteLink as Link } from "@/components/site/site-link";
import { ARTICLES } from "@/content/articles";

/** The three newest articles, below the FAQ. Header styled like the FAQ's. */
export function LatestArticles() {
  if (ARTICLES.length === 0) return null;

  return (
    <section
      id="articles"
      aria-labelledby="articles-heading"
      className="mx-auto flex w-full max-w-[1440px] flex-col gap-10 px-5 pt-20 sm:px-8 md:gap-12 md:pt-28 xl:px-16 xl:pt-32"
    >
      <div className="flex flex-col items-start justify-between gap-5 md:flex-row md:items-end">
        <div className="flex flex-col gap-4">
          <div className="flex h-6 shrink-0 items-center self-start rounded border border-raycast-accent-blue/35 bg-raycast-accent-blue-soft px-2.5">
            <span className="text-xs leading-3 font-medium tracking-[0.4px] text-raycast-accent-blue">
              ARTICLES
            </span>
          </div>
          <h2
            id="articles-heading"
            className="section-title flex flex-wrap gap-x-3.5 font-semibold tracking-tight"
          >
            <span className="text-raycast-ink">Latest</span>
            <span className="text-raycast-mute">from Amie</span>
          </h2>
        </div>

        <Link
          href="/articles"
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-md border border-raycast-hairline-strong bg-raycast-surface px-4 text-base font-medium text-raycast-ink transition-colors hover:border-white/28 hover:bg-raycast-surface-elevated"
        >
          <span>All articles</span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="shrink-0 text-raycast-mute"
            aria-hidden
          >
            <path d="M5 12h14" />
            <path d="m12 5 7 7-7 7" />
          </svg>
        </Link>
      </div>

      <ArticleGrid articles={ARTICLES.slice(0, 3)} />
    </section>
  );
}
