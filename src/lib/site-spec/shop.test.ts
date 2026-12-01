import { describe, expect, it } from "vitest";
import { build } from "../../../design-systems/services";
import { siteContent } from "../../../design-systems/services/content";
import { siteSpecSchema, type SiteSpec } from "./schema";
import { companySpec } from "./test-helpers";
import { eurosText, parseEuros, shopProblems } from "./shop";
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
    expect(missing).toContain("Product 2 (Mugg (TEST)): add its price.");
    expect(missing).toContain("The shop needs a terms page");
    expect(missing).toContain("A client's shop needs its shop platform");
  });

  it("sells a product in several sizes, each with its own label, price, variant and weight", () => {
    const spec = shopSpec();
    const products = spec.pages.flatMap((p) => p.sections).find((section) => section.kind === "products");
    if (products?.kind !== "products") throw new Error("Expected products");
    const coffee = products.items[0];
    products.items[0] = {
      id: coffee.id,
      title: coffee.title,
      body: coffee.body,
      vatRate: coffee.vatRate,
      noWithdrawal: { sv: "Rostas efter beställning, så den har ingen ångerrätt." },
      variants: [
        { id: "variant-1", label: { sv: "250 g" }, amount: 990, checkoutId: "1001", grams: 250 },
        { id: "variant-2", label: { sv: "1 kg" }, amount: 3400, checkoutId: "1002", grams: 1000, soldOut: true },
      ],
    };
    expect(siteSpecSchema.safeParse(spec).error?.issues ?? []).toEqual([]);
    const result = servicesContent(spec, {}, PROTOTYPE);
    if (!result.ok) throw new Error(result.missing.join(" "));
    expect(result.content.shop?.products[0]).toMatchObject({
      vatRate: 13.5,
      noWithdrawal: { text: "Rostas efter beställning, så den har ingen ångerrätt." },
      variants: [
        { id: "1001", label: "250 g", price: 990, contents: { amount: 250, unit: "g" } },
        { id: "1002", label: "1 kg", price: 3400, contents: { amount: 1000, unit: "g" }, soldOut: true },
      ],
    });
    // The single-size form still builds as it did.
    expect(result.content.shop?.products[1].variants).toEqual([{ id: "2001", price: 1900 }]);
    const product = build({ content: result.content, design: result.design }).find((file) => file.path === "morgonkaffe-test/index.html")?.text ?? "";
    // The design keeps a number and its unit together with a no-break space.
    expect(product).toMatch(/<span class="buy-label">1\skg<\/span><strong class="buy-price">34,00\s€<\/strong>[\s\S]*?Slut/);
    expect(product).toContain("Rostas efter beställning, så den har ingen ångerrätt.");
  });

  it("takes a product in either form, but not both at once", () => {
    const spec = shopSpec();
    const products = spec.pages.flatMap((p) => p.sections).find((section) => section.kind === "products");
    if (products?.kind !== "products") throw new Error("Expected products");
    products.items[0].variants = [{ id: "variant-1", label: {}, amount: 990 }];
    expect(siteSpecSchema.safeParse(spec).error?.issues.map((issue) => issue.message)).toEqual(["Give the price in the product's sizes or in the product, not both."]);
    delete products.items[0].amount;
    delete products.items[0].checkoutId;
    delete products.items[0].grams;
    expect(siteSpecSchema.safeParse(spec).success).toBe(true);
    products.items[0].variants = [];
    expect(siteSpecSchema.safeParse(spec).success).toBe(false);
  });

  it("says plainly what a product, its sizes and the seller still lack", () => {
    const spec = shopSpec();
    spec.shop = { legalName: "", businessId: " ", deliveryNote: { sv: "Leverans 5,90 €." }, platform: "shopify", domain: "testrosteriet.example" };
    const products = spec.pages.flatMap((p) => p.sections).find((section) => section.kind === "products");
    if (products?.kind !== "products") throw new Error("Expected products");
    products.items[0] = { id: "p1", title: { sv: "Morgonkaffe (TEST)" }, body: { sv: "Ljusrostat." }, variants: [{ id: "variant-1", label: { sv: "250 g" }, amount: 990, checkoutId: "2001" }, { id: "variant-2", label: {}, checkoutId: "abc" }] };
    const problems = shopProblems(spec, "sv", { client: true });
    const at = `pages.${spec.pages.findIndex((page) => page.id === "shop")}.sections.0.items`;
    expect(problems).toEqual([
      { path: "shop.legalName", message: "The shop must say who sells: add the seller's legal name (Site settings › Shop)." },
      { path: "shop.businessId", message: "The shop must say who sells: add the seller's business ID (Site settings › Shop)." },
      { path: `${at}.0.vatRate`, message: "Product 1 (Morgonkaffe (TEST)): choose its VAT rate." },
      { path: `${at}.0.variants.1.amount`, message: "Product 1 (Morgonkaffe (TEST)), size 2: add its price." },
      { path: `${at}.0.variants.1.label.sv`, message: "Product 1 (Morgonkaffe (TEST)): it comes in 2 sizes, so each needs a label, like 250 g." },
      { path: `${at}.0.variants.1.checkoutId`, message: "Product 1 (Morgonkaffe (TEST)): a Shopify variant number is digits only, not abc." },
      { path: `${at}.1.variants.0.checkoutId`, message: "Product 2 (Mugg (TEST)): the variant number 2001 is also Product 1 (Morgonkaffe (TEST))'s. Each size has its own." },
    ]);
    // The build says the same, so nothing is built that the design would refuse.
    const result = servicesContent(spec, {}, PROTOTYPE);
    expect(result.ok ? [] : result.missing).toEqual(expect.arrayContaining(problems.map((problem) => problem.message)));
  });

  it("gives each product its own page address, and says when one is not a page's own", () => {
    const spec = shopSpec();
    const products = spec.pages.flatMap((p) => p.sections).find((section) => section.kind === "products");
    if (products?.kind !== "products") throw new Error("Expected products");
    products.items[0].slug = { sv: "morgon" };
    const result = servicesContent(spec, {}, PROTOTYPE);
    if (!result.ok) throw new Error(result.missing.join(" "));
    expect(result.content.shop?.products.map((product) => product.slug)).toEqual(["morgon", "mugg-test"]);
    products.items[0].slug = { sv: "Morgon kaffe" };
    products.items[1].slug = { sv: "kontakt" };
    const refused = servicesContent(spec, {}, PROTOTYPE);
    expect(refused.ok ? [] : refused.missing).toEqual(
      expect.arrayContaining([
        "Product 1 (Morgonkaffe (TEST)): the page address may use only lower-case letters, digits and single hyphens (like aamu).",
        "Product 2 (Mugg (TEST)): its page address kontakt is another page's already. Give it a page address of its own.",
      ]),
    );
  });

  it("refuses a key-shaped or unsafe value where only a public address belongs", () => {
    for (const domain of ["https://x.example", "x.example/cart", "x example", ""]) expect(siteSpecSchema.safeParse({ ...shopSpec(), shop: { ...shopSpec().shop!, platform: "shopify", domain } }).success, domain).toBe(false);
    const spec = shopSpec();
    const products = spec.pages.flatMap((p) => p.sections).find((section) => section.kind === "products");
    if (products?.kind === "products") products.items[0].amount = 9.9;
    expect(siteSpecSchema.safeParse(spec).success).toBe(false);
  });
});

describe("a price as people type it", () => {
  it("reads euros to whole cents, with a comma or a point, without a rounding error", () => {
    const cents = (text: string) => {
      const parsed = parseEuros(text);
      return parsed.ok ? parsed.cents : parsed.message;
    };
    expect(cents("9,90")).toBe(990);
    expect(cents("9.90")).toBe(990);
    expect(cents("9,9")).toBe(990);
    expect(cents("9")).toBe(900);
    expect(cents("9,")).toBe(900);
    expect(cents("0,29")).toBe(29);
    expect(cents("1 234,50")).toBe(123450);
    expect(cents("1 234,50 €")).toBe(123450);
    expect(cents("€ 12.90")).toBe(1290);
    expect(cents("100 000")).toBe(10_000_000);
    // As floats these would be 1.1 * 100 = 110.00000000000001 and 19.99 * 100 = 1998.9999999999998.
    expect(cents("1,10")).toBe(110);
    expect(cents("19,99")).toBe(1999);
    expect(cents("")).toBeUndefined();
    expect(cents("  ")).toBeUndefined();
  });

  it("refuses what could be read two ways, or is not a price", () => {
    for (const text of ["9,999", "1.234,50", "1,234.50", "12 34", "-5", "9,90,1", "abc", "9 €90", "1e3", ",50"]) expect(parseEuros(text), text).toEqual({ ok: false, message: "Write the price in euros, like 9,90 or 1 234,50." });
    expect(parseEuros("0,00")).toEqual({ ok: false, message: "A price must be more than 0 €." });
    expect(parseEuros("100 000,01")).toEqual({ ok: false, message: "A price can be at most 100 000 €." });
    expect(parseEuros("1234567")).toEqual({ ok: false, message: "A price can be at most 100 000 €." });
  });

  it("shows cents as euros a person can edit, and reads them back the same", () => {
    expect(eurosText(990)).toBe("9,90");
    expect(eurosText(5)).toBe("0,05");
    expect(eurosText(123450)).toBe("1 234,50");
    for (const cents of [1, 99, 100, 990, 1999, 123450, 10_000_000]) expect(parseEuros(eurosText(cents))).toEqual({ ok: true, cents });
  });
});
