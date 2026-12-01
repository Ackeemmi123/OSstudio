import { describe, expect, it } from "vitest";
import { build } from "../../../design-systems/services";
import { siteContent } from "../../../design-systems/services/content";
import { siteSpecSchema, type SiteSpec } from "./schema";
import { companySpec } from "./test-helpers";
import { servicesContent } from "./to-services";

const PROTOTYPE = { prototype: { madeBy: "Axivo" } };

/** The company spec with a shop: a products page, a terms page, and the seller's details. Everything invented. */
function shopSpec(): SiteSpec {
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
  const contact = spec.pages.flatMap((p) => p.sections).find((section) => section.kind === "contact");
  if (contact?.kind === "contact") contact.address = { sv: "Testgatan 00, 00100 Helsingfors" };
  spec.shop = { legalName: "Testrosteriet Ab (TEST)", businessId: "0000000-0", deliveryNote: { sv: "Leverans 5,90 €, avhämtning 0 €." } };
  return spec;
}

describe("a shop in a website spec", () => {
  it("keeps every spec without one valid and unchanged in the company design", () => {
    const spec = companySpec();
    expect(siteSpecSchema.safeParse(spec).success).toBe(true);
    const result = servicesContent(spec, {}, PROTOTYPE);
    expect(result.ok && result.content.shop).toBeUndefined();
  });

  it("draws the products section as a shop: prices in cents with VAT, the seller, the terms, the test checkout", () => {
    const spec = shopSpec();
    expect(siteSpecSchema.safeParse(spec).error?.issues ?? []).toEqual([]);
    const result = servicesContent(spec, {}, PROTOTYPE);
    expect(result.ok ? [] : result.missing).toEqual([]);
    if (!result.ok) return;
    expect(siteContent.safeParse(result.content).error?.issues ?? []).toEqual([]);
    expect(result.content.business).toMatchObject({ legalName: "Testrosteriet Ab (TEST)", businessId: "0000000-0" });
    expect(result.content.shop?.checkout).toEqual({ platform: "test" });
    expect(result.pages).toMatchObject({ shop: "butik/index.html", terms: "villkor/index.html" });
    const files = build({ content: result.content, design: result.design });
    const product = files.find((file) => file.path === "morgonkaffe-test/index.html")?.text ?? "";
    expect(product).toContain("9,90 €");
    expect(product).toContain("39,60 €/kg");
    expect(product).toContain("inkl. moms 13,5 %");
    expect(product).toContain("Testrosteriet Ab (TEST), 0000000-0.");
    expect(product).toContain('href="../testikassa-1001-1/"');
    expect(files.find((file) => file.path === "villkor/index.html")?.text).toContain('<h2 id="withdrawal">Ångerrätt och retur</h2>');
  });

  it("links the client's own shop platform once the spec names it", () => {
    const spec = shopSpec();
    spec.shop = { ...spec.shop!, platform: "shopify", domain: "testrosteriet.example" };
    const result = servicesContent(spec, {}, PROTOTYPE);
    if (!result.ok) throw new Error(result.missing.join(" "));
    const product = build({ content: result.content, design: result.design }).find((file) => file.path === "mugg-test/index.html")?.text ?? "";
    expect(product).toContain('href="https://testrosteriet.example/cart/2001:1"');
  });

  it("says what is missing: a price, the terms, the seller, and a platform for a client's shop", () => {
    const spec = shopSpec();
    const products = spec.pages.flatMap((p) => p.sections).find((section) => section.kind === "products");
    if (products?.kind === "products") delete products.items[1].amount;
    spec.pages = spec.pages.filter((p) => p.id !== "terms");
    const result = servicesContent(spec, {}, { client: { approvedBy: "Test Person (TEST)", approvedOn: "2026-12-01" } });
    expect(result.ok).toBe(false);
    const missing = result.ok ? "" : result.missing.join("\n");
    expect(missing).toContain("Product 2 (Mugg (TEST)): give its price in cents with VAT");
    expect(missing).toContain("The shop needs a terms page");
    expect(missing).toContain("A client's shop needs its shop platform");
  });

  it("refuses a key-shaped or unsafe value where only a public address belongs", () => {
    for (const domain of ["https://x.example", "x.example/cart", "x example", ""]) expect(siteSpecSchema.safeParse({ ...shopSpec(), shop: { ...shopSpec().shop!, platform: "shopify", domain } }).success, domain).toBe(false);
    const spec = shopSpec();
    const products = spec.pages.flatMap((p) => p.sections).find((section) => section.kind === "products");
    if (products?.kind === "products") products.items[0].amount = 9.9;
    expect(siteSpecSchema.safeParse(spec).success).toBe(false);
  });
});
