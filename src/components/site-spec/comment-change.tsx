"use client";

import { Wand2 } from "lucide-react";
import { useState } from "react";
import { AiConsent } from "@/components/agents/ai-consent";
import { useStudioAction } from "@/components/providers/use-studio-action";
import { Button } from "@/components/ui/button";
import { TextArea } from "@/components/ui/field";
import { commentChangeResultOf, type CommentChangeResult } from "@/lib/agents/contract";
import type { SiteReviewComment, SiteSpecRecord } from "@/lib/domain/types";
import { applyCommentProposal, wordDiff, type ProposedChange } from "@/lib/site-spec/comment-change";
import type { SiteSpec } from "@/lib/site-spec/schema";
import type { SpecEditing } from "./site-spec-editor";

/**
 * Comment to change, on one open comment: the Design agent proposes the edit,
 * shown as before and after in every language it changes; texts in another
 * language it leaves as they were are listed, and Apply marks them out of date.
 * One click writes it into the draft (saved like any edit) and resolves the
 * comment with a reply saying what changed.
 */
export function CommentChange({
  comment,
  record,
  draft,
  editing,
  onResolve,
}: {
  comment: SiteReviewComment;
  record: SiteSpecRecord;
  draft: SiteSpec;
  editing: SpecEditing;
  onResolve: (reply: string) => Promise<void>;
}) {
  const { run, pending } = useStudioAction();
  const [consent, setConsent] = useState(false);
  const [proposal, setProposal] = useState<CommentChangeResult | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [reply, setReply] = useState("");

  async function propose(force = false) {
    setFailure(null);
    const made = await run((r) => r.requestCommentChange!(comment.id, record.id, { force, aiConsent: true }), "The change could not be proposed.");
    if (!made) return;
    const result = commentChangeResultOf(made);
    if (!result) {
      setFailure(made.error?.message ?? "The agent did not propose a change.");
      return;
    }
    setProposal(result);
    setReply(result.changes.length ? result.reply : result.question);
  }

  async function apply() {
    if (!proposal) return;
    // Checked on the draft as it is now; written through the editor, so it is saved like any edit.
    const preview = applyCommentProposal(draft, proposal, comment.page);
    if (!preview.taken) {
      setFailure("The texts changed since the proposal. Propose again.");
      return;
    }
    editing.change((current) => {
      const next = applyCommentProposal(current, proposal, comment.page).spec;
      // The whole spec as Apply left it: a part it removed (marks no longer needed) goes too.
      for (const key of Object.keys(current)) if (!(key in next)) delete (current as Record<string, unknown>)[key];
      Object.assign(current, next);
    });
    await onResolve(reply);
    setProposal(null);
  }

  if (!editing.editable) return null;
  if (!proposal) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="ghost" onClick={() => propose()} disabled={pending || !consent} aria-busy={pending}>
            <Wand2 aria-hidden />
            {pending ? "Proposing…" : "Propose change"}
          </Button>
          {failure ? <span className="text-[12.5px] text-caution">{failure}</span> : null}
        </div>
        <AiConsent checked={consent} onChange={setConsent} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-line bg-surface-muted/40 p-3" data-testid="comment-change">
      {proposal.changes.length ? (
        <ul className="flex flex-col gap-2">
          {proposal.changes.map((change) => (
            <li key={change.path} className="text-[12.5px]">
              <p className="text-ink-subtle">{change.where}</p>
              <Diff change={change} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12.5px] text-ink">The agent asks: {proposal.question || "nothing to change was found."}</p>
      )}
      {proposal.changes.length && proposal.stale?.length ? (
        <div className="flex flex-col gap-1 rounded-[var(--radius-control)] border border-caution/30 bg-caution/[0.06] px-2.5 py-2 text-[12.5px]" data-testid="comment-change-stale">
          <p className="font-medium text-caution">Not changed in the other language. Applying keeps these texts as they are and marks them out of date, which blocks approval until someone updates them or confirms they still say the same:</p>
          <ul className="flex flex-col gap-1">
            {proposal.stale.map((text) => (
              <li key={text.path}>
                <p className="text-ink-subtle">{text.where}</p>
                <p className="whitespace-pre-wrap text-ink">{text.text}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {proposal.dropped.length ? (
        <details className="text-[12px] text-ink-subtle">
          <summary className="cursor-pointer">{proposal.dropped.length} left out by the checks</summary>
          <ul className="list-disc pl-5">
            {proposal.dropped.map((d, n) => (
              <li key={n}>{d.reason}</li>
            ))}
          </ul>
        </details>
      ) : null}
      <TextArea aria-label="Reply to the client" rows={2} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} />
      {failure ? <p className="text-[12.5px] text-caution">{failure}</p> : null}
      <div className="flex flex-wrap gap-2">
        {proposal.changes.length ? (
          <Button size="xs" variant="primary" onClick={apply} disabled={pending || !reply.trim()}>
            Apply and resolve
          </Button>
        ) : null}
        <Button size="xs" variant="ghost" onClick={() => propose(true)} disabled={pending || !consent}>
          Propose again
        </Button>
        <Button size="xs" variant="ghost" onClick={() => setProposal(null)} disabled={pending}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}

function Diff({ change }: { change: ProposedChange }) {
  if (change.kind === "list") {
    return (
      <div className="grid gap-1 sm:grid-cols-2">
        <ul className="list-disc pl-5 text-critical line-through decoration-critical/60">
          {change.before.map((line, n) => (
            <li key={n}>{line}</li>
          ))}
        </ul>
        <ul className="list-disc pl-5 text-positive">
          {change.after.map((line, n) => (
            <li key={n}>{line}</li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <p className="whitespace-pre-wrap text-ink">
      {wordDiff(change.before, change.after).map((part, n) =>
        part.op === "same" ? (
          <span key={n}>{part.text}</span>
        ) : part.op === "del" ? (
          <del key={n} className="bg-critical/10 text-critical">
            {part.text}
          </del>
        ) : (
          <ins key={n} className="bg-positive/10 text-positive no-underline">
            {part.text}
          </ins>
        ),
      )}
    </p>
  );
}
