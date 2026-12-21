/** Daily.co / Cal.com Video portal — in-call detection, portal identity, and leave hooks. */

import type { PortalId } from "../../../protocol";

const CAL_HOST = /(^|\.)cal\.com$/i;
const CAL_DAILY_HOST = /^meetco\.daily\.co$/i;
const DAILY_HOST = /(^|\.)daily\.co$/i;
const LEAVE_BUTTON = /^leave(\s+(call|meeting))?$/i;
const POST_CALL_ACTION = /^(rejoin|return|back to|close)$/i;
const POST_CALL_TEXT = /\b(you('ve| have)? left the (call|meeting)|call (has )?ended)\b/i;

export function isDailyHost(hostname: string): boolean {
  return DAILY_HOST.test(hostname);
}

/**
 * Determine whether this Daily Prebuilt room is embedded inside Cal.com Video (`cal_com`)
 * or a standalone Daily room (`daily`), and derive a stable room code for tab grouping.
 */
export function portalAndCodeFromLocation(
  loc: Pick<Location, "hostname" | "pathname" | "search">,
): { portal: PortalId; code: string | null } {
  const params = new URLSearchParams(loc.search);
  const embHref = params.get("embHref");
  if (embHref) {
    try {
      const parent = new URL(embHref);
      if (CAL_HOST.test(parent.hostname)) {
        const videoMatch = parent.pathname.match(/^\/video\/([^/?#]+)/i);
        const slug = videoMatch ? videoMatch[1] : null;
        return {
          portal: "cal_com",
          code: slug ? sanitizeCode(slug) : dailyRoomSlug(loc.pathname),
        };
      }
    } catch {
      // Malformed embHref — fall back to host/pathname detection.
    }
  }

  const portal: PortalId = CAL_DAILY_HOST.test(loc.hostname) ? "cal_com" : "daily";
  return {
    portal,
    code: dailyRoomSlug(loc.pathname),
  };
}

function dailyRoomSlug(pathname: string): string | null {
  // DEV fake Daily page uses `/daily/<room>` (or `/daily/cal/<room>`).
  const fakeMatch = pathname.match(/^\/daily\/(?:cal\/)?([^/?#]+)/i);
  if (fakeMatch) return sanitizeCode(fakeMatch[1]);
  const liveMatch = pathname.match(/^\/([^/?#]+)/);
  if (!liveMatch) return null;
  const slug = liveMatch[1];
  if (slug === "favicon.ico" || slug === "_next") return null;
  return sanitizeCode(slug);
}

function sanitizeCode(raw: string): string | null {
  const trimmed = raw.trim().slice(0, 64);
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Daily Prebuilt mounts `div.haircheck` before joining and swaps it for `div.call`
 * containing `div.tile[id]` once inside the active room.
 */
export function detectDailyCall(
  doc: ParentNode,
  loc: Pick<Location, "hostname" | "pathname" | "search">,
): { inCall: boolean; code: string | null; portal: PortalId } {
  const { portal, code } = portalAndCodeFromLocation(loc);
  const inHaircheck = doc.querySelector("div.haircheck") != null;
  const callRoot = doc.querySelector("div.call");
  const tiles = callRoot ? callRoot.querySelectorAll("div.tile[id]").length : 0;
  return {
    inCall: !inHaircheck && callRoot != null && tiles > 0,
    code,
    portal,
  };
}

/**
 * True when Daily exits `div.call` into its post-call / left-meeting screen.
 */
export function isDailyPostCallScreen(doc: ParentNode): boolean {
  if (doc.querySelector("div.call") != null || doc.querySelector("div.haircheck") != null) {
    return false;
  }
  const buttons = doc.querySelectorAll("button, a, [role='button']");
  for (const button of Array.from(buttons)) {
    const text = button.textContent?.trim() ?? "";
    const label = button.getAttribute("aria-label")?.trim() ?? "";
    if (POST_CALL_ACTION.test(text) || POST_CALL_ACTION.test(label)) return true;
  }
  const rootText = (doc as Document).body?.textContent ?? "";
  return POST_CALL_TEXT.test(rootText);
}

/**
 * True when a click target is Daily Prebuilt's Leave button in the call tray.
 */
export function isDailyLeaveButton(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const button = target.closest("button, [role='button']");
  if (!button) return false;
  const label = button.getAttribute("aria-label")?.trim() ?? "";
  const title = button.getAttribute("title")?.trim() ?? "";
  const text = button.textContent?.trim() ?? "";
  return LEAVE_BUTTON.test(label) || LEAVE_BUTTON.test(title) || LEAVE_BUTTON.test(text);
}
