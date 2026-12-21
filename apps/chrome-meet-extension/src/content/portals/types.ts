/** Amie for meetings — portal adapter contract for browser call DOM integrations. */

import type {
  CallLeaveReason,
  HeartbeatHealth,
  Participant,
  PortalId,
  SelectorOverride,
} from "../../protocol";
import type { TraceEvent } from "../trace";

export type PortalCallState = {
  inCall: boolean;
  meetingCode: string | null;
  /** Refined portal id when runtime context narrows it (e.g. `cal_com` vs `daily`). */
  portal: PortalId;
  /**
   * True when the portal explicitly detected the user leaving or the host ending the call
   * (e.g. Leave button click or post-call screen), allowing immediate `reason: "ended"`.
   */
  ended?: boolean;
};

export type PortalHooks = {
  /** Speaking state may have changed — publish speakers frame promptly. */
  onActivity: () => void;
  /** Participant tiles or call structure mutated — debounce roster + re-check call state. */
  onStructure: () => void;
  /** Local mic mute state may have changed. */
  onMicMaybeChanged: () => void;
  /** Explicit call-end observed (e.g. Leave button clicked). */
  onCallEnded: (reason: CallLeaveReason) => void;
  /** Report degraded DOM hook discovery or recovery. */
  onHealth: (status: "ok" | "degraded", reason?: string) => void;
  /** Record anonymized meter/activity trace event when tracing is enabled. */
  onTrace: (event: TraceEvent) => void;
};

export interface PortalSession {
  detectCall(): PortalCallState;
  readRoster(previous: Participant[]): Participant[];
  speakingIds(now: number): Set<string>;
  readMicMuted(): boolean | null;
  health(): HeartbeatHealth;
  /** Optional portal-specific selector overrides pushed from Amie `welcome`. */
  applySelectors?(override: SelectorOverride): void;
  /** Optional portal-specific leave reason for `pagehide` (e.g. `"ended"` if Leave was just clicked). */
  leaveReasonOnUnload?(): CallLeaveReason;
  stop(): void;
}

export interface CallPortal {
  readonly id: PortalId;
  matches(loc: Pick<Location, "hostname" | "pathname" | "search">, isTopFrame: boolean): boolean;
  start(doc: Document, loc: Location, hooks: PortalHooks): PortalSession;
}
