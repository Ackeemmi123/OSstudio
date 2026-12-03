/**
 * Offers and news, and notes on shop products, as a client keeps them in the
 * client app. An offer has a title, a short text, an optional photo, a first
 * day and a last day. A product note is the client's own photo and short text
 * for a product of their shop, and the mark "sold out today".
 *
 * The client writes in one language. The site's other languages are added by
 * the translation agent and checked before they are kept (translation.ts);
 * a language that could not be translated safely is simply absent from
 * `words`, and the offer is then not shown in that language.
 *
 * Pure: no database, no clock of its own. The database repeats the checks on
 * structure (start_client_change), which is the gate nothing gets around.
 */
import { datesText, daysBetween, isDate, MAX_DAYS_AHEAD, type HoursLocale } from "./hours";

export type ContentLocale = HoursLocale;
export const CONTENT_LOCALES = ["fi", "sv", "en"] as const;

/** How many offers may be current or coming at once. */
export const MAX_OFFERS = 3;
export const MAX_OFFER_TITLE = 80;
export const MAX_OFFER_TEXT = 300;
/** A photo's description, which becomes its alternative text on the site. */
export const MAX_PHOTO_DESCRIPTION = 160;
export const MAX_PRODUCT_TEXT = 300;
export const MAX_PRODUCT_NOTES = 200;

const PHOTO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A product of the spec, by its item id (schema.ts idSchema). */
const PRODUCT_ID = /^[a-z][a-z0-9_-]{0,63}$/;
/** Markup and anything invisible: never in a text a client writes. */
const FORBIDDEN = /[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

export interface OfferWords {
  title: string;
  text?: string;
  /** The photo's description in this language. Present exactly when the offer has a photo. */
  alt?: string;
}

export interface ClientOffer {
  id: string;
  /** Dates as "YYYY-MM-DD", both included. */
  from: string;
  to: string;
  /** The language the client wrote in. */
  language: ContentLocale;
  /** The client's own words under `language`, and each translation that passed the checks. */
  words: Partial<Record<ContentLocale, OfferWords>>;
  /** client_photos.id of the client's own photo. */
  photo?: string;
}

export interface ProductWords {
  text?: string;
  alt?: string;
}

export interface ProductNote {
  language?: ContentLocale;
  words?: Partial<Record<ContentLocale, ProductWords>>;
  photo?: string;
  /** The day (in Finland) the client marked the product sold out. It counts on that day only. */
  soldOutOn?: string;
}

export type ProductNotes = Record<string, ProductNote>;

export interface ContentProblem {
  code:
    | "shape"
    | "title_missing"
    | "title_long"
    | "text_long"
    | "characters"
    | "date"
    | "dates_order"
    | "ended"
    | "too_far"
    | "too_long"
    | "too_many"
    | "alt_missing"
    | "alt_long"
    | "sold_out_day";
  /** Which offer (its place in the list) or which product (its id). */
  offer?: number;
  product?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

/** What is wrong with one text: not a text, empty where one is needed, too long, or with markup or invisible characters. */
function textProblem(value: unknown, max: number, needed: boolean): "shape" | "missing" | "long" | "characters" | null {
  if (value === undefined) return needed ? "missing" : null;
  if (typeof value !== "string") return "shape";
  if (value !== value.trim() || !value) return value.trim() ? "shape" : "missing";
  if ([...value].length > max) return "long";
  return FORBIDDEN.test(value) ? "characters" : null;
}

/** An offer that has not ended. */
export const isCurrent = (offer: Pick<ClientOffer, "to">, today: string) => offer.to >= today;

/** The offers without those whose last day has passed: they drop off by themselves. */
export function withoutEndedOffers(offers: readonly ClientOffer[], today: string): ClientOffer[] {
  return offers.filter((offer) => isCurrent(offer, today));
}

export type OffersCheck = { ok: true; offers: ClientOffer[] } | { ok: false; problems: ContentProblem[] };

/**
 * Checks offers from anywhere: exactly the known fields, a title in the
 * language the client wrote in, short texts without markup, real dates in
 * order, not ended and not too far ahead, at most three, and a description
 * for a photo in every language the offer has. Returns them with nothing else.
 */
export function checkOffers(input: unknown, today: string): OffersCheck {
  if (!Array.isArray(input)) return { ok: false, problems: [{ code: "shape" }] };
  const problems: ContentProblem[] = [];
  if (input.length > MAX_OFFERS) problems.push({ code: "too_many" });
  const offers: ClientOffer[] = [];
  const ids = new Set<string>();
  for (const [index, value] of input.slice(0, MAX_OFFERS).entries()) {
    const add = (code: ContentProblem["code"]) => problems.push({ code, offer: index });
    if (!isRecord(value) || !onlyKeys(value, ["id", "from", "to", "language", "words", "photo"]) || typeof value.id !== "string" || !PHOTO_ID.test(value.id) || ids.has(value.id)) {
      add("shape");
      continue;
    }
    ids.add(value.id);
    if (!(CONTENT_LOCALES as readonly unknown[]).includes(value.language) || !isRecord(value.words) || !onlyKeys(value.words, CONTENT_LOCALES) || !(String(value.language) in value.words)) {
      add("shape");
      continue;
    }
    if (value.photo !== undefined && (typeof value.photo !== "string" || !PHOTO_ID.test(value.photo))) {
      add("shape");
      continue;
    }
    const before = problems.length;
    if (!isDate(value.from) || !isDate(value.to)) add("date");
    else if (value.to < value.from) add("dates_order");
    else if (value.to < today) add("ended");
    else if (daysBetween(today, value.from) > MAX_DAYS_AHEAD) add("too_far");
    else if (daysBetween(value.from, value.to) > MAX_DAYS_AHEAD) add("too_long");
    const words: ClientOffer["words"] = {};
    for (const locale of CONTENT_LOCALES) {
      const entry = value.words[locale];
      if (entry === undefined) continue;
      if (!isRecord(entry) || !onlyKeys(entry, ["title", "text", "alt"])) {
        add("shape");
        continue;
      }
      const title = textProblem(entry.title, MAX_OFFER_TITLE, true);
      const text = textProblem(entry.text, MAX_OFFER_TEXT, false);
      const alt = value.photo ? textProblem(entry.alt, MAX_PHOTO_DESCRIPTION, true) : entry.alt === undefined ? null : "shape";
      if (title) add(title === "missing" ? "title_missing" : title === "long" ? "title_long" : title);
      if (text) add(text === "long" ? "text_long" : text === "missing" ? "shape" : text);
      if (alt) add(alt === "missing" ? "alt_missing" : alt === "long" ? "alt_long" : alt);
      words[locale] = { title: entry.title as string, ...(entry.text !== undefined ? { text: entry.text as string } : {}), ...(entry.alt !== undefined ? { alt: entry.alt as string } : {}) };
    }
    if (problems.length === before) offers.push({ id: value.id, from: value.from as string, to: value.to as string, language: value.language as ContentLocale, words, ...(value.photo ? { photo: value.photo as string } : {}) });
  }
  return problems.length ? { ok: false, problems } : { ok: true, offers };
}

export type ProductsCheck = { ok: true; products: ProductNotes } | { ok: false; problems: ContentProblem[] };

/** Checks product notes the same way. A "sold out" mark is for today only. */
export function checkProducts(input: unknown, today: string): ProductsCheck {
  if (!isRecord(input)) return { ok: false, problems: [{ code: "shape" }] };
  const problems: ContentProblem[] = [];
  if (Object.keys(input).length > MAX_PRODUCT_NOTES) return { ok: false, problems: [{ code: "too_many" }] };
  const products: ProductNotes = {};
  for (const [id, value] of Object.entries(input)) {
    const add = (code: ContentProblem["code"]) => problems.push({ code, product: id });
    if (!PRODUCT_ID.test(id) || !isRecord(value) || !onlyKeys(value, ["language", "words", "photo", "soldOutOn"])) {
      add("shape");
      continue;
    }
    if (value.photo !== undefined && (typeof value.photo !== "string" || !PHOTO_ID.test(value.photo))) {
      add("shape");
      continue;
    }
    if (value.soldOutOn !== undefined && value.soldOutOn !== today) {
      add(isDate(value.soldOutOn) ? "sold_out_day" : "shape");
      continue;
    }
    const note: ProductNote = { ...(value.photo ? { photo: value.photo as string } : {}), ...(value.soldOutOn ? { soldOutOn: value.soldOutOn as string } : {}) };
    if (value.words !== undefined || value.language !== undefined) {
      if (!(CONTENT_LOCALES as readonly unknown[]).includes(value.language) || !isRecord(value.words) || !onlyKeys(value.words, CONTENT_LOCALES) || !(String(value.language) in value.words)) {
        add("shape");
        continue;
      }
      const words: NonNullable<ProductNote["words"]> = {};
      for (const locale of CONTENT_LOCALES) {
        const entry = value.words[locale];
        if (entry === undefined) continue;
        if (!isRecord(entry) || !onlyKeys(entry, ["text", "alt"]) || (entry.text === undefined && entry.alt === undefined)) {
          add("shape");
          continue;
        }
        const text = textProblem(entry.text, MAX_PRODUCT_TEXT, false);
        const alt = value.photo ? textProblem(entry.alt, MAX_PHOTO_DESCRIPTION, true) : entry.alt === undefined ? null : "shape";
        if (text) add(text === "long" ? "text_long" : text === "missing" ? "shape" : text);
        if (alt) add(alt === "missing" ? "alt_missing" : alt === "long" ? "alt_long" : alt);
        words[locale] = { ...(entry.text !== undefined ? { text: entry.text as string } : {}), ...(entry.alt !== undefined ? { alt: entry.alt as string } : {}) };
      }
      note.language = value.language as ContentLocale;
      note.words = words;
    } else if (value.photo) {
      // A photo always has its description.
      add("alt_missing");
      continue;
    }
    if (Object.keys(note).length) products[id] = note;
  }
  return problems.length ? { ok: false, problems } : { ok: true, products };
}

/** The notes without "sold out" marks from earlier days: the mark ends at midnight in Finland. */
export function withoutOldSoldOut(products: ProductNotes, today: string): ProductNotes {
  const out: ProductNotes = {};
  for (const [id, note] of Object.entries(products)) {
    const kept = { ...note };
    if (kept.soldOutOn && kept.soldOutOn !== today) delete kept.soldOutOn;
    if (Object.keys(kept).length) out[id] = kept;
  }
  return out;
}

/** Whether the content holds something whose day has passed, which the published site may still show until it is built again. */
export function hasExpired(content: { offers?: readonly ClientOffer[]; products?: ProductNotes } | null | undefined, today: string): boolean {
  return Boolean(content?.offers?.some((offer) => !isCurrent(offer, today)) || Object.values(content?.products ?? {}).some((note) => note.soldOutOn && note.soldOutOn !== today));
}

const OFFER_WORDS: Record<ContentLocale, { heading: string; valid: (dates: string) => string }> = {
  fi: { heading: "Ajankohtaista", valid: (dates) => `Voimassa ${dates}` },
  sv: { heading: "Aktuellt", valid: (dates) => `Gäller ${dates}` },
  en: { heading: "News and offers", valid: (dates) => `Valid ${dates}` },
};

/** The heading a design puts over the offers. */
export const offersHeading = (locale: ContentLocale) => OFFER_WORDS[locale].heading;

/** An offer as a design draws it in one language. */
export interface DrawnOffer {
  id: string;
  title: string;
  text?: string;
  /** When it holds: "Voimassa 2.–8.12." */
  dates: string;
  /** The client photo to show, with its description in this language. */
  photo?: { id: string; alt: string };
}

/**
 * What a site shows of the offers on `today`, in one language: those not yet
 * over that have words in that language, the first to start first, at most
 * three. An offer is shown from the day it is published, with its dates, so
 * one that starts later reads as coming.
 */
export function drawnOffers(offers: readonly ClientOffer[] | undefined, locale: ContentLocale, today: string): DrawnOffer[] {
  return withoutEndedOffers(offers ?? [], today)
    .filter((offer) => offer.words[locale]?.title)
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.id.localeCompare(b.id))
    .slice(0, MAX_OFFERS)
    .map((offer) => {
      const words = offer.words[locale]!;
      return {
        id: offer.id,
        title: words.title,
        ...(words.text ? { text: words.text } : {}),
        dates: OFFER_WORDS[locale].valid(datesText(offer.from, offer.to, locale)),
        ...(offer.photo && words.alt ? { photo: { id: offer.photo, alt: words.alt } } : {}),
      };
    });
}

/** Every client photo the content points at. */
export function photosIn(content: { offers?: readonly ClientOffer[]; products?: ProductNotes } | null | undefined): string[] {
  return [...new Set([...(content?.offers ?? []).flatMap((offer) => (offer.photo ? [offer.photo] : [])), ...Object.values(content?.products ?? {}).flatMap((note) => (note.photo ? [note.photo] : []))])];
}

/** A client photo's id as a design's picture id: short, and never one of the spec's own. */
export const photoAssetId = (photoId: string) => `app-photo-${photoId.replace(/-/g, "").slice(0, 16)}`;
