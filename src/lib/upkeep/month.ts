import { monthlyReport, type MonthFacts } from "@/lib/maintenance/report";
import { findings, judge, wasUp } from "./evaluate";
import { proofCard, proofLines, type ProofCard } from "./proof-card";
import type { DailyCheck, Finding, ProofRun, PublishedSite, Vitals } from "./types";

export interface MonthInput {
  site: PublishedSite;
  studio: string;
  /** YYYY-MM-01. */
  month: string;
  /** The month's daily checks, oldest first, each with the proof that was current that day. */
  days: { check: DailyCheck; proof: ProofRun | null }[];
  /** Real visitors' speed from PageSpeed, when Google has it. */
  field: Vitals | null;
  forms: number;
  formsBefore: number;
  published: MonthFacts["published"];
  portalUrl: string | null;
}

export interface MonthOutcome {
  report: { subject: string; text: string };
  card: ProofCard | null;
  /** Why a person should read the report before it goes; empty when it can go by itself. */
  hold: string[];
  /** For the studio only: every kind of finding the month had, with how many days. */
  summary: { code: Finding["code"]; days: number; open: boolean }[];
}

/**
 * The month's report, written from the daily checks and the latest proof, in
 * the site's language. It goes by itself unless something is still open on
 * the last day, or the proof found an accessibility error: then a person reads
 * it first, so a client is never told all is well while it is not.
 */
export function monthUpkeep(input: MonthInput): MonthOutcome {
  const checks = input.days.map((d) => d.check);
  const proof = [...input.days].reverse().find((d) => d.proof)?.proof ?? null;
  const facts: MonthFacts = { checks: checks.length, checksOk: checks.filter(wasUp).length, forms: input.forms, formsBefore: input.formsBefore, published: input.published };
  const card = proof ? proofCard(proof, input.site.url, input.site.locale, { field: input.field, uptime: { ok: facts.checksOk, all: facts.checks } }) : null;

  const counts = new Map<Finding["code"], number>();
  for (const day of input.days) for (const f of new Set(judge(day.check, day.proof).map((d) => d.code))) counts.set(f, (counts.get(f) ?? 0) + 1);
  const open = findings(input.site, input.days);
  const summary = [...counts].map(([code, days]) => ({ code, days, open: open.some((f) => f.code === code) }));
  const hold = open.filter((f) => f.severity === "act").map((f) => f.message);

  // The card gives the seconds; only Lighthouse's score, when a Lighthouse run gave one, stays in the old line.
  const speed = card?.speed.performance != null ? { performance: card.speed.performance, accessibility: null, lcpSeconds: null } : null;
  const report = monthlyReport({
    locale: input.site.locale,
    client: input.site.client,
    studio: input.studio,
    siteUrl: input.site.url,
    month: input.month,
    facts,
    speed,
    quality: null,
    portalUrl: input.portalUrl,
    proof: card ? proofLines(card) : null,
  });
  return { report, card, hold, summary };
}
