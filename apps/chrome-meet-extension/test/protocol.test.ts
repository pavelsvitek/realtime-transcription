/** Google Meet extension speaker-tracking — shared `meet_bridge` protocol fixture. */
import { describe, expect, it } from "vitest";
import fixture from "../fixtures/meet_bridge/v1-frames.json";
import { parseClientMessage, parseServerMessage } from "../src/protocol";
import { applyContentEvent, emptyTab, remoteSpeakingNames, selfSpeakingNames } from "../src/sw-state";
import { backoffDelay, nextPort, portOrder } from "../src/transport";

describe("meet_bridge protocol fixture", () => {
  it("parses every client frame and the welcome", () => {
    for (const frame of [
      fixture.hello,
      fixture.call_joined,
      fixture.call_joined_cal,
      fixture.call_left,
      fixture.call_ended_cal,
      fixture.roster,
      fixture.speakers,
      fixture.heartbeat,
      fixture.mic,
      fixture.health,
    ]) {
      expect(parseClientMessage(frame)).not.toBeNull();
    }
    expect(parseServerMessage(JSON.stringify(fixture.welcome))?.type).toBe("welcome");
    expect(parseClientMessage({ type: "hello", protocol: 2 })).toBeNull();
    expect(
      parseClientMessage({
        type: "call",
        tab: "b1f:1",
        state: "left",
        reason: "bogus",
        observed_at: 1,
      }),
    ).toBeNull();
  });

  it("tries the last good port first and backs off", () => {
    expect(portOrder(47823)[0]).toBe(47823);
    expect(nextPort(null, 5)).toBe(47821);
    expect(backoffDelay(0)).toBe(1000);
    expect(backoffDelay(9)).toBe(10000);
  });

  it("resolves remote speaking names and drops self", () => {
    let tab = emptyTab("b1f:1");
    tab = applyContentEvent(tab, {
      type: "call",
      state: "joined",
      meeting_code: "abc-defg-hij",
      observed_at: 10,
    });
    tab = applyContentEvent(tab, {
      type: "roster",
      participants: [
        { id: "ada", name: "Ada Lovelace", self: false },
        { id: "sam", name: "Sam Rivera", self: false },
        { id: "me", name: "Pavel Svitek", self: true },
      ],
    });
    tab = applyContentEvent(tab, {
      type: "speakers",
      seq: 2,
      observed_at: 20,
      speaking: ["ada", "sam", "me"],
    });
    expect(tab.speaking).toEqual(["ada", "sam", "me"]);
    expect(remoteSpeakingNames([tab])).toEqual(["Ada Lovelace", "Sam Rivera"]);
    expect(selfSpeakingNames([tab])).toEqual(["Pavel Svitek"]);
    tab = applyContentEvent(tab, { type: "call", state: "left", meeting_code: null, observed_at: 30 });
    expect(tab.joined).toBe(false);
  });
});
