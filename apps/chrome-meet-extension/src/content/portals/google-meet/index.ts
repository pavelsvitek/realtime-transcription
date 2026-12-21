/** Google Meet portal adapter implementing `CallPortal`. */

import type { CallLeaveReason, HeartbeatHealth, Participant, SelectorOverride } from "../../../protocol";
import { observedAt } from "../../time";
import type { CallPortal, PortalCallState, PortalSession } from "../types";
import { detectCall, isMeetLeaveButton, isMeetPostCallScreen, meetingCodeFromPath } from "./call";
import { createDetector } from "./detector";
import { watchMeters, type MeterWatch } from "./meters";
import { readMicMuted } from "./mic";
import { readRoster } from "./roster";
import { DEFAULT_SELECTORS, selectorsFromOverride, type Selectors } from "./selectors";
import { selfIdFromCorrelation } from "./self";

const EXPLICIT_LEAVE_WINDOW_MS = 5_000;

export function isLocalhostHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export const googleMeetPortal: CallPortal = {
  id: "google_meet",

  matches(loc, isTopFrame) {
    if (!isTopFrame) return false;
    if (loc.hostname === "meet.google.com") return true;
    // DEV fake Meet runs on localhost/127.0.0.1 with Meet room paths (not `/daily/...`).
    if (isLocalhostHost(loc.hostname) && !loc.pathname.startsWith("/daily")) {
      return meetingCodeFromPath(loc.pathname) != null || loc.pathname === "/";
    }
    return false;
  },

  start(doc, loc, hooks): PortalSession {
    let selectors: Selectors = { ...DEFAULT_SELECTORS };
    const detector = createDetector();
    const toolbarChanges: number[] = [];
    const participantChanges = new Map<string, number[]>();
    let meters: MeterWatch | null = null;
    /** Self picked by toolbar-meter timing. A guess: a DOM marker always replaces it. */
    let correlatedSelfId: string | null = null;
    let explicitLeaveAt: number | null = null;

    const rememberChange = (id: string | null, at: number) => {
      const bucket = id == null ? toolbarChanges : (participantChanges.get(id) ?? []);
      bucket.push(at);
      const trimmed = bucket.slice(-32);
      if (id == null) {
        toolbarChanges.length = 0;
        toolbarChanges.push(...trimmed);
        return;
      }
      participantChanges.set(id, trimmed);
    };

    const restartMeters = () => {
      meters?.stop();
      meters = watchMeters(
        doc,
        () => selectors,
        (hit) => {
          rememberChange(hit.participantId, hit.at);
          if (hit.participantId) {
            detector.onMeter({
              participantId: hit.participantId,
              meterId: hit.meterId,
              at: hit.at,
              tokens: hit.tokens,
            });
            hooks.onTrace({ t: hit.at, participantId: hit.participantId, tokens: hit.tokens });
            hooks.onActivity();
          }
        },
        () => {
          hooks.onStructure();
        },
        (meterSelector) => {
          selectors = { ...selectors, meter: meterSelector };
          hooks.onHealth("degraded", "meter-discovered");
          restartMeters();
        },
      );
    };

    const micObserver = new MutationObserver(() => hooks.onMicMaybeChanged());
    micObserver.observe(doc.documentElement, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-is-muted", "aria-label"],
    });

    const onClick = (event: MouseEvent) => {
      if (isMeetLeaveButton(event.target)) {
        explicitLeaveAt = Date.now();
        hooks.onCallEnded("ended");
      }
    };
    doc.addEventListener("click", onClick, true);

    restartMeters();

    return {
      detectCall(): PortalCallState {
        const detected = detectCall(loc.pathname, doc, selectors);
        if (detected.inCall) {
          explicitLeaveAt = null;
          return { inCall: true, meetingCode: detected.code, portal: "google_meet" };
        }
        const postCall = isMeetPostCallScreen(doc, selectors);
        const recentlyClickedLeave =
          explicitLeaveAt != null && Date.now() - explicitLeaveAt <= EXPLICIT_LEAVE_WINDOW_MS;
        return {
          inCall: false,
          meetingCode: detected.code,
          portal: "google_meet",
          ended: postCall || recentlyClickedLeave,
        };
      },

      readRoster(previous: Participant[]): Participant[] {
        // Strip previous correlated guess before re-reading so a false guess never sticks.
        const cleaned = previous.map((participant) =>
          participant.id === correlatedSelfId ? { ...participant, self: false } : participant,
        );
        let participants = readRoster(doc, selectors, cleaned);
        if (participants.some((participant) => participant.self)) {
          correlatedSelfId = null;
          return participants;
        }
        correlatedSelfId = selfIdFromCorrelation(toolbarChanges, participantChanges);
        if (!correlatedSelfId) return participants;
        participants = participants.map((participant) =>
          participant.id === correlatedSelfId ? { ...participant, self: true } : participant,
        );
        return participants;
      },

      speakingIds(now: number): Set<string> {
        return detector.speaking(now);
      },

      readMicMuted(): boolean | null {
        return readMicMuted(doc);
      },

      health(): HeartbeatHealth {
        const last = meters?.lastChangeAt() ?? null;
        return {
          meters: meters?.meterCount() ?? 0,
          last_meter_change_ms_ago: last == null ? null : Math.max(0, Math.round(observedAt() - last)),
          selectors: meters?.usingDiscoveredSelector() ? "discovered" : "default",
        };
      },

      applySelectors(override: SelectorOverride) {
        selectors = selectorsFromOverride(override);
        restartMeters();
        hooks.onStructure();
      },

      leaveReasonOnUnload(): CallLeaveReason {
        if (explicitLeaveAt != null && Date.now() - explicitLeaveAt <= EXPLICIT_LEAVE_WINDOW_MS) {
          return "ended";
        }
        return "closed";
      },

      stop() {
        meters?.stop();
        micObserver.disconnect();
        doc.removeEventListener("click", onClick, true);
      },
    };
  },
};
