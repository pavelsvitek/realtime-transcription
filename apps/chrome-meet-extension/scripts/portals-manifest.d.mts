export type PortalManifestEntry = {
  id: string;
  matches: string[];
  all_frames: boolean;
};

export type ContentScriptEntry = {
  matches: string[];
  js: string[];
  run_at: string;
  all_frames: boolean;
};

export const PORTAL_MANIFEST_ENTRIES: PortalManifestEntry[];
export const DEV_LOCALHOST_MATCHES: string[];
export function buildContentScripts(options: { store: boolean }): ContentScriptEntry[];
