"use client";

import { Languages } from "lucide-react";
import { useState } from "react";
import { AiConsent } from "@/components/agents/ai-consent";
import { useAgentStatus } from "@/components/agents/use-agent-status";
import { useStudio } from "@/components/providers/studio-provider";
import { useStudioAction } from "@/components/providers/use-studio-action";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { translateResultOf, type AgentRunRecord } from "@/lib/agents/contract";
import { formatUsd } from "@/lib/agents/pricing";
import { applyTranslations, type TranslateResult, type TranslateSuggestion } from "@/lib/agents/translate";
import type { SiteSpec } from "@/lib/site-spec/schema";
import { missingTranslations } from "@/lib/site-spec/translations";
import type { SpecEditing } from "./site-spec-editor";

/**
 * Translating the texts a site's other languages lack. Claude reads the saved
 * spec's missing texts in the main language and proposes each translation
 * beside its original. Nothing changes until a person takes them, one by one
 * or all at once, and only empty fields are filled.
 */
export function TranslatePanel({ clientId, projectId, specId, spec, editing, flush }: { clientId: string; projectId: string; specId: string; spec: SiteSpec; editing: SpecEditing; flush: () => Promise<boolean> }) {
  const state = useStudio();
  const supabase = state.status === "ready" && state.info.kind === "supabase";
  const status = useAgentStatus(supabase);
  const { run: act, pending, canEdit } = useStudioAction();
  const [consent, setConsent] = useState(false);
  const main = spec.locales.default;
  const missing = spec.locales.available.filter((locale) => locale !== main).reduce((sum, locale) => sum + missingTranslations(spec, locale).length, 0);
  if (!supabase || status.state === "unavailable" || state.status !== "ready" || spec.locales.available.length < 2) return null;
  const runs = state.snapshot.agentRuns.filter((r) => r.taskType === "design.translate" && r.inputs.some((i) => i.type === "artifact" && i.id === specId));
  const latest: AgentRunRecord | undefined = [...runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const result = translateResultOf(latest);
  if (!latest && missing === 0) return null;

  async function ask(force: boolean) {
    // The pass reads the stored spec, so store what is on the screen first.
    if (!(await flush())) return;
    await act((r) => r.requestTranslation!(clientId, projectId, specId, { force, aiConsent: true }), "The translation could not be started.");
  }

  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-line bg-surface-muted/40 px-4 py-3" data-testid="translate">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13.5px] font-medium text-ink">
          Translations {missing ? <span className="font-normal text-ink-muted">· {missing} {missing === 1 ? "text" : "texts"} missing</span> : null}
        </p>
        {canEdit && missing ? (
          <Button size="xs" variant="ghost" onClick={() => ask(Boolean(latest))} disabled={pending || status.state !== "available" || !consent} aria-busy={pending}>
            <Languages aria-hidden />
            {pending ? "Translating… about two minutes" : "Translate the missing texts"}
          </Button>
        ) : null}
      </div>
      {canEdit && missing && !pending && latest?.status !== "queued" && latest?.status !== "running" ? <AiConsent checked={consent} onChange={setConsent} /> : null}
      {!latest ? (
        <p className="text-[12.5px] text-ink-muted">
          Claude reads the saved texts that another language lacks and proposes each translation beside its original. You take them one by one or all at once; only empty fields are filled. Names and titles stay as they are. The contact person&apos;s name, email addresses and phone numbers are not sent.
        </p>
      ) : latest.status === "queued" || latest.status === "running" ? (
        <p className="text-[12.5px] text-ink-muted">The texts are being translated. It takes a minute or two; reload to see them.</p>
      ) : latest.status === "needs_input" ? (
        <p className="text-[12.5px] text-ink-muted">{latest.blocker}</p>
      ) : latest.status === "failed" || latest.status === "cancelled" ? (
        <p className="text-[12.5px] text-ink-muted">No translations this time. {latest.error?.message ?? ""}</p>
      ) : result ? (
        <TranslateReview result={result} spec={spec} editing={editing} />
      ) : null}
      {latest ? (
        <p className="text-[11.5px] text-ink-subtle">
          Proposals only.
          {latest.runner === "fixture" ? " Produced by the test provider, not by an AI model." : ""}
          {latest.costMicros !== null && latest.runner !== "fixture" ? ` Estimated cost ${formatUsd(latest.costMicros)}.` : ""}
        </p>
      ) : null}
    </div>
  );
}

function TranslateReview({ result, spec, editing }: { result: TranslateResult; spec: SiteSpec; editing: SpecEditing }) {
  const toast = useToast();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [taken, setTaken] = useState<ReadonlySet<string>>(new Set());
  const open = result.suggestions.filter((s) => !taken.has(s.path));

  function toggle(path: string) {
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function take(picked: TranslateSuggestion[]) {
    // Counted on a copy of the spec as it is now; the edit itself runs when React applies it.
    const outcome = applyTranslations(structuredClone(spec), picked);
    editing.change((draft) => void applyTranslations(draft, picked));
    setTaken((current) => new Set([...current, ...picked.map((s) => s.path)]));
    setChosen(new Set());
    const skipped = [
      outcome.writtenSince ? `${outcome.writtenSince} already written by someone, kept` : "",
      outcome.changedSince ? `${outcome.changedSince} left out: the original changed after the pass read it` : "",
    ].filter(Boolean);
    toast.success(`${outcome.taken} ${outcome.taken === 1 ? "translation" : "translations"} taken.${skipped.length ? ` ${skipped.join("; ")}.` : " Check them in the preview."}`);
  }

  return (
    <div className="flex flex-col gap-2 text-[12.5px] text-ink-muted">
      <p>
        {result.suggestions.length} translations for version {result.specVersion}
        {result.dropped.length ? `; ${result.dropped.length} left out by the checks` : ""}
        {result.unanswered ? `; ${result.unanswered} not answered` : ""}
        {result.left ? `; ${result.left} more after these, translate again once these are taken` : ""}.
      </p>
      {open.length ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button size="xs" variant="primary" onClick={() => take(open)} disabled={!editing.editable}>
              Take all {open.length}
            </Button>
            <Button size="xs" variant="ghost" onClick={() => take(open.filter((s) => chosen.has(s.path)))} disabled={!editing.editable || chosen.size === 0}>
              Take {chosen.size || ""} ticked
            </Button>
          </div>
          <ul className="flex flex-col">
            {open.map((s) => (
              <li key={s.path} className="grid gap-x-4 gap-y-1 border-t border-line/60 py-2 first:border-t-0 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
                <input type="checkbox" className="mt-1" checked={chosen.has(s.path)} onChange={() => toggle(s.path)} disabled={!editing.editable} aria-label={`Take the translation of ${s.name} into ${s.language}`} />
                <div className="min-w-0">
                  <p className="text-[11px] tracking-[0.04em] text-ink-subtle uppercase">{s.name} · original</p>
                  <p className="text-[13px] whitespace-pre-wrap text-ink-muted">{s.original}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] tracking-[0.04em] text-ink-subtle uppercase">{s.language}</p>
                  <p className="text-[13px] whitespace-pre-wrap text-ink">{s.text}</p>
                  {s.note ? <p className="mt-1 text-[12px] text-caution">{s.note}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : result.suggestions.length ? (
        <p>All translations are taken. Translate again for any texts still missing.</p>
      ) : (
        <p>No translation passed the checks. Write these by hand, or translate again.</p>
      )}
      {result.dropped.length ? (
        <details>
          <summary className="cursor-pointer text-ink-subtle">Left out by the checks</summary>
          <ul className="list-disc pl-5">
            {result.dropped.map((d, i) => (
              <li key={i}>
                {d.name}: {d.reason}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
