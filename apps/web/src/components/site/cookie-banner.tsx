import { useEffect, useState, useSyncExternalStore } from "react";

import { SiteLink as Link } from "@/components/site/site-link";
import { loadAnalytics, readConsent, saveConsent } from "@/lib/consent";

const subscribe = () => () => {};
const AUTO_ACCEPT_SECONDS = 15;

/**
 * Asks once. Google Analytics and Tag Manager load after "Accept", or when the
 * countdown runs out without a choice.
 */
export function CookieBanner() {
  // Hidden on the server: pages are prerendered and can't know the choice.
  const unanswered = useSyncExternalStore(
    subscribe,
    () => readConsent() === null,
    () => false,
  );
  const [answered, setAnswered] = useState(false);

  const [secondsLeft, setSecondsLeft] = useState(AUTO_ACCEPT_SECONDS);
  const open = unanswered && !answered;

  useEffect(() => {
    if (readConsent() === "granted") loadAnalytics();
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      // Only count time the page is actually on screen.
      if (document.visibilityState !== "visible") return;
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (!open || secondsLeft > 0) return;
    saveConsent("granted");
    loadAnalytics();
    // Deferred: the banner closes from a callback, not inside the effect body.
    const close = setTimeout(() => setAnswered(true), 0);
    return () => clearTimeout(close);
  }, [open, secondsLeft]);

  if (!open) return null;

  function choose(consent: "granted" | "denied") {
    saveConsent(consent);
    if (consent === "granted") loadAnalytics();
    setAnswered(true);
  }

  return (
    <aside
      aria-label="Cookie consent"
      className="fixed right-3 bottom-3 left-3 z-50 flex items-center gap-3 rounded-xl border border-raycast-hairline-strong bg-raycast-surface-card px-3 py-2 text-xs text-raycast-mute shadow-lg sm:left-auto"
    >
      <p className="mr-auto">
        Analytics cookies?{" "}
        <Link href="/privacy#website" className="underline">
          Details
        </Link>
      </p>
      <button type="button" className="cursor-pointer px-2 py-1" onClick={() => choose("denied")}>
        Decline
      </button>
      <button
        type="button"
        className="cursor-pointer rounded-md bg-brand-accent-soft px-2.5 py-1 text-brand-accent-ink"
        onClick={() => choose("granted")}
      >
        Accept ({secondsLeft})
      </button>
    </aside>
  );
}
