const KEY = "amie-analytics-consent";
const GA_ID = "G-H2W8T7E0WJ";
const GTM_ID = "GTM-M4CPWP5P";

export type Consent = "granted" | "denied";

export function readConsent(): Consent | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

export function saveConsent(consent: Consent) {
  try {
    localStorage.setItem(KEY, consent);
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
}

/** Forgets the choice and reloads, so the banner asks again. */
export function resetConsent() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
  location.reload();
}

let loaded = false;

/** GA4 and GTM, served and collected through our own /metrics proxy (see routes/metrics.$.ts). */
export function loadAnalytics() {
  if (loaded) return;
  loaded = true;

  const w = window as Window & { dataLayer?: unknown[] };
  const dataLayer = (w.dataLayer ??= []);
  window.gtag = function gtag() {
    // gtag.js only understands the `arguments` object, not an array.
    // eslint-disable-next-line prefer-rest-params
    dataLayer.push(arguments);
  };
  window.gtag("js" as "event", new Date() as unknown as string);
  window.gtag("config" as "event", GA_ID, { transport_url: `${location.origin}/metrics` });
  dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });

  for (const src of [`/metrics/gtag/js?id=${GA_ID}`, `/metrics/gtm.js?id=${GTM_ID}`]) {
    const script = document.createElement("script");
    script.async = true;
    script.src = src;
    document.head.appendChild(script);
  }
}
