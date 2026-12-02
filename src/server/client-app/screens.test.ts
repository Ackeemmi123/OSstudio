/**
 * The Offers and Products screens as HTML: the one script parses, every
 * field has a label, what a person typed is escaped, and the screens work
 * as plain forms. Not a substitute for a browser or a screen reader.
 */
import { describe, expect, it } from "vitest";
import type { ClientAppState } from "./contract";
import { emptyOfferForm, offersPage } from "./offers";
import { homePage } from "./pages";
import { productsPage } from "./products";
import { APP_LOCALES } from "./words";

const today = "2026-12-02";
const state: ClientAppState = {
  user: { email: "riitta@client-app.test", role: "owner" },
  client: "Leipomo Rantala (TEST)",
  studio: "Axivo (TEST)",
  studioEmail: null,
  site: { url: "https://leipomo.example.test", locale: "fi", locales: ["fi", "sv"], specHours: null, shop: { domain: "leipomo-rantala-test.myshopify.com" }, products: [{ id: "p1", title: { fi: "Aamukahvi <TEST>" }, checkoutId: "1001" }] },
  publishingEnabled: true,
  publishing: false,
  hours: null,
  offers: [{ id: "33333333-3333-4333-8333-333333333331", from: "2026-12-02", to: "2026-12-08", language: "fi", photo: "22222222-2222-4222-8222-222222222222", words: { fi: { title: 'Pullat "tänään" & huomenna', text: "Tuoreita.", alt: "Pullia" }, sv: { title: "Bullar", text: "Nybakade.", alt: "Bullar" } } }],
  products: { p1: { soldOutOn: today } },
  shopRead: { domain: "leipomo-rantala-test.myshopify.com", readAt: "2026-12-02T08:00:00.000Z", currency: "EUR", variants: { "1001": { price: 1050, available: true } } },
  canUndo: true,
  changes: [{ kind: "refresh", status: "published", at: "2026-12-02T05:00:00Z", by: null, what: ["offers"] }, { kind: "change", status: "published", at: "2026-12-01T10:00:00Z", by: "riitta@client-app.test", what: ["offers"] }],
  staff: null,
};

const pages = (locale: (typeof APP_LOCALES)[number]) => ({
  offers: offersPage({ locale, nonce: "n", state, today, form: emptyOfferForm("fi", today, "44444444-4444-4444-8444-444444444444"), done: "published", share: state.offers![0].id }),
  preview: offersPage({ locale, nonce: "n", state: { ...state, offers: [] }, today, form: { ...emptyOfferForm("fi", today, "44444444-4444-4444-8444-444444444444"), title: "<b>Pullat</b>", text: 'Sanoi "hei"', translations: { sv: { title: "Bullar" } } }, preview: { languages: {} } }),
  products: productsPage({ locale, nonce: "n", state, today, done: "published", share: "p1" }),
  home: homePage({ locale, nonce: "n", state, today, iPhone: false }),
});

describe("the client app's Offers and Products screens", () => {
  it("have a script that parses, in every language", () => {
    for (const locale of APP_LOCALES) {
      for (const [name, page] of Object.entries(pages(locale))) {
        const script = /<script nonce="n">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? "";
        expect(script.length, `${locale} ${name}`).toBeGreaterThan(100);
        expect(() => new Function(script), `${locale} ${name}`).not.toThrow();
      }
    }
  });

  it("label every field, and escape what a person typed", () => {
    for (const locale of APP_LOCALES) {
      for (const [name, page] of Object.entries(pages(locale))) {
        const body = page.replace(/<template[\s\S]*?<\/template>/g, "").replace(/<script[\s\S]*?<\/script>/g, "");
        for (const field of body.matchAll(/<(input|textarea|select)\b([^>]*)>/g)) {
          const attributes = field[2];
          if (/type="(hidden|checkbox)"/.test(attributes)) continue;
          const id = /\bid="([^"]+)"/.exec(attributes)?.[1];
          expect(id, `${locale} ${name}: ${field[0]}`).toBeTruthy();
          expect(body, `${locale} ${name}: a label for ${id}`).toContain(`<label for="${id}"`);
        }
        // A checkbox sits inside its label.
        for (const box of body.matchAll(/<label class="check"><input type="checkbox"[^>]*> [^<]+<\/label>/g)) expect(box[0]).toBeTruthy();
        expect(body, `${locale} ${name}`).not.toContain("<b>Pullat</b>");
        expect(body, `${locale} ${name}`).not.toContain("Aamukahvi <TEST>");
        // One main heading.
        expect(body.match(/<h1[ >]/g) ?? [], `${locale} ${name}`).toHaveLength(1);
      }
    }
    const preview = pages("fi").preview;
    expect(preview).toContain("&lt;b&gt;Pullat&lt;/b&gt;");
    expect(preview).toContain("Sanoi &quot;hei&quot;");
    // The hidden fields carry the same text, escaped, so a quote cannot end the attribute.
    expect(preview).toContain('name="text" value="Sanoi &quot;hei&quot;"');
  });

  it("offer Share with the text and the link on the page, and Undo beside the client's own change", () => {
    const { offers, products, home } = pages("fi");
    expect(offers).toContain('data-text="Pullat &quot;tänään&quot; &amp; huomenna\nTuoreita."');
    expect(offers).toContain('data-url="https://leipomo.example.test"');
    expect(offers).toContain('data-photo="/app/photo/22222222-2222-4222-8222-222222222222"');
    expect(offers).toContain('<button type="button" id="share-go" hidden>');
    expect(products).toContain("10,50 € · varastossa");
    expect(products).toContain("Merkitty loppuneeksi tänään.");
    expect(products).toContain('id="share"');
    // The newest row is the nightly rebuild; Undo belongs to the client's change under it.
    const rows = home.split("<li>").slice(1);
    expect(rows[0]).toContain("Sivusto päivitettiin itsestään");
    expect(rows[0]).not.toContain("/app/undo");
    expect(rows[1]).toContain("/app/undo");
    expect(home).toContain('href="/app/products"');
  });
});
