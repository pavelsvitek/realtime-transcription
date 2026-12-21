/** Amie for meetings — Daily.co / Cal.com Video portal unit tests. */
import { describe, expect, it } from "vitest";
import {
  detectDailyCall,
  isDailyLeaveButton,
  isDailyPostCallScreen,
  portalAndCodeFromLocation,
} from "../src/content/portals/daily/call";
import {
  createDailyDetector,
  DAILY_HANGOVER_MS,
  DAILY_HELD_MAX_MS,
  parseScaleY,
  VOLUME_THRESHOLD,
} from "../src/content/portals/daily/detector";
import { readDailyMicMuted } from "../src/content/portals/daily/mic";
import { readDailyRoster } from "../src/content/portals/daily/roster";
import { resolvePortal } from "../src/content/portals/registry";

const FAIZ = "5b73e7a0-7e94-4862-b1e6-e02f6fa0e7c8";
const PAVEL = "d2d4618e-53da-4f9a-865d-59749a900bea";
const LOCAL = "b85628cc-6792-4f0c-84f7-75b380886f64";

describe("portal routing and Daily/Cal.com URL resolution", () => {
  it("resolves Meet top-frame only, Daily in iframes and top-frame, and ignores outer Cal.com shell", () => {
    expect(
      resolvePortal({ hostname: "meet.google.com", pathname: "/abc-defg-hij", search: "" }, true)?.id,
    ).toBe("google_meet");
    expect(
      resolvePortal({ hostname: "meet.google.com", pathname: "/abc-defg-hij", search: "" }, false),
    ).toBeNull();
    expect(
      resolvePortal({ hostname: "app.cal.com", pathname: "/video/scfiKTzPAQHXBWQKq4nqTi", search: "" }, true),
    ).toBeNull();
    expect(
      resolvePortal(
        {
          hostname: "meetco.daily.co",
          pathname: "/ET3L45zGjoOBfxtyEgWn",
          search: "?embHref=https%3A%2F%2Fapp.cal.com%2Fvideo%2FscfiKTzPAQHXBWQKq4nqTi",
        },
        false,
      )?.id,
    ).toBe("daily");
    expect(
      resolvePortal({ hostname: "127.0.0.1", pathname: "/daily/cal-test", search: "" }, true)?.id,
    ).toBe("daily");
    expect(
      resolvePortal({ hostname: "127.0.0.1", pathname: "/abc-defg-hij", search: "" }, true)?.id,
    ).toBe("google_meet");
  });

  it("identifies Cal.com from embHref or meetco.daily.co and falls back to Daily", () => {
    expect(
      portalAndCodeFromLocation({
        hostname: "meetco.daily.co",
        pathname: "/ET3L45zGjoOBfxtyEgWn",
        search: "?t=jwt&embHref=https%3A%2F%2Fapp.cal.com%2Fvideo%2FscfiKTzPAQHXBWQKq4nqTi",
      }),
    ).toEqual({ portal: "cal_com", code: "scfiKTzPAQHXBWQKq4nqTi" });

    expect(
      portalAndCodeFromLocation({
        hostname: "meetco.daily.co",
        pathname: "/ET3L45zGjoOBfxtyEgWn",
        search: "",
      }),
    ).toEqual({ portal: "cal_com", code: "ET3L45zGjoOBfxtyEgWn" });

    expect(
      portalAndCodeFromLocation({
        hostname: "acme.daily.co",
        pathname: "/weekly-sync",
        search: "",
      }),
    ).toEqual({ portal: "daily", code: "weekly-sync" });
  });
});

describe("Daily/Cal.com call detection and leave signals", () => {
  it("distinguishes haircheck lobby, active call, and post-call screen", () => {
    const loc = {
      hostname: "meetco.daily.co",
      pathname: "/ET3L45zGjoOBfxtyEgWn",
      search: "?embHref=https%3A%2F%2Fapp.cal.com%2Fvideo%2FscfiKTzPAQHXBWQKq4nqTi",
    };

    document.body.innerHTML = `<div class="haircheck"><div class="setup"></div></div>`;
    expect(detectDailyCall(document, loc).inCall).toBe(false);
    expect(isDailyPostCallScreen(document)).toBe(false);

    document.body.innerHTML = `
      <div class="call">
        <div class="main">
          <div id="${FAIZ}" class="jsx-1 tile contain"></div>
        </div>
      </div>
    `;
    expect(detectDailyCall(document, loc)).toEqual({
      inCall: true,
      code: "scfiKTzPAQHXBWQKq4nqTi",
      portal: "cal_com",
    });

    document.body.innerHTML = `
      <div class="left-screen">
        <h2>You've left the call</h2>
        <button>Rejoin</button>
      </div>
    `;
    expect(detectDailyCall(document, loc).inCall).toBe(false);
    expect(isDailyPostCallScreen(document)).toBe(true);
  });

  it("matches Daily Leave button clicks and ignores unrelated buttons", () => {
    document.body.innerHTML = `
      <button id="leave" aria-label="Leave"><span>Leave</span></button>
      <button id="mute" aria-label="Mute microphone">Mute</button>
    `;
    expect(isDailyLeaveButton(document.querySelector("#leave span"))).toBe(true);
    expect(isDailyLeaveButton(document.querySelector("#mute"))).toBe(false);
  });
});

describe("Daily/Cal.com roster reader", () => {
  it("deduplicates Speaker view active tile, reads noVideo local tile, and parses People sidebar", () => {
    document.body.innerHTML = `
      <div class="call">
        <div class="main">
          <div class="speaker">
            <div class="active">
              <div id="${FAIZ}" class="jsx-1 tile contain">
                <div class="content">
                  <video data-local="false" data-session-id="${FAIZ}"></video>
                  <div class="tile-info"><div class="info"><div class="name">Faiz Sayyad</div></div></div>
                  <div role="presentation" class="activeBorder"></div>
                </div>
              </div>
            </div>
            <div class="sidebar">
              <div class="fixed">
                <div id="${LOCAL}" class="jsx-1 tile contain local noVideo">
                  <div class="content">
                    <div class="noVideo"><strong>DOM Inspector (You)</strong></div>
                  </div>
                </div>
              </div>
              <div class="participants">
                <div class="row" data-index="0">
                  <div id="${FAIZ}" class="jsx-1 tile contain">
                    <div class="content">
                      <div class="tile-info"><div class="info"><div class="name">Faiz Sayyad</div></div></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="people">
          <div class="participant-row">
            <div class="participant-name-container"><p class="robots-display-name">Pavel Svitek</p></div>
            <div class="actions"><button id="${PAVEL}-actions-btn"></button></div>
          </div>
        </div>
      </div>
    `;

    expect(readDailyRoster(document, [])).toEqual([
      { id: FAIZ, name: "Faiz Sayyad", self: false },
      { id: LOCAL, name: "DOM Inspector", self: true },
      { id: PAVEL, name: "Pavel Svitek", self: false },
    ]);
  });
});

describe("Daily/Cal.com speaking detector", () => {
  it("parses scaleY values including scientific notation", () => {
    expect(parseScaleY("scaleY(0.0893367)")).toBeCloseTo(0.0893367);
    expect(parseScaleY("transform: scaleY(0.000316979);")).toBeCloseTo(0.000316979);
    expect(parseScaleY("scaleY(1.5e-1)")).toBeCloseTo(0.15);
    expect(parseScaleY("scaleY(0)")).toBe(0);
    expect(parseScaleY("translateX(10px)")).toBeNull();
  });

  it("ignores quiet floor, detects overlapping speakers, hangs over, and clears cleanly", () => {
    const detector = createDailyDetector();
    detector.onVolume({ participantId: PAVEL, level: 0.0003, at: 1_000 });
    detector.onVolume({ participantId: FAIZ, level: 0.14, at: 1_000 });
    expect([...detector.speaking(1_050, { hasVolumeMeters: true })]).toEqual([FAIZ]);

    // Overlapping second remote speaker
    detector.onVolume({ participantId: PAVEL, level: VOLUME_THRESHOLD + 0.05, at: 1_100 });
    expect([...detector.speaking(1_150, { hasVolumeMeters: true })].sort()).toEqual([FAIZ, PAVEL].sort());

    // Faiz drops to quiet floor — stays active through hangover then clears
    detector.onVolume({ participantId: FAIZ, level: 0.0002, at: 1_200 });
    expect(detector.speaking(1_200 + DAILY_HANGOVER_MS - 100, { hasVolumeMeters: true }).has(FAIZ)).toBe(true);
    expect(detector.speaking(1_200 + DAILY_HANGOVER_MS + 10, { hasVolumeMeters: true }).has(FAIZ)).toBe(false);

    // Frozen high sample does not pin Pavel forever if mutations stop
    expect(
      detector.speaking(1_100 + DAILY_HELD_MAX_MS + DAILY_HANGOVER_MS + 10, { hasVolumeMeters: true }).has(PAVEL),
    ).toBe(false);
  });

  it("falls back to activeBorder only when no volume meters exist", () => {
    const detector = createDailyDetector();
    detector.onVolume({ participantId: FAIZ, level: 0.0002, at: 1_000 });
    detector.setActiveBorders([FAIZ]);

    // Volume meters present: sticky activeBorder does NOT falsely mark silent Faiz speaking
    expect([...detector.speaking(1_100, { hasVolumeMeters: true })]).toEqual([]);
    // Volume meters absent: fallback uses activeBorder
    expect([...detector.speaking(1_100, { hasVolumeMeters: false })]).toEqual([FAIZ]);
  });
});

describe("Daily/Cal.com mic mute reader", () => {
  it("reads local tile mic muted class first and falls back to tray button", () => {
    document.body.innerHTML = `
      <div class="tile local"><div class="tile-info"><div class="info"><div class="mic muted"></div></div></div></div>
    `;
    expect(readDailyMicMuted(document)).toBe(true);

    document.body.innerHTML = `
      <div class="tile local"><div class="tile-info"><div class="info"><div class="mic"></div></div></div></div>
    `;
    expect(readDailyMicMuted(document)).toBe(false);

    document.body.innerHTML = `<button aria-label="Unmute microphone">Unmute</button>`;
    expect(readDailyMicMuted(document)).toBe(true);

    document.body.innerHTML = `<button aria-label="Mute microphone">Mute</button>`;
    expect(readDailyMicMuted(document)).toBe(false);

    document.body.innerHTML = `
      <button aria-label="No mic">No mic</button>
      <button aria-label="Select speakers and microphone">Audio</button>
    `;
    expect(readDailyMicMuted(document)).toBeNull();
  });
});
