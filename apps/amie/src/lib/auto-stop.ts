import {
  DEFAULT_MEETING_TITLE,
  finishedMeetingTitle,
  meetingSkipsAutoSummary,
  type MeetingPatch,
  type MeetingRecord,
} from "./meetings";
import type { AutoStopReason } from "./transcript-types";
import { getMeeting, patchMeeting } from "../models/Meeting";

export function autoStopNoticeMessage(reason: AutoStopReason): string {
  switch (reason) {
    case "lidClosed":
      return "Meeting finished automatically because your MacBook lid was closed.";
    case "maxDurationReached":
      return "Meeting finished automatically after reaching the 2-hour limit.";
  }
}

export type FinalizeAutoStopDeps = {
  getMeeting: (id: string) => Promise<MeetingRecord | null>;
  patchMeeting: (id: string, payload: MeetingPatch) => Promise<MeetingRecord>;
};

const defaultDeps: FinalizeAutoStopDeps = {
  getMeeting,
  patchMeeting,
};

/**
 * Applies the same post-finish title and short-meeting check as a manual stop,
 * without overwriting a custom or LLM-generated title if one is already saved.
 */
export async function finalizeAutoStoppedMeeting(
  meetingId: string | null | undefined,
  deps: FinalizeAutoStopDeps = defaultDeps,
): Promise<{ meetingId: string | null; skipAutoSummary: boolean }> {
  if (!meetingId) {
    return { meetingId: null, skipAutoSummary: false };
  }

  let skipAutoSummary = false;
  try {
    const record = await deps.getMeeting(meetingId);
    const startedAt = record?.meeting.startedAt;
    const finishedAt = record?.meeting.finishedAt;
    if (record && startedAt != null && finishedAt != null) {
      skipAutoSummary = meetingSkipsAutoSummary(startedAt, finishedAt);
      if (record.meeting.title === DEFAULT_MEETING_TITLE) {
        await deps.patchMeeting(meetingId, {
          title: finishedMeetingTitle(startedAt, finishedAt),
        });
      }
    }
  } catch (e) {
    console.warn("Failed to finalize auto-stopped meeting", e);
  }

  return { meetingId, skipAutoSummary };
}
