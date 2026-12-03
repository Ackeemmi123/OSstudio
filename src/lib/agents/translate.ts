/**
 * Translating the missing texts (Website Factory). A site in several
 * languages is built only when every text of the main language is in each of
 * the others (translations.ts). The Design agent proposes the missing ones
 * from the main language; a person sees each beside the original and takes
 * them one by one or all at once. Nothing changes until they do.
 *
 * Only texts that are empty in the target language are offered, and a
 * proposal is written only while that field is still empty and the original
 * is unchanged: a text the studio wrote is never overwritten.
 *
 * The contact person's name, email addresses and phone numbers in the texts
 * are not sent: each is replaced by a stand-in such as {{P1}} before the call
 * and put back after it. A proposal that loses or invents a stand-in is
 * dropped.
 */
import { z } from "zod";
import { SITE_LOCALE_LABELS, SITE_LOCALES, type SiteLocale } from "@/lib/site-spec/catalog";
import { siteSpecSchema, type SiteSpec } from "@/lib/site-spec/schema";
import { pageLabel, visibleTexts } from "@/lib/site-spec/texts";
import { missingTranslations } from "@/lib/site-spec/translations";

export const TRANSLATE_LIMITS = {
  /** Texts sent per pass. The rest wait for the next pass, after these are taken. */
  texts: 200,
  /** Characters of original text sent per pass. */
  characters: 50_000,
  /** Already translated pairs sent as examples of the studio's words. */
  examples: 40,
  exampleCharacters: 8_000,
} as const;

/** What a field takes when the schema names no limit. Every localized text has one today. */
const DEFAULT_MAX_LENGTH = 300;

export interface TranslateText {
  /** Where the translation goes, with its language: "pages.2.title.sv". */
  path: string;
  /** "Home: the page title". */
  name: string;
  /** The target language, e.g. "Swedish". */
  language: string;
  /** The original in the main language, with stand-ins for contact details. */
  text: string;
  /** The most characters the translation may have, with its stand-ins as they are sent. */
  maxLength: number;
}

export interface TranslateInput {
  /** The client's business name, which stays as it is in every language. */
  client: { name: string };
  industry: string | null;
  /** The main language, e.g. "Finnish". */
  from: string;
  texts: TranslateText[];
  /** Texts the studio already translated in this spec, so the same words and names are used. */
  examples: { language: string; original: string; translation: string }[];
}

/** What the runner keeps beside the input and never sends: the original of each text and the values behind the stand-ins. */
export interface TranslatePlan {
  input: TranslateInput;
  originals: Map<string, string>;
  /** The most characters each field takes, with the values behind the stand-ins put back. */
  limits: Map<string, number>;
  stands: Map<string, string>;
  /** Missing texts beyond the limits of one pass. */
  left: number;
}

/* -------------------------------------------------------------------------- */
/* What is sent                                                               */
/* -------------------------------------------------------------------------- */

function readAt(root: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((at, key) => (at && typeof at === "object" ? (at as Record<string, unknown>)[key] : undefined), root);
}

function writeAt(root: unknown, path: string, value: string): boolean {
  const keys = path.split(".");
  const last = keys.pop()!;
  const parent = readAt(root, keys.join("."));
  if (!parent || typeof parent !== "object") return false;
  (parent as Record<string, unknown>)[last] = value;
  return true;
}

/**
 * The most characters each path takes, read from the spec schema itself so
 * the limits are never written twice: every path is filled with an overlong
 * text on a copy, and the schema says where it stops.
 */
export function textLimits(spec: SiteSpec, paths: readonly string[]): Map<string, number> {
  const probe = structuredClone(spec);
  for (const path of paths) writeAt(probe, path, "x".repeat(10_000));
  const limits = new Map<string, number>();
  const parsed = siteSpecSchema.safeParse(probe);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      if (issue.code === "too_big" && issue.origin === "string") limits.set(issue.path.join("."), Number(issue.maximum));
    }
  }
  return new Map(paths.map((path) => [path, limits.get(path) ?? DEFAULT_MAX_LENGTH]));
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Seven or more digits with spaces, dashes or brackets between them, optionally after a +. */
const PHONE = /\+?\d[\d \-()]{5,}\d/g;
const STAND = /\{\{P\d+\}\}/g;

/** Replaces contact details with stand-ins, the same value always with the same one. */
export class StandIns {
  readonly values = new Map<string, string>();
  private readonly byValue = new Map<string, string>();
  private readonly names: RegExp[];

  constructor(contactPerson: string | null) {
    const name = contactPerson?.trim() ?? "";
    const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // The whole name first, then each part of it, as a whole word.
    const parts = name ? [name, ...name.split(/\s+/).filter((part) => part.length >= 3)] : [];
    this.names = parts.map((part) => new RegExp(`(?<![\\p{L}\\d])${escape(part)}(?![\\p{L}\\d])`, "gu"));
  }

  private stand(value: string): string {
    let token = this.byValue.get(value);
    if (!token) {
      token = `{{P${this.byValue.size + 1}}}`;
      this.byValue.set(value, token);
      this.values.set(token, value);
    }
    return token;
  }

  hide(text: string): string {
    let out = text.replace(EMAIL, (found) => this.stand(found));
    out = out.replace(PHONE, (found) => ((found.match(/\d/g)?.length ?? 0) >= 7 ? this.stand(found) : found));
    for (const name of this.names) out = out.replace(name, (found) => this.stand(found));
    return out;
  }
}

/** Puts the values back. */
export function restoreStandIns(text: string, stands: ReadonlyMap<string, string>): string {
  return text.replace(STAND, (token) => stands.get(token) ?? token);
}

function standCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of text.match(STAND) ?? []) counts.set(token, (counts.get(token) ?? 0) + 1);
  return counts;
}

/**
 * The texts the site's main language has and another language lacks, with
 * their limits, cut to one pass; and a few already translated pairs as
 * examples. Contact details are replaced by stand-ins.
 */
export function buildTranslatePlan(spec: SiteSpec, client: { name: string; contactPerson: string | null }): TranslatePlan {
  const main = spec.locales.default;
  const targets = spec.locales.available.filter((locale) => locale !== main);
  const names = new Map(visibleTexts(spec).map((t) => [t.path.replace(/\.(en|sv|fi)$/, ""), t.name]));
  const missing = targets.flatMap((locale) => missingTranslations(spec, locale).map((at) => ({ at, locale })));
  const limits = textLimits(
    spec,
    missing.map(({ at, locale }) => `${at}.${locale}`),
  );
  const stands = new StandIns(client.contactPerson);

  const texts: TranslateText[] = [];
  const originals = new Map<string, string>();
  let characters = 0;
  let left = 0;
  for (const { at, locale } of missing) {
    const original = String(readAt(spec, `${at}.${main}`) ?? "").trim();
    if (texts.length >= TRANSLATE_LIMITS.texts || characters + original.length > TRANSLATE_LIMITS.characters) {
      left++;
      continue;
    }
    const path = `${at}.${locale}`;
    const hidden = stands.hide(original);
    const limit = limits.get(path) ?? DEFAULT_MAX_LENGTH;
    characters += original.length;
    originals.set(path, original);
    // The model sees the shorter stand-ins, so it is told a limit that leaves room for what they stand for.
    texts.push({ path, name: nameOf(spec, at, names), language: SITE_LOCALE_LABELS[locale], text: hidden, maxLength: Math.max(1, limit - Math.max(0, original.length - hidden.length)) });
  }

  const examples: TranslateInput["examples"] = [];
  let exampleCharacters = 0;
  for (const text of visibleTexts(spec)) {
    if (text.locale !== main || examples.length >= TRANSLATE_LIMITS.examples) continue;
    const at = text.path.replace(/\.(en|sv|fi)$/, "");
    for (const locale of targets) {
      if (examples.length >= TRANSLATE_LIMITS.examples) break;
      const translation = String(readAt(spec, `${at}.${locale}`) ?? "").trim();
      if (!translation || translation === text.text) continue;
      if (exampleCharacters + text.text.length + translation.length > TRANSLATE_LIMITS.exampleCharacters) continue;
      exampleCharacters += text.text.length + translation.length;
      examples.push({ language: SITE_LOCALE_LABELS[locale], original: stands.hide(text.text), translation: stands.hide(translation) });
    }
  }

  return {
    // A sole trader's business name is often the contact person's name.
    input: { client: { name: stands.hide(client.name) }, industry: spec.strategy.industry ?? null, from: SITE_LOCALE_LABELS[main], texts, examples },
    originals,
    limits,
    stands: stands.values,
    left,
  };
}

/** A person's name for a path; a page's web address is not among the visible texts. */
function nameOf(spec: SiteSpec, at: string, names: ReadonlyMap<string, string>): string {
  const known = names.get(at);
  if (known) return known;
  const slug = /^pages\.(\d+)\.slug$/.exec(at);
  if (slug) return `${pageLabel(spec, spec.pages[Number(slug[1])], Number(slug[1]))}: the web address`;
  return at;
}

export function checkTranslateInput(spec: SiteSpec, plan: TranslatePlan): { ok: true } | { ok: false; blocker: string } {
  if (spec.locales.available.length < 2) return { ok: false, blocker: "The site is in one language. Add a language under Settings first." };
  if (!plan.input.texts.length) return { ok: false, blocker: "Every text is already in each of the site's languages. Nothing to translate." };
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* What the model answers, and what is kept                                   */
/* -------------------------------------------------------------------------- */

export const translateModelOutput = z.object({
  translations: z.array(
    z.object({
      /** The path of a text in the request, exactly as given. */
      path: z.string(),
      /** The whole translation. */
      text: z.string(),
      /** Empty, or one short sentence in English on a choice the studio should know: a name kept, an official name used. */
      note: z.string(),
    }),
  ),
});
export type TranslateModelOutput = z.infer<typeof translateModelOutput>;

export interface TranslateSuggestion {
  path: string;
  name: string;
  language: string;
  /** The original in the main language as it was read, to see whether it changed since. */
  original: string;
  text: string;
  /** The model's note on a choice, or what the checks want a person to look at. */
  note: string;
}

export interface TranslateResult {
  kind: "translate";
  specId: string;
  specVersion: number;
  suggestions: TranslateSuggestion[];
  /** Proposals left out by the checks, and why. */
  dropped: { path: string; name: string; reason: string }[];
  /** Texts the model did not answer for. */
  unanswered: number;
  /** Missing texts beyond this pass's limits. */
  left: number;
  externalResearch: false;
}

/** Numbers with their thousands separators joined, so "1 500" and "1,500" are the same number. */
function numbersIn(text: string): string[] {
  return (text.match(/\d+(?:[ ,.]\d{3})*/g) ?? []).map((n) => n.replace(/[ ,.]/g, "")).sort();
}

/** The proposals that pass the checks, with the original beside each, and those dropped with the reason. */
export function normalizeTranslations(output: unknown, plan: TranslatePlan, spec: { id: string; version: number; spec: SiteSpec }): TranslateResult {
  const parsed = translateModelOutput.parse(output);
  const byPath = new Map(plan.input.texts.map((t) => [t.path, t]));
  const kept: TranslateSuggestion[] = [];
  const dropped: TranslateResult["dropped"] = [];
  const seen = new Set<string>();

  for (const proposal of parsed.translations) {
    const sent = byPath.get(proposal.path);
    if (!sent || seen.has(proposal.path)) continue;
    seen.add(proposal.path);
    const drop = (reason: string) => dropped.push({ path: sent.path, name: sent.name, reason });
    const raw = proposal.text.replace(/[ \t]+\n/g, "\n").trim();
    if (!raw) {
      drop("It came back empty.");
      continue;
    }
    const had = standCounts(sent.text);
    const has = standCounts(raw);
    if (had.size !== has.size || [...had].some(([token, n]) => has.get(token) !== n)) {
      drop("It lost or added a name, email address or phone number. Write this one by hand.");
      continue;
    }
    const text = restoreStandIns(raw, plan.stands);
    const original = plan.originals.get(sent.path) ?? "";
    const limit = plan.limits.get(sent.path) ?? DEFAULT_MAX_LENGTH;
    if (text.length > limit) {
      drop(`It is ${text.length} characters; the field takes ${limit}.`);
      continue;
    }
    if (text.includes("[") && !original.includes("[")) {
      drop("It left an instruction in brackets.");
      continue;
    }
    // The note is for the studio, which knows the names: its stand-ins are put back as in the text.
    const notes = [restoreStandIns(proposal.note.trim(), plan.stands).slice(0, 300)];
    const before = numbersIn(original).join(" ");
    if (before !== numbersIn(text).join(" ")) notes.push(`Check the numbers: the original has ${before || "none"}.`);
    kept.push({ path: sent.path, name: sent.name, language: sent.language, original, text, note: notes.filter(Boolean).join(" ") });
  }

  // The schema has the last word: a slug's form, control characters, and the end of a hero heading.
  const probe = structuredClone(spec.spec);
  for (const s of kept) writeAt(probe, s.path, s.text);
  const parsedSpec = siteSpecSchema.safeParse(probe);
  const wrong = new Map<string, string>();
  if (!parsedSpec.success) for (const issue of parsedSpec.error.issues) wrong.set(issue.path.join("."), issue.message);
  const suggestions = kept.filter((s) => {
    const emphasis = /^(pages\.\d+\.sections\.\d+)\.emphasis\.(en|sv|fi)$/.exec(s.path);
    const heading = emphasis ? String(readAt(probe, `${emphasis[1]}.heading.${emphasis[2]}`) ?? "").trim() : "";
    const reason = wrong.get(s.path) ?? (emphasis && !heading.endsWith(s.text.trim()) ? "The words to set apart are not the end of the translated heading." : null);
    if (reason) dropped.push({ path: s.path, name: s.name, reason });
    return !reason;
  });

  return {
    kind: "translate",
    specId: spec.id,
    specVersion: spec.version,
    suggestions,
    dropped,
    unanswered: plan.input.texts.filter((t) => !seen.has(t.path)).length,
    left: plan.left,
    externalResearch: false,
  };
}

/* -------------------------------------------------------------------------- */
/* Taking the chosen proposals                                                */
/* -------------------------------------------------------------------------- */

/**
 * Writes the chosen translations into the spec, in place, only where the
 * field is still empty and the original is as it was when the pass read it.
 * Returns how many were taken, how many fields someone has written since, and
 * how many originals changed since.
 */
export function applyTranslations(spec: SiteSpec, chosen: readonly TranslateSuggestion[]): { taken: number; writtenSince: number; changedSince: number } {
  let taken = 0;
  let writtenSince = 0;
  let changedSince = 0;
  const main = spec.locales.default;
  for (const suggestion of chosen) {
    const at = suggestion.path.replace(/\.(en|sv|fi)$/, "");
    const locale = suggestion.path.slice(at.length + 1) as SiteLocale;
    if (!(SITE_LOCALES as readonly string[]).includes(locale) || locale === main) continue;
    const field = readAt(spec, at);
    if (!field || typeof field !== "object") {
      changedSince++;
      continue;
    }
    const texts = field as Partial<Record<SiteLocale, string>>;
    if (texts[locale]?.trim()) {
      writtenSince++;
      continue;
    }
    if ((texts[main] ?? "").trim() !== suggestion.original.trim()) {
      changedSince++;
      continue;
    }
    texts[locale] = suggestion.text;
    taken++;
  }
  return { taken, writtenSince, changedSince };
}

/* -------------------------------------------------------------------------- */
/* Run bookkeeping                                                             */
/* -------------------------------------------------------------------------- */

export async function translateFingerprint(input: TranslateInput, promptVersion: string): Promise<string> {
  const material = JSON.stringify({ promptVersion, input });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export function translateIdempotencyKey(specId: string, fingerprint: string) {
  return `design.translate:${specId}:${fingerprint}`;
}
