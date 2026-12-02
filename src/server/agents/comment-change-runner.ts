/**
 * Comment to change, once, on request: the Design agent gets one open review
 * comment and the texts of the page it is on, and proposes edits. Its edits
 * are checked (comment-change.ts) and stored on the run. Nothing in the spec
 * changes here: a person sees each edit as before and after and applies the
 * proposal with one click, or does not.
 */
import type { CommentChangeResult, EntityRef } from "@/lib/agents/contract";
import { authorize } from "@/lib/agents/permissions";
import { worstCaseMicros } from "@/lib/agents/pricing";
import { COMMENT_CHANGE_PROMPT_VERSION, commentChangeBytes } from "@/lib/agents/comment-change-prompt";
import { SITE_LOCALE_LABELS } from "@/lib/site-spec/catalog";
import { commentChangeInput, normalizeCommentChange, type ReviewNote } from "@/lib/site-spec/comment-change";
import { callWithinBudget } from "./budgeted-call";
import { MAX_ATTEMPTS, MAX_RUNS_PER_HOUR, type RunOutcome } from "./intake-runner";
import type { AgentModel } from "./model";
import type { WarmTextStore } from "./warm-text-runner";

/** A proposal still "running" after this long is treated as failed. */
export const STALE_COMMENT_CHANGE_MS = 2 * 60_000;

export interface StoredComment extends ReviewNote {
  id: string;
  clientId: string;
  /** The spec the commented build was made from. */
  specId: string;
  status: "open" | "resolved";
}

export interface CommentChangeStore extends Pick<WarmTextStore, "loadSpec" | "runsFor" | "activeRun" | "runsSince" | "insertRun" | "finishRun" | "reserveBudget" | "settleBudget" | "recordEvent"> {
  /** A review comment, read as the requesting person. Null when it does not exist or they cannot read it. */
  loadComment(commentId: string): Promise<StoredComment | null>;
}

async function fingerprint(material: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(material)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

/**
 * `specId`: the version to change, the one open in the editor; usually a newer
 * draft than the commented build's.
 */
export async function runCommentChange(options: {
  store: CommentChangeStore;
  model: AgentModel;
  commentId: string;
  specId: string;
  requestedBy: string;
  force?: boolean;
  timeoutMs: number;
  capMicros: number;
  now?: () => number;
}): Promise<RunOutcome> {
  const { store, model, commentId, specId, requestedBy, force = false, timeoutMs, capMicros } = options;
  const now = options.now ?? Date.now;
  for (const action of ["read_context", "create_draft"] as const) {
    const permission = authorize("design", action);
    if (!permission.allowed) return { status: 503, body: { error: permission.reason } };
  }
  if (!model.proposeChange || !model.maxOutputTokens.change) return { status: 503, body: { error: "The configured model cannot propose changes from comments." } };
  if (worstCaseMicros(model.model ?? "", 0, model.maxOutputTokens.change) === null) {
    return { status: 503, body: { error: `The configured model (${model.model ?? "none"}) has no known price, so its cost cannot be capped. An administrator needs to choose a listed model.` } };
  }

  const [comment, record] = await Promise.all([store.loadComment(commentId), store.loadSpec(specId)]);
  if (!comment || !record || record.clientId !== comment.clientId) return { status: 404, body: { error: "This comment or website spec does not exist, or you do not have access to it." } };
  if (comment.status !== "open") return { status: 409, body: { error: "This comment is already resolved." } };
  const clientId = comment.clientId;
  const input = commentChangeInput(record.spec, comment, SITE_LOCALE_LABELS[record.spec.locales.default]);

  const active = await store.activeRun(clientId);
  if (active) {
    if (now() - Date.parse(active.startedAt ?? active.createdAt) < STALE_COMMENT_CHANGE_MS) {
      return active.taskType === "design.comment_change" ? { status: 202, body: { run: active, reused: true } } : { status: 409, body: { error: "The Design agent is still working on this client. Try again when it has finished." } };
    }
    await store.finishRun(active.id, { status: "failed", error: { message: "The run did not finish in time.", retryable: true } });
    await store.settleBudget(active.id, null);
  }

  const key = `design.comment_change:${commentId}:${await fingerprint({ promptVersion: COMMENT_CHANGE_PROMPT_VERSION, specId, updatedAt: record.updatedAt, input })}`;
  const attempts = await store.runsFor(key);
  const latest = attempts.at(-1);
  if (latest && !force && latest.status !== "running" && latest.status !== "queued" && (latest.status !== "failed" || !latest.error?.retryable)) {
    return { status: 200, body: { run: latest, reused: true } };
  }
  const attempt = (latest?.attempt ?? 0) + 1;
  if (attempt > MAX_ATTEMPTS) return { status: 429, body: { error: "This comment has been tried too many times. Change it by hand." } };
  if ((await store.runsSince(new Date(now() - 3_600_000).toISOString())) >= MAX_RUNS_PER_HOUR) {
    return { status: 429, body: { error: "The studio has reached its hourly limit for AI requests. Try again later." } };
  }

  const inputs: EntityRef[] = [
    { type: "client", id: clientId },
    { type: "project", id: record.projectId },
    { type: "artifact", id: specId, label: `Website spec, version ${record.version}` },
  ];
  const run = await store.insertRun({ clientId, idempotencyKey: key, attempt, status: "running", requestedBy, inputs, runner: model.runner, model: model.model, promptVersion: COMMENT_CHANGE_PROMPT_VERSION, blocker: null });
  if (!run) return { status: 409, body: { error: "Another run just started. Try again in a moment." } };

  const needed = worstCaseMicros(model.model ?? "", commentChangeBytes(input), model.maxOutputTokens.change)!;
  const call = await callWithinBudget(store, { runId: run.id, neededMicros: needed, capMicros, nowMs: now() }, async () => {
    await store.recordEvent(clientId, "agent.run_started", `Proposing a change from a review comment on ${comment.page}`);
    return model.proposeChange!(input, AbortSignal.timeout(timeoutMs));
  });
  if (call.kind === "refused") {
    return { status: 200, body: { run: await store.finishRun(run.id, { status: "failed", error: { message: call.message, retryable: true } }) } };
  }
  if (call.kind === "failed") {
    return { status: 200, body: { run: await store.finishRun(run.id, { status: "failed", error: { message: call.error.message, retryable: call.error.retryable }, spend: call.spend }) } };
  }
  let result: CommentChangeResult;
  try {
    result = { ...normalizeCommentChange(call.answer.output, input, record.spec), commentId, specId, specVersion: record.version, externalResearch: false };
  } catch {
    return { status: 200, body: { run: await store.finishRun(run.id, { status: "failed", error: { message: "The model's answer was not in the expected form.", retryable: true }, spend: call.spend }) } };
  }
  const finished = await store.finishRun(run.id, { status: "needs_approval", result, spend: call.spend });
  await store.recordEvent(clientId, "agent.run_completed", `Change proposed from a review comment: ${result.changes.length} edit(s), ${result.dropped.length} left out by the checks`);
  return { status: 200, body: { run: finished } };
}
