/**
 * Fixtures for the Shopify read: what a shop's public product list
 * (/products.json) and /meta.json look like. Written by hand in the shape of
 * those public pages, with invented products of "Leipomo Rantala (TEST)".
 * They are not captured from a live shop: no development store exists yet,
 * so the read has to be tried against one before it is relied on.
 */
import type { SiteSpec } from "@/lib/site-spec/schema";
import { companySpec } from "@/lib/site-spec/test-helpers";
import type { ShopifyDeps } from "./shopify";

export const TEST_SHOP_DOMAIN = "leipomo-rantala-test.myshopify.com";

const variant = (id: number, productId: number, title: string, price: string, available: boolean, grams = 0) => ({
  id,
  title,
  option1: title,
  option2: null,
  option3: null,
  sku: `TEST-${id}`,
  requires_shipping: true,
  taxable: true,
  featured_image: null,
  available,
  price,
  grams,
  compare_at_price: null,
  position: 1,
  product_id: productId,
  created_at: "2026-11-20T10:00:00+02:00",
  updated_at: "2026-12-01T08:30:00+02:00",
});

const product = (id: number, title: string, handle: string, variants: ReturnType<typeof variant>[]) => ({
  id,
  title,
  handle,
  body_html: `<p>${title}</p>`,
  published_at: "2026-11-20T10:00:00+02:00",
  created_at: "2026-11-20T10:00:00+02:00",
  updated_at: "2026-12-01T08:30:00+02:00",
  vendor: "Leipomo Rantala (TEST)",
  product_type: "",
  tags: ["test"],
  variants,
  images: [{ id: id + 1, created_at: "2026-11-20T10:00:00+02:00", position: 1, updated_at: "2026-11-20T10:00:00+02:00", product_id: id, variant_ids: [], src: `https://cdn.shopify.com/s/files/1/0000/0000/0000/files/${handle}.jpg`, width: 1200, height: 1500 }],
  options: [{ name: "Title", position: 1, values: variants.map((entry) => entry.title) }],
});

/** GET https://<shop>/products.json?limit=250&page=1 */
export const PRODUCTS_JSON = {
  products: [
    product(900001, "Morgonkaffe (TEST)", "morgonkaffe-test", [variant(1001, 900001, "250 g", "10.50", true, 250)]),
    product(900002, "Mugg (TEST)", "mugg-test", [variant(2001, 900002, "Default Title", "19.00", false)]),
    // A product the site does not show: read, and ignored.
    product(900003, "Presentkort (TEST)", "presentkort-test", [variant(3001, 900003, "Default Title", "25.00", true)]),
  ],
};

/** GET https://<shop>/meta.json */
export const META_JSON = { id: 1, name: "Leipomo Rantala (TEST)", city: "Helsinki", province: "", country: "FI", currency: "EUR", domain: TEST_SHOP_DOMAIN, url: `https://${TEST_SHOP_DOMAIN}`, myshopify_domain: TEST_SHOP_DOMAIN, description: "", ships_to_countries: ["FI"], money_format: "€{{amount_with_comma_separator}}", published_collections_count: 1, published_products_count: 3, shopify_pay_enabled_card_brands: [], offers_shop_pay_installments: false };

/** A stand-in for the network that answers as the shop would, and remembers what was asked. */
export function shopifyFetch(pages: Record<string, unknown> = { "/products.json": PRODUCTS_JSON, "/meta.json": META_JSON }): ShopifyDeps["fetch"] & { asked: string[] } {
  const asked: string[] = [];
  const fetch = async (url: string) => {
    asked.push(url);
    const { pathname } = new URL(url);
    const body = pages[pathname];
    if (body === undefined) return { ok: false, status: 404, text: async () => "Not found" };
    return { ok: true, status: 200, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) };
  };
  return Object.assign(fetch, { asked });
}

/**
 * The company spec with a shop on Shopify: a products page whose two products carry the shop's
 * variant numbers, a terms page, and the seller's details. Everything invented.
 */
export function shopSpec(): SiteSpec {
  const spec = companySpec();
  const page = (id: string, slug: string, title: string, sections: SiteSpec["pages"][number]["sections"]): SiteSpec["pages"][number] => ({ id, slug: { sv: slug }, title: { sv: title }, nav: "main", seo: { title: { sv: title }, description: { sv: title }, noindex: false }, sections });
  const terms = ["Leverans", "Ångerrätt och retur", "Betalning", "Reklamation"].map((heading, i) => ({ id: `terms-${i}`, kind: "text" as const, variant: "single_column" as const, heading: { sv: heading }, body: { sv: `${heading}: testtext ${i + 1}.` } }));
  spec.pages.push(
    page("shop", "butik", "Butik", [
      {
        id: "shop-products",
        kind: "products",
        variant: "grid_3",
        heading: { sv: "Veckans rostningar." },
        items: [
          { id: "p1", title: { sv: "Morgonkaffe (TEST)" }, body: { sv: "Ljusrostat kaffe.\n\nRostas på tisdagar." }, amount: 990, vatRate: 13.5, checkoutId: "1001", grams: 250 },
          { id: "p2", title: { sv: "Mugg (TEST)" }, body: { sv: "Keramikmugg." }, amount: 1900, vatRate: 25.5, checkoutId: "2001" },
        ],
      },
    ]),
    page("terms", "villkor", "Villkor", terms),
  );
  spec.assets = [];
  for (const section of spec.pages.flatMap((entry) => entry.sections)) {
    if ("mediaAssetId" in section) delete section.mediaAssetId;
    if (section.kind === "contact") section.address = { sv: "Testgatan 00, 00100 Helsingfors" };
  }
  spec.shop = { legalName: "Leipomo Rantala Oy (TEST)", businessId: "0000000-0", deliveryNote: { sv: "Leverans 5,90 €, avhämtning 0 €." }, platform: "shopify", domain: TEST_SHOP_DOMAIN };
  return spec;
}
