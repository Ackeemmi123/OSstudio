/**
 * The contract every agent run follows, independent of which model provider
 * executes it.
 *
 * A run records what the agent was given (input references), what it
 * produced (output references and a structured result), its status, and who
 * asked for it, so that a person can always see what an agent worked on and
 * what needs their decision.
 */
import type { ActivityEventType, AgentId, ContextFieldKey, ISODateString, ProjectStage, ProjectType, ProposalTarget } from "@/lib/domain/types";
import type { AgentAction } from "./permissions";
import type { TokenUsage } from "./pricing";
import type { SiteDraftResult } from "./site-draft";
import type { TranslateResult } from "./translate";
import type { WarmTextResult } from "./warm-text";
import type { CommentProposal } from "@/lib/site-spec/comment-change";

/** A comment-to-change run's proposal, with the comment and the spec version it read. */
export type CommentChangeResult = CommentProposal & { commentId: string; specId: string; specVersion: number; externalResearch: false };
import type { BenchmarkResult } from "@/lib/benchmark/result";

/** A pointer to a record in the shared studio data. Agents never keep their own copy of client context. */
export type EntityRef =
  | { type: "client"; id: string }
  | { type: "project"; id: string }
  | { type: "task"; id: string }
  | { type: "context_field"; clientId: string; key: string }
  | { type: "source"; id: string; label?: string }
  | { type: "proposal"; id: string }
  | { type: "artifact"; id: string; label?: string; url?: string };

export const AGENT_TASK_TYPES = [
  "research.intake",
  "research.competitors",
  "design.direction",
  "design.site_draft",
  "design.review",
  "design.warm_text",
  "design.translate",
  "design.comment_change",
  "development.build",
  "qa.review",
  "qa.benchmark",
  "sales.proposal_draft",
  "coordination.plan",
] as const;
export type AgentTaskType = (typeof AGENT_TASK_TYPES)[number];

export const AGENT_RUN_STATUSES = [
  "queued",
  "running",
  /** Stopped because it lacks information. `blocker` says what. */
  "needs_input",
  /** Produced something that a person must review before it takes effect. */
  "needs_approval",
  "succeeded",
  "failed",
  "cancelled",
] as const;
export type AgentRunStatus = (typeof AGENT_RUN_STATUSES)[number];

export type AgentTrigger =
  /** publicOnly: a prospect's draft from its public web pages only; the retention rule keeps such a prospect 30 days. */
  | { kind: "manual"; requestedBy: string; publicOnly?: true }
  | { kind: "event"; eventId: string; eventType: ActivityEventType };

/** A durable record of one attempt. Stored so runs can be audited, retried and explained. */
export interface AgentRunRecord {
  id: string;
  agentId: AgentId;
  taskType: AgentTaskType;
  clientId: string;
  projectId: string | null;
  taskId: string | null;
  /** Identical inputs give the same key, so a repeated request reuses the run. */
  idempotencyKey: string;
  attempt: number;
  status: AgentRunStatus;
  trigger: AgentTrigger;
  inputs: EntityRef[];
  outputs: EntityRef[];
  /** An intake run's result, or a coordination run's task suggestions (see `intakeResultOf`). */
  result: IntakeResult | PlanResult | SiteDraftResult | WarmTextResult | TranslateResult | BenchmarkResult | CommentChangeResult | null;
  /** Why the run stopped, in plain language. */
  blocker: string | null;
  error: { message: string; retryable: boolean } | null;
  /** Which implementation ran it, e.g. "anthropic". Never a credential. */
  runner: string | null;
  model: string | null;
  /** Which version of the agent's instructions the run used. */
  promptVersion: string | null;
  /** The model that answered, which can differ from `model` after a provider fallback. */
  servedBy: string | null;
  /** Tokens the provider reported. Null when no call was made or the provider did not say. */
  usage: TokenUsage | null;
  /** Estimated cost in micro-dollars (see pricing.ts). Null when unknown. */
  costMicros: number | null;
  createdAt: ISODateString;
  startedAt: ISODateString | null;
  finishedAt: ISODateString | null;
}

/** The intake result of a run, or null for any other kind of run. */
export function intakeResultOf(run: AgentRunRecord | undefined): IntakeResult | null {
  return run?.taskType === "research.intake" ? (run.result as IntakeResult | null) : null;
}

/** The task suggestions of a run, or null for any other kind of run. */
export function planResultOf(run: AgentRunRecord | undefined): PlanResult | null {
  return run?.taskType === "coordination.plan" && run.result && "kind" in run.result && run.result.kind === "plan" ? run.result : null;
}

/** The website draft of a run, or null for any other kind of run. */
export function siteDraftResultOf(run: AgentRunRecord | undefined): SiteDraftResult | null {
  return run?.taskType === "design.site_draft" && run.result && "kind" in run.result && run.result.kind === "site_draft" ? run.result : null;
}

/** The warmer-text proposals of a run, or null for any other kind of run. */
export function warmTextResultOf(run: AgentRunRecord | undefined): WarmTextResult | null {
  return run?.taskType === "design.warm_text" && run.result && "kind" in run.result && run.result.kind === "warm_text" ? run.result : null;
}

/** The proposed translations of a run, or null for any other kind of run. */
export function translateResultOf(run: AgentRunRecord | undefined): TranslateResult | null {
  return run?.taskType === "design.translate" && run.result && "kind" in run.result && run.result.kind === "translate" ? run.result : null;
}

/** The change proposed from a review comment, or null for any other kind of run. */
export function commentChangeResultOf(run: AgentRunRecord | undefined): CommentChangeResult | null {
  return run?.taskType === "design.comment_change" && run.result && "kind" in run.result && run.result.kind === "comment_change" ? run.result : null;
}

/** The competitor comparison of a run, or null for any other kind of run. */
export function benchmarkResultOf(run: AgentRunRecord | undefined): BenchmarkResult | null {
  return run?.taskType === "qa.benchmark" && run.result && "kind" in run.result && run.result.kind === "benchmark" ? run.result : null;
}

/** Statuses after which a run will not change again. */
export function isFinished(status: AgentRunStatus): boolean {
  return status !== "queued" && status !== "running";
}

/* -------------------------------------------------------------------------- */
/* Client Intake & Research                                                   */
/* -------------------------------------------------------------------------- */

/**
 * What the intake agent produced besides its proposals. Every item is about
 * the supplied material only: the agent does not browse or research.
 */
export interface IntakeResult {
  /** A short, structured brief in plain language. */
  summary: string;
  /** Essentials the material does not establish. */
  missing: { target: ProposalTarget | null; description: string }[];
  /** Statements that are vague or contradict each other. */
  ambiguities: { description: string; sourceId: string | null; quote: string | null }[];
  /** Questions worth asking the client. */
  questions: string[];
  /**
   * The brief field each question would fill, by position in `questions`, or
   * null when it is about something else. Missing on runs before 31 Oct 2026.
   */
  questionTargets?: (ProposalTarget | null)[];
  /** What the studio could do next. Suggestions, not decisions. */
  nextSteps: string[];
  /** The material that was analyzed. */
  analyzedSources: { id: string; label: string; characters: number }[];
  /** Proposals dropped because their quoted evidence was not found in the source. */
  discardedProposals: number;
  /** Always false for this agent; shown so nobody assumes otherwise. */
  externalResearch: false;
}

/* -------------------------------------------------------------------------- */
/* Project coordination                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Suggested changes to a project's starting tasks. Each is offered unticked
 * when a person starts the project; none is created unless they tick it.
 */
export interface PlanResult {
  kind: "plan";
  projectType: ProjectType;
  /** Tasks the playbook lacks, each tied to the brief value that calls for it. */
  add: { stage: ProjectStage; title: string; reason: string; basedOn: ContextFieldKey }[];
  /** Playbook tasks the brief makes unnecessary. Titles match the playbook exactly. */
  remove: { title: string; reason: string }[];
  /** Suggestions dropped by the checks (unknown basis, duplicates, client names, over the limit). */
  discarded: number;
  externalResearch: false;
}

/** Actions a run wants to take that need a person to approve first. */
export interface PendingApproval {
  action: AgentAction;
  summary: string;
}

export function intakeIdempotencyKey(clientId: string, inputFingerprint: string): string {
  return `research.intake:${clientId}:${inputFingerprint}`;
}
