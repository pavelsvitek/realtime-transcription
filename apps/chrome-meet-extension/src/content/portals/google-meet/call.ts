/** Google Meet portal — in-call detection, meeting code, and explicit call-end hooks. */

import type { Selectors } from "./selectors";

/** `/{code}` or `/meet/{code}`, optional trailing slash. Home and `/meet` are not calls. */
const MEETING_CODE = /^\/(?:meet\/)?([a-z0-9]{3,}-[a-z0-9]{3,}-[a-z0-9]{3,})\/?$/i;

const LEAVE_BUTTON_LABEL = /\b(leave|end|hang\s*up)\b.*\b(call|meeting)\b|\bleave\s+call\b/i;
const POST_CALL_ACTION = /^(rejoin|return to home screen)$/i;

export function meetingCodeFromPath(pathname: string): string | null {
  const match = pathname.match(MEETING_CODE);
  return match ? match[1].toLowerCase() : null;
}

export function detectCall(
  pathname: string,
  root: ParentNode,
  selectors: Selectors,
): { inCall: boolean; code: string | null } {
  const code = meetingCodeFromPath(pathname);
  const tiles = root.querySelectorAll(selectors.participant).length;
  return { inCall: code != null && tiles > 0, code };
}

/**
 * True when Meet shows its post-call screen ("Rejoin" / "Return to home screen") with no tiles.
 * Used to fast-path explicit call-end instead of waiting the full 5s `LEAVE_MS` grace period.
 */
export function isMeetPostCallScreen(root: ParentNode, selectors: Selectors): boolean {
  if (root.querySelectorAll(selectors.participant).length > 0) return false;
  const buttons = root.querySelectorAll("button, [role='button']");
  for (const button of Array.from(buttons)) {
    const text = button.textContent?.trim() ?? "";
    const label = button.getAttribute("aria-label")?.trim() ?? "";
    if (POST_CALL_ACTION.test(text) || POST_CALL_ACTION.test(label)) return true;
  }
  return false;
}

/**
 * True when an event target is (or sits inside) Meet's red Leave Call button.
 * Matches the language-independent `call_end` Material icon ligature first, then English aria-label.
 */
export function isMeetLeaveButton(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const button = target.closest("button, [role='button']");
  if (!button) return false;
  for (const icon of Array.from(button.querySelectorAll("i"))) {
    if (icon.children.length === 0 && icon.textContent?.trim() === "call_end") return true;
  }
  const label = button.getAttribute("aria-label") ?? "";
  return LEAVE_BUTTON_LABEL.test(label);
}
