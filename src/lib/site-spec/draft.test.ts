import { describe, expect, it } from "vitest";
import { isDraftBuild } from "./draft";

describe("a draft link", () => {
  it("is a build of a version not approved yet, or made before it was approved", () => {
    expect(isDraftBuild({ createdAt: "2026-11-29T10:00:00Z" }, { approvedAt: null })).toBe(true);
    expect(isDraftBuild({ createdAt: "2026-11-29T10:00:00Z" }, { approvedAt: "2026-11-30T09:00:00Z" })).toBe(true);
  });

  it("is not a build made when the version was approved, or after", () => {
    expect(isDraftBuild({ createdAt: "2026-11-30T09:00:00Z" }, { approvedAt: "2026-11-30T09:00:00Z" })).toBe(false);
    expect(isDraftBuild({ createdAt: "2026-11-30T12:00:00Z" }, { approvedAt: "2026-11-30T09:00:00Z" })).toBe(false);
  });
});
