/**
 * Reading a client's Shopify shop without a key: the price and whether each
 * variant can be bought, from the shop's own public product list
 * (https://<shop>/products.json, the same list any visitor's browser can
 * fetch) and its currency from https://<shop>/meta.json. Read only: nothing
 * here can write to a shop, and nothing but public addresses is used.
 *
 * The server makes these requests, so the address must be a shop's and
 * nothing else's (`isShopDomain`): a public host name, never an IP address
 * or a name inside a network. A redirect is refused, not followed, since
 * whoever answers at the shop's address could send the server anywhere. And
 * where the caller can look the name up (`resolve`), every address it has
 * must be a public one.
 *
 * Tested against fixtures in the shape of that public JSON
 * (shopify.fixtures.ts). No development store exists yet, so it has not been
 * run against a live shop.
 */

/** A shop's address alone (schema.ts SHOP_DOMAIN). */
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
/** How a public host name ends: letters, or an internationalised ending. Never digits, so nothing a URL reads as an IPv4 address ("127.0.0.1", "0x7f.0.0.1", "127.1"). */
const PUBLIC_ENDING = /^(?:[a-z]{2,24}|xn--[a-z0-9-]{2,59})$/;
/** Endings that are never a shop on the internet: names inside a network, and reserved ones. */
const NOT_PUBLIC = new Set(["internal", "local", "localhost", "localdomain", "lan", "home", "corp", "intranet", "private", "arpa", "invalid", "onion"]);

/** Whether a text is a shop's public host name: no scheme, port, path or user, no IP address, no name inside a network. */
export function isShopDomain(domain: string): boolean {
  if (typeof domain !== "string" || domain.length > 120 || !DOMAIN.test(domain)) return false;
  const ending = domain.slice(domain.lastIndexOf(".") + 1);
  return PUBLIC_ENDING.test(ending) && !NOT_PUBLIC.has(ending);
}

/**
 * Whether an IP address, as a name lookup gives it, is one on the public internet: not this machine, not a private
 * or link-local network (169.254.169.254 is where cloud machines keep their keys), not a reserved range.
 * Anything that is not plainly a public address is not.
 */
export function isPublicAddress(address: string): boolean {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address);
  if (v4) {
    const [a, b, c] = v4.slice(1).map(Number);
    if (v4.slice(1).some((part) => Number(part) > 255)) return false;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    return true;
  }
  const v6 = address.toLowerCase();
  if (!/^[0-9a-f:.]+$/.test(v6) || !v6.includes(":")) return false;
  // An IPv4 address written inside an IPv6 one is judged as that IPv4 address.
  const mapped = /^(?:::ffff:|64:ff9b::)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(v6);
  if (mapped) return isPublicAddress(mapped[1]);
  // Only the global unicast range (2000::/3), without the ranges kept for documentation and for IPv4 inside IPv6.
  if (!/^[23]/.test(v6) || /^2001:0?db8:/.test(v6) || /^2002:/.test(v6) || /^2001:0{0,4}:/.test(v6)) return false;
  return true;
}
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
  /** `redirect: "error"`: an answer that sends the request on to another address fails the read. */
  fetch: (url: string, init: { signal: AbortSignal; headers: Record<string, string>; redirect: "error" }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
  /** The IP addresses a host name has, when the caller can look them up. The shop is read only when all of them are public. */
  resolve?: (host: string) => Promise<string[]>;
  now: () => Date;
  timeoutMs?: number;
}

async function getJson(url: string, deps: ShopifyDeps, signal: AbortSignal): Promise<unknown> {
  const response = await deps.fetch(url, { signal, headers: { Accept: "application/json" }, redirect: "error" });
  if (!response.ok) throw new Error(`The shop answered ${response.status}.`);
  const text = await response.text();
  if (text.length > MAX_BYTES) throw new Error("The shop's product list is too large.");
  return JSON.parse(text);
}

/**
 * Reads a shop's variants. Throws when the shop cannot be read; the caller
 * then keeps what it read last. Only GET requests to the shop's own address,
 * which must be a public host name; no redirect is followed.
 */
export async function readShopify(domain: string, deps: ShopifyDeps): Promise<ShopRead> {
  if (!isShopDomain(domain)) throw new Error("Not a shop's address.");
  if (deps.resolve) {
    const addresses = await deps.resolve(domain);
    if (!addresses.length || !addresses.every(isPublicAddress)) throw new Error("The shop's address does not lead to the public internet.");
  }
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
