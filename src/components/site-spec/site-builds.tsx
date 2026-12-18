"use client";

import { ExternalLink, Hammer, RefreshCw, Send } from "lucide-react";
import { CopyReviewLink } from "@/components/delivery/delivery";
import { useSession } from "@/components/providers/session-provider";
import { Field, TextInput } from "@/components/ui/field";
import { Modal, ModalBody, ModalFooter } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { reviewLinkMail } from "@/lib/site-spec/review-mail";
import { isDraftBuild } from "@/lib/site-spec/draft";
import { QualityCard } from "@/components/quality/quality-card";
import { useCallback, useEffect, useState } from "react";
import { useStudio, useStudioStore } from "@/components/providers/studio-provider";
import { useStudioAction } from "@/components/providers/use-studio-action";
import { Button } from "@/components/ui/button";
import { TextArea } from "@/components/ui/field";
import { siteDraftResultOf } from "@/lib/agents/contract";
import type { SiteBuildRecord, SiteReviewComment, SiteSpecRecord } from "@/lib/domain/types";
import type { SiteSpec } from "@/lib/site-spec/schema";
import { CommentChange } from "./comment-change";
import type { SpecEditing } from "./site-spec-editor";

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function state(build: SiteBuildRecord, now: number): "live" | "expired" | "off" {
  if (build.revokedAt) return "off";
  return new Date(build.expiresAt).getTime() <= now ? "expired" : "live";
}

/**
 * Builds this version with its spec's design system and lists its builds,
 * each with a private link to send to the client. Shown only when the spec
 * names a design system that builds; the template only previews.
 *
 * Before the version is approved, a build is a draft link: the client sees
 * the site early and can comment and answer questions, but never approve it,
 * and it is never published (a build made after the approval is).
 *
 * With `editing` (a draft open in the editor), an open comment can be turned
 * into a proposed change and applied with one click, and a draft link can be
 * rebuilt on the same address, its comments kept.
 */
export function SiteBuilds({ record, draft: specDraft, editing, flush }: { record: SiteSpecRecord; draft?: SiteSpec; editing?: SpecEditing; flush?: () => Promise<boolean> }) {
  const store = useStudioStore();
  const { run, pending, canEdit } = useStudioAction();
  const [builds, setBuilds] = useState<SiteBuildRecord[] | null>(null);
  const [now] = useState(() => Date.now());
  const [sending, setSending] = useState<SiteBuildRecord | null>(null);
  const designSystem = record.spec.brand?.designSystem;
  const draftVersion = !record.approvedAt;
  const isDraft = (b: SiteBuildRecord) => isDraftBuild(b, record);

  const load = useCallback(() => store.read((r) => (r.listSiteBuilds ? r.listSiteBuilds(record.id) : Promise.resolve([]))), [store, record.id]);
  useEffect(() => {
    if (!designSystem || designSystem === "template") return;
    let active = true;
    load().then(
      (list) => active && setBuilds(list),
      () => active && setBuilds([]),
    );
    return () => {
      active = false;
    };
  }, [load, designSystem]);

  if (!designSystem || designSystem === "template") return null;

  async function build(sameLinkAs?: SiteBuildRecord) {
    // What is on the screen is what gets built.
    if (flush && !(await flush())) return;
    const made = await run((r) => r.buildSite!(record, sameLinkAs ? { sameLinkAs } : {}), "The site was not built.");
    if (made) setBuilds((list) => [made, ...(list ?? [])]);
  }

  async function setReviews(target: SiteBuildRecord, enabled: boolean) {
    const done = await run(async (r) => {
      await r.setBuildReviews!(target, enabled);
      return true;
    }, "The review setting was not changed.");
    if (done) setBuilds((list) => (list ?? []).map((b) => (b.id === target.id ? { ...b, reviewsEnabled: enabled } : b)));
  }

  async function answer(target: SiteBuildRecord, comment: SiteReviewComment, reply: string | null, resolve: boolean) {
    const done = await run(async (r) => {
      await r.answerReviewComment!(comment.id, reply, resolve);
      return true;
    }, "The comment was not updated.");
    if (done)
      setBuilds((list) =>
        (list ?? []).map((b) =>
          b.id === target.id
            ? { ...b, comments: b.comments.map((c) => (c.id === comment.id ? { ...c, reply: reply === null ? c.reply : reply.trim() || null, status: resolve ? "resolved" : "open" } : c)) }
            : b,
        ),
      );
  }

  async function saveQuestions(target: SiteBuildRecord, questions: string[]) {
    const done = await run(async (r) => {
      await r.setBuildQuestions!(target, questions);
      return true;
    }, "The questions were not saved.");
    if (done) setBuilds((list) => (list ?? []).map((b) => (b.id === target.id ? { ...b, clientQuestions: questions } : b)));
    return Boolean(done);
  }

  async function turnOff(target: SiteBuildRecord) {
    const done = await run(async (r) => {
      await r.revokeSiteBuild!(target);
      return true;
    }, "The link was not turned off.");
    if (done) setBuilds((list) => (list ?? []).map((b) => (b.id === target.id ? { ...b, revokedAt: new Date().toISOString() } : b)));
  }

  return (
    <section aria-labelledby="site-builds" className="flex flex-col gap-3 rounded-[var(--radius-surface)] border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="site-builds" className="text-[15px] font-medium text-ink">
            {draftVersion ? "Draft link" : "Build the site"}
          </h2>
          {draftVersion ? (
            <p className="max-w-2xl text-[13px] text-ink-subtle">
              Shows the client v{record.version} before it is approved: a private link for 30 days, hidden from search engines and marked as a prototype. The client can comment and answer your questions, but not approve it, and a draft is never published. Pictures whose rights are not decided yet are shown.
            </p>
          ) : (
            <p className="text-[13px] text-ink-subtle">Builds v{record.version} with {designSystem} and gives a private link for 30 days, hidden from search engines.</p>
          )}
        </div>
        {canEdit ? (
          <Button variant="primary" size="sm" onClick={() => build()} disabled={pending}>
            <Hammer aria-hidden />
            {pending ? "Building…" : draftVersion ? "Make a draft link" : "Build site"}
          </Button>
        ) : null}
      </div>
      {builds?.length ? (
        <>
        <ul className="flex flex-col divide-y divide-line">
          {builds.filter((b) => state(b, now) === "live" || b.approval).map((b) => {
            const status = state(b, now);
            const draft = isDraft(b);
            const warnings = b.checks.filter((c) => c.level === "warning");
            return (
              <li key={b.id} className="flex flex-col gap-1 py-2 text-[13px]">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-ink">{DATE.format(new Date(b.createdAt))}</span>
                  {draft ? <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11.5px] font-medium text-ink-muted">{draftVersion ? "Draft" : "Draft, made before the approval"}</span> : null}
                  <span className="text-ink-subtle">by {b.createdBy}</span>
                  {status === "live" ? (
                    <a href={b.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline underline-offset-2">
                      Open the link <ExternalLink aria-hidden className="size-3.5" />
                    </a>
                  ) : (
                    <span className="text-ink-subtle">{status === "off" ? "Link turned off" : "Link expired"}</span>
                  )}
                  {status === "live" ? <span className="text-ink-subtle">until {DATE.format(new Date(b.expiresAt))}</span> : null}
                  {status === "live" && canEdit ? (
                    <Button variant="ghost" size="xs" onClick={() => turnOff(b)} disabled={pending}>
                      Turn off link
                    </Button>
                  ) : null}
                  {status === "live" && canEdit && draft && specDraft && record.status === "draft" && b.reviewsEnabled ? (
                    <Button variant="ghost" size="xs" onClick={() => build(b)} disabled={pending} title="Builds the draft as it is now and shows it on this same address. The comments stay on the link.">
                      <RefreshCw aria-hidden />
                      Rebuild on this link
                    </Button>
                  ) : null}
                  {b.sameLink ? <span className="text-[12.5px] text-ink-subtle">On the earlier link; its comments are there</span> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {status === "live" && canEdit && b.reviewsEnabled && !b.approval && !draft ? (
                    <Button variant="primary" size="xs" onClick={() => setSending(b)} disabled={pending}>
                      <Send aria-hidden />
                      Send to the client
                    </Button>
                  ) : null}
                  {status === "live" ? <CopyReviewLink link={b.link} /> : null}
                  {status === "live" && draft ? <span className="text-[12.5px] text-ink-subtle">Copy the link and send it in your own words.</span> : null}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
                  {b.approval ? (
                    <span className="font-medium text-positive">
                      Approved by {b.approval.name}
                      {b.approval.role ? `, ${b.approval.role}` : ""} · {DATE.format(new Date(b.approval.at))}
                    </span>
                  ) : (
                    <span className="text-ink-subtle">
                      {b.reviewsEnabled && status === "live" ? (draft ? "Comments and questions are on; a draft cannot be approved" : "Not approved by the client yet") : "Client review is off"}
                    </span>
                  )}
                  {status === "live" && canEdit && !b.approval ? (
                    <Button variant="ghost" size="xs" onClick={() => setReviews(b, !b.reviewsEnabled)} disabled={pending}>
                      {b.reviewsEnabled ? (draft ? "Turn off comments" : "Turn off client review") : draft ? "Turn on comments" : "Turn on client review"}
                    </Button>
                  ) : null}
                </div>
                {status === "live" && b.quality ? <QualityCard report={b.quality} /> : null}
                {status === "live" && b.reviewsEnabled ? <ClientQuestions build={b} record={record} canEdit={canEdit} pending={pending} onSave={saveQuestions} /> : null}
                {b.comments.length ? <ReviewComments build={b} canEdit={canEdit} pending={pending} onAnswer={answer} change={editing && specDraft && record.status === "draft" ? { record, draft: specDraft, editing } : undefined} /> : null}
                {warnings.length ? (
                  <ul className="list-disc pl-5 text-caution">
                    {warnings.map((w) => (
                      <li key={w.message}>{w.message}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
        <EarlierLinks builds={builds.filter((b) => state(b, now) !== "live" && !b.approval)} />
        </>
      ) : builds ? (
        <p className="text-[13px] text-ink-subtle">No builds of this version yet.</p>
      ) : null}
      {sending ? <SendLinkDialog build={sending} record={record} onClose={() => setSending(null)} /> : null}
    </section>
  );
}

/**
 * The links of a version that a newer one has replaced. They keep working until
 * they expire, so they stay listed here to be opened, read and turned off.
 * Nothing is built, sent or published from an old version.
 */
export function ReplacedVersionLinks({ record }: { record: SiteSpecRecord }) {
  const store = useStudioStore();
  const { run, pending, canEdit } = useStudioAction();
  const [builds, setBuilds] = useState<SiteBuildRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    store
      .read((r) => (r.listSiteBuilds ? r.listSiteBuilds(record.id) : Promise.resolve([])))
      .then(
        (list) => active && setBuilds(list),
        () => active && setFailed(true),
      );
    return () => {
      active = false;
    };
  }, [store, record.id]);

  async function turnOff(target: SiteBuildRecord) {
    const done = await run(async (r) => {
      await r.revokeSiteBuild!(target);
      return true;
    }, "The link was not turned off.");
    if (done) setBuilds((list) => (list ?? []).map((b) => (b.id === target.id ? { ...b, revokedAt: new Date().toISOString() } : b)));
  }

  const open = (builds ?? []).filter((b) => state(b, now) === "live");

  return (
    <section aria-labelledby="replaced-links" className="flex flex-col gap-3 rounded-[var(--radius-surface)] border border-line bg-surface p-4">
      <div>
        <h2 id="replaced-links" className="text-[15px] font-medium text-ink">
          Links to version {record.version}
        </h2>
        <p className="max-w-2xl text-[13px] text-ink-subtle">
          A newer version has replaced this one, but its links still open until they expire. Turn off those the client should no longer see.
        </p>
      </div>
      {failed ? (
        <p className="text-[13px] text-critical">The links could not be read. Reload the page to try again.</p>
      ) : builds ? (
        <>
          {open.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {open.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-3 py-2 text-[13px]">
                  <span className="text-ink">{DATE.format(new Date(b.createdAt))}</span>
                  <span className="text-ink-subtle">by {b.createdBy}</span>
                  <a href={b.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline underline-offset-2">
                    Open the link <ExternalLink aria-hidden className="size-3.5" />
                  </a>
                  <span className="text-ink-subtle">until {DATE.format(new Date(b.expiresAt))}</span>
                  {b.comments.length ? <span className="text-ink-subtle">{b.comments.length === 1 ? "1 comment" : `${b.comments.length} comments`}</span> : null}
                  {b.approval ? <span className="font-medium text-positive">Approved by {b.approval.name}</span> : null}
                  {canEdit ? (
                    <Button variant="ghost" size="xs" onClick={() => turnOff(b)} disabled={pending} aria-label={`Turn off the link from ${DATE.format(new Date(b.createdAt))}`}>
                      Turn off link
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-ink-subtle">No open links to this version.</p>
          )}
          <EarlierLinks builds={builds.filter((b) => state(b, now) !== "live")} />
        </>
      ) : null}
    </section>
  );
}

/** Links that were turned off or expired, folded away: only when they were made and what became of them. */
function EarlierLinks({ builds }: { builds: SiteBuildRecord[] }) {
  if (!builds.length) return null;
  return (
    <details className="mt-1 text-[13px]">
      <summary className="cursor-pointer text-ink-subtle hover:text-ink">
        {builds.length === 1 ? "1 earlier link" : `${builds.length} earlier links`}, turned off or expired
      </summary>
      <ul className="mt-2 flex flex-col gap-1.5 text-[12.5px] text-ink-subtle">
        {builds.map((b) => (
          <li key={b.id}>
            {DATE.format(new Date(b.createdAt))} · by {b.createdBy} · {b.revokedAt ? "turned off" : "expired"}
            {b.comments.length ? ` · ${b.comments.length === 1 ? "1 comment" : `${b.comments.length} comments`}` : ""}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The client's comments on a build, with the studio's answers. */
function ReviewComments({
  build,
  canEdit,
  pending,
  onAnswer,
  change,
}: {
  build: SiteBuildRecord;
  canEdit: boolean;
  pending: boolean;
  onAnswer: (build: SiteBuildRecord, comment: SiteReviewComment, reply: string | null, resolve: boolean) => Promise<void> | void;
  /** The draft open in the editor, for turning a comment into a change. */
  change?: { record: SiteSpecRecord; draft: SiteSpec; editing: SpecEditing };
}) {
  const open = build.comments.filter((c) => c.status === "open").length;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  return (
    <details className="text-[13px]" open={open > 0}>
      <summary className="cursor-pointer text-ink">
        Client comments: {build.comments.length}
        {open ? `, ${open} open` : ", all resolved"}
      </summary>
      <ul className="mt-2 flex flex-col gap-3">
        {build.comments.map((c) => (
          <li key={c.id} className={`rounded-[var(--radius-control)] border px-3 py-2 ${c.status === "open" ? "border-line-strong" : "border-line opacity-70"}`}>
            <p className="text-[12px] text-ink-subtle">
              {c.page}
              {c.target ? ` · ${c.target}` : ""} · {c.author} · {DATE.format(new Date(c.createdAt))}
              {c.status === "resolved" ? " · Resolved" : ""}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-ink">{c.body}</p>
            {c.reply ? <p className="mt-1 text-ink-muted">Answer: {c.reply}</p> : null}
            {canEdit ? (
              <div className="mt-2 flex flex-col gap-2">
                {c.status === "open" ? (
                  <TextArea
                    aria-label={`Answer to ${c.author}`}
                    rows={2}
                    maxLength={2000}
                    placeholder="Answer the client (shown on the link)"
                    value={drafts[c.id] ?? ""}
                    onChange={(e) => setDrafts((d) => ({ ...d, [c.id]: e.target.value }))}
                  />
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {c.status === "open" ? (
                    <>
                      <Button size="xs" onClick={() => onAnswer(build, c, drafts[c.id] ?? null, false)} disabled={pending || !(drafts[c.id] ?? "").trim()}>
                        Answer
                      </Button>
                      <Button size="xs" variant="ghost" onClick={() => onAnswer(build, c, drafts[c.id]?.trim() ? drafts[c.id] : null, true)} disabled={pending}>
                        {(drafts[c.id] ?? "").trim() ? "Answer and resolve" : "Resolve"}
                      </Button>
                    </>
                  ) : (
                    <Button size="xs" variant="ghost" onClick={() => onAnswer(build, c, null, false)} disabled={pending}>
                      Reopen
                    </Button>
                  )}
                </div>
                {c.status === "open" && change ? <CommentChange comment={c} record={change.record} draft={change.draft} editing={change.editing} onResolve={async (reply) => onAnswer(build, c, reply, true)} /> : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Questions for the client on one link, one per line, at most eight. The AI
 * draft's questions can be taken as a start. The client answers once on the
 * link, and the answers are added to the client's source material.
 */
function ClientQuestions({ build, record, canEdit, pending, onSave }: { build: SiteBuildRecord; record: SiteSpecRecord; canEdit: boolean; pending: boolean; onSave: (build: SiteBuildRecord, questions: string[]) => Promise<boolean> }) {
  const state = useStudio();
  const [text, setText] = useState(build.clientQuestions.join("\n"));
  const [open, setOpen] = useState(false);
  const runs = state.status === "ready" ? state.snapshot.agentRuns.filter((r) => r.taskType === "design.site_draft" && r.inputs.some((i) => i.type === "project" && i.id === record.projectId)) : [];
  const latest = [...runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const drafted = siteDraftResultOf(latest)?.questions ?? [];
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const tooMany = lines.length > 8;
  const tooLong = lines.some((line) => line.length > 300);

  if (build.questionsAnsweredAt) {
    return <p className="text-[12.5px] font-medium text-positive">The client answered the questions on {DATE.format(new Date(build.questionsAnsweredAt))}. The answers are under the client&apos;s source material.</p>;
  }
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
        <span className="text-ink-subtle">{build.clientQuestions.length ? `${build.clientQuestions.length} questions for the client on the link` : "No questions for the client on the link"}</span>
        {canEdit ? (
          <Button variant="ghost" size="xs" onClick={() => setOpen(true)} disabled={pending}>
            {build.clientQuestions.length ? "Change the questions" : "Ask the client questions"}
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-line p-3">
      <label htmlFor={`questions-${build.id}`} className="text-[13px] font-medium text-ink">
        Questions for the client, one per line (at most 8)
      </label>
      <p className="text-[12.5px] text-ink-subtle">The client sees them on the link as &ldquo;A few questions from us&rdquo; and answers in their own words. Ask for what makes the site personal: how it started, who works there, work they are proud of, and whether names, photos and quotes may be shown.</p>
      <TextArea id={`questions-${build.id}`} rows={6} value={text} onChange={(e) => setText(e.target.value)} disabled={!canEdit} />
      {tooMany ? <p className="text-[12.5px] text-caution">Keep it to eight questions.</p> : null}
      {tooLong ? <p className="text-[12.5px] text-caution">Each question can be at most 300 characters.</p> : null}
      <div className="flex flex-wrap gap-2">
        {drafted.length ? (
          <Button variant="ghost" size="xs" onClick={() => setText(drafted.slice(0, 8).join("\n"))} disabled={pending}>
            Use the AI draft&apos;s questions
          </Button>
        ) : null}
        <Button
          variant="primary"
          size="xs"
          disabled={pending || tooMany || tooLong}
          onClick={async () => {
            if (await onSave(build, lines)) setOpen(false);
          }}
        >
          {lines.length ? "Save the questions" : "Take the questions off"}
        </Button>
        <Button variant="ghost" size="xs" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}


/** The review link by e-mail, in the site's language and the person's own words; nothing goes until they press Send. */
function SendLinkDialog({ build, record, onClose }: { build: SiteBuildRecord; record: SiteSpecRecord; onClose: () => void }) {
  const state = useStudio();
  const session = useSession();
  const toast = useToast();
  const { run, pending } = useStudioAction();
  const client = state.status === "ready" ? state.snapshot.clients.find((c) => c.id === record.clientId) : undefined;
  const info = state.status === "ready" ? state.info : null;
  const sender = info?.kind === "supabase" ? (info.members.find((m) => m.userId === info.user.id)?.displayName ?? "") : "";
  const studio = session.mode === "supabase" ? session.studio.name : "";
  const [draft] = useState(() => reviewLinkMail(record.spec.locales.default, { contact: client?.contactPerson ?? null, until: build.expiresAt, sender, studio }));
  const [to, setTo] = useState(client?.email ?? "");
  const weak = build.quality?.verdict === "not_ready";
  const [sendAnyway, setSendAnyway] = useState(false);
  const [subject, setSubject] = useState(draft.subject);
  const [message, setMessage] = useState(draft.message);

  async function send() {
    const done = await run(async (r) => {
      await r.sendReviewLink!(build, { to, subject, message });
      return true;
    }, "The link was not sent.");
    if (done) {
      toast.success(`Sent to ${to}. Replies come to you.`);
      onClose();
    }
  }

  return (
    <Modal open onClose={onClose} title="Send the review link" description="Read it through and change anything. The link is added at the end. Replies come to your own e-mail." busy={pending} size="lg">
      <ModalBody>
        <div className="flex flex-col gap-4">
          <Field id="send-to" label="To" required>
            <TextInput id="send-to" type="email" value={to} maxLength={200} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field id="send-subject" label="Subject" required>
            <TextInput id="send-subject" value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <Field id="send-message" label="Message" required>
            <TextArea id="send-message" rows={12} value={message} maxLength={4000} onChange={(e) => setMessage(e.target.value)} />
          </Field>
          {weak ? (
            <label className="flex items-start gap-2 rounded-[var(--radius-control)] border border-critical/25 bg-critical/[0.05] px-3 py-2.5 text-[13px] text-ink">
              <input type="checkbox" className="mt-0.5" checked={sendAnyway} onChange={(e) => setSendAnyway(e.target.checked)} />
              <span>
                The quality check scored this build {build.quality!.score} of 100, under what a client should see. Send it anyway
                <span className="block text-[12px] text-ink-subtle">For example when the client asked for an early look.</span>
              </span>
            </label>
          ) : null}
        </div>
      </ModalBody>
      <ModalFooter>
        <Button variant="ghost" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button variant="primary" onClick={send} disabled={pending || !to.trim() || !subject.trim() || !message.trim() || (weak && !sendAnyway)}>
          <Send aria-hidden />
          {pending ? "Sending…" : "Send"}
        </Button>
      </ModalFooter>
    </Modal>
  );
}

