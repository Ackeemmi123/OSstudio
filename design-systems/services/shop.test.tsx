import { describe, expect, it } from "vitest";
import { KAJO_PLATFORM, kajo } from "../../proof/sites/kajo";
import { SITES } from "../../proof/sites";
import { SPECULATION_TAG } from "../navigation";
import { build, stylesheet } from "./index";
import type { Site } from "./content";
import { differencesFromPlatform, fixtureCatalogue, money, rate, shopifyCheckout, testCheckout, unitPrice, vatIn } from "./shop";

const DIRECTIONS = ["editorial", "formal", "statement", "cafe", "atelier", "clinic"] as const;
const copy = (): Site => structuredClone(kajo);
const page = (site: Site, path: string) => build(site).find((file) => file.path === path)?.text ?? "";
/** Kajo with a platform in place of the test checkout. `.example` belongs to nobody. */
const onShopify = (): Site => {
  const site = copy();
  site.content.shop!.checkout = { platform: "shopify", domain: "kajo-test.example" };
  return site;
};

describe("the shop's arithmetic", () => {
  it("writes euros and rates as each language does", () => {
    expect(money(990, "fi")).toBe("9,90 €");
    expect(money(123456, "sv")).toBe("1 234,56 €");
    expect(money(123456, "en")).toBe("€1,234.56");
    expect(money(5, "fi")).toBe("0,05 €");
    expect(rate(25.5, "fi")).toBe("25,5 %");
    expect(rate(13.5, "en")).toBe("13.5%");
  });

  it("finds the VAT inside a price that includes it", () => {
    // 12,55 € with 25.5 %: 10,00 € and 2,55 €. 9,90 € with 13.5 %: 8,72 € and 1,18 €.
    expect(vatIn(1255, 25.5)).toBe(255);
    expect(vatIn(990, 13.5)).toBe(118);
    expect(vatIn(990, 0)).toBe(0);
  });

  it("gives the price per kilo or litre, and none for goods not sold by weight", () => {
    expect(unitPrice({ id: "1", price: 990, contents: { amount: 250, unit: "g" } }, "fi")).toBe("39,60 €/kg");
    expect(unitPrice({ id: "1", price: 3400, contents: { amount: 1, unit: "kg" } }, "fi")).toBe("34,00 €/kg");
    expect(unitPrice({ id: "1", price: 450, contents: { amount: 330, unit: "ml" } }, "en")).toBe("€13.64/l");
    expect(unitPrice({ id: "1", price: 1900 }, "fi")).toBeNull();
  });
});

describe("the way to the checkout", () => {
  it("writes Shopify's cart permalink from public facts only", () => {
    const checkout = shopifyCheckout("kajo-test.example");
    expect(checkout.address([{ variantId: "1001", quantity: 1 }], "../")).toBe("https://kajo-test.example/cart/1001:1");
    expect(checkout.address([{ variantId: "1001", quantity: 2 }, { variantId: "2001", quantity: 1 }], "./")).toBe("https://kajo-test.example/cart/1001:2,2001:1");
  });

  it("refuses what a platform would refuse, or what could carry something else into the address", () => {
    const checkout = shopifyCheckout("kajo-test.example");
    for (const variantId of ["", "abc", "1001:9", "1001,2", "1001?discount=x", "../1"]) expect(() => checkout.address([{ variantId, quantity: 1 }], "./"), variantId).toThrow();
    for (const quantity of [0, -1, 1.5, 100, Number.NaN]) expect(() => checkout.address([{ variantId: "1001", quantity }], "./"), String(quantity)).toThrow();
    expect(() => checkout.address([], "./")).toThrow();
    for (const domain of ["", "kajo", "https://kajo-test.example", "kajo-test.example/cart", "kajo test.example", 'x.example"><script>']) expect(() => shopifyCheckout(domain), domain).toThrow();
  });

  it("keeps the test checkout inside the site", () => {
    const checkout = testCheckout(kajo.content.shop!);
    expect(checkout.address([{ variantId: "1001", quantity: 2 }], "../")).toBe("../testikassa-1001-2/");
    expect(() => checkout.address([{ variantId: "9999", quantity: 1 }], "../")).toThrow();
  });

  it("finds every difference between the site and the platform before a site is built", async () => {
    const shop = kajo.content.shop!;
    expect(await differencesFromPlatform(shop, fixtureCatalogue(KAJO_PLATFORM))).toEqual([]);
    const drifted = KAJO_PLATFORM.filter((variant) => variant.id !== "2003").map((variant) => (variant.id === "1001" ? { ...variant, price: 1090 } : variant.id === "1011" ? { ...variant, available: true } : variant.id === "2001" ? { ...variant, currency: "SEK" } : variant));
    const found = await differencesFromPlatform(shop, fixtureCatalogue(drifted));
    expect(found).toHaveLength(4);
    expect(found.join("\n")).toContain("Kajo Aamu, 250 g: the site says €9.90, the checkout charges €10.90.");
    expect(found.join("\n")).toContain("no variant 2003");
    expect(found.join("\n")).toContain("Joulukahvi 2026, 250 g: the site says sold out");
    expect(found.join("\n")).toContain("SEK");
  });
});

describe("a shop in the company design", () => {
  it("builds in every direction, with the products, each product, the terms and the test checkout", () => {
    for (const direction of DIRECTIONS) {
      const site = copy();
      site.design = { system: "services@0.1", direction, palette: "ochre" };
      const paths = build(site).map((file) => file.path);
      for (const path of ["kauppa/index.html", "aamu/index.html", "nimimuki/index.html", "toimitusehdot/index.html", "testikassa-1001-1/index.html", "testikassa-1002-3/index.html"]) expect(paths, `${direction}: ${path}`).toContain(path);
      // Nothing is offered for a variant that is sold out.
      expect(paths, direction).not.toContain("testikassa-1011-1/index.html");
      expect(page(site, "index.html"), direction).toContain('class="shop-teaser"');
    }
  });

  it("shows every price with VAT and its rate, and the price per kilo for coffee", () => {
    const shop = page(kajo, "kauppa/index.html");
    for (const product of kajo.content.shop!.products) expect(shop, product.slug).toContain(`href="../${product.slug}/"`);
    expect(shop.match(/sis\. ALV 13,5 %/g)).toHaveLength(8);
    expect(shop.match(/sis\. ALV 25,5 %/g)).toHaveLength(3);
    const coffee = page(kajo, "aamu/index.html");
    expect(coffee).toContain("9,90 €");
    expect(coffee).toContain("39,60 €/kg");
    expect(coffee).toContain("34,00 €/kg");
    expect(coffee).toContain("sis. ALV 13,5 %.");
    expect(page(kajo, "muki/index.html")).toContain("sis. ALV 25,5 %.");
  });

  it("leads from every product page to the seller, the delivery terms, the right of withdrawal and the terms", () => {
    for (const product of kajo.content.shop!.products) {
      const text = page(kajo, `${product.slug}/index.html`);
      expect(text, product.slug).toContain("Kahvipaahtimo Kajo Oy (TEST), 0000000-7. Satamakatu 00, 20100 Turku.");
      expect(text, product.slug).toContain('href="mailto:kauppa@kajo.example"');
      expect(text, product.slug).toContain('href="../toimitusehdot/#delivery"');
      expect(text, product.slug).toContain('href="../toimitusehdot/#withdrawal"');
      expect(text, product.slug).toContain('<a href="../toimitusehdot/">Toimitus-, maksu- ja palautusehdot</a>');
      expect(text, product.slug).toContain(product.noWithdrawal ? "ei ole peruuttamisoikeutta" : "14 päivän peruuttamisoikeus.");
    }
    const terms = page(kajo, "toimitusehdot/index.html");
    for (const id of ["seller", "delivery", "withdrawal", "payment", "complaints"]) expect(terms, id).toContain(`<h2 id="${id}">`);
  });

  it("buys by plain links: one for each variant and quantity, none for what is sold out, and no script", () => {
    const coffee = page(kajo, "aamu/index.html");
    for (const href of ["../testikassa-1001-1/", "../testikassa-1001-2/", "../testikassa-1001-3/", "../testikassa-1002-1/"]) expect(coffee, href).toContain(`href="${href}"`);
    // A screen reader hears what each link buys.
    expect(coffee).toContain('Osta<span class="vh">: Kajo Aamu, 250 g, 9,90 €</span>');
    const gone = page(kajo, "joulu/index.html");
    expect(gone).toContain("Loppu");
    expect(gone).not.toContain("testikassa");
    for (const file of build(kajo)) if (file.path.endsWith(".html")) expect(file.text.replace(SPECULATION_TAG, ""), file.path).not.toMatch(/<script/i);
  });

  it("says on the test checkout what would be charged, with the VAT inside it, and that nothing was", () => {
    const text = page(kajo, "testikassa-1001-2/index.html");
    expect(text).toContain("Testikassa: mitään ei tilattu eikä veloitettu.");
    expect(text).toContain("Kajo Aamu, 250 g × 2");
    expect(text).toContain("19,80 €");
    expect(text).toContain("2,36 €");
  });

  it("links a platform's hosted checkout when the shop names one, and builds no checkout of its own", () => {
    const site = onShopify();
    const coffee = page(site, "aamu/index.html");
    expect(coffee).toContain('href="https://kajo-test.example/cart/1001:1" rel="noopener"');
    expect(coffee).toContain('href="https://kajo-test.example/cart/1002:3" rel="noopener"');
    expect(build(site).some((file) => file.path.startsWith("testikassa"))).toBe(false);
  });

  it("refuses a shop that does not say who sells, a client's shop on the test checkout, and addresses that clash", () => {
    for (const key of ["legalName", "businessId", "address", "email"] as const) {
      const site = copy();
      delete site.content.business[key];
      expect(() => build(site), key).toThrow(/who the seller is/);
    }
    const client = copy();
    delete client.content.invented;
    client.content.client = { approvedBy: "Test Person (TEST)", approvedOn: "2026-12-01" };
    expect(() => build(client)).toThrow(/test checkout/);
    const clash = copy();
    clash.content.shop!.products[1].slug = "aamu";
    expect(() => build(clash)).toThrow(/Two pages/);
    const twice = copy();
    twice.content.shop!.products[1].variants[0].id = "1001";
    expect(() => build(twice)).toThrow(/Two variants/);
    const bad = onShopify();
    bad.content.shop!.products[0].variants[0].id = "not-a-number";
    expect(() => build(bad)).toThrow(/Shopify variant/);
  });

  it("leaves a site without a shop exactly as it was", () => {
    const { site } = SITES.kuura;
    expect(stylesheet(site)).not.toContain("product-grid");
    expect(stylesheet(kajo)).toContain("product-grid");
    for (const file of build(site)) expect(file.text, file.path).not.toMatch(/shop-teaser|product-card/);
  });
});
