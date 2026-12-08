import { AmieWindow } from "@/components/landing/amie-window";
import { FaqSection } from "@/components/landing/faq-section";
import { FitStage } from "@/components/site/fit-stage";
import { Footer } from "@/components/site/footer";
import { GridBackground } from "@/components/landing/grid-background";
import { Hero } from "@/components/landing/hero";
import { HeroClaudeCard } from "@/components/landing/hero-claude-card";
import { LatestArticles } from "@/components/landing/latest-articles";
import { McpSection } from "@/components/landing/mcp-section";
import { MeetingSummary } from "@/components/landing/meeting-summary";
import { PrimaryNav } from "@/components/site/primary-nav";
import { SpeakerId } from "@/components/landing/speaker-id";
import { StripeWaveform } from "@/components/landing/stripe-waveform";
import { WordByWord } from "@/components/landing/word-by-word";
import { WorksWith } from "@/components/landing/works-with";

/**
 * Layout for wide screens: the design is 1440px wide. On wider screens everything
 * is scaled with CSS `zoom` (see `--page-zoom` in globals.css), while backdrops,
 * the nav hairline and the footer run edge to edge. The pinned Local MCP scene is
 * viewport-height based, so it sits outside the zoom and scales itself.
 */
export function LandingPage() {
  return (
    <main id="top" className="min-h-screen bg-raycast-canvas text-raycast-ink">
      {/* Sticky on desktop only. -mb-14 keeps the nav overlapping the hero's top 56px, as before. */}
      <div className="page-zoom border-b border-raycast-hairline-soft md:sticky md:top-0 md:z-30 md:-mb-14 md:bg-raycast-canvas/80 md:backdrop-blur-md">
        <div className="mx-auto w-full xl:w-[1440px]">
          <PrimaryNav className="border-b-0" />
        </div>
      </div>
      <div className="page-zoom relative isolate overflow-x-clip">
        <GridBackground />
        <section className="relative overflow-x-clip pb-[72px] xl:h-[1136px] xl:pb-0">
          <StripeWaveform />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[144px] xl:top-[780px] xl:bottom-auto xl:h-[252px]"
            style={{
              backgroundImage:
                "linear-gradient(in oklab 180deg, oklab(13.4% -.0007 -0.005 / 0%) 0%, var(--color-raycast-canvas) 100%)",
            }}
          />
          <div className="relative mx-auto w-full xl:h-full xl:w-[1440px]">
            <Hero />
            <WorksWith />
            <div className="relative z-10 mx-auto mt-9 w-full max-w-[1000px] px-4 sm:px-8 xl:absolute xl:top-[467px] xl:left-[252px] xl:mx-0 xl:mt-0 xl:w-[936px] xl:max-w-none xl:p-0">
              <FitStage width={1040} height={680}>
                <AmieWindow />
              </FitStage>
            </div>
            <HeroClaudeCard />
          </div>
        </section>
        <div className="mx-auto w-full max-w-[1440px]">
          <WordByWord />
          <SpeakerId />
          <MeetingSummary />
        </div>
      </div>
      <McpSection />
      <div className="page-zoom">
        <FaqSection />
        <LatestArticles />
        <Footer />
      </div>
    </main>
  );
}
