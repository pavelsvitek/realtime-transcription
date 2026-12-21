/** Amie for meetings — multi-portal manifest, multi-frame SW state, and Meet leave signals. */
import { describe, expect, it } from "vitest";
import { buildContentScripts } from "../scripts/portals-manifest.mjs";
import { isMeetLeaveButton, isMeetPostCallScreen } from "../src/content/portals/google-meet/call";
import { DEFAULT_SELECTORS } from "../src/content/portals/google-meet/selectors";
import {
  activePortals,
  applyContentEvent,
  emptyTab,
  frameStorageKey,
  wireTabKey,
} from "../src/sw-state";

describe("Google Meet explicit call-end detection", () => {
  it("detects Leave Call button by call_end icon ligature or aria-label", () => {
    document.body.innerHTML = `
      <button id="icon-leave"><i class="google-symbols">call_end</i></button>
      <button id="label-leave" aria-label="Leave call"><span>Hang up</span></button>
      <button id="mic" aria-label="Turn off microphone"><i class="google-symbols">mic</i></button>
    `;
    expect(isMeetLeaveButton(document.querySelector("#icon-leave i"))).toBe(true);
    expect(isMeetLeaveButton(document.querySelector("#label-leave span"))).toBe(true);
    expect(isMeetLeaveButton(document.querySelector("#mic"))).toBe(false);
  });

  it("detects Meet post-call screen only when participant tiles are gone", () => {
    document.body.innerHTML = `
      <div data-participant-id="spaces/a/devices/1"></div>
      <button>Rejoin</button>
    `;
    expect(isMeetPostCallScreen(document, DEFAULT_SELECTORS)).toBe(false);

    document.body.innerHTML = `
      <h1>You left the meeting</h1>
      <button>Rejoin</button>
      <button>Return to home screen</button>
    `;
    expect(isMeetPostCallScreen(document, DEFAULT_SELECTORS)).toBe(true);
  });
});

describe("multi-frame SW tab keys and active portals", () => {
  it("isolates subframe ports in the same tab and tracks active portals", () => {
    expect(frameStorageKey(12, 0)).toBe("12:0");
    expect(frameStorageKey(12, 4)).toBe("12:4");
    expect(wireTabKey("inst", 12, 0)).toBe("inst:12");
    expect(wireTabKey("inst", 12, 4)).toBe("inst:12:4");

    let meet = emptyTab(wireTabKey("inst", 10, 0));
    meet = applyContentEvent(meet, {
      type: "call",
      state: "joined",
      meeting_code: "abc-defg-hij",
      portal: "google_meet",
      observed_at: 100,
    });
    let cal = emptyTab(wireTabKey("inst", 12, 4));
    cal = applyContentEvent(cal, {
      type: "call",
      state: "joined",
      meeting_code: "scfiKTzPAQHXBWQKq4nqTi",
      portal: "cal_com",
      observed_at: 200,
    });

    expect(activePortals([meet, cal])).toEqual(["cal_com", "google_meet"]);

    cal = applyContentEvent(cal, {
      type: "call",
      state: "left",
      meeting_code: null,
      portal: "cal_com",
      reason: "ended",
      observed_at: 300,
    });
    expect(activePortals([meet, cal])).toEqual(["google_meet"]);
  });
});

describe("declarative portal manifest generation", () => {
  it("scopes all_frames per portal and strips localhost in store builds", () => {
    const storeScripts = buildContentScripts({ store: true });
    expect(storeScripts).toHaveLength(2);
    expect(storeScripts[0]).toMatchObject({
      matches: ["https://meet.google.com/*"],
      all_frames: false,
    });
    expect(storeScripts[1]).toMatchObject({
      matches: ["https://*.daily.co/*"],
      all_frames: true,
    });
    const storeMatches = storeScripts.flatMap((entry) => entry.matches);
    expect(storeMatches.some((match) => /localhost|127\.0\.0\.1/.test(match))).toBe(false);

    const devScripts = buildContentScripts({ store: false });
    expect(devScripts).toHaveLength(3);
    expect(devScripts[2].all_frames).toBe(true);
  });
});
