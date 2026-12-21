/** Amie for meetings — shared content-script runtime driving any `CallPortal`. */

import {
  PORT_NAME,
  type CallLeaveReason,
  type ContentEvent,
  type Participant,
  type PortalId,
  type SelectorOverride,
} from "../protocol";
import type { CallPortal, PortalSession } from "./portals/types";
import { observedAt } from "./time";
import { anonymizeTrace, type TraceEvent } from "./trace";

export const LEAVE_MS = 5_000;

export function startPortalRuntime(portal: CallPortal, doc: Document = document, loc: Location = location) {
  let port: chrome.runtime.Port | null = null;
  let joined = false;
  let lastPortal: PortalId = portal.id;
  let lastMeetingCode: string | null = null;
  let seq = 0;
  let lastSpeakingKey = "";
  let missingSince: number | null = null;
  let tracing = false;
  let rosterTimer: number | null = null;
  const trace: TraceEvent[] = [];
  let participants: Participant[] = [];
  let micMuted: boolean | null = null;

  let session: PortalSession | null = null;

  function connectPort() {
    if (port) return;
    const next = chrome.runtime.connect({ name: PORT_NAME });
    port = next;
    next.onMessage.addListener(onControl);
    next.onDisconnect.addListener(() => {
      if (port === next) port = null;
      // Re-announce the call if the MV3 service worker restarted mid-call.
      if (joined) window.setTimeout(() => syncCall(true), 500);
    });
  }

  function post(message: ContentEvent) {
    connectPort();
    try {
      port?.postMessage(message);
    } catch {
      port = null;
    }
  }

  function onControl(message: unknown) {
    if (!message || typeof message !== "object") return;
    const control = message as { type?: string; enabled?: boolean; selectors?: SelectorOverride };
    if (control.type === "selectors" && control.selectors) {
      session?.applySelectors?.(control.selectors);
    } else if (control.type === "trace") {
      tracing = Boolean(control.enabled);
      if (tracing) trace.length = 0;
    } else if (control.type === "trace-dump") {
      post({
        type: "trace-dump",
        payload: anonymizeTrace(
          trace,
          participants.map((participant) => ({ id: participant.id, name: participant.name })),
        ),
      });
    }
  }

  function publishSpeaking(heartbeat: boolean) {
    if (!session) return;
    const now = observedAt();
    const speaking = [...session.speakingIds(now)].sort();
    const key = speaking.join("\n");
    if (key !== lastSpeakingKey) {
      lastSpeakingKey = key;
      seq += 1;
      post({ type: "speakers", seq, observed_at: now, speaking });
    }
    if (!heartbeat) return;
    seq += 1;
    post({
      type: "heartbeat",
      seq,
      observed_at: now,
      speaking,
      visibility: doc.visibilityState === "visible" ? "visible" : "hidden",
      health: session.health(),
      mic_muted: micMuted,
    });
  }

  function syncMic() {
    if (!session) return;
    const next = session.readMicMuted();
    if (next == null || next === micMuted) return;
    micMuted = next;
    if (joined) post({ type: "mic", muted: next });
  }

  function refreshRoster() {
    if (!session) return;
    participants = session.readRoster(participants);
  }

  function scheduleRoster() {
    if (rosterTimer != null) window.clearTimeout(rosterTimer);
    rosterTimer = window.setTimeout(() => {
      rosterTimer = null;
      refreshRoster();
      if (joined) post({ type: "roster", participants });
    }, 250);
  }

  function announcePresence(portalId: PortalId, code: string | null) {
    post({
      type: "call",
      state: "joined",
      meeting_code: code,
      portal: portalId,
      observed_at: observedAt(),
    });
    refreshRoster();
    post({ type: "roster", participants });
  }

  function leaveCall(reason: CallLeaveReason, code: string | null) {
    if (!joined) return;
    joined = false;
    missingSince = null;
    lastSpeakingKey = "";
    micMuted = null;
    post({
      type: "call",
      state: "left",
      meeting_code: code ?? lastMeetingCode,
      portal: lastPortal,
      reason,
      observed_at: observedAt(),
    });
    // Disconnect the content port after giving the message a chance to flush,
    // so an idle post-call tab does not hold an open port.
    const activePort = port;
    port = null;
    if (activePort) {
      window.setTimeout(() => {
        try {
          activePort.disconnect();
        } catch {
          // Port already closed.
        }
      }, 100);
    }
  }

  function syncCall(heartbeat: boolean) {
    if (!session) return;
    syncMic();
    const detected = session.detectCall();
    lastPortal = detected.portal;
    if (detected.inCall) {
      missingSince = null;
      lastMeetingCode = detected.meetingCode;
      const fresh = !joined;
      if (fresh) joined = true;
      if (fresh || heartbeat) announcePresence(detected.portal, detected.meetingCode);
      publishSpeaking(heartbeat);
      return;
    }
    if (!joined) return;
    if (detected.ended) {
      leaveCall("ended", detected.meetingCode);
      return;
    }
    if (missingSince == null) missingSince = Date.now();
    if (Date.now() - missingSince < LEAVE_MS) return;
    leaveCall("left", detected.meetingCode);
  }

  session = portal.start(doc, loc, {
    onActivity() {
      if (joined) publishSpeaking(false);
    },
    onStructure() {
      scheduleRoster();
      syncCall(false);
    },
    onMicMaybeChanged() {
      syncMic();
    },
    onCallEnded(reason) {
      if (joined) leaveCall(reason, lastMeetingCode);
    },
    onHealth(status, reason) {
      if (joined) post({ type: "health", status, reason });
    },
    onTrace(event) {
      if (tracing) trace.push(event);
    },
  });

  participants = session.readRoster([]);
  const heartbeatTimer = window.setInterval(() => syncCall(true), 1_000);
  const onPageHide = () => {
    if (!joined) return;
    const reason = session?.leaveReasonOnUnload?.() ?? "closed";
    joined = false;
    post({
      type: "call",
      state: "left",
      meeting_code: lastMeetingCode,
      portal: lastPortal,
      reason,
      observed_at: observedAt(),
    });
  };
  window.addEventListener("pagehide", onPageHide);
  syncCall(false);

  return {
    stop() {
      window.clearInterval(heartbeatTimer);
      if (rosterTimer != null) window.clearTimeout(rosterTimer);
      window.removeEventListener("pagehide", onPageHide);
      session?.stop();
      port?.disconnect();
      port = null;
    },
  };
}
