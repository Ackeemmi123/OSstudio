import { describe, expect, it } from "vitest";
import { feedbackNextStep, replyBy, replyState } from "./accessibility-feedback";

const at = (iso: string) => Date.parse(iso);

describe("accessibility feedback", () => {
  it("is due 14 days on, counted from the day in Helsinki", () => {
    expect(replyBy(at("2026-12-01T10:00:00Z"))).toBe("2026-12-15");
    // 23:30 on 1.12 in UTC is already 2.12 in Helsinki.
    expect(replyBy(at("2026-12-01T22:30:00Z"))).toBe("2026-12-16");
    // Across the change to summer time and the end of a month.
    expect(replyBy(at("2027-03-20T10:00:00Z"))).toBe("2027-04-03");
  });

  it("becomes a next step for the client, due four days before the last day, without the visitor's words", () => {
    const step = feedbackNextStep({ clientId: "client-test", siteName: "Koivuranta (TEST)", receivedMs: at("2026-12-01T10:00:00Z") });
    expect(step).toEqual({
      clientId: "client-test",
      title: "Accessibility feedback on Koivuranta (TEST): answered by 15.12.2026?",
      note: expect.stringContaining("within 14 days, so by 15.12.2026"),
      dueOn: "2026-12-11",
      dueTime: null,
    });
  });

  it("says where the answer stands", () => {
    const received = at("2026-12-01T10:00:00Z");
    expect(replyState(received, null, at("2026-12-05T10:00:00Z"))).toBe("open");
    expect(replyState(received, null, at("2026-12-11T10:00:00Z"))).toBe("due_soon");
    expect(replyState(received, null, at("2026-12-15T21:00:00Z"))).toBe("due_soon");
    expect(replyState(received, null, at("2026-12-15T22:30:00Z"))).toBe("overdue");
    expect(replyState(received, at("2026-12-15T12:00:00Z"), at("2026-12-20T10:00:00Z"))).toBe("answered");
    expect(replyState(received, at("2026-12-16T12:00:00Z"), at("2026-12-20T10:00:00Z"))).toBe("answered_late");
  });
});
