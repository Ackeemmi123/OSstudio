/**
 * The shop's arithmetic and its way to the checkout, apart from how anything looks.
 *
 * A site built here shows products and takes no money. The buyer pays on the shop
 * platform's own hosted checkout, in the client's own account: every buy link is a plain
 * address, so the pages still run no scripts and hold no key. `Checkout` is the one place
 * a platform plugs in.
 */
import type { SiteContent } from "./content";

type Language = SiteContent["language"];
export type Shop = NonNullable<SiteContent["shop"]>;
export type Product = Shop["products"][number];
export type Variant = Product["variants"][number];

/** Finland's VAT rates a shop may name (vero.fi, read 2026-12-01): general 25.5, food 13.5, books and medicine 13.5, newspapers 10, none 0. */
export const VAT_RATES = [25.5, 13.5, 10, 0] as const;

/** Euros as a Finnish, Swedish or English reader expects them: 12,90 € and €12.90. Cents in, so nothing is ever rounded twice. */
export function money(cents: number, language: Language): string {
  const whole = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, "0");
  const grouped = String(whole).replace(/\B(?=(\d{3})+$)/g, language === "en" ? "," : " ");
  return language === "en" ? `€${grouped}.${rest}` : `${grouped},${rest} €`;
}

/** A rate as it is written: 25,5 % and 25.5%. */
export function rate(percent: number, language: Language): string {
  return language === "en" ? `${percent}%` : `${String(percent).replace(".", ",")} %`;
}

/** The VAT inside a price that includes it, in cents. */
export function vatIn(cents: number, percent: number): number {
  return Math.round((cents * percent) / (100 + percent));
}

/**
 * The price for a kilo or a litre, which a shop must show beside the selling price of goods
 * sold by weight or volume (the Consumer Ombudsman's guideline on stating prices). Null when the
 * product is not sold that way.
 */
export function unitPrice(variant: Variant, language: Language): string | null {
  const { contents } = variant;
  if (!contents) return null;
  const base = contents.unit === "g" || contents.unit === "ml" ? contents.amount / 1000 : contents.amount;
  const unit = contents.unit === "g" || contents.unit === "kg" ? "kg" : "l";
  return `${money(Math.round(variant.price / base), language)}/${unit}`;
}

/** The lowest price among what can be bought, and whether the others differ from it: "from 9,90 €". */
export function fromPrice(product: Product): { cents: number; varies: boolean } {
  const prices = product.variants.map((variant) => variant.price);
  const cents = Math.min(...prices);
  return { cents, varies: prices.some((price) => price !== cents) };
}

export interface CheckoutLine {
  /** The variant as the platform knows it. */
  variantId: string;
  quantity: number;
}

/** Where a buyer pays. A platform is one of these; the pages only ever ask it for an address. */
export interface Checkout {
  platform: Shop["checkout"]["platform"];
  /** The address of the hosted checkout holding these lines. `root` is the way from the page to the site's top, for a checkout the site itself stands in for. */
  address(lines: CheckoutLine[], root: string): string;
  /** True when the address leaves the site, so the page can say so before the buyer follows it. */
  external: boolean;
}

function checked(lines: CheckoutLine[]): CheckoutLine[] {
  if (!lines.length) throw new Error("A checkout needs at least one line.");
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 99) throw new Error(`A quantity is a whole number from 1 to 99, not ${line.quantity}.`);
  }
  return lines;
}

/**
 * Shopify's checkout by cart permalink: https://<shop>/cart/<variant>:<quantity>,… opens the
 * checkout with those lines (help.shopify.com/en/manual/checkout-settings/cart-permalink, read 2026-12-01).
 * It needs the shop's address and the variants' numbers, both public, and no key.
 */
export function shopifyCheckout(domain: string): Checkout {
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) throw new Error(`Not a shop's address: ${domain}`);
  return {
    platform: "shopify",
    external: true,
    address(lines) {
      const parts = checked(lines).map((line) => {
        if (!/^\d{1,20}$/.test(line.variantId)) throw new Error(`A Shopify variant is a number, not ${line.variantId}.`);
        return `${line.variantId}:${line.quantity}`;
      });
      return `https://${domain}/cart/${parts.join(",")}`;
    },
  };
}

/** The folder of the stand-in checkout page for one variant and quantity. */
export function testCheckoutFolder(variantId: string, quantity: number): string {
  return `testikassa-${variantId}-${quantity}/`;
}

/** How many of one variant a product page offers to buy at once, each as its own link. */
export const QUANTITIES = [1, 2, 3] as const;

/**
 * The stand-in for a platform, for test sites: each buy link leads to a page of the site itself that
 * shows what the hosted checkout would receive and says nothing was ordered. It takes one line, as the
 * product pages send.
 */
export function testCheckout(shop: Shop): Checkout {
  const known = new Set(shop.products.flatMap((product) => product.variants.map((variant) => variant.id)));
  return {
    platform: "test",
    external: false,
    address(lines, root) {
      const [line, ...more] = checked(lines);
      if (more.length) throw new Error("The test checkout shows one line at a time.");
      if (!known.has(line.variantId)) throw new Error(`No variant called ${line.variantId}.`);
      return `${root}${testCheckoutFolder(line.variantId, line.quantity)}`;
    },
  };
}

export function checkoutOf(shop: Shop): Checkout {
  return shop.checkout.platform === "shopify" ? shopifyCheckout(shop.checkout.domain) : testCheckout(shop);
}

/** A variant as the platform holds it, read when a site is built. */
export interface PlatformVariant {
  id: string;
  /** What the checkout will charge, VAT included, in cents. */
  price: number;
  currency: string;
  available: boolean;
}

/**
 * The platform's catalogue. The real one reads the client's shop with the client's own
 * read-only token, which lives in the build's environment and never in the code or the site.
 */
export interface PlatformCatalogue {
  variants(): Promise<PlatformVariant[]>;
}

/** A catalogue from a list, for tests and the proof. */
export function fixtureCatalogue(variants: PlatformVariant[]): PlatformCatalogue {
  return { variants: async () => variants };
}

/**
 * What the site says that the platform does not: a price a buyer would see here and not be charged
 * there. A site with any difference is not published, since the price shown is a promise to a consumer.
 */
export async function differencesFromPlatform(shop: Shop, catalogue: PlatformCatalogue): Promise<string[]> {
  const held = new Map((await catalogue.variants()).map((variant) => [variant.id, variant]));
  const found: string[] = [];
  for (const product of shop.products) {
    for (const variant of product.variants) {
      const name = [product.name.text, variant.label].filter(Boolean).join(", ");
      const theirs = held.get(variant.id);
      if (!theirs) found.push(`${name}: the shop platform has no variant ${variant.id}.`);
      else if (theirs.currency !== "EUR") found.push(`${name}: the shop platform sells it in ${theirs.currency}, the site in euros.`);
      else if (theirs.price !== variant.price) found.push(`${name}: the site says ${money(variant.price, "en")}, the checkout charges ${money(theirs.price, "en")}.`);
      else if (theirs.available === Boolean(variant.soldOut)) found.push(`${name}: the site says ${variant.soldOut ? "sold out" : "in stock"}, the shop platform says ${theirs.available ? "in stock" : "sold out"}.`);
    }
  }
  return found;
}

/** What a shop cannot be built without, beyond what the types say. */
export function checkShop(content: SiteContent): void {
  const { shop, business } = content;
  if (!shop) return;
  // A consumer must be told who sells: the firm's name, business ID, where it is and how to reach it.
  const lacking = (["legalName", "businessId", "address", "email"] as const).filter((key) => !business[key]);
  if (lacking.length) throw new Error(`A shop must say who the seller is. Missing: ${lacking.join(", ")}.`);
  if (content.client && shop.checkout.platform === "test") throw new Error("A client's shop cannot use the test checkout.");
  const ids = new Set<string>();
  for (const product of shop.products) {
    for (const variant of product.variants) {
      if (ids.has(variant.id)) throw new Error(`Two variants are called ${variant.id}.`);
      ids.add(variant.id);
    }
    if (product.variants.length > 1 && product.variants.some((variant) => !variant.label)) throw new Error(`${product.name.text} has several variants, so each needs a label.`);
  }
  // Every address is made once, so a variant a platform would refuse fails the build and not the buyer.
  const checkout = checkoutOf(shop);
  for (const id of ids) checkout.address([{ variantId: id, quantity: 1 }], "./");
}
