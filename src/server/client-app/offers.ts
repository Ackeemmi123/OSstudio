/**
 * The client app's Offers screen: the offers on the site now, a form for a
 * new one, the translations before publishing, and after publishing the
 * Share button. One address, /app/offers, in three states.
 *
 * The form's second step carries the offer and its translations in hidden
 * fields. They are only a proposal: the publish checks the offer again and
 * drops any translation that adds a fact (publish.ts), whatever the fields
 * say.
 */
import { datesText } from "@/lib/client-app/hours";
import { MAX_OFFERS, MAX_OFFER_TEXT, MAX_OFFER_TITLE, MAX_PHOTO_DESCRIPTION, checkOffers, withoutEndedOffers, type ClientOffer, type ContentLocale, type ContentProblem, type OfferWords as OfferTexts } from "@/lib/client-app/offers";
import type { ClientAppState } from "./contract";
import { escapeHtml as e, refusal, shell } from "./pages";
import type { GoogleStatus } from "./google";
import { googleRefusal } from "./google-pages";
import type { Translated } from "./translate";
import { GOOGLE_WORDS } from "./words-google";
import { OFFER_WORDS } from "./words-offers";
import { WORDS, type AppLocale } from "./words";

/** The form as the person filled it in, and what the first step added to it. */
export interface OfferForm {
  id: string;
  title: string;
  text: string;
  from: string;
  to: string;
  language: ContentLocale;
  /** A photo already stored for this offer (client_photos.id), and its description. */
  photo: string;
  description: string;
  /** The other languages' words, as the translation step proposed them. */
  translations: Partial<Record<ContentLocale, OfferTexts>>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LOCALES: readonly ContentLocale[] = ["fi", "sv", "en"];

/** One paragraph: line breaks and runs of spaces become one space. */
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/** The language the client writes in: the app's, when the site has it; otherwise the site's main one. */
export function writingLanguage(state: ClientAppState, locale: AppLocale): ContentLocale {
  return state.site?.locales.includes(locale) ? locale : (state.site?.locale ?? "fi");
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

export function emptyOfferForm(language: ContentLocale, today: string, id: string): OfferForm {
  return { id, title: "", text: "", from: today, to: addDays(today, 6), language, photo: "", description: "", translations: {} };
}

/** Reads the form from a request. Anything that is not in the expected form is read as empty. */
export function offerFormFrom(form: FormData, language: ContentLocale, newId: string): OfferForm {
  const value = (name: string, max: number) => {
    const field = form.get(name);
    return typeof field === "string" ? field.slice(0, max) : "";
  };
  const translations: OfferForm["translations"] = {};
  try {
    const parsed = JSON.parse(value("translations", 8000) || "{}") as Record<string, unknown>;
    for (const locale of LOCALES) {
      const entry = parsed?.[locale] as Record<string, unknown> | undefined;
      if (!entry || typeof entry !== "object" || typeof entry.title !== "string") continue;
      translations[locale] = { title: entry.title, ...(typeof entry.text === "string" ? { text: entry.text } : {}), ...(typeof entry.alt === "string" ? { alt: entry.alt } : {}) };
    }
  } catch {
    // Not JSON: no translations.
  }
  const id = value("id", 40);
  const written = value("language", 2) as ContentLocale;
  const photo = value("photo", 40);
  return { id: UUID.test(id) ? id : newId, title: oneLine(value("title", 400)), text: oneLine(value("text", 1200)), from: value("from", 10), to: value("to", 10), language: LOCALES.includes(written) ? written : language, photo: UUID.test(photo) ? photo : "", description: oneLine(value("description", 600)), translations };
}

/** The offer a form describes, with the translations that are for the site's own languages. */
export function offerFromForm(form: OfferForm, siteLocales: readonly ContentLocale[]): unknown {
  const own = { title: form.title, ...(form.text ? { text: form.text } : {}), ...(form.photo ? { alt: form.description } : {}) };
  const words: Record<string, unknown> = { [form.language]: own };
  for (const locale of siteLocales) {
    const entry = form.translations[locale];
    if (locale === form.language || !entry) continue;
    // A translation has exactly the texts the client wrote.
    words[locale] = { title: entry.title, ...(form.text ? { text: entry.text } : {}), ...(form.photo ? { alt: entry.alt } : {}) };
  }
  return { id: form.id, from: form.from, to: form.to || form.from, language: form.language, words, ...(form.photo ? { photo: form.photo } : {}) };
}

/** What is wrong with the form's own offer, checked as the last of the client's offers. */
export function offerFormProblems(form: OfferForm, current: readonly ClientOffer[], siteLocales: readonly ContentLocale[], today: string): ContentProblem[] {
  if (current.length >= MAX_OFFERS) return [{ code: "too_many" }];
  const checked = checkOffers([offerFromForm({ ...form, translations: {} }, siteLocales)], today);
  return checked.ok ? [] : checked.problems;
}

/** The texts to translate, with the most characters each may have. */
export function textsToTranslate(form: OfferForm): Record<string, { text: string; max: number }> {
  return { title: { text: form.title, max: MAX_OFFER_TITLE }, ...(form.text ? { text: { text: form.text, max: MAX_OFFER_TEXT } } : {}), ...(form.photo ? { alt: { text: form.description, max: MAX_PHOTO_DESCRIPTION } } : {}) };
}

/** The translations that passed, as the form carries them to the publish. */
export function translationsFrom(languages: Translated): OfferForm["translations"] {
  const out: OfferForm["translations"] = {};
  for (const [locale, language] of Object.entries(languages) as [ContentLocale, Translated[ContentLocale]][]) {
    if (language?.ok && language.texts.title) out[locale] = { title: language.texts.title, ...(language.texts.text ? { text: language.texts.text } : {}), ...(language.texts.alt ? { alt: language.texts.alt } : {}) };
  }
  return out;
}

function hidden(form: OfferForm): string {
  const field = (name: string, value: string) => `<input type="hidden" name="${name}" value="${e(value)}">`;
  return field("id", form.id) + field("title", form.title) + field("text", form.text) + field("from", form.from) + field("to", form.to) + field("language", form.language) + field("photo", form.photo) + field("description", form.description) + field("translations", JSON.stringify(form.translations));
}

function offerCard(words: OfferTexts, dates: string, photo: string): string {
  return `${photo && words.alt ? `<img class="photo" src="/app/photo/${e(photo)}" alt="${e(words.alt)}">` : ""}<p class="big">${e(words.title)}</p>${words.text ? `<p>${e(words.text)}</p>` : ""}<p class="hint">${e(dates)}</p>`;
}

export interface OffersPageInput {
  locale: AppLocale;
  nonce: string;
  state: ClientAppState;
  today: string;
  form: OfferForm;
  problems?: ContentProblem[];
  photoProblem?: string;
  refused?: string;
  done?: "published" | "removed";
  /** The offer just published, to share. */
  share?: string;
  /** The second step: the translations, and the languages left out. */
  preview?: { languages: Translated };
  /** The Google connection, while its switch is on: with a location chosen, an offer can be posted there too. */
  google?: GoogleStatus | "soon" | null;
  /** How the posting to Google just went ("sent", or why not). May come from a link. */
  googleDone?: string;
}

export function offersPage(input: OffersPageInput): string {
  const { locale, state, today, form } = input;
  const w = WORDS[locale];
  const o = OFFER_WORDS[locale];
  const site = state.site;
  const siteLocales = site?.locales ?? [];
  const current = withoutEndedOffers(state.offers ?? [], today);
  const canPublish = Boolean(site) && state.publishingEnabled;
  const problems = input.problems ?? [];
  const problem = problems.length ? (o.problems[problems[0].code] ?? o.problems.shape) : "";
  const refused = input.refused === "translation_limit" ? o.translationLimit : input.refused === "translation_limit_hour" ? o.translationLimitHour : refusal(w, input.refused);
  const dates = (offer: { from: string; to: string }) => datesText(offer.from, offer.to, locale);
  const g = GOOGLE_WORDS[locale];
  const google = input.google && input.google !== "soon" && input.google.connected && input.google.location && !input.google.broken ? input.google : null;
  const googleNote = !input.google ? "" : input.googleDone === "sent" ? `<div class="note good" role="status"><strong>${e(g.postSent)}</strong></div>` : googleRefusal(g, input.googleDone) ? `<div class="note bad" role="alert"><strong>${e(g.postFailed)}</strong>${e(googleRefusal(g, input.googleDone))}</div>` : "";

  const shared = input.share ? current.find((offer) => offer.id === input.share) : undefined;
  const sharedWords = shared ? (shared.words[writingLanguage(state, locale)] ?? shared.words[shared.language]) : undefined;
  const shareText = sharedWords ? [sharedWords.title, sharedWords.text].filter(Boolean).join("\n") : "";
  const share = shared && site && sharedWords
    ? `<section class="card" id="share" aria-labelledby="share-title" data-text="${e(shareText)}" data-url="${e(site.url)}"${shared.photo ? ` data-photo="/app/photo/${e(shared.photo)}"` : ""}>
<h2 id="share-title" style="margin-top:0">${e(o.shareTitle)}</h2>
<p class="lead">${e(o.shareLead)}</p>
<button type="button" id="share-go" hidden>${e(o.share)}</button>
<label for="share-text">${e(o.shareText)}</label>
<textarea id="share-text" readonly rows="4">${e(`${shareText}\n${site.url}`)}</textarea>
<button type="button" class="quiet" id="share-copy" hidden>${e(o.copy)}</button>
<p class="note good" id="share-done" role="status" hidden>${e(o.copied)}</p>
<p><a class="tap" href="${e(site.url)}" rel="noopener noreferrer" target="_blank">${e(o.shareLink)}</a></p>
</section>`
    : "";

  const list = current.length
    ? `<ul class="plain" aria-labelledby="current">${current
        .map((offer) => {
          const words = offer.words[writingLanguage(state, locale)] ?? offer.words[offer.language]!;
          const languages = LOCALES.filter((entry) => offer.words[entry]).map((entry) => o.languages[entry]).join(", ");
          return `<li><span>${e(words.title)}<span class="when">${e(dates(offer))}${siteLocales.length > 1 ? ` · ${e(o.shownIn(languages))}` : ""}${google?.posted.includes(offer.id) ? ` · ${e(g.onGoogle)}` : ""}</span></span>${canPublish ? `<form method="post" action="/app/offers/remove" data-slow><input type="hidden" name="id" value="${e(offer.id)}"><button class="quiet small">${e(o.remove)}<span class="sr">: ${e(words.title)}</span></button></form>` : ""}</li>`;
        })
        .join("")}</ul>`
    : `<p class="lead">${e(o.none)}</p>`;

  let step: string;
  if (input.preview) {
    const own = { title: form.title, ...(form.text ? { text: form.text } : {}), ...(form.photo ? { alt: form.description } : {}) };
    const others = siteLocales.filter((entry) => entry !== form.language);
    step = `<h2>${e(o.previewTitle)}</h2>
<p class="lead">${e(o.previewLead)}</p>
<section class="card" lang="${form.language}"><p class="hint">${e(o.yourText)} (${e(o.languages[form.language])})</p>${offerCard(own, dates(form), form.photo)}</section>
${others
  .map((entry) => {
    const translated = form.translations[entry];
    return translated
      ? `<section class="card" lang="${entry}"><p class="hint" lang="${locale}">${e(o.translation(o.languages[entry]))}</p>${offerCard(translated, datesText(form.from, form.to || form.from, entry), "")}</section>`
      : `<div class="note bad" role="status">${e(o.leftOut(o.languages[entry]))}</div>`;
  })
  .join("")}
<form method="post" action="/app/offers/publish" data-slow>${hidden(form)}
${google ? `<label class="check"><input type="checkbox" name="google" value="1"> ${e(g.postTick)}</label><p class="hint">${e(g.postHint)}</p>` : ""}
<p class="note" id="working" role="status" hidden>${e(w.publishing)}</p>
<button${canPublish ? "" : " disabled"}>${e(w.publish)}</button>
<p class="hint">${e(w.publishHint)}</p>
</form>
<form method="post" action="/app/offers/edit">${hidden({ ...form, translations: {} })}<button class="quiet">${e(o.edit)}</button></form>`;
  } else if (current.length >= MAX_OFFERS) {
    step = `<h2>${e(o.newOffer)}</h2><div class="note" role="status">${e(o.full)}</div>`;
  } else {
    const multi = siteLocales.some((entry) => entry !== form.language);
    const titleProblem = problems.some((entry) => entry.code.startsWith("title") || entry.code === "characters" || entry.code === "shape");
    const dateProblem = problems.some((entry) => ["date", "dates_order", "ended", "too_far", "too_long"].includes(entry.code));
    step = `<h2>${e(o.newOffer)}</h2>
<form method="post" action="/app/offers/preview" enctype="multipart/form-data" novalidate>
<input type="hidden" name="id" value="${e(form.id)}"><input type="hidden" name="language" value="${form.language}">
${multi ? `<p class="lead">${e(o.writeIn(o.languages[form.language]))}</p>` : ""}
<label for="offer-title">${e(o.offerTitle)}</label>
<input id="offer-title" name="title" type="text" maxlength="${MAX_OFFER_TITLE}" required value="${e(form.title)}" aria-describedby="offer-title-hint${problem ? " offer-problem" : ""}"${titleProblem ? ' aria-invalid="true"' : ""}>
<p class="hint" id="offer-title-hint">${e(o.offerTitleHint)}</p>
<label for="offer-text">${e(o.offerText)}</label>
<textarea id="offer-text" name="text" rows="4" maxlength="${MAX_OFFER_TEXT}" aria-describedby="offer-text-hint">${e(form.text)}</textarea>
<p class="hint" id="offer-text-hint">${e(o.offerTextHint)}</p>
<div class="times"><div><label for="offer-from">${e(o.from)}</label><input id="offer-from" name="from" type="date" value="${e(form.from)}"${dateProblem ? ' aria-invalid="true" aria-describedby="offer-problem"' : ""}></div><div><label for="offer-to">${e(o.to)}</label><input id="offer-to" name="to" type="date" value="${e(form.to)}"${dateProblem ? ' aria-invalid="true" aria-describedby="offer-problem"' : ""}></div></div>
<fieldset${input.photoProblem ? ' aria-describedby="photo-problem"' : ""}>
<legend>${e(o.photo)}</legend>
${form.photo ? `<input type="hidden" name="photo" value="${e(form.photo)}"><img class="photo" src="/app/photo/${e(form.photo)}" alt="${e(o.photoAlt(form.description))}">` : `<label for="offer-photo" class="sr">${e(o.photo)}</label><input id="offer-photo" name="file" type="file" accept="image/jpeg,image/png,image/webp" data-photo aria-describedby="offer-photo-hint">
<p class="hint" id="offer-photo-hint">${e(o.photoHint)}</p>`}
<label for="offer-description">${e(o.photoDescription)}</label>
<input id="offer-description" name="description" type="text" maxlength="${MAX_PHOTO_DESCRIPTION}" value="${e(form.description)}" aria-describedby="offer-description-hint">
<p class="hint" id="offer-description-hint">${e(o.photoDescriptionHint)}</p>
${form.photo ? "" : `<label class="check"><input type="checkbox" name="consent" value="1"> ${e(o.photoConsent)}</label>`}
${input.photoProblem ? `<p class="problem" id="photo-problem" role="alert">${e(input.photoProblem)}</p>` : ""}
</fieldset>
${problem ? `<p class="problem" id="offer-problem" role="alert">${e(problem)}</p>` : ""}
${multi ? `<p class="hint">${e(o.aiNote)}</p>` : ""}
<button${canPublish ? "" : " disabled"}>${e(multi ? o.preview : o.previewTitle)}</button>
</form>`;
  }

  const body = `<p><a class="tap" href="/app">← ${e(w.back)}</a></p>
<h1>${e(o.title)}</h1>
<p class="lead">${e(o.lead)}</p>
${input.done ? `<div class="note good" role="status"><strong>${e(input.done === "removed" ? o.removed : o.published)}</strong></div>` : ""}
${googleNote}
${share}
${!state.publishingEnabled ? `<div class="note bad" role="status"><strong>${e(w.publishingOff)}</strong></div>` : ""}
${refused ? `<div class="note bad" role="alert"><strong>${e(refused)}</strong></div>` : ""}
${input.preview ? "" : `<h2 id="current">${e(o.current)}</h2>${list}`}
${step}`;
  return shell({ locale, nonce: input.nonce, title: o.title, body, path: "/app/offers", signedIn: state.user.email });
}
