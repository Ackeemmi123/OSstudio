/**
 * Home's menu rows and the line under each that says what is in it now:
 * every line in every language for nought, one and more, what each counts
 * (and what it leaves out), and that the line is part of the link a screen
 * reader reads. Every name is an invented TEST one.
 */
import { describe, expect, it } from "vitest";
import type { ClientHours } from "@/lib/client-app/hours";
import type { ClientLunch } from "@/lib/client-app/lunch";
import type { ClientOffer } from "@/lib/client-app/offers";
import type { ClientAppState } from "./contract";
import { menuCounts, menuStates } from "./home-menu";
import { homePage } from "./pages";
import { HOME_MENU_WORDS } from "./words-home";
import { APP_LOCALES } from "./words";

// Monday 7 December 2026.
const today = "2026-12-07";
const day = { open: "07:00", close: "15:00" };
const hours = (exceptions: ClientHours["exceptions"]): ClientHours => ({ week: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: null, sun: null }, exceptions });
const offer = (n: number, from: string, to: string): ClientOffer => ({ id: `33333333-3333-4333-8333-33333333333${n}`, from, to, language: "fi", words: { fi: { title: `Tarjous ${n} (TEST)` } } });
const lunch = (dates: string[]): ClientLunch => ({ language: "fi", days: dates.map((date) => ({ date, dishes: [{ words: { fi: "Lohikeitto" } }] })) });
const products = [{ id: "p1", checkoutId: "1001" }, { id: "p2", checkoutId: "1002" }, { id: "p3", variants: [{ checkoutId: "1003" }, { checkoutId: "1004" }] }];

const state = (more: Partial<ClientAppState> = {}): ClientAppState => ({
  user: { email: "omistaja@kahvila.example.test", role: "owner" },
  client: "Kahvila Rantala (TEST)",
  studio: "Studio (TEST)",
  studioEmail: null,
  site: { url: "https://kahvila.example.test", locale: "fi", locales: ["fi", "sv"], specHours: null, industry: "cafe_restaurant", shop: { domain: "kahvila-test.myshopify.com" }, products },
  publishingEnabled: true,
  publishing: false,
  hours: hours([]),
  offers: [],
  products: {},
  lunch: null,
  // The shop was read, and every size can be bought.
  shopRead: read({ "1001": true, "1002": true, "1003": true, "1004": true }),
  canUndo: false,
  changes: [],
  staff: null,
  ...more,
});
const read = (variants: Record<string, boolean>) => ({ domain: "kahvila-test.myshopify.com", readAt: "2026-12-07T07:00:00.000Z", currency: "EUR", variants: Object.fromEntries(Object.entries(variants).map(([id, available]) => [id, { price: 350, available }])) });

const zero = state();
const one = state({ hours: hours([{ from: "2026-12-24", to: "2026-12-26", hours: null }]), offers: [offer(1, "2026-12-01", "2026-12-13")], lunch: lunch([today]), products: { p1: { soldOutOn: today } }, staff: { email: "tyontekija@kahvila.example.test" } });
const many = state({
  hours: hours([{ from: "2026-12-24", to: "2026-12-26", hours: null }, { from: "2026-12-31", to: "2026-12-31", hours: { open: "08:00", close: "12:00" } }]),
  offers: [offer(1, "2026-12-01", "2026-12-13"), offer(2, "2026-12-07", "2026-12-20"), offer(3, "2026-12-14", "2026-12-20")],
  lunch: lunch([today, "2026-12-08", "2026-12-09"]),
  products: { p1: { soldOutOn: today }, p2: { soldOutOn: today } },
  staff: { email: "tyontekija@kahvila.example.test" },
});

describe("what each menu row counts", () => {
  it("counts nought, one and more from the state alone", () => {
    expect(menuCounts(zero, today)).toEqual({ exceptions: 0, offers: 0, lunchDays: 0, soldOutToday: 0, soldOutInShop: 0, stockKnown: true, staff: 0 });
    expect(menuCounts(one, today)).toEqual({ exceptions: 1, offers: 1, lunchDays: 1, soldOutToday: 1, soldOutInShop: 0, stockKnown: true, staff: 1 });
    expect(menuCounts(many, today)).toEqual({ exceptions: 2, offers: 3, lunchDays: 3, soldOutToday: 2, soldOutInShop: 0, stockKnown: true, staff: 1 });
  });

  it("leaves out what is over: an exception, an offer and a lunch day before today, and yesterday's sold-out mark", () => {
    const old = state({
      hours: hours([{ from: "2026-12-01", to: "2026-12-06", hours: null }, { from: "2026-12-06", to: "2026-12-08", hours: null }]),
      offers: [offer(1, "2026-11-20", "2026-12-06"), offer(2, "2026-12-06", "2026-12-07")],
      lunch: lunch(["2026-12-04", "2026-12-06", today]),
      products: { p1: { soldOutOn: "2026-12-06" } },
    });
    // The exception running through today counts; the one over yesterday does not. An offer ending today is still shown.
    expect(menuCounts(old, today)).toMatchObject({ exceptions: 1, offers: 1, lunchDays: 1, soldOutToday: 0 });
  });

  it("counts an offer that starts later, because the site shows it with its dates as soon as it is published", () => {
    expect(menuCounts(state({ offers: [offer(1, "2026-12-14", "2026-12-20")] }), today).offers).toBe(1);
  });

  it("counts a product as sold out in the shop only when the last read says none of its sizes can be bought, and only when none is marked in the app", () => {
    expect(menuCounts(state({ shopRead: read({ "1001": true, "1002": false, "1003": false, "1004": true }) }), today).soldOutInShop).toBe(1);
    expect(menuCounts(state({ shopRead: read({ "1001": true, "1002": true, "1003": false, "1004": false }) }), today).soldOutInShop).toBe(1);
    // A product marked in the app is counted there, not twice.
    expect(menuCounts(state({ products: { p2: { soldOutOn: today } }, shopRead: read({ "1002": false }) }), today)).toMatchObject({ soldOutToday: 1, soldOutInShop: 0 });
    // A read of another shop than the one the spec names is not used.
    expect(menuCounts(state({ shopRead: { ...read({ "1002": false }), domain: "other-test.myshopify.com" } }), today).soldOutInShop).toBe(0);
    // A mark on a product the site no longer sells is not counted.
    expect(menuCounts(state({ products: { gone: { soldOutOn: today } } }), today).soldOutToday).toBe(0);
  });
});

describe("the line under each menu row", () => {
  it("is written for nought, one and more in Finnish", () => {
    expect(menuStates(zero, today, "fi")).toEqual({ hours: "Ei poikkeuksia", offers: "Ei tarjouksia nyt", lunch: "Lista on tyhjä", products: "Kaikki saatavilla", people: "Vain sinä" });
    expect(menuStates(one, today, "fi")).toEqual({ hours: "1 poikkeus", offers: "1 näkyy nyt", lunch: "1 päivä listalla", products: "1 loppu tänään", people: "Sinä ja 1 työntekijä" });
    expect(menuStates(many, today, "fi")).toEqual({ hours: "2 poikkeusta", offers: "3 näkyy nyt", lunch: "3 päivää listalla", products: "2 loppu tänään", people: "Sinä ja 1 työntekijä" });
  });

  it("is written for nought, one and more in Swedish", () => {
    expect(menuStates(zero, today, "sv")).toEqual({ hours: "Inga undantag", offers: "Inga erbjudanden nu", lunch: "Listan är tom", products: "Allt går att köpa", people: "Bara du" });
    expect(menuStates(one, today, "sv")).toEqual({ hours: "1 undantag", offers: "1 syns nu", lunch: "1 dag på listan", products: "1 slut i dag", people: "Du och 1 anställd" });
    expect(menuStates(many, today, "sv")).toEqual({ hours: "2 undantag", offers: "3 syns nu", lunch: "3 dagar på listan", products: "2 slut i dag", people: "Du och 1 anställd" });
  });

  it("is written for nought, one and more in English", () => {
    expect(menuStates(zero, today, "en")).toEqual({ hours: "No exceptions", offers: "No offers now", lunch: "The list is empty", products: "All available", people: "Only you" });
    expect(menuStates(one, today, "en")).toEqual({ hours: "1 exception", offers: "1 showing now", lunch: "1 day on the list", products: "1 sold out today", people: "You and 1 member of staff" });
    expect(menuStates(many, today, "en")).toEqual({ hours: "2 exceptions", offers: "3 showing now", lunch: "3 days on the list", products: "2 sold out today", people: "You and 1 member of staff" });
  });

  it("says a product the shop has sold out when none is marked in the app, in every language", () => {
    const shop = state({ shopRead: read({ "1001": false, "1002": false }) });
    expect(APP_LOCALES.map((locale) => menuStates(shop, today, locale).products)).toEqual(["2 loppu Shopifyssa", "2 slut i Shopify", "2 sold out in Shopify"]);
  });

  it("claims nothing about stock while the shop has not been read: it says only that nothing is marked", () => {
    for (const unread of [state({ shopRead: null }), state({ shopRead: { ...read({ "1001": true }), domain: "other-test.myshopify.com" } })]) {
      expect(menuCounts(unread, today).stockKnown).toBe(false);
      expect(APP_LOCALES.map((locale) => menuStates(unread, today, locale).products)).toEqual(["Mitään ei ole merkitty loppuneeksi", "Inget är markerat som slut", "Nothing marked sold out"]);
    }
    // A site whose products are not in a shop the app reads: the marks are all there is to know.
    const noShop = state({ shopRead: null, site: { url: "https://kahvila.example.test", locale: "fi", locales: ["fi"], specHours: null, products } });
    expect(menuStates(noShop, today, "fi").products).toBe("Kaikki saatavilla");
  });

  it("writes the people line for more than one too, though a client has one member of staff at most today", () => {
    expect(APP_LOCALES.map((locale) => HOME_MENU_WORDS[locale].people(2))).toEqual(["Sinä ja 2 työntekijää", "Du och 2 anställda", "You and 2 members of staff"]);
  });

  it("never joins facts with a middle dot", () => {
    for (const locale of APP_LOCALES) for (const value of [zero, one, many].flatMap((entry) => Object.values(menuStates(entry, today, locale)))) expect(value).not.toContain("·");
  });
});

describe("the menu on Home", () => {
  const links = (page: string) => [...page.matchAll(/<nav class="menu"[^>]*>([\s\S]*?)<\/nav>/g)][0][1].split("</a>").filter(Boolean);
  /** A link's name from its text, as a browser makes it: the state line is a block, so a space comes before it; the drawn chevron has no text. (Chrome's own tree was checked to give the same, see the report.) */
  const spoken = (link: string) => link.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<span class="menu-state">/g, " ").replace(/<[^>]+>/g, "");
  /** What the eye sees in the link: the name, then the line under it; the comma is clipped from view. */
  const seen = (link: string) => link.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<span class="menu-comma">,<\/span>/g, "").replace(/<span class="menu-state">/g, "\n").replace(/<[^>]+>/g, "");

  it("names each link with its row's name and line, after a comma, and shows the line under the name, in every language", () => {
    const expected = {
      fi: ["Aukioloajat, 2 poikkeusta", "Tarjoukset ja uutiset, 3 näkyy nyt", "Lounaslista, 3 päivää listalla", "Tuotteet, 2 loppu tänään", "Käyttäjät, Sinä ja 1 työntekijä"],
      sv: ["Öppettider, 2 undantag", "Erbjudanden och nyheter, 3 syns nu", "Lunchmeny, 3 dagar på listan", "Produkter, 2 slut i dag", "Användare, Du och 1 anställd"],
      en: ["Opening hours, 2 exceptions", "Offers and news, 3 showing now", "Lunch menu, 3 days on the list", "Products, 2 sold out today", "People, You and 1 member of staff"],
    };
    for (const locale of APP_LOCALES) {
      const page = homePage({ locale, nonce: "n", state: many, today, iPhone: false });
      expect(links(page).map(spoken), locale).toEqual(expected[locale]);
      // The comma is for the ear only; the eye sees the line under the name, and the name starts with what is seen.
      expect(links(page).map(seen), locale).toEqual(expected[locale].map((name) => name.replace(", ", "\n")));
    }
  });

  it("shows only the rows the client has, as before: no lunch for another business, no products without a shop, no People for staff", () => {
    const plain = state({ user: { email: "tyontekija@kahvila.example.test", role: "staff" }, site: { url: "https://yritys.example.test", locale: "fi", locales: ["fi"], specHours: null, industry: "trades" } });
    expect(links(homePage({ locale: "fi", nonce: "n", state: plain, today, iPhone: false })).map(spoken)).toEqual(["Aukioloajat, Ei poikkeuksia", "Tarjoukset ja uutiset, Ei tarjouksia nyt"]);
  });

  it("writes what it counts as text, never as markup", () => {
    const page = homePage({ locale: "fi", nonce: "n", state: { ...many, client: '<b>Kahvila</b> "TEST"' }, today, iPhone: false });
    expect(page).not.toContain("<b>Kahvila</b>");
    expect(page).toContain('aria-label="&lt;b&gt;Kahvila&lt;/b&gt; &quot;TEST&quot;"');
    // No aria-label: the name is the link's own text, so what is seen is what is heard (WCAG 2.5.3).
    expect(page).toContain('<a href="/app/hours"><span>Aukioloajat<span class="menu-comma">,</span><span class="menu-state">2 poikkeusta</span></span>');
  });
});
