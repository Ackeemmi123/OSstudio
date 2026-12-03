/**
 * Translating what a client wrote in the client app into the site's other
 * languages. It goes through the existing translation agent: the same
 * request the studio's translation sends (src/lib/agents/translate.ts, with
 * e-mail addresses and phone numbers replaced by stand-ins), the same
 * instructions, and the same checks on the answer (nothing empty, stand-ins
 * kept, the length, no instruction left in brackets). On top of those, the
 * invented-facts check (src/lib/client-app/translation-check.ts): a language
 * whose translation adds a name, number or address is left out, and the
 * studio gets a note.
 *
 * The model call, the daily limit and the note come in as deps, so this is
 * tested with a model that is not one.
 */
import { normalizeTranslations, StandIns, type TranslateInput, type TranslatePlan } from "@/lib/agents/translate";
import type { ContentLocale } from "@/lib/client-app/offers";
import { unsafeTranslation } from "@/lib/client-app/translation-check";
import { SITE_LOCALE_LABELS } from "@/lib/site-spec/catalog";
import type { SiteSpec } from "@/lib/site-spec/schema";

export interface TranslationRequest {
  /** The language the client wrote in, and the site's other languages. */
  from: ContentLocale;
  to: ContentLocale[];
  /** What to translate, by a short name ("title", "text", "alt"), with the most characters each may have. */
  texts: Record<string, { text: string; max: number }>;
  /**
   * Each text stands or falls by itself (a list of dish names), instead of a language's texts together (an offer's
   * title, text and photo description). A language then comes back with the texts that passed, and `refused` for the rest.
   */
  each?: boolean;
}

export type TranslatedLanguage = { ok: true; texts: Record<string, string>; refused?: Record<string, string> } | { ok: false; reason: string };
export type Translated = Partial<Record<ContentLocale, TranslatedLanguage>>;

export interface TranslateDeps {
  /** Records the client's request and checks the day's limit. `client`: the business name, which stays as it is. */
  begin: (languages: ContentLocale[]) => Promise<{ ok: true; client: string; industry: string | null } | { ok: false; reason: "signed_out" | "limit" | "limit_hour" }>;
  /** One call to the translation agent's model, within the AI budget. Null when it could not be made. */
  call: (input: TranslateInput) => Promise<unknown | null>;
  /** Tells the studio which languages were left out, and why. */
  note: (left: { language: ContentLocale; reason: string }[]) => Promise<void>;
}

/** "limit": the client's 40 requests a day are used up. "limit_hour": its 10 an hour. */
export type TranslateOutcome = { ok: true; languages: Translated } | { ok: false; reason: "signed_out" | "limit" | "limit_hour" };

const NOT_MADE = "The translation could not be made.";
/** Markup and anything invisible: a translation is one paragraph of plain text, like the client's own. */
const NOT_PLAIN = /[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

export async function translateForClient(request: TranslationRequest, deps: TranslateDeps): Promise<TranslateOutcome> {
  const to = request.to.filter((locale) => locale !== request.from);
  const keys = Object.keys(request.texts);
  if (!to.length || !keys.length) return { ok: true, languages: {} };
  const begun = await deps.begin(to);
  if (!begun.ok) return begun;

  const stands = new StandIns(null);
  const plan: TranslatePlan = { input: { client: { name: stands.hide(begun.client) }, industry: begun.industry, from: SITE_LOCALE_LABELS[request.from], texts: [], examples: [] }, originals: new Map(), limits: new Map(), stands: stands.values, left: 0 };
  for (const locale of to) {
    for (const key of keys) {
      const { text, max } = request.texts[key];
      const path = `${locale}.${key}`;
      const hidden = stands.hide(text);
      plan.originals.set(path, text);
      plan.limits.set(path, max);
      plan.input.texts.push({ path, name: key, language: SITE_LOCALE_LABELS[locale], text: hidden, maxLength: Math.max(1, max - Math.max(0, text.length - hidden.length)) });
    }
  }

  const languages: Translated = {};
  const output = await deps.call(plan.input).catch(() => null);
  let kept = new Map<string, string>();
  const dropped = new Map<string, string>();
  if (output !== null) {
    try {
      // The translation agent's own checks. The paths are not a spec's, so its last step (the spec schema) has nothing to say.
      const result = normalizeTranslations(output, plan, { id: "client-app", version: 0, spec: {} as SiteSpec });
      kept = new Map(result.suggestions.map((suggestion) => [suggestion.path, suggestion.text]));
      for (const entry of result.dropped) dropped.set(entry.path, entry.reason);
    } catch {
      // Not in the expected form: nothing is kept.
    }
  }
  const original = Object.fromEntries(keys.map((key) => [key, request.texts[key].text]));
  for (const locale of to) {
    if (request.each) {
      const texts: Record<string, string> = {};
      const refused: Record<string, string> = {};
      for (const key of keys) {
        const text = kept.get(`${locale}.${key}`);
        const reason = text === undefined ? (dropped.get(`${locale}.${key}`) ?? NOT_MADE) : NOT_PLAIN.test(text) ? "The translation has characters a text cannot have." : unsafeTranslation({ [key]: original[key] }, { [key]: text });
        if (reason) refused[key] = reason;
        else texts[key] = text!;
      }
      languages[locale] = { ok: true, texts, ...(Object.keys(refused).length ? { refused } : {}) };
      continue;
    }
    const texts: Record<string, string> = {};
    let reason: string | null = null;
    for (const key of keys) {
      const text = kept.get(`${locale}.${key}`);
      if (text === undefined) reason ??= dropped.get(`${locale}.${key}`) ?? NOT_MADE;
      else texts[key] = text;
    }
    // A translation is one paragraph without markup, like the client's own text.
    if (!reason && Object.values(texts).some((text) => NOT_PLAIN.test(text))) reason = "The translation has characters a text cannot have.";
    reason ??= unsafeTranslation(original, texts);
    languages[locale] = reason ? { ok: false, reason } : { ok: true, texts };
  }
  const left = to.flatMap((locale) => {
    const language = languages[locale];
    if (language?.ok && language.refused) return [{ language: locale, reason: Object.values(language.refused)[0].slice(0, 300) }];
    return language && !language.ok ? [{ language: locale, reason: language.reason.slice(0, 300) }] : [];
  });
  if (left.length) await deps.note(left).catch(() => undefined);
  return { ok: true, languages };
}
