"use client";

import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { useStudioStore } from "@/components/providers/studio-provider";
import { Button } from "@/components/ui/button";
import { Field, TextArea, TextInput } from "@/components/ui/field";
import { Modal, ModalBody, ModalFooter } from "@/components/ui/modal";
import { describeFindings } from "@/lib/agents/outgoing-check";
import type { DraftPreview } from "@/lib/agents/public-preview";
import { errorMessage } from "@/lib/data/studio-store";
import { DRAFT_STEP_LABELS, draftFromWebsite, keepingNote, MAX_DRAFT_PAGES, type DraftRepository, type DraftStep } from "@/lib/prospect/draft-from-website";

const STEPS = Object.keys(DRAFT_STEP_LABELS) as DraftStep[];
/** What happens to the prospect's material: true to what the database does today. */
const KEEPING_NOTE = keepingNote();

/**
 * A prospect's free draft from its public website, in one step: the name,
 * the address and a few more pages of the same site. Before anything goes to
 * the AI, the person sees exactly what would be sent, with the removals
 * marked, and confirms. Only the public pages go, never a contact person's
 * name, e-mail or phone (public-only.ts, outgoing-check.ts). The draft link
 * is for the owner to look at before sending it.
 */
export function DraftFromWebsiteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} busy={busy} title="Draft from a website" description="A free draft for a prospect, from their public website only. You see what goes to the AI before it is sent, and review the link before you send it.">
      {open ? <DraftForm onClose={onClose} onBusyChange={setBusy} /> : null}
    </Modal>
  );
}

function DraftForm({ onClose, onBusyChange }: { onClose: () => void; onBusyChange: (busy: boolean) => void }) {
  const store = useStudioStore();
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [more, setMore] = useState("");
  const [publicOnly, setPublicOnly] = useState(false);
  const [step, setStep] = useState<DraftStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ href: string; clientId: string; score: number | null } | null>(null);
  const [preview, setPreview] = useState<DraftPreview | null>(null);
  const decide = useRef<((send: boolean) => void) | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (step || !name.trim() || !url.trim() || !publicOnly) return;
    setError(null);
    onBusyChange(true);
    try {
      const result = await store.run((repository) =>
        draftFromWebsite(repository as DraftRepository, { name, urls: [url, ...more.split(/\s+/)], by: "Studio member" }, {
          onStep: setStep,
          approve: (shown) =>
            new Promise<boolean>((resolve) => {
              decide.current = resolve;
              setPreview(shown);
            }),
        }),
      );
      setLink({ href: result.build.link, clientId: result.client.id, score: result.build.quality?.score ?? null });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setStep(null);
      setPreview(null);
      decide.current = null;
      onBusyChange(false);
    }
  }

  function answer(send: boolean) {
    setPreview(null);
    decide.current?.(send);
    decide.current = null;
  }

  if (link) {
    return (
      <>
        <ModalBody className="flex flex-col gap-3 text-[13.5px]">
          <p className="flex items-center gap-2 text-ink">
            <Check aria-hidden className="size-4 text-positive" /> The draft is built{link.score !== null ? `, quality ${link.score}/100` : ""}.
          </p>
          <p>
            <a href={link.href} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
              Open the draft
            </a>{" "}
            and read it before you send it.
          </p>
          <p className="text-[12.5px] text-ink-subtle">{KEEPING_NOTE}</p>
        </ModalBody>
        <ModalFooter>
          <Button variant="primary" onClick={() => router.push(`/clients/${encodeURIComponent(link.clientId)}`)}>
            Go to the prospect
          </Button>
        </ModalFooter>
      </>
    );
  }

  if (preview) return <PreviewStep preview={preview} onAnswer={answer} />;

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <ModalBody className="flex flex-col gap-4">
        <fieldset disabled={Boolean(step)} className="flex flex-col gap-4">
          <Field id={`${id}-name`} label="Business name" required>
            <TextInput id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder="As on their website" />
          </Field>
          <Field id={`${id}-url`} label="Website" required hint="Their public home page. Nothing is published.">
            <TextInput id={`${id}-url`} value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" autoComplete="off" placeholder="example.fi" />
          </Field>
          <Field id={`${id}-more`} label="More pages of the same site" hint={`Optional, one per line, at most ${MAX_DRAFT_PAGES - 1}.`}>
            <TextArea id={`${id}-more`} rows={2} value={more} onChange={(e) => setMore(e.target.value)} />
          </Field>
          <label className="flex items-start gap-2 text-[13px] text-ink">
            <input type="checkbox" className="mt-0.5" checked={publicOnly} onChange={(e) => setPublicOnly(e.target.checked)} />
            <span>
              Only the public pages go to the AI (Anthropic, USA), with e-mail addresses, phone numbers and people&apos;s names removed, as axivo.fi/tietosuoja promises. You see the text before it is sent.
              <span className="block text-[12px] text-ink-subtle">Leave contact details and call notes out of this form. {KEEPING_NOTE}</span>
            </span>
          </label>
        </fieldset>
        {step ? (
          <ol className="flex flex-col gap-1 text-[13px]" aria-live="polite">
            {STEPS.map((s) => (
              <li key={s} className={STEPS.indexOf(s) < STEPS.indexOf(step) ? "text-ink-subtle" : s === step ? "flex items-center gap-2 text-ink" : "text-ink-subtle/60"}>
                {s === step ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : null}
                {DRAFT_STEP_LABELS[s]}
              </li>
            ))}
          </ol>
        ) : null}
        {error ? (
          <p role="alert" className="rounded-[var(--radius-control)] border border-critical/30 bg-critical/[0.05] px-3 py-2.5 text-[13px] text-critical">
            The draft was not finished. {error} Whatever was made is kept under the prospect.
          </p>
        ) : null}
      </ModalBody>
      <ModalFooter>
        <Button variant="ghost" onClick={onClose} disabled={Boolean(step)}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={Boolean(step) || !name.trim() || !url.trim() || !publicOnly} aria-busy={Boolean(step)}>
          {step ? "Drafting…" : "Read the pages"}
        </Button>
      </ModalFooter>
    </form>
  );
}

/** Exactly what goes to the AI, with a mark wherever something was removed, and one button to send it. */
export function PreviewStep({ preview, onAnswer }: { preview: DraftPreview; onAnswer: (send: boolean) => void }) {
  const { removed, check } = preview;
  const counts = [
    removed.emails ? `${removed.emails} e-mail address${removed.emails === 1 ? "" : "es"}` : null,
    removed.phones ? `${removed.phones} phone or other long number${removed.phones === 1 ? "" : "s"}` : null,
    removed.names ? `${removed.names} name${removed.names === 1 ? "" : "s"}` : null,
    removed.other ? `${removed.other} other detail${removed.other === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  const mark = <span className="mx-0.5 rounded-[3px] bg-critical/[0.12] px-1 text-[11px] font-medium text-critical not-italic">removed</span>;
  return (
    <>
      <ModalBody className="flex min-h-0 flex-col gap-3 text-[13px]">
        <p className="text-ink">
          This is exactly what goes to the AI, after Axivo&apos;s fixed instructions. Read it: no person&apos;s name, e-mail address or phone number may be left.
        </p>
        <p className="text-ink-subtle">{counts.length ? `Removed: ${counts.join(", ")}.` : "Nothing needed removing."}</p>
        <div data-testid="draft-preview" tabIndex={0} aria-label="Text to be sent to the AI" className="max-h-[50vh] overflow-y-auto rounded-[var(--radius-control)] border border-line bg-surface-muted px-3 py-2.5 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-ink">
          <div className="text-ink-subtle">{preview.header}</div>
          {preview.sources.map((source, s) => (
            <div key={s} className="mt-3">
              <div className="font-semibold">{source.label}</div>
              {source.lines.map((line, i) =>
                line.kind === "same" ? (
                  <div key={i}>{line.text || " "}</div>
                ) : line.kind === "removed" ? (
                  <div key={i} className="text-ink-subtle">{mark} a line with contact details</div>
                ) : (
                  <div key={i}>{line.segments.map((segment, k) => (segment.removed ? <span key={k}>{mark}</span> : <span key={k}>{segment.text}</span>))}</div>
                ),
              )}
            </div>
          ))}
        </div>
        {check.ok ? null : (
          <p role="alert" className="rounded-[var(--radius-control)] border border-critical/30 bg-critical/[0.05] px-3 py-2.5 text-critical">
            The final check found {describeFindings(check.found)} in this text, so it cannot be sent. Make this draft by hand, with the prospect&apos;s written consent.
          </p>
        )}
      </ModalBody>
      <ModalFooter>
        <Button variant="ghost" onClick={() => onAnswer(false)}>
          Don&apos;t send
        </Button>
        <Button variant="primary" onClick={() => onAnswer(true)} disabled={!check.ok} data-testid="send-to-ai">
          Send to the AI
        </Button>
      </ModalFooter>
    </>
  );
}
