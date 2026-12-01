/**
 * The proof's test shop, Kahvipaahtimo Kajo (TEST), made from the shop template with the same
 * operations the editor runs: the template, the shop settings, each product's VAT rate and its
 * sizes with prices typed in euros, and the terms page's four parts. What the company design
 * sells from it must be what the proof sells. Everything here is invented.
 */
import { describe, expect, it } from "vitest";
import { build } from "../../../design-systems/services";
import { kajo } from "../../../proof/sites/kajo";
import { newItem, newSection, newShop, newVariant, ownVariants } from "./edit";
import type { SiteSpec, SiteSpecProduct, SiteSpecSection } from "./schema";
import { eurosText, parseEuros, shopPages } from "./shop";
import { briefClient } from "./test-helpers";
import { templateSpec } from "./templates";
import { servicesContent, type ServicesImage } from "./to-services";
import { approvalBlockers, parseSiteSpec } from "./validate";

const proof = kajo.content;
const shop = proof.shop!;
const PERSON = { kind: "person" as const, by: "Test Person (TEST)", at: "2026-12-01T12:00:00.000Z" };

/** A price as a person types it into the price field. */
function typed(text: string): number {
  const read = parseEuros(text);
  if (!read.ok || read.cents === undefined) throw new Error(`Not a price: ${text}`);
  return read.cents;
}

function sectionOf<K extends SiteSpecSection["kind"]>(section: SiteSpecSection | undefined, kind: K): Extract<SiteSpecSection, { kind: K }> {
  if (section?.kind !== kind) throw new Error(`Expected a ${kind} section`);
  return section as Extract<SiteSpecSection, { kind: K }>;
}

function kajoFromTheEditor(): SiteSpec {
  const client = { ...briefClient(), name: proof.business.name };
  const { spec } = templateSpec(client, { projectType: "ecommerce" }, "shop", ["fi"]);
  // Design: the company design, as the proof is drawn.
  spec.brand.designSystem = "services@0.1";
  spec.brand.servicesStyle = { direction: kajo.design.direction, palette: kajo.design.palette };
  // Site settings › Shop: on (the template did it), the seller and the delivery note; no platform, so the test checkout.
  spec.shop = { ...newShop(), legalName: proof.business.legalName!, businessId: proof.business.businessId!, deliveryNote: { fi: shop.deliveryNote.text } };
  // The contact section says where the seller is and how to reach them.
  const contact = sectionOf(spec.pages.flatMap((page) => page.sections).find((section) => section.kind === "contact"), "contact");
  contact.address = { fi: proof.business.address! };
  contact.body = { fi: `${proof.contact.text.text} ${proof.business.email} ${proof.business.phone}` };
  // The home page's main button leads to the shop.
  const hero = sectionOf(spec.pages[0].sections[0], "hero");
  hero.buttons[0].label = { fi: proof.promise.action.label };
  // The company design also lists services: Kajo's are for businesses.
  const services = sectionOf(newSection(spec, "services"), "services");
  services.variant = "simple";
  services.heading = { fi: proof.services.heading.text };
  for (const service of proof.services.items) services.items.push({ ...(newItem(spec, "services") as Extract<SiteSpecSection, { kind: "services" }>["items"][number]), id: `service-${services.items.length + 1}`, title: { fi: service.name.text }, body: { fi: service.text.text } });
  spec.pages[0].sections.push(services);

  // The shop page: its title, the line under its heading, and the products.
  const { products: sold, terms } = shopPages(spec);
  if (!sold || !terms) throw new Error("The template should start the shop's pages");
  const shopPage = spec.pages[sold.pageIndex];
  shopPage.title = { fi: shop.menuLabel };
  const lead = sectionOf(shopPage.sections[0], "text");
  lead.heading = { fi: shop.label };
  lead.body = { fi: shop.lead!.text };
  const products = sold.section;
  products.eyebrow = { fi: shop.label };
  products.heading = { fi: shop.heading.text };
  products.items = [];
  // The client's pictures, chosen from the image library (Site settings › Images).
  spec.assets.push(...proof.assets.map((asset, a) => ({ id: asset.id, kind: "photo" as const, alt: { fi: asset.alt }, origin: "client_supplied" as const, description: asset.alt, fileId: fileIdOf(a) })));
  for (const [p, product] of shop.products.entries()) {
    const item: SiteSpecProduct = { id: `product-${p + 1}`, source: PERSON, title: { fi: product.name.text }, body: { fi: [product.text, ...product.details].map((paragraph) => paragraph.text).join("\n\n") }, assetId: product.imageId, slug: { fi: product.slug }, vatRate: product.vatRate };
    if (product.noWithdrawal) item.noWithdrawal = { fi: product.noWithdrawal.text };
    products.items.push(item);
    product.variants.forEach((variant, v) => {
      // "Add a size" after the first, then its fields, as the editor writes them.
      if (v > 0) ownVariants(item).push(newVariant(spec));
      const size = ownVariants(item)[v];
      if (variant.label) size.label = { fi: variant.label };
      size.amount = typed(eurosText(variant.price));
      size.checkoutId = variant.id;
      if (variant.contents) size.grams = variant.contents.amount;
      if (variant.soldOut) size.soldOut = true;
    });
  }

  // The terms page: its title, and its four parts in order.
  const termsPage = spec.pages[terms.pageIndex];
  termsPage.title = { fi: shop.terms.menuLabel };
  termsPage.seo.description = { fi: shop.terms.seo.description };
  [shop.terms.delivery, shop.terms.withdrawal, shop.terms.payment, shop.terms.complaints].forEach((part, s) => {
    const section = sectionOf(termsPage.sections[s], "text");
    section.heading = { fi: part.heading };
    section.body = { fi: part.paragraphs.map((paragraph) => paragraph.text).join("\n\n") };
  });
  return spec;
}

const fileIdOf = (index: number) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
/** The stored files behind the pictures, as the build reads them. */
const IMAGES: Record<string, ServicesImage> = Object.fromEntries(proof.assets.map((asset, a) => [fileIdOf(a), { src: asset.src, width: asset.width, height: asset.height, source: asset.source, licence: asset.licence, showsPerson: asset.showsPerson }]));

/** What a page says between its header and footer, which hold the rest of the site (its menus, its contact details). */
const mainOf = (html: string) => /<main id="main">[\s\S]*<\/main>/.exec(html)?.[0] ?? "";

describe("the proof's test shop, made in the editor", () => {
  it("is a valid spec that sells what the proof sells", () => {
    const spec = kajoFromTheEditor();
    const parsed = parseSiteSpec(spec);
    expect(parsed.ok ? [] : parsed.issues).toEqual([]);
    const result = servicesContent(spec, {}, { prototype: { madeBy: "Axivo" } });
    if (!result.ok) throw new Error(result.missing.join("\n"));
    const built = result.content.shop!;
    expect(result.content.business).toMatchObject({ legalName: proof.business.legalName, businessId: proof.business.businessId, address: proof.business.address, email: proof.business.email });
    expect(result.content.promise.action).toEqual({ label: proof.promise.action.label, by: "shop" });
    expect({ slug: built.slug, menuLabel: built.menuLabel, label: built.label, heading: built.heading.text, lead: built.lead?.text, deliveryNote: built.deliveryNote.text, checkout: built.checkout }).toEqual({
      slug: shop.slug,
      menuLabel: shop.menuLabel,
      label: shop.label,
      heading: shop.heading.text,
      lead: shop.lead?.text,
      deliveryNote: shop.deliveryNote.text,
      checkout: shop.checkout,
    });
    // Every product, its words, VAT, sizes, prices, variants, weights and stock, in the proof's order.
    const sold = (products: typeof built.products) => products.map((product) => ({ slug: product.slug, name: product.name.text, text: product.text.text, details: product.details.map((d) => d.text), vatRate: product.vatRate, noWithdrawal: product.noWithdrawal?.text, variants: product.variants }));
    expect(sold(built.products)).toEqual(sold(shop.products));
    // The terms: the same four parts, under the same address and menu label.
    const parts = (terms: typeof built.terms) => [terms.slug, terms.menuLabel, ...[terms.delivery, terms.withdrawal, terms.payment, terms.complaints].map((part) => ({ heading: part.heading, paragraphs: part.paragraphs.map((p) => p.text) }))];
    expect(parts(built.terms)).toEqual(parts(shop.terms));
  });

  it("builds the shop page, every product page and every test checkout page as the proof does", () => {
    const result = servicesContent(kajoFromTheEditor(), IMAGES, { prototype: { madeBy: "Axivo" } });
    if (!result.ok) throw new Error(result.missing.join("\n"));
    const ours = build({ content: result.content, design: result.design });
    const theirs = build(kajo);
    const pages = (files: typeof ours) => files.filter((file) => file.path === `${shop.slug}/index.html` || shop.products.some((product) => file.path === `${product.slug}/index.html`) || file.path.startsWith("testikassa-"));
    expect(pages(ours).map((file) => file.path).sort()).toEqual(pages(theirs).map((file) => file.path).sort());
    expect(pages(ours)).toHaveLength(1 + shop.products.length + 3 * shop.products.flatMap((product) => product.variants.filter((variant) => !variant.soldOut)).length);
    for (const file of pages(ours)) {
      const proofPage = theirs.find((other) => other.path === file.path)!;
      expect(mainOf(file.text), file.path).not.toBe("");
      expect(mainOf(file.text), file.path).toBe(mainOf(proofPage.text));
    }
    // The terms page: the same four parts. Its heading is the page's title here; the proof gives it a longer one.
    const parts = (files: typeof ours) => mainOf(files.find((file) => file.path === `${shop.terms.slug}/index.html`)?.text ?? "").replace(/<h1[^>]*>[\s\S]*?<\/h1>/, "");
    expect(parts(ours)).not.toBe("");
    expect(parts(ours)).toBe(parts(theirs));
  });

  it("can only be approved for the client once the shop platform and its address are set", () => {
    const spec = kajoFromTheEditor();
    const client = { ...briefClient(), name: proof.business.name };
    // Other blockers (the template's placeholder images and texts on other pages) are not the shop's.
    const shopBlockers = () => approvalBlockers(spec, client).filter((b) => b.path.startsWith("shop") || /^Product \d+ \(/.test(b.message));
    expect(shopBlockers()).toEqual([{ path: "shop.platform", message: "A client's shop needs its shop platform and the shop's address (Site settings › Shop). The test checkout is for prototypes only." }]);
    spec.shop = { ...spec.shop!, platform: "shopify", domain: "kajo-test.example" };
    expect(shopBlockers()).toEqual([]);
  });
});
