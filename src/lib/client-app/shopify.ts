/**
 * Reading a client's Shopify shop without a key: the price and whether each
 * variant can be bought, from the shop's own public product list
 * (https://<shop>/products.json, the same list any visitor's browser can
 * fetch) and its currency from https://<shop>/meta.json. Read only: nothing
 * here can write to a shop, and nothing but public addresses is used.
 *
 * Tested against fixtures in the shape of that public JSON
 * (shopify.fixtures.ts). No development store exists yet, so it has not been
 * run against a live shop.
 */

/** A shop's address alone (schema.ts SHOP_DOMAIN). */
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
/** Shopify's own limit for one page of products.json. */
const PAGE_SIZE = 250;
const MAX_PAGES = 4;
const MAX_BYTES = 8 * 1024 * 1024;
/** The highest price a product can have in a spec, in cents (shop.ts MAX_CENTS). */
const MAX_CENTS = 10_000_000;

export interface ShopVariant {
  /** In cents, as the shop lists it. */
  price: number;
  available: boolean;
}

/** What one read of a shop found. */
export interface ShopRead {
  domain: string;
  /** When it was read, as an ISO time. */
  readAt: string;
  /** The shop's currency ("EUR"), or null when the shop did not say. Prices are used only for a shop in euros. */
  currency: string | null;
  /** By Shopify's variant number, the same number the site's buy links use. */
  variants: Record<string, ShopVariant>;
}

/** "12.90" → 1290, digit by digit so nothing is rounded. Null for anything that is not a plain price. */
export function centsFromShopify(price: unknown): number | null {
  const text = typeof price === "number" ? price.toFixed(2) : typeof price === "string" ? price.trim() : "";
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents > 0 && cents <= MAX_CENTS ? cents : null;
}

/** The variants in one page of a shop's public product list. Anything that is not in the expected shape is left out. */
export function variantsFromProductsJson(json: unknown): { variants: Record<string, ShopVariant>; products: number } {
  const variants: Record<string, ShopVariant> = {};
  const products = (json as { products?: unknown } | null)?.products;
  if (!Array.isArray(products)) throw new Error("The shop's product list was not in the expected form.");
  for (const product of products) {
    const list = (product as { variants?: unknown } | null)?.variants;
    if (!Array.isArray(list)) continue;
    for (const variant of list) {
      const { id, price, available } = (variant ?? {}) as { id?: unknown; price?: unknown; available?: unknown };
      const key = typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? String(id) : typeof id === "string" && /^\d{1,20}$/.test(id) ? id : null;
      const cents = centsFromShopify(price);
      if (!key || cents === null || typeof available !== "boolean") continue;
      variants[key] = { price: cents, available };
    }
  }
  return { variants, products: products.length };
}

export interface ShopifyDeps {
  fetch: (url: string, init: { signal: AbortSignal; headers: Record<string, string>; redirect: "follow" }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
  now: () => Date;
  timeoutMs?: number;
}

async function getJson(url: string, deps: ShopifyDeps, signal: AbortSignal): Promise<unknown> {
  const response = await deps.fetch(url, { signal, headers: { Accept: "application/json" }, redirect: "follow" });
  if (!response.ok) throw new Error(`The shop answered ${response.status}.`);
  const text = await response.text();
  if (text.length > MAX_BYTES) throw new Error("The shop's product list is too large.");
  return JSON.parse(text);
}

/**
 * Reads a shop's variants. Throws when the shop cannot be read; the caller
 * then keeps what it read last. Only GET requests to the shop's own address.
 */
export async function readShopify(domain: string, deps: ShopifyDeps): Promise<ShopRead> {
  if (!DOMAIN.test(domain) || domain.length > 120) throw new Error("Not a shop's address.");
  const signal = AbortSignal.timeout(deps.timeoutMs ?? 6000);
  const variants: Record<string, ShopVariant> = {};
  for (let page = 1; page <= MAX_PAGES; page++) {
    const found = variantsFromProductsJson(await getJson(`https://${domain}/products.json?limit=${PAGE_SIZE}&page=${page}`, deps, signal));
    Object.assign(variants, found.variants);
    if (found.products < PAGE_SIZE) break;
  }
  // The currency is on another public page. Without it the prices are not used, only what can be bought.
  const currency = await getJson(`https://${domain}/meta.json`, deps, signal)
    .then((meta) => {
      const value = (meta as { currency?: unknown } | null)?.currency;
      return typeof value === "string" && /^[A-Z]{3}$/.test(value) ? value : null;
    })
    .catch(() => null);
  return { domain, readAt: deps.now().toISOString(), currency, variants };
}

/** A stored read as the database hands it back, or null when it is not one. Nothing from a shop is trusted further than this. */
export function shopReadFrom(value: unknown): ShopRead | null {
  const read = value as Partial<ShopRead> | null;
  if (!read || typeof read !== "object" || typeof read.domain !== "string" || typeof read.readAt !== "string" || !read.variants || typeof read.variants !== "object") return null;
  const variants: Record<string, ShopVariant> = {};
  for (const [id, variant] of Object.entries(read.variants)) {
    if (/^\d{1,20}$/.test(id) && variant && Number.isInteger(variant.price) && variant.price > 0 && variant.price <= MAX_CENTS && typeof variant.available === "boolean") variants[id] = { price: variant.price, available: variant.available };
  }
  return { domain: read.domain, readAt: read.readAt, currency: typeof read.currency === "string" ? read.currency : null, variants };
}
