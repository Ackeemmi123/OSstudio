/**
 * The client app's Products screen, for a client whose site has a shop: the
 * products the site sells, each with the price and stock the shop platform
 * says (shown, never changed here), a "Sold out today" button, and the
 * client's own short text and photo for the product.
 *
 * As on the Offers screen, the text's second step carries the translations
 * in hidden fields, and the publish checks them again.
 */
import { MAX_PHOTO_DESCRIPTION, MAX_PRODUCT_TEXT, checkProducts, type ContentLocale, type ContentProblem, type ProductNote, type ProductNotes, type ProductWords } from "@/lib/client-app/offers";
import { shopReadFrom, type ShopRead } from "@/lib/client-app/shopify";
import { eurosText } from "@/lib/site-spec/shop";
import type { ClientAppState } from "./contract";
import { writingLanguage } from "./offers";
import { escapeHtml as e, shell } from "./pages";
import type { Translated } from "./translate";
import { OFFER_WORDS } from "./words-offers";
import { PRODUCT_WORDS } from "./words-products";
import { WORDS, type AppLocale } from "./words";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PRODUCT_ID = /^[a-z][a-z0-9_-]{0,63}$/;
const LOCALES: readonly ContentLocale[] = ["fi", "sv", "en"];
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/** A product of the site's shop, as the app lists it. */
export interface ShopProduct {
  id: string;
  name: string;
  /** The shop platform's variant numbers, with what sets each apart. */
  variants: { id: string; label: string }[];
}

type SpecText = Partial<Record<ContentLocale, string>> | undefined;

/** The products the site sells, from the live spec's products section, named in the app's language when the site has it. */
export function shopProducts(state: ClientAppState, locale: AppLocale): ShopProduct[] {
  const site = state.site;
  if (!site?.products) return [];
  const text = (value: SpecText) => (value?.[locale] ?? value?.[site.locale] ?? Object.values(value ?? {})[0] ?? "").trim();
  return site.products.flatMap((item) => {
    if (!item || typeof item.id !== "string" || !PRODUCT_ID.test(item.id)) return [];
    const variants = item.variants?.length ? item.variants.flatMap((variant) => (variant.checkoutId ? [{ id: variant.checkoutId, label: text(variant.label) }] : [])) : item.checkoutId ? [{ id: item.checkoutId, label: "" }] : [];
    return [{ id: item.id, name: text(item.title) || item.id, variants }];
  });
}

/** The form for a product's own text and photo. */
export interface ProductForm {
  id: string;
  text: string;
  language: ContentLocale;
  photo: string;
  description: string;
  translations: Partial<Record<ContentLocale, ProductWords>>;
}

export function productFormFrom(form: FormData, language: ContentLocale): ProductForm {
  const value = (name: string, max: number) => {
    const field = form.get(name);
    return typeof field === "string" ? field.slice(0, max) : "";
  };
  const translations: ProductForm["translations"] = {};
  try {
    const parsed = JSON.parse(value("translations", 8000) || "{}") as Record<string, unknown>;
    for (const locale of LOCALES) {
      const entry = parsed?.[locale] as Record<string, unknown> | undefined;
      if (!entry || typeof entry !== "object") continue;
      translations[locale] = { ...(typeof entry.text === "string" ? { text: entry.text } : {}), ...(typeof entry.alt === "string" ? { alt: entry.alt } : {}) };
    }
  } catch {
    // Not JSON: no translations.
  }
  const written = value("language", 2) as ContentLocale;
  const photo = value("photo", 40);
  return { id: value("id", 64), text: oneLine(value("text", 1200)), language: LOCALES.includes(written) ? written : language, photo: UUID.test(photo) ? photo : "", description: oneLine(value("description", 600)), translations };
}

/** The note a form describes, keeping today's "sold out" mark if the product has one. Null: nothing of the client's own is left. */
export function noteFromForm(form: ProductForm, siteLocales: readonly ContentLocale[], existing: ProductNote | undefined): ProductNote | null {
  const mark = existing?.soldOutOn ? { soldOutOn: existing.soldOutOn } : {};
  if (!form.text && !form.photo) return Object.keys(mark).length ? mark : null;
  const own = { ...(form.text ? { text: form.text } : {}), ...(form.photo ? { alt: form.description } : {}) };
  const words: NonNullable<ProductNote["words"]> = { [form.language]: own };
  for (const locale of siteLocales) {
    const entry = form.translations[locale];
    if (locale === form.language || !entry) continue;
    words[locale] = { ...(form.text ? { text: entry.text } : {}), ...(form.photo ? { alt: entry.alt } : {}) } as ProductWords;
  }
  return { ...mark, language: form.language, words, ...(form.photo ? { photo: form.photo } : {}) };
}

/** The client's notes with one product's note set, or taken away. */
export function withNote(notes: ProductNotes, id: string, note: ProductNote | null): ProductNotes {
  const out = { ...notes };
  if (note && Object.keys(note).length) out[id] = note;
  else delete out[id];
  return out;
}

export function productFormProblems(form: ProductForm, today: string): ContentProblem[] {
  const note = noteFromForm({ ...form, translations: {} }, [], undefined);
  if (!note) return [];
  const checked = checkProducts({ [PRODUCT_ID.test(form.id) ? form.id : "x"]: note }, today);
  return checked.ok ? [] : checked.problems;
}

export function productTextsToTranslate(form: ProductForm): Record<string, { text: string; max: number }> {
  return { ...(form.text ? { text: { text: form.text, max: MAX_PRODUCT_TEXT } } : {}), ...(form.photo ? { alt: { text: form.description, max: MAX_PHOTO_DESCRIPTION } } : {}) };
}

export function productTranslationsFrom(languages: Translated): ProductForm["translations"] {
  const out: ProductForm["translations"] = {};
  for (const [locale, language] of Object.entries(languages) as [ContentLocale, Translated[ContentLocale]][]) {
    if (language?.ok) out[locale] = { ...(language.texts.text ? { text: language.texts.text } : {}), ...(language.texts.alt ? { alt: language.texts.alt } : {}) };
  }
  return out;
}

function hidden(form: ProductForm): string {
  const field = (name: string, value: string) => `<input type="hidden" name="${name}" value="${e(value)}">`;
  return field("id", form.id) + field("text", form.text) + field("language", form.language) + field("photo", form.photo) + field("description", form.description) + field("translations", JSON.stringify(form.translations));
}

const READ_TIME: Record<AppLocale, Intl.DateTimeFormat> = {
  fi: new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }),
  sv: new Intl.DateTimeFormat("sv-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }),
  en: new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
};

export interface ProductsPageInput {
  locale: AppLocale;
  nonce: string;
  state: ClientAppState;
  today: string;
  /** The product whose form is open with these values (after a mistake, or on the way back from the preview). */
  form?: ProductForm;
  problems?: ContentProblem[];
  photoProblem?: string;
  refused?: string;
  done?: "published" | "sold_out" | "back";
  share?: string;
  preview?: { languages: Translated };
}

export function productsPage(input: ProductsPageInput): string {
  const { locale, state, today, form } = input;
  const w = WORDS[locale];
  const o = OFFER_WORDS[locale];
  const p = PRODUCT_WORDS[locale];
  const site = state.site;
  const siteLocales = site?.locales ?? [];
  const written = writingLanguage(state, locale);
  const canPublish = Boolean(site) && state.publishingEnabled;
  const notes = state.products ?? {};
  const products = shopProducts(state, locale);
  const read: ShopRead | null = site?.shop ? shopReadFrom(state.shopRead) : null;
  const usable = read && read.domain === site?.shop?.domain ? read : null;
  const problems = input.problems ?? [];
  const problem = problems.length ? (o.problems[problems[0].code] ?? o.problems.shape) : "";
  const refused = input.refused === "translation_limit" ? o.translationLimit : input.refused && input.refused in w.refusals ? w.refusals[input.refused as keyof typeof w.refusals] : "";
  const done = input.done === "sold_out" ? p.markedSoldOut : input.done === "back" ? p.markedBack : input.done === "published" ? p.published : "";

  const shared = input.share ? products.find((product) => product.id === input.share) : undefined;
  const sharedNote = shared ? notes[shared.id] : undefined;
  const sharedText = shared ? [shared.name, sharedNote?.words?.[written]?.text ?? sharedNote?.words?.[sharedNote.language ?? written]?.text].filter(Boolean).join("\n") : "";
  const share = shared && site
    ? `<section class="card" id="share" aria-labelledby="share-title" data-text="${e(sharedText)}" data-url="${e(site.url)}"${sharedNote?.photo ? ` data-photo="/app/photo/${e(sharedNote.photo)}"` : ""}>
<h2 id="share-title" style="margin-top:0">${e(o.shareTitle)}</h2>
<p class="lead">${e(o.shareLead)}</p>
<button type="button" id="share-go" hidden>${e(o.share)}</button>
<label for="share-text">${e(o.shareText)}</label>
<textarea id="share-text" readonly rows="4">${e(`${sharedText}\n${site.url}`)}</textarea>
<button type="button" class="quiet" id="share-copy" hidden>${e(o.copy)}</button>
<p class="note good" id="share-done" role="status" hidden>${e(o.copied)}</p>
<p><a class="tap" href="${e(site.url)}" rel="noopener noreferrer" target="_blank">${e(o.shareLink)}</a></p>
</section>`
    : "";

  let main: string;
  if (input.preview && form) {
    const product = products.find((entry) => entry.id === form.id);
    const others = siteLocales.filter((entry) => entry !== form.language);
    const card = (words: ProductWords, photo: string) => `${photo && words.alt ? `<img class="photo" src="/app/photo/${e(photo)}" alt="${e(words.alt)}">` : ""}${words.text ? `<p>${e(words.text)}</p>` : ""}`;
    main = `<h2>${e(o.previewTitle)}</h2>
<p class="lead">${e(product?.name ?? "")}</p>
<section class="card" lang="${form.language}"><p class="hint">${e(o.yourText)} (${e(o.languages[form.language])})</p>${card({ ...(form.text ? { text: form.text } : {}), ...(form.photo ? { alt: form.description } : {}) }, form.photo)}</section>
${others
  .map((entry) => {
    const translated = form.translations[entry];
    return translated
      ? `<section class="card" lang="${entry}"><p class="hint" lang="${locale}">${e(o.translation(o.languages[entry]))}</p>${translated.text ? `<p>${e(translated.text)}</p>` : ""}${translated.alt ? `<p class="hint">${e(o.photoAlt(translated.alt))}</p>` : ""}</section>`
      : `<div class="note bad" role="status">${e(p.leftOut(o.languages[entry]))}</div>`;
  })
  .join("")}
<form method="post" action="/app/products/publish" data-slow>${hidden(form)}
<p class="note" id="working" role="status" hidden>${e(w.publishing)}</p>
<button${canPublish ? "" : " disabled"}>${e(w.publish)}</button>
<p class="hint">${e(w.publishHint)}</p>
</form>
<p><a class="tap" href="/app/products">${e(p.cancel)}</a></p>`;
  } else {
    main = products.length
      ? products
          .map((product) => {
            const note = notes[product.id];
            const soldOutToday = note?.soldOutOn === today;
            const open = form?.id === product.id;
            const values: ProductForm = open && form ? form : { id: product.id, text: note?.words?.[note.language ?? written]?.text ?? "", language: note?.language ?? written, photo: note?.photo ?? "", description: note?.words?.[note.language ?? written]?.alt ?? "", translations: {} };
            const stock = product.variants
              .map((variant) => {
                const found = usable?.variants[variant.id];
                if (!found) return `<li>${variant.label ? `${e(variant.label)}: ` : ""}${e(p.notInShop)}</li>`;
                return `<li>${variant.label ? `${e(variant.label)}: ` : ""}${usable?.currency === "EUR" ? `${e(eurosText(found.price))} € · ` : ""}${e(found.available ? p.inStock : p.soldOutInShop)}</li>`;
              })
              .join("");
            const multi = siteLocales.some((entry) => entry !== values.language);
            const id = `product-${product.id}`;
            return `<section class="card" aria-labelledby="${id}">
<h2 id="${id}" style="margin-top:0">${e(product.name)}</h2>
${site?.shop && stock ? `<ul class="plain stock">${stock}</ul>` : ""}
${soldOutToday ? `<p class="note" role="status"><strong>${e(p.soldOutNow)}</strong></p>` : ""}
${canPublish ? `<form method="post" action="/app/products/${soldOutToday ? "back" : "sold-out"}" data-slow><input type="hidden" name="id" value="${e(product.id)}"><button class="quiet">${e(soldOutToday ? p.back : p.soldOutToday)}<span class="sr">: ${e(product.name)}</span></button></form>` : ""}
<details${open ? " open" : ""}>
<summary>${e(note?.words ? p.ownChange : p.ownAdd)}</summary>
<form method="post" action="/app/products/preview" enctype="multipart/form-data" novalidate>
<input type="hidden" name="id" value="${e(product.id)}"><input type="hidden" name="language" value="${values.language}">
${multi ? `<p class="lead">${e(o.writeIn(o.languages[values.language]))}</p>` : ""}
<label for="${id}-text">${e(p.ownText)}</label>
<textarea id="${id}-text" name="text" rows="4" maxlength="${MAX_PRODUCT_TEXT}" aria-describedby="${id}-text-hint">${e(values.text)}</textarea>
<p class="hint" id="${id}-text-hint">${e(p.ownTextHint)}</p>
${values.photo ? `<input type="hidden" name="photo" value="${e(values.photo)}"><img class="photo" src="/app/photo/${e(values.photo)}" alt="${e(o.photoAlt(values.description))}"><label class="check"><input type="checkbox" name="nophoto" value="1"> ${e(p.removePhoto)}</label>` : `<label for="${id}-photo">${e(o.photo)}</label><input id="${id}-photo" name="file" type="file" accept="image/jpeg,image/png,image/webp" data-photo aria-describedby="${id}-photo-hint">
<p class="hint" id="${id}-photo-hint">${e(o.photoHint)}</p>`}
<label for="${id}-description">${e(o.photoDescription)}</label>
<input id="${id}-description" name="description" type="text" maxlength="${MAX_PHOTO_DESCRIPTION}" value="${e(values.description)}" aria-describedby="${id}-description-hint">
<p class="hint" id="${id}-description-hint">${e(o.photoDescriptionHint)}</p>
${values.photo ? "" : `<label class="check"><input type="checkbox" name="consent" value="1"> ${e(o.photoConsent)}</label>`}
${open && input.photoProblem ? `<p class="problem" role="alert">${e(input.photoProblem)}</p>` : ""}
${open && problem ? `<p class="problem" role="alert">${e(problem)}</p>` : ""}
${multi ? `<p class="hint">${e(o.aiNote)}</p>` : ""}
<button${canPublish ? "" : " disabled"}>${e(multi ? o.preview : o.previewTitle)}</button>
<p class="hint">${e(p.emptyHint)}</p>
</form>
</details>
</section>`;
          })
          .join("")
      : `<p class="lead">${e(p.none)}</p>`;
  }

  const shopLine = site?.shop
    ? `<p class="hint">${e(p.fromShop)} ${usable ? e(p.readAt(READ_TIME[locale].format(new Date(usable.readAt)))) : e(p.notRead)}</p>`
    : "";
  const body = `<p><a class="tap" href="/app">← ${e(w.back)}</a></p>
<h1>${e(p.title)}</h1>
<p class="lead">${e(p.lead)}</p>
${done ? `<div class="note good" role="status"><strong>${e(done)}</strong></div>` : ""}
${share}
${!state.publishingEnabled ? `<div class="note bad" role="status"><strong>${e(w.publishingOff)}</strong></div>` : ""}
${refused ? `<div class="note bad" role="alert"><strong>${e(refused)}</strong></div>` : ""}
${input.preview ? "" : shopLine}
<p class="note" id="working" role="status" hidden>${e(w.publishing)}</p>
${main}`;
  return shell({ locale, nonce: input.nonce, title: p.title, body, path: "/app/products", signedIn: state.user.email });
}
