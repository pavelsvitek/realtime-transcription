/** Daily.co / Cal.com Video portal adapter implementing `CallPortal`. */

import type { CallLeaveReason, HeartbeatHealth, Participant } from "../../../protocol";
import { observedAt } from "../../time";
import { isLocalhostHost } from "../google-meet";
import type { CallPortal, PortalCallState, PortalSession } from "../types";
import {
  detectDailyCall,
  isDailyHost,
  isDailyLeaveButton,
  isDailyPostCallScreen,
} from "./call";
import { createDailyDetector } from "./detector";
import { watchDailyMeters, type DailyMeterWatch } from "./meters";
import { readDailyMicMuted } from "./mic";
import { readDailyRoster } from "./roster";

const EXPLICIT_LEAVE_WINDOW_MS = 5_000;

export const dailyPortal: CallPortal = {
  id: "daily",

  matches(loc, _isTopFrame) {
    if (isDailyHost(loc.hostname)) return true;
    // DEV fake Daily / Cal.com harness lives under `/daily/...` on localhost/127.0.0.1.
    if (isLocalhostHost(loc.hostname) && loc.pathname.startsWith("/daily")) return true;
    return false;
  },

  start(doc, loc, hooks): PortalSession {
    const detector = createDailyDetector();
    let explicitLeaveAt: number | null = null;
    let lastBordersKey = "";

    const meters: DailyMeterWatch = watchDailyMeters(
      doc,
      (sample) => {
        detector.onVolume(sample);
        hooks.onTrace({
          t: sample.at,
          participantId: sample.participantId,
          tokens: `scaleY(${sample.level.toFixed(4)})`,
        });
        hooks.onActivity();
      },
      (borders) => {
        detector.setActiveBorders(borders);
        const key = [...borders].sort().join(",");
        if (key !== lastBordersKey) {
          lastBordersKey = key;
          if (!meters.hasVolumeMeters()) hooks.onActivity();
        }
      },
      () => {
        hooks.onStructure();
        hooks.onMicMaybeChanged();
      },
    );

    const micObserver = new MutationObserver(() => hooks.onMicMaybeChanged());
    micObserver.observe(doc.documentElement, {
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "aria-label", "title"],
    });

    const onClick = (event: MouseEvent) => {
      if (isDailyLeaveButton(event.target)) {
        explicitLeaveAt = Date.now();
        hooks.onCallEnded("ended");
      }
    };
    doc.addEventListener("click", onClick, true);

    return {
      detectCall(): PortalCallState {
        const detected = detectDailyCall(doc, loc);
        if (detected.inCall) {
          explicitLeaveAt = null;
          return {
            inCall: true,
            meetingCode: detected.code,
            portal: detected.portal,
          };
        }
        const postCall = isDailyPostCallScreen(doc);
        const recentlyClickedLeave =
          explicitLeaveAt != null && Date.now() - explicitLeaveAt <= EXPLICIT_LEAVE_WINDOW_MS;
        return {
          inCall: false,
          meetingCode: detected.code,
          portal: detected.portal,
          ended: postCall || recentlyClickedLeave,
        };
      },

      readRoster(previous: Participant[]): Participant[] {
        return readDailyRoster(doc, previous);
      },

      speakingIds(now: number): Set<string> {
        return detector.speaking(now, { hasVolumeMeters: meters.hasVolumeMeters() });
      },

      readMicMuted(): boolean | null {
        return readDailyMicMuted(doc);
      },

      health(): HeartbeatHealth {
        const last = meters.lastChangeAt();
        return {
          meters: meters.meterCount(),
          last_meter_change_ms_ago: last == null ? null : Math.max(0, Math.round(observedAt() - last)),
          selectors: meters.hasVolumeMeters() ? "default" : "discovered",
        };
      },

      leaveReasonOnUnload(): CallLeaveReason {
        if (explicitLeaveAt != null && Date.now() - explicitLeaveAt <= EXPLICIT_LEAVE_WINDOW_MS) {
          return "ended";
        }
        return "closed";
      },

      stop() {
        meters.stop();
        micObserver.disconnect();
        doc.removeEventListener("click", onClick, true);
      },
    };
  },
};
