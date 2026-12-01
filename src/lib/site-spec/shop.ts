/**
 * A shop in a website spec, apart from how it is drawn: which pages hold it, prices as people
 * type them, a product's sizes in either of its two forms, and what the shop still lacks before
 * the company design can sell from it. The build (to-services.ts) and the checks before approval
 * (validate.ts) read the same list, so a rule is written once.
 */
import { SITE_LOCALE_LABELS, type SiteLocale } from "./catalog";
import type { LocalizedText, SiteSpec, SiteSpecPage, SiteSpecProduct, SiteSpecSection, SiteSpecShop, SiteSpecVariant } from "./schema";

/** A shop's products page and its terms page, told by their addresses in the main language. */
export const SHOP_PAGE = /^(kauppa|verkkokauppa|shop|store|butik|webshop)/;
export const TERMS_PAGE = /(toimitusehdot|ehdot|villkor|terms)/;

/** The VAT rates a product can carry, in the order a person meets them. The company design takes the same. */
export const VAT_RATES = [25.5, 13.5, 10, 0] as const;
export type VatRate = (typeof VAT_RATES)[number];
export const VAT_RATE_LABELS: Record<VatRate, string> = { 25.5: "25,5 %", 13.5: "13,5 % (food)", 10: "10 %", 0: "0 %" };

/** The four parts of the terms page, in their order: one text section each. */
export const TERMS_PARTS = ["delivery", "withdrawal and returns", "payment", "complaints"] as const;

export const SHOP_PLATFORM_LABELS: Record<NonNullable<SiteSpecShop["platform"]>, string> = { shopify: "Shopify" };

type ProductsSection = Extract<SiteSpecSection, { kind: "products" }>;
type TextSection = Extract<SiteSpecSection, { kind: "text" }>;

export interface ShopPages {
  /** The page whose address says shop, and the products section on it that is sold. */
  products?: { page: SiteSpecPage; pageIndex: number; section: ProductsSection; sectionIndex: number };
  terms?: { page: SiteSpecPage; pageIndex: number };
}

/** Where the shop is in the spec. The home page is never one of them. */
export function shopPages(spec: SiteSpec): ShopPages {
  const main = spec.locales.default;
  const named = (page: SiteSpecPage) => page.slug[main]?.trim() || page.id;
  const found: ShopPages = {};
  spec.pages.forEach((page, pageIndex) => {
    if (pageIndex === 0) return;
    const sectionIndex = page.sections.findIndex((section) => section.kind === "products");
    if (!found.products && sectionIndex >= 0 && (SHOP_PAGE.test(named(page)) || page.id === "shop")) {
      found.products = { page, pageIndex, section: page.sections[sectionIndex] as ProductsSection, sectionIndex };
    }
    if (!found.terms && (TERMS_PAGE.test(named(page)) || TERMS_PAGE.test(page.id))) found.terms = { page, pageIndex };
  });
  return found;
}

/** Is this the products section the shop sells from? Others are shown as before. */
export function isShopProducts(spec: SiteSpec, pageIndex: number, sectionIndex: number): boolean {
  if (!spec.shop) return false;
  const { products } = shopPages(spec);
  return products?.pageIndex === pageIndex && products.sectionIndex === sectionIndex;
}

/** A shop's address as people paste it, reduced to the address alone: "https://Kauppa.example.fi/collections" → "kauppa.example.fi". */
export function shopDomainFrom(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/\.$/, "");
}

/* -------------------------------------------------------------------------- */
/* Prices                                                                     */
/* -------------------------------------------------------------------------- */

/** The highest price a product can have, in cents: 100 000 €. */
export const MAX_CENTS = 10_000_000;
/** Spaces people put between thousands: a plain one, and the no-break ones a copied price may have. */
const GROUPED = /^\d{1,3}(?:[   ]\d{3})+$/;

export type EurosResult = { ok: true; cents: number | undefined } | { ok: false; message: string };

/**
 * Euros as people type them, to whole cents: "9,90", "9.90", "9", "9,9", "1 234,50", "12,90 €".
 * Read as text, digit by digit, so no price is ever off by a rounding. Empty: no price.
 * A comma or point followed by three digits ("9,999") could be cents or thousands, so it is refused.
 */
export function parseEuros(input: string): EurosResult {
  const text = input.trim().replace(/^€\s*|\s*€$/g, "");
  if (!text) return { ok: true, cents: undefined };
  // A separator with nothing after it yet ("9,") is a price being typed: 9 euros so far.
  const match = /^([\d   ]+?)(?:[.,](\d{0,2}))?$/.exec(text);
  const whole = match?.[1];
  if (!match || !whole || !(/^\d+$/.test(whole) || GROUPED.test(whole))) return { ok: false, message: "Write the price in euros, like 9,90 or 1 234,50." };
  const digits = whole.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  if (digits.length > 6) return { ok: false, message: "A price can be at most 100 000 €." };
  const cents = Number(digits) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (cents === 0) return { ok: false, message: "A price must be more than 0 €." };
  if (cents > MAX_CENTS) return { ok: false, message: "A price can be at most 100 000 €." };
  return { ok: true, cents };
}

/** Cents as a person reads and edits them: 990 → "9,90", 123450 → "1 234,50". */
export function eurosText(cents: number): string {
  const whole = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+$)/g, " ");
  return `${whole},${String(cents % 100).padStart(2, "0")}`;
}

/* -------------------------------------------------------------------------- */
/* Sizes                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * A product's sizes, from either of its forms: its list of variants, or the one size its single
 * fields describe (`amount`, `checkoutId`, `grams`, written before sizes existed). Never empty:
 * a product without either is one size with nothing filled in yet, under the product's own id.
 */
export function productVariants(item: SiteSpecProduct): SiteSpecVariant[] {
  if (item.variants?.length) return item.variants;
  return [
    {
      id: item.id,
      label: {},
      ...(item.amount !== undefined ? { amount: item.amount } : {}),
      ...(item.checkoutId ? { checkoutId: item.checkoutId } : {}),
      ...(item.grams !== undefined ? { grams: item.grams } : {}),
    },
  ];
}

/* -------------------------------------------------------------------------- */
/* What the shop still lacks                                                  */
/* -------------------------------------------------------------------------- */

export interface ShopProblem {
  /** Where to fix it, as a path into the spec ("shop.legalName", "pages.2.sections.0.items.1.vatRate"). */
  path: string;
  message: string;
}

const listed = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0]);
const text = (value: LocalizedText | undefined, locale: SiteLocale) => (value?.[locale] ?? "").trim();

/** The name of a product in a message: "Product 2 (Mug)". */
export function productName(item: SiteSpecProduct, index: number, locale: SiteLocale): string {
  const name = text(item.title, locale);
  return `Product ${index + 1}${name ? ` (${name})` : ""}`;
}

/**
 * What the shop lacks before the company design can sell from it, in one language, each with
 * where to fix it. Empty without a shop. `client`: the site is built for the client, so it
 * needs the real shop platform; a prototype may use the test checkout.
 */
export function shopProblems(spec: SiteSpec, locale: SiteLocale = spec.locales.default, options: { client?: boolean } = {}): ShopProblem[] {
  const shop = spec.shop;
  if (!shop) return [];
  const problems: ShopProblem[] = [];
  const add = (path: string, message: string) => problems.push({ path, message });
  const { products, terms } = shopPages(spec);

  if (!shop.legalName.trim()) add("shop.legalName", "The shop must say who sells: add the seller's legal name (Site settings › Shop).");
  if (!shop.businessId.trim()) add("shop.businessId", "The shop must say who sells: add the seller's business ID (Site settings › Shop).");
  if (options.client && !(shop.platform && shop.domain)) {
    add(shop.platform ? "shop.domain" : "shop.platform", "A client's shop needs its shop platform and the shop's address (Site settings › Shop). The test checkout is for prototypes only.");
  }

  if (!products || !products.section.items.length) {
    add(products ? `pages.${products.pageIndex}.sections.${products.sectionIndex}.items` : "pages", "The shop needs a page (its address starting with kauppa, shop or butik) with a products section.");
  }
  const seen = new Map<string, string>();
  products?.section.items.forEach((item, i) => {
    const path = `pages.${products.pageIndex}.sections.${products.sectionIndex}.items.${i}`;
    const where = productName(item, i, locale);
    const variants = productVariants(item);
    const several = variants.length > 1;
    const vat = item.vatRate === undefined ? [{ what: "VAT rate", path: `${path}.vatRate` }] : [];
    // One line per product while it is one size; per size once it has several.
    if (several && vat.length) add(vat[0].path, `${where}: choose its VAT rate.`);
    variants.forEach((variant, v) => {
      const at = `${path}.variants.${v}`;
      const label = text(variant.label, locale);
      const price = variant.amount === undefined ? [{ what: "price", path: `${at}.amount` }] : [];
      const number = variant.checkoutId ? [] : [{ what: "variant number", path: `${at}.checkoutId` }];
      const lacks = several ? [...price, ...number] : [...price, ...vat, ...number];
      if (lacks.length) add(lacks[0].path, `${several ? `${where}, ${label || `size ${v + 1}`}` : where}: add its ${listed(lacks.map((lack) => lack.what))}.`);
      if (several && !label) add(`${at}.label.${locale}`, `${where}: it comes in ${variants.length} sizes, so each needs a label, like 250 g.`);
      if (variant.checkoutId) {
        const earlier = seen.get(variant.checkoutId);
        if (earlier) add(`${at}.checkoutId`, `${where}: the variant number ${variant.checkoutId} is also ${earlier}'s. Each size has its own.`);
        else seen.set(variant.checkoutId, where);
        if (shop.platform === "shopify" && !/^\d{1,20}$/.test(variant.checkoutId)) add(`${at}.checkoutId`, `${where}: a Shopify variant number is digits only, not ${variant.checkoutId}.`);
      }
    });
  });

  const parts = (terms?.page.sections ?? []).map((section, s) => ({ section, s })).filter((entry): entry is { section: TextSection; s: number } => entry.section.kind === "text");
  if (parts.length < TERMS_PARTS.length) {
    add(terms ? `pages.${terms.pageIndex}.sections` : "pages", `The shop needs a terms page (its address containing toimitusehdot, villkor or terms) with four text sections in this order: ${listed([...TERMS_PARTS])}.`);
  }
  const empty = parts.slice(0, TERMS_PARTS.length).find((part) => !text(part.section.body, locale));
  if (terms && empty) add(`pages.${terms.pageIndex}.sections.${empty.s}.body.${locale}`, "The shop's terms page: each of its four sections needs text.");
  return problems;
}

/** A problem as a build in `locale` says it: the main language as it is, another with its name in front. */
export function inLanguage(message: string, locale: SiteLocale, main: SiteLocale): string {
  return locale === main ? message : `${SITE_LOCALE_LABELS[locale]} version: ${message}`;
}
