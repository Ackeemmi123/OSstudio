/**
 * The offers a client keeps in the client app, drawn by both designs, and
 * their notes on shop products with what was read from the shop platform.
 * A build without any of it is exactly the build it always was, and offers
 * and "sold out today" are gone after their dates (a fixed clock).
 */
import { describe, expect, it } from "vitest";
import type { ClientOffer } from "@/lib/client-app/offers";
import { checkOffers, checkProducts, photoAssetId } from "@/lib/client-app/offers";
import { readShopify, variantsFromProductsJson } from "@/lib/client-app/shopify";
import { PRODUCTS_JSON, shopSpec, shopifyFetch, TEST_SHOP_DOMAIN } from "@/lib/client-app/shopify.fixtures";
import { jpegImage, pngImage } from "@/lib/site-assets/test-images";
import type { SiteSpec } from "@/lib/site-spec/schema";
import { briefClient, companySpecInTwoLanguages, completeSpec } from "@/lib/site-spec/test-helpers";
import { buildSite, type BuildDeps } from "./build";

const studioId = "11111111-1111-4111-8111-111111111111";
const production = { formAction: "https://studio.example/api/site-forms/key", approvedBy: "Erik Testlund (TEST)", approvedOn: "2026-11-20" };
const PHOTO = "22222222-2222-4222-8222-222222222222";
const deps = (now: string): BuildDeps => ({
  images: async () => [],
  download: async () => new Uint8Array([1, 2, 3]),
  clientPhotos: async (ids) => ids.filter((id) => id === PHOTO).map((id) => ({ id, storagePath: `s/c/${id}.png`, mimeType: "image/png", width: 640, height: 480 })),
  downloadClientPhoto: async () => pngImage(640, 480),
  now: () => new Date(now),
  font: (name: string) => new TextEncoder().encode(name),
});
type Site = { files: { path: string; body: Uint8Array }[] };
const text = (site: Site, path: string) => new TextDecoder().decode(site.files.find((file) => file.path === path)!.body);
const everything = (site: Site) => site.files.filter((file) => /\.(html|css)$/.test(file.path)).map((file) => new TextDecoder().decode(file.body)).join("\n");
const files = (site: Site) => site.files.map((file) => ({ path: file.path, text: new TextDecoder().decode(file.body) }));

/** Leipomo Rantala (TEST): one offer in both languages with a photo, one that the Finnish translation did not pass for. */
const offers: ClientOffer[] = [
  { id: "33333333-3333-4333-8333-333333333331", from: "2026-12-02", to: "2026-12-08", language: "sv", photo: PHOTO, words: { sv: { title: "Lussekatter hela veckan", text: "Nybakade varje morgon.", alt: "Lussekatter på en plåt" }, fi: { title: "Lussepullia koko viikon", text: "Tuoreita joka aamu.", alt: "Lussepullia pellillä" } } },
  { id: "33333333-3333-4333-8333-333333333332", from: "2026-12-10", to: "2026-12-12", language: "sv", words: { sv: { title: "Julmarknad på gården" } } },
];

function company(): SiteSpec {
  const spec = companySpecInTwoLanguages();
  spec.assets = [];
  for (const section of spec.pages.flatMap((page) => page.sections)) if ("mediaAssetId" in section) delete section.mediaAssetId;
  return spec;
}

function association(): SiteSpec {
  const value = structuredClone(completeSpec(briefClient()));
  value.brand.designSystem = "association@0.1";
  value.locales = { available: ["sv"], default: "sv" };
  const toSv = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(toSv);
    if (node && typeof node === "object") {
      const entries = Object.entries(node as Record<string, unknown>);
      if (entries.length && entries.every(([key]) => key === "en" || key === "sv" || key === "fi")) return { sv: (node as Record<string, string>).sv ?? (node as Record<string, string>).en };
      return Object.fromEntries(entries.map(([key, child]) => [key, toSv(child)]));
    }
    return node;
  };
  return toSv(value) as SiteSpec;
}

describe("a company site with the client's offers", () => {
  it("shows them on the home page in each language that has words, with the photo and its description", async () => {
    const site = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { offers } }, deps("2026-12-02T10:00:00Z"));
    const sv = text(site, "index.html");
    const fi = text(site, "fi/index.html");
    expect(sv).toContain("Aktuellt");
    expect(sv).toContain("Lussekatter hela veckan");
    expect(sv).toContain("Gäller 2–8.12");
    expect(sv).toContain('alt="Lussekatter på en plåt"');
    expect(sv).toContain("Julmarknad på gården");
    expect(fi).toContain("Ajankohtaista");
    expect(fi).toContain("Voimassa 2.–8.12.");
    expect(fi).toContain('alt="Lussepullia pellillä"');
    // Not translated safely into Finnish: not shown in Finnish at all.
    expect(fi).not.toContain("Julmarknad");
    // Only on the home page, and the stylesheet has the offers' rules.
    expect(text(site, "kontakt/index.html")).not.toContain("Lussekatter");
    expect(text(site, "site.css")).toContain(".offer-list");
    // The photo is on the site as WebP made by the picture step, at its widths, and never as the uploaded file.
    const pictures = site.files.filter((file) => file.path.startsWith(`img/${photoAssetId(PHOTO)}`)).map((file) => file.path);
    expect(pictures).toEqual([256, 480, 640].map((width) => `img/${photoAssetId(PHOTO)}-${width}.webp`));
    expect(sv).toContain(`img/${photoAssetId(PHOTO)}-640.webp`);
    expect(site.checks.filter((check) => check.level === "error")).toEqual([]);
  });

  it("leaves out a photo the picture step cannot read, says so, and still shows the offer", async () => {
    // A JPEG's outer structure with no picture in it: the upload check's reader takes it, the picture step does not.
    const site = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { offers } }, { ...deps("2026-12-02T10:00:00Z"), downloadClientPhoto: async () => jpegImage(640, 480) });
    expect(site.files.filter((file) => file.path.includes(photoAssetId(PHOTO)))).toEqual([]);
    expect(everything(site)).not.toContain(photoAssetId(PHOTO));
    expect(text(site, "index.html")).toContain("Lussekatter hela veckan");
    expect(text(site, "index.html")).not.toContain("Lussekatter på en plåt");
    expect(site.checks).toContainEqual({ level: "warning", message: "A photo from the client app could not be read as a picture, so it was left out and its place is shown without it." });
  });

  it("drops an offer after its last day, and everything about offers after the last one", async () => {
    const during = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { offers } }, deps("2026-12-08T21:30:00Z"));
    expect(text(during, "index.html")).toContain("Lussekatter hela veckan");
    // 22:30 UTC on the 8th is the 9th in Finland.
    const after = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { offers } }, deps("2026-12-08T22:30:00Z"));
    expect(everything(after)).not.toContain("Lussekatter");
    expect(after.files.some((file) => file.path.includes(photoAssetId(PHOTO)))).toBe(false);
    expect(text(after, "index.html")).toContain("Julmarknad på gården");
    const plain = await buildSite({ studioId, specVersion: 2, spec: company(), production }, deps("2026-12-13T10:00:00Z"));
    const over = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { offers } }, deps("2026-12-13T10:00:00Z"));
    expect(files(over)).toEqual(files(plain));
  });

  it("is built exactly as before without offers or product notes", async () => {
    const plain = await buildSite({ studioId, specVersion: 2, spec: company(), production }, deps("2026-12-02T10:00:00Z"));
    for (const clientContent of [null, {}, { offers: [] }, { products: {} }, { offers: [], products: {} }]) {
      const built = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent, shopRead: null }, deps("2026-12-02T10:00:00Z"));
      expect(files(built), JSON.stringify(clientContent)).toEqual(files(plain));
    }
    expect(everything(plain)).not.toContain("offer");
  });

  it("writes a title with markup as text, never as markup", async () => {
    const rude: ClientOffer[] = [{ id: offers[1].id, from: "2026-12-02", to: "2026-12-03", language: "sv", words: { sv: { title: '<script>alert(1)</script> & "citat"' } } }];
    // The checks refuse it; even if it got past them, the designs escape it and the build's own check finds no script.
    expect(checkOffers(rude, "2026-12-02")).toMatchObject({ ok: false, problems: [{ code: "characters", offer: 0 }] });
    const site = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { offers: rude } }, deps("2026-12-02T10:00:00Z"));
    expect(text(site, "index.html")).not.toContain("<script>alert");
    expect(text(site, "index.html")).toContain("&lt;script&gt;");
  });
});

describe("an association site with the client's offers", () => {
  it("shows them on the home page, and is built exactly as before without them", async () => {
    const site = await buildSite({ studioId, specVersion: 1, spec: association(), production, clientContent: { offers } }, deps("2026-12-02T10:00:00Z"));
    const home = text(site, "index.html");
    expect(home).toContain("<h2>Aktuellt</h2>");
    expect(home).toContain("<h3>Lussekatter hela veckan</h3><p>Nybakade varje morgon.</p><p class=\"offer-dates\">Gäller 2–8.12</p>");
    expect(home).toContain('alt="Lussekatter på en plåt"');
    expect(text(site, "site.css")).toContain(".offer-list");
    expect(site.checks.filter((check) => check.level === "error")).toEqual([]);
    const plain = await buildSite({ studioId, specVersion: 1, spec: association(), production }, deps("2026-12-13T10:00:00Z"));
    const over = await buildSite({ studioId, specVersion: 1, spec: association(), production, clientContent: { offers } }, deps("2026-12-13T10:00:00Z"));
    const empty = await buildSite({ studioId, specVersion: 1, spec: association(), production, clientContent: { offers: [] } }, deps("2026-12-13T10:00:00Z"));
    expect(files(over)).toEqual(files(plain));
    expect(files(empty)).toEqual(files(plain));
  });
});

describe("the checks on offers and product notes", () => {
  const good = { id: offers[1].id, from: "2026-12-02", to: "2026-12-05", language: "fi", words: { fi: { title: "Laskiaispullat" } } };
  const code = (offer: unknown) => {
    const checked = checkOffers([offer], "2026-12-02");
    return checked.ok ? null : checked.problems[0].code;
  };
  it("refuse what is not right, in words", () => {
    expect(code(good)).toBeNull();
    expect(code({ ...good, to: "2026-12-01" })).toBe("dates_order");
    expect(code({ ...good, from: "2026-11-20", to: "2026-12-01" })).toBe("ended");
    expect(code({ ...good, to: "2026-02-30" })).toBe("date");
    expect(code({ ...good, words: { fi: { title: "x".repeat(81) } } })).toBe("title_long");
    expect(code({ ...good, words: { fi: { title: "Pullat", text: "x".repeat(301) } } })).toBe("text_long");
    expect(code({ ...good, words: { fi: { title: "<b>Pullat</b>" } } })).toBe("characters");
    expect(code({ ...good, words: { fi: { title: "Pul​lat" } } })).toBe("characters");
    expect(code({ ...good, words: { fi: { title: "" } } })).toBe("title_missing");
    expect(code({ ...good, photo: PHOTO })).toBe("alt_missing");
    expect(code({ ...good, extra: 1 })).toBe("shape");
    expect(code({ ...good, words: { sv: { title: "Bullar" } } })).toBe("shape");
    const four = [1, 2, 3, 4].map((n) => ({ ...good, id: `33333333-3333-4333-8333-33333333333${n}` }));
    expect(checkOffers(four, "2026-12-02")).toMatchObject({ ok: false, problems: [{ code: "too_many" }] });
  });

  it("take a sold-out mark for today only", () => {
    expect(checkProducts({ p1: { soldOutOn: "2026-12-02" } }, "2026-12-02")).toEqual({ ok: true, products: { p1: { soldOutOn: "2026-12-02" } } });
    expect(checkProducts({ p1: { soldOutOn: "2026-12-03" } }, "2026-12-02")).toMatchObject({ ok: false, problems: [{ code: "sold_out_day", product: "p1" }] });
    expect(checkProducts({ p1: { photo: PHOTO } }, "2026-12-02")).toMatchObject({ ok: false, problems: [{ code: "alt_missing" }] });
    expect(checkProducts({ p1: { language: "sv", words: { sv: { text: "<i>Ny</i>" } } } }, "2026-12-02")).toMatchObject({ ok: false, problems: [{ code: "characters" }] });
  });
});

describe("a shop with the client's notes and what the shop platform says", () => {
  it("reads price and stock from the shop's public product list, and nothing else", async () => {
    const fetch = shopifyFetch();
    const read = await readShopify(TEST_SHOP_DOMAIN, { fetch, now: () => new Date("2026-12-02T10:00:00Z") });
    expect(read.currency).toBe("EUR");
    expect(read.variants).toEqual({ "1001": { price: 1050, available: true }, "2001": { price: 1900, available: false }, "3001": { price: 2500, available: true } });
    expect(fetch.asked).toEqual([`https://${TEST_SHOP_DOMAIN}/products.json?limit=250&page=1`, `https://${TEST_SHOP_DOMAIN}/meta.json`]);
    await expect(readShopify("evil.example/path", { fetch, now: () => new Date() })).rejects.toThrow();
    expect(variantsFromProductsJson({ products: [{ variants: [{ id: 1, price: "abc", available: true }, { id: "x", price: "1.00", available: true }, { id: 2, price: "1.00" }] }] }).variants).toEqual({});
    expect(() => variantsFromProductsJson({ nothing: true })).toThrow();
    expect(PRODUCTS_JSON.products).toHaveLength(3);
  });

  it("draws the shop's price and stock, the client's text and photo, and sold out for today only", async () => {
    const shopRead = await readShopify(TEST_SHOP_DOMAIN, { fetch: shopifyFetch(), now: () => new Date("2026-12-02T10:00:00Z") });
    const products = { p1: { language: "sv" as const, photo: PHOTO, soldOutOn: "2026-12-02", words: { sv: { text: "Veckans ljusrost, rostad i tisdags.", alt: "En påse kaffe" } } } };
    const site = await buildSite({ studioId, specVersion: 1, spec: shopSpec(), production, clientContent: { products }, shopRead }, deps("2026-12-02T10:00:00Z"));
    const coffee = text(site, "morgonkaffe-test/index.html");
    expect(coffee).toMatch(/10,50\s€/);
    expect(coffee).not.toMatch(/9,90\s€/);
    expect(coffee).toContain("Veckans ljusrost, rostad i tisdags.");
    expect(coffee).toContain('alt="En påse kaffe"');
    expect(coffee).toContain("Slut");
    expect(coffee).not.toContain(`https://${TEST_SHOP_DOMAIN}/cart/1001:1`);
    // The mug is sold out in the shop itself.
    expect(text(site, "mugg-test/index.html")).not.toContain("/cart/2001:1");
    // The next day the mark is gone; the shop's own stock still counts.
    const next = await buildSite({ studioId, specVersion: 1, spec: shopSpec(), production, clientContent: { products }, shopRead }, deps("2026-12-03T10:00:00Z"));
    expect(text(next, "morgonkaffe-test/index.html")).toContain(`https://${TEST_SHOP_DOMAIN}/cart/1001:1`);
    expect(text(next, "mugg-test/index.html")).not.toContain("/cart/2001:1");
    // A read of another shop, or a shop not in euros, changes no price.
    const other = await buildSite({ studioId, specVersion: 1, spec: shopSpec(), production, shopRead: { ...shopRead, currency: "SEK" } }, deps("2026-12-03T10:00:00Z"));
    expect(text(other, "morgonkaffe-test/index.html")).toMatch(/9,90\s€/);
    const plain = await buildSite({ studioId, specVersion: 1, spec: shopSpec(), production }, deps("2026-12-03T10:00:00Z"));
    const elsewhere = await buildSite({ studioId, specVersion: 1, spec: shopSpec(), production, shopRead: { ...shopRead, domain: "another-shop.example" } }, deps("2026-12-03T10:00:00Z"));
    expect(files(elsewhere)).toEqual(files(plain));
  });
});
