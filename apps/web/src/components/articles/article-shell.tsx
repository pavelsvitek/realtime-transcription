import type { ReactNode } from "react";

import { Footer } from "@/components/site/footer";
import { PrimaryNav } from "@/components/site/primary-nav";

/** Page frame shared by the article list and article pages. */
export function ArticleShell({ children }: { children: ReactNode }) {
  return (
    <main id="top" className="min-h-screen bg-raycast-canvas text-raycast-ink">
      <div className="relative isolate mx-auto w-full max-w-[1440px]">
        <PrimaryNav className="md:sticky md:top-0 md:bg-raycast-canvas/80 md:backdrop-blur-md" />
        {children}
        <Footer />
      </div>
    </main>
  );
}

export function Byline({ author }: { author: string }) {
  return (
    <span className="flex items-center gap-2.5 text-sm text-raycast-body">
      <img src="/images/avatar.jpg" alt="" width={32} height={32} className="size-8 rounded-full" />
      {author}
    </span>
  );
}
