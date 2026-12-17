import { describe, expect, it, vi } from "vitest";
import { autoStopNoticeMessage, finalizeAutoStoppedMeeting } from "./auto-stop";
import { DEFAULT_MEETING_TITLE, type MeetingRecord } from "./meetings";

function makeRecord(overrides: Partial<MeetingRecord["meeting"]> = {}): MeetingRecord {
  const startedAt = new Date(2026, 8, 21, 14, 0, 0).getTime();
  return {
    meeting: {
      id: "m1",
      startedAt,
      finishedAt: startedAt + 30 * 60_000,
      title: DEFAULT_MEETING_TITLE,
      teaser: null,
      summary: null,
      status: "finished",
      context: null,
      ...overrides,
    },
    segments: [],
  };
}

describe("autoStopNoticeMessage", () => {
  it("explains lid close auto-finish", () => {
    expect(autoStopNoticeMessage("lidClosed")).toContain("MacBook lid was closed");
  });

  it("explains 2-hour hard cap auto-finish", () => {
    expect(autoStopNoticeMessage("maxDurationReached")).toContain("2-hour limit");
  });
});

describe("finalizeAutoStoppedMeeting", () => {
  it("names an untitled finished meeting and computes skipAutoSummary", async () => {
    const record = makeRecord();
    const getMeeting = vi.fn().mockResolvedValue(record);
    const patchMeeting = vi.fn().mockResolvedValue(record);

    const result = await finalizeAutoStoppedMeeting("m1", {
      getMeeting,
      patchMeeting,
    });

    expect(result).toEqual({ meetingId: "m1", skipAutoSummary: false });
    expect(patchMeeting).toHaveBeenCalledWith("m1", {
      title: "30-mins meeting at 2pm",
    });
  });

  it("flags short meetings under 5 minutes", async () => {
    const startedAt = new Date(2026, 8, 21, 9, 0, 0).getTime();
    const record = makeRecord({
      startedAt,
      finishedAt: startedAt + 2 * 60_000,
    });
    const getMeeting = vi.fn().mockResolvedValue(record);
    const patchMeeting = vi.fn().mockResolvedValue(record);

    const result = await finalizeAutoStoppedMeeting("m1", {
      getMeeting,
      patchMeeting,
    });

    expect(result).toEqual({ meetingId: "m1", skipAutoSummary: true });
    expect(patchMeeting).toHaveBeenCalledWith("m1", {
      title: "2-mins meeting at 9am",
    });
  });

  it("preserves a custom or LLM-generated title", async () => {
    const record = makeRecord({ title: "Q3 Roadmap Review" });
    const getMeeting = vi.fn().mockResolvedValue(record);
    const patchMeeting = vi.fn().mockResolvedValue(record);

    const result = await finalizeAutoStoppedMeeting("m1", {
      getMeeting,
      patchMeeting,
    });

    expect(result).toEqual({ meetingId: "m1", skipAutoSummary: false });
    expect(patchMeeting).not.toHaveBeenCalled();
  });

  it("returns null meetingId cleanly when omitted", async () => {
    const getMeeting = vi.fn();
    const patchMeeting = vi.fn();

    const result = await finalizeAutoStoppedMeeting(undefined, {
      getMeeting,
      patchMeeting,
    });

    expect(result).toEqual({ meetingId: null, skipAutoSummary: false });
    expect(getMeeting).not.toHaveBeenCalled();
    expect(patchMeeting).not.toHaveBeenCalled();
  });
});
