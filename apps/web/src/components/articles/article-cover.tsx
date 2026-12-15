import type { ReactNode } from "react";

/** Cover art for the featured (newest) article card, by slug. */
const COVERS: Record<string, () => ReactNode> = {
  "amie-vs-jamie": () => (
    <>
      <CoverPanel label="Amie" title="On your Mac" body="Audio never leaves. Local MCP, free." accent />
      <span className="text-xl font-semibold tracking-tight text-raycast-mute md:text-[28px]">vs.</span>
      <CoverPanel label="Jamie" title="EU cloud" body="AWS Frankfurt. Cloud MCP on Pro." />
    </>
  ),
};

function CoverPanel({
  label,
  title,
  body,
  accent = false,
}: {
  label: string;
  title: string;
  body: string;
  accent?: boolean;
}) {
  return (
    <div
      className={`flex w-[42%] max-w-[200px] flex-col items-center gap-2 rounded-xl border bg-raycast-surface px-3 py-4 text-center md:gap-2.5 md:p-5 ${
        accent ? "border-brand-accent/50" : "border-raycast-hairline-strong"
      }`}
    >
      <span
        className={`text-xs font-semibold tracking-[0.06em] uppercase ${
          accent ? "text-brand-accent" : "text-raycast-mute"
        }`}
      >
        {label}
      </span>
      <span className="text-md leading-5 font-semibold text-raycast-ink">{title}</span>
      <span className="text-sm text-raycast-mute">{body}</span>
    </div>
  );
}

/** Articles without their own cover show the Amie icon. */
function DefaultCover() {
  return <img src="/amie-app-icon.png" alt="" width={72} height={72} className="size-[72px]" />;
}

export function ArticleCover({ slug }: { slug: string }) {
  const Cover = COVERS[slug] ?? DefaultCover;
  return (
    <div
      aria-hidden
      className="flex h-[220px] items-center justify-center gap-3 border-b border-raycast-hairline-soft px-4 md:h-[300px] md:gap-7"
      style={{
        backgroundImage:
          "radial-gradient(120% 90% at 30% 0%, rgb(111 176 222 / 12%) 0%, transparent 60%)",
      }}
    >
      <Cover />
    </div>
  );
}
