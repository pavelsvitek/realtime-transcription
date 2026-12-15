import type { MDXContent } from "mdx/types";
import type { ComponentPropsWithoutRef } from "react";

const bodies = import.meta.glob<MDXContent>("../../content/articles/*.md", {
  eager: true,
  import: "default",
});

/** Wide tables scroll inside their own box, so the page never scrolls sideways. */
function Table(props: ComponentPropsWithoutRef<"table">) {
  return (
    <div className="article-table">
      <table {...props} />
    </div>
  );
}

const components = { table: Table };

export function ArticleBody({ slug }: { slug: string }) {
  const Body = bodies[`../../content/articles/${slug}.md`];

  return (
    <article className="legal-prose article-prose min-w-0">
      <Body components={components} />
    </article>
  );
}
