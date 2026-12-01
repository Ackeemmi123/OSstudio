"use client";

import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { useStudioStore } from "@/components/providers/studio-provider";
import { Button } from "@/components/ui/button";
import { Field, TextArea, TextInput } from "@/components/ui/field";
import { Modal, ModalBody, ModalFooter } from "@/components/ui/modal";
import { errorMessage } from "@/lib/data/studio-store";
import { DRAFT_STEP_LABELS, draftFromWebsite, MAX_DRAFT_PAGES, PROSPECT_DRAFT_DAYS, type DraftRepository, type DraftStep } from "@/lib/prospect/draft-from-website";

const STEPS = Object.keys(DRAFT_STEP_LABELS) as DraftStep[];

/**
 * A prospect's free draft from its public website, in one step: the name,
 * the address and a few more pages of the same site. Only the public pages
 * go to the AI, never a contact person's name, e-mail or phone (public-only.ts).
 * The draft link is for the owner to look at before sending it.
 */
export function DraftFromWebsiteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} busy={busy} title="Draft from a website" description="A free draft for a prospect, from their public website only. You review the link before you send it.">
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

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (step || !name.trim() || !url.trim() || !publicOnly) return;
    setError(null);
    onBusyChange(true);
    try {
      const result = await store.run((repository) =>
        draftFromWebsite(repository as DraftRepository, { name, urls: [url, ...more.split(/\s+/)], by: "Studio member" }, { onStep: setStep }),
      );
      setLink({ href: result.build.link, clientId: result.client.id, score: result.build.quality?.score ?? null });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setStep(null);
      onBusyChange(false);
    }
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
            and read it before you send it. The link closes in {PROSPECT_DRAFT_DAYS} days.
          </p>
        </ModalBody>
        <ModalFooter>
          <Button variant="primary" onClick={() => router.push(`/clients/${encodeURIComponent(link.clientId)}`)}>
            Go to the prospect
          </Button>
        </ModalFooter>
      </>
    );
  }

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
              Only the public pages go to the AI (Anthropic, USA), with e-mail addresses, phone numbers and contact people removed, as axivo.fi/tietosuoja promises.
              <span className="block text-[12px] text-ink-subtle">Leave contact details and call notes out of this form. The draft is deleted {PROSPECT_DRAFT_DAYS} days after the last contact if nothing follows.</span>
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
          {step ? "Drafting…" : "Draft"}
        </Button>
      </ModalFooter>
    </form>
  );
}
