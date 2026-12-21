/**
 * Declarative manifest content_scripts definitions per supported call portal.
 *
 * Adding a new portal: add an entry below with its minimal host match patterns and set
 * `all_frames: true` only when the call UI runs inside a cross-origin iframe (like Daily.co
 * inside Cal.com Video).
 */
export const PORTAL_MANIFEST_ENTRIES = [
  {
    id: "google_meet",
    matches: ["https://meet.google.com/*"],
    all_frames: false,
  },
  {
    id: "daily",
    matches: ["https://*.daily.co/*"],
    all_frames: true,
  },
];

export const DEV_LOCALHOST_MATCHES = [
  "http://localhost/*",
  "http://127.0.0.1/*",
  "http://localhost:47921/*",
  "http://127.0.0.1:47921/*",
];

export function buildContentScripts({ store }) {
  const scripts = PORTAL_MANIFEST_ENTRIES.map((portal) => ({
    matches: [...portal.matches],
    js: ["content.js"],
    run_at: "document_idle",
    all_frames: portal.all_frames,
  }));

  if (!store) {
    scripts.push({
      matches: [...DEV_LOCALHOST_MATCHES],
      js: ["content.js"],
      run_at: "document_idle",
      all_frames: true,
    });
  }

  return scripts;
}
