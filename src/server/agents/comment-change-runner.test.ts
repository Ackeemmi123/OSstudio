/** Comment to change, with the test provider and an in-memory store. Every client, name and text is invented. */
import { describe, expect, it } from "vitest";
import { commentChangeResultOf } from "@/lib/agents/contract";
import { buildNewClient } from "@/lib/domain/clients";
import { testDeps } from "@/lib/domain/test-helpers";
import type { Client, SiteSpecRecord } from "@/lib/domain/types";
import { applyCommentProposal, type CommentChangeInput } from "@/lib/site-spec/comment-change";
import { kivikkoSpec, MEETING_NOTES } from "@/lib/site-spec/comment-change.fixtures";
import { runCommentChange, type CommentChangeStore, type StoredComment } from "./comment-change-runner";
import { FixtureModel } from "./fixture-model";
import type { ModelAnswer } from "./model";
import { MemoryStore, NOW } from "./testing/memory-store";

class ChangeStore extends MemoryStore implements CommentChangeStore {
  record: SiteSpecRecord | null = null;
  comments: StoredComment[] = [];
  async loadSpec(specId: string) {
    return this.record && this.record.id === specId ? this.record : null;
  }
  async loadComment(commentId: string) {
    return this.comments.find((c) => c.id === commentId) ?? null;
  }
}

/** The stub that answers each meeting note as a model would (comment-change.fixtures.ts). */
class MeetingModel extends FixtureModel {
  calls = 0;
  async proposeChange(input: CommentChangeInput): Promise<ModelAnswer> {
    this.calls++;
    const note = MEETING_NOTES.find((n) => n.comment.body === input.comment.body)!;
    return { output: note.answer, usage: { inputTokens: 1200, outputTokens: 180, cacheReadTokens: 0, cacheWriteTokens: 0 }, servedBy: this.model };
  }
}

function setup() {
  const client: Client = buildNewClient({ name: "Kivikko Rakennusperintö (TEST)", sourceType: "email" }, testDeps()).client;
  const store = new ChangeStore(client, [], { id: "design", taskType: "design.comment_change" });
  store.record = {
    id: "spec-1",
    clientId: client.id,
    projectId: "project-1",
    version: 2,
    basedOn: null,
    status: "draft",
    spec: kivikkoSpec(),
    createdBy: { kind: "human", name: "Alex" },
    submittedBy: null,
    submittedAt: null,
    approvedBy: null,
    approvedAt: null,
    reviewNote: null,
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-20T10:00:00.000Z",
  };
  store.comments = MEETING_NOTES.map((n) => ({ ...n.comment, clientId: client.id, specId: "spec-1", status: "open" as const }));
  return store;
}

const propose = (store: ChangeStore, commentId: string, overrides: Partial<Parameters<typeof runCommentChange>[0]> = {}) =>
  runCommentChange({ store, model: new MeetingModel(), commentId, specId: "spec-1", requestedBy: "user-1", timeoutMs: 5_000, capMicros: 25_000_000, now: () => NOW, ...overrides });

describe("runCommentChange", () => {
  it("stores the checked proposal on the run, for a person to apply, and changes nothing", async () => {
    const store = setup();
    const before = JSON.stringify(store.record!.spec);
    const outcome = await propose(store, MEETING_NOTES[0].comment.id);
    const run = outcome.body.run!;
    expect(run).toMatchObject({ agentId: "design", taskType: "design.comment_change", status: "needs_approval" });
    const result = commentChangeResultOf(run)!;
    expect(result).toMatchObject({ commentId: MEETING_NOTES[0].comment.id, specId: "spec-1", specVersion: 2 });
    expect(result.changes).toHaveLength(2);
    expect(JSON.stringify(store.record!.spec)).toBe(before);
    expect(store.events).toEqual(["agent.run_started", "agent.run_completed"]);
  });

  it("takes all five meeting notes to applied changes", async () => {
    const store = setup();
    for (const note of MEETING_NOTES) {
      const result = commentChangeResultOf((await propose(store, note.comment.id)).body.run!)!;
      expect(result.dropped).toEqual([]);
      store.record = { ...store.record!, spec: applyCommentProposal(store.record!.spec, result, note.comment.page).spec, updatedAt: new Date(NOW).toISOString() };
    }
    expect(JSON.stringify(store.record!.spec)).toContain("toimisto@kivikko-test.example");
  });

  it("reuses the proposal for the same comment and spec, and refuses a resolved comment", async () => {
    const store = setup();
    const model = new MeetingModel();
    const first = await propose(store, MEETING_NOTES[1].comment.id, { model });
    expect((await propose(store, MEETING_NOTES[1].comment.id, { model })).body).toMatchObject({ reused: true, run: { id: first.body.run!.id } });
    expect(model.calls).toBe(1);
    store.comments[1].status = "resolved";
    expect((await propose(store, MEETING_NOTES[1].comment.id)).status).toBe(409);
  });

  it("uses the plain test provider's rules: an e-mail address in the comment", async () => {
    const store = setup();
    const run = (await propose(store, MEETING_NOTES[4].comment.id, { model: new FixtureModel() })).body.run!;
    expect(commentChangeResultOf(run)!.changes.map((c) => c.path)).toEqual(["pages.2.sections.0.body.fi", "pages.3.sections.0.body.fi"]);
  });

  it("does not find a comment of another client's spec", async () => {
    const store = setup();
    store.comments[0].clientId = "someone-else";
    expect((await propose(store, MEETING_NOTES[0].comment.id)).status).toBe(404);
  });
});
