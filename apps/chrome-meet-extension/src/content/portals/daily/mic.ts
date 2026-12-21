/** Daily.co / Cal.com Video portal — local user's mic mute state. */

const UNMUTE_LABEL = /\b(unmute|turn on (the )?(mic|microphone))\b/i;
const MUTE_LABEL = /\b(mute|turn off (the )?(mic|microphone))\b/i;
const IGNORE_LABEL = /\b(no mic|select speakers|microphone settings|audio settings)\b/i;

/**
 * `true` muted, `false` unmuted, `null` when unknown (fail-open: never silences user).
 *
 * Primary: Daily marks the local tile's mic indicator (`div.tile.local div.mic`) with `.muted`.
 * Fallback (e.g. if self-view is hidden): inspects the bottom tray Mute / Unmute button.
 */
export function readDailyMicMuted(root: ParentNode): boolean | null {
  const localMic = root.querySelector("div.tile.local div.mic");
  if (localMic) {
    return localMic.classList.contains("muted");
  }

  const buttons = root.querySelectorAll("button, [role='button']");
  for (const button of Array.from(buttons)) {
    const label = [
      button.getAttribute("aria-label") ?? "",
      button.getAttribute("title") ?? "",
      button.textContent?.trim() ?? "",
    ]
      .filter(Boolean)
      .join(" ");
    if (!label || IGNORE_LABEL.test(label)) continue;
    // Check "unmute" first because "unmute" contains "mute" only as a suffix, and word boundary guards it.
    if (UNMUTE_LABEL.test(label)) return true;
    if (MUTE_LABEL.test(label)) return false;
  }
  return null;
}
