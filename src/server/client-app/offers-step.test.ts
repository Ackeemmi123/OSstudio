/**
 * The Offers screen at the request handler, as design plan v2 orders it:
 * the first day is today, the fields come in the order title, text, dates,
 * photo, the preview is its own step that ends with "Näyttää hyvältä,
 * julkaise", Share shows only for an offer that is on the site, and every
 * mistake is said beside its field with everything typed kept. Every name
 * is an invented TEST one.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { ClientOffer } from "@/lib/client-app/offers";
import { handleClientApp, SESSION_COOKIE, type ClientAppDeps } from "./app";
import type { ClientAppState, ClientAppStore, PhotoRefusal } from "./contract";
import { emptyOfferForm, offersPage } from "./offers";
import type { ClientPublishDeps } from "./publish";
import { translateForClient, type TranslationRequest } from "./translate";
import { APP_LOCALES } from "./words";

const TOKEN = "a".repeat(64);
// Monday 7 December 2026, 10:00 in Finland.
const NOW = "2026-12-07T08:00:00Z";
const today = "2026-12-07";
const ID = "44444444-4444-4444-8444-444444444444";
const live: ClientOffer = { id: "33333333-3333-4333-8333-333333333331", from: "2026-12-01", to: "2026-12-13", language: "fi", words: { fi: { title: "Joulutorttu kahvin kanssa (TEST)" }, sv: { title: "Jultårta med kaffe (TEST)" } } };

const state = (more: Partial<ClientAppState> = {}): ClientAppState => ({
  user: { email: "omistaja@kahvila.example.test", role: "owner" },
  client: "Kahvila Rantala (TEST)",
  studio: "Studio (TEST)",
  studioEmail: null,
  site: { url: "https://kahvila.example.test", locale: "fi", locales: ["fi", "sv"], specHours: null },
  publishingEnabled: true,
  publishing: false,
  hours: null,
  offers: [],
  products: {},
  lunch: null,
  shopRead: null,
  canUndo: false,
  changes: [],
  staff: null,
  ...more,
});

function store(current: ClientAppState, photo: { ok: true; id: string } | { ok: false; reason: PhotoRefusal } = { ok: false, reason: "type" }) {
  const made = { translated: [] as TranslationRequest[], photos: 0 };
  const publishing = { startChange: async () => ({ ok: false as const, reason: "busy" as const }), now: () => Date.parse(NOW) } as unknown as ClientPublishDeps;
  const value = {
    state: async (token: string) => (token === TOKEN ? current : null),
    addPhoto: async () => (made.photos++, photo),
    translate: async (_token: string, request: TranslationRequest) => {
      made.translated.push(request);
      return translateForClient(request, { begin: async () => ({ ok: true, client: current.client, industry: null }), call: async (input) => ({ translations: input.texts.map((text) => ({ path: text.path, text: `${text.text} på svenska`, note: "" })) }), note: async () => undefined });
    },
    publishing: () => publishing,
  } as unknown as ClientAppStore;
  return { store: value, made };
}

async function ask(method: "GET" | "POST", path: string, using: ClientAppStore, form?: Record<string, string | File>): Promise<Response> {
  const host = "studio.example.test";
  const headers: Record<string, string> = { host, "accept-language": "fi", cookie: `${SESSION_COOKIE}=${TOKEN}` };
  let body: FormData | undefined;
  if (method === "POST") {
    headers.origin = `https://${host}`;
    body = new FormData();
    for (const [name, value] of Object.entries(form ?? {})) body.append(name, value);
  }
  const deps: ClientAppDeps = { enabled: true, store: using, now: () => new Date(NOW), nonce: "n", later: () => undefined, origin: "https://studio.example.test" };
  return handleClientApp(new Request(`https://${host}/app/${path}`, { method, headers, body }), path.split("?")[0].split("/").filter(Boolean), deps);
}

const main = (page: string) => /<main id="main">([\s\S]*)<\/main>/.exec(page)![1];
const value = (page: string, id: string) => new RegExp(`id="${id}"[^>]*value="([^"]*)"`).exec(page)?.[1];
const typed = { id: ID, language: "fi", title: "Joulupöytä (TEST)", text: "Varaa pöytä ajoissa.", from: "2026-12-20", to: "2026-12-27", description: "" };

describe("the new offer form", () => {
  it("starts on today, with the last day a week on", async () => {
    const body = await (await ask("GET", "offers", store(state()).store)).text();
    expect(value(body, "offer-from")).toBe(today);
    expect(value(body, "offer-to")).toBe("2026-12-13");
    expect(emptyOfferForm("fi", "2027-02-28", ID)).toMatchObject({ from: "2027-02-28", to: "2027-03-06" });
  });

  it("asks for the title, the text, the dates and the photo, in that order", async () => {
    const body = await (await ask("GET", "offers", store(state()).store)).text();
    const order = ["offer-title", "offer-text", "offer-from", "offer-to", "offer-photo", "offer-description"].map((id) => body.indexOf(`id="${id}"`));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe("the preview", () => {
  it("is its own step: named, the way back to the form at the top, and the one action last", async () => {
    const using = store(state({ offers: [live] }));
    const body = await (await ask("POST", "offers/preview", using.store, typed)).text();
    const page = main(body);
    expect(page.match(/<h1>[^<]*<\/h1>/g)).toEqual(["<h1>Tarkista ennen julkaisua</h1>"]);
    expect(page).toContain('<p class="lead">Näin se näkyy sivustollasi.</p>');
    // The way back is the form with the text, not the link to Home; the list of offers on the site is not on this step.
    expect(page).not.toContain('href="/app"');
    expect(page).not.toContain("Nyt sivustolla");
    expect(page.indexOf('action="/app/offers/edit"')).toBeLessThan(page.indexOf("<h1>"));
    expect(page).toMatch(/<button class="back">[\s\S]*Muuta tekstiä<\/button>/);
    const buttons = [...page.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((match) => match[1]);
    expect(buttons.at(-1)).toBe("Näyttää hyvältä, julkaise");
    // The one action is the bottom bar's, with the note said while the publish runs, and the form's last thing.
    expect(page).toMatch(/<div class="bar"><p class="note" data-working role="status" hidden>[^<]+<\/p><button class="go">Näyttää hyvältä, julkaise<\/button><\/div>\s*<\/form>\s*$/);
    expect(page.match(/<div class="bar">/g)).toHaveLength(1);
    expect(page).toContain("Joulupöytä (TEST) på svenska");
  });

  it("names the action in every language", () => {
    const form = { ...emptyOfferForm("fi", today, ID), title: "Joulupöytä (TEST)", translations: { sv: { title: "Julbord (TEST)" } } };
    expect(APP_LOCALES.map((locale) => /<div class="bar">(?:<p [^>]*>[^<]*<\/p>)?<button class="go">([^<]*)<\/button><\/div>\s*<\/form>/.exec(offersPage({ locale, nonce: "n", state: state(), today, form, preview: { languages: {} } }))?.[1])).toEqual(["Näyttää hyvältä, julkaise", "Ser bra ut, publicera", "Looks good, publish"]);
  });

  it("goes back to the form with everything typed", async () => {
    const body = await (await ask("POST", "offers/edit", store(state()).store, { ...typed, translations: JSON.stringify({ sv: { title: "Julbord" } }) })).text();
    expect(value(body, "offer-title")).toBe("Joulupöytä (TEST)");
    expect(body).toContain(">Varaa pöytä ajoissa.</textarea>");
    expect([value(body, "offer-from"), value(body, "offer-to")]).toEqual(["2026-12-20", "2026-12-27"]);
  });
});

describe("Share", () => {
  it("shows only for an offer that is on the site", async () => {
    const using = store(state({ offers: [live] }));
    expect(await (await ask("GET", `offers?done=published&share=${live.id}`, using.store)).text()).toContain('id="share"');
    // An offer that is not in what the site shows (not published yet, or not this client's) has no Share.
    expect(await (await ask("GET", `offers?done=published&share=${ID}`, using.store)).text()).not.toContain('id="share"');
    expect(await (await ask("GET", "offers", using.store)).text()).not.toContain('id="share"');
  });
});

describe("a mistake in the offer form", () => {
  /** Where a paragraph with this text is on the page, and the page's fields around it. */
  const at = (page: string, text: string) => page.indexOf(text);

  it("says a last day before the first beside the dates, with what to do, and keeps everything typed", async () => {
    const using = store(state());
    const response = await ask("POST", "offers/preview", using.store, { ...typed, from: "2026-12-20", to: "2026-12-10" });
    expect(response.status).toBe(422);
    const body = await response.text();
    const said = "Viimeinen päivä on ennen ensimmäistä. Valitse viimeiseksi päiväksi sama tai myöhempi päivä.";
    expect(body).toContain(`<p class="problem" id="offer-problem" role="alert">${said}</p>`);
    expect(at(body, said)).toBeGreaterThan(at(body, 'id="offer-to"'));
    expect(at(body, said)).toBeLessThan(at(body, "<fieldset"));
    expect(body).toMatch(/id="offer-from"[^>]*aria-describedby="offer-problem" aria-invalid="true"/);
    expect(body).not.toMatch(/id="offer-title"[^>]*aria-invalid/);
    expect(value(body, "offer-title")).toBe("Joulupöytä (TEST)");
    expect(body).toContain(">Varaa pöytä ajoissa.</textarea>");
    expect([value(body, "offer-from"), value(body, "offer-to")]).toEqual(["2026-12-20", "2026-12-10"]);
    expect(using.made.translated).toEqual([]);
  });

  it("says a missing title beside the title, and keeps the text and the dates", async () => {
    const body = await (await ask("POST", "offers/preview", store(state()).store, { ...typed, title: "  " })).text();
    const said = "Otsikko puuttuu. Kirjoita lyhyt otsikko.";
    expect(at(body, said)).toBeGreaterThan(at(body, 'id="offer-title-hint"'));
    expect(at(body, said)).toBeLessThan(at(body, 'id="offer-text"'));
    expect(body).toMatch(/id="offer-title"[^>]*aria-describedby="offer-title-hint offer-problem" aria-invalid="true"/);
    expect(body).toContain(">Varaa pöytä ajoissa.</textarea>");
    expect([value(body, "offer-from"), value(body, "offer-to")]).toEqual(["2026-12-20", "2026-12-27"]);
  });

  it("says a photo was not saved and why, and keeps the title, the text, the dates and the description", async () => {
    for (const [reason, said] of [
      ["type", "Tiedosto ei ole kuva. Valitse JPEG-, PNG- tai WebP-kuva."],
      ["too_large", "Kuva on yli 3 Mt, joten sitä ei tallennettu. Valitse pienempi kuva."],
      ["consent", "Kuvaa ei tallennettu, koska vahvistus puuttui."],
      ["description", "Kuvaa ei tallennettu, koska siltä puuttui kuvaus."],
    ] as const) {
      const using = store(state(), { ok: false, reason });
      const response = await ask("POST", "offers/preview", using.store, { ...typed, description: "Joulupöytä katettuna", file: new File([new Uint8Array([1, 2, 3])], "kuva.jpg", { type: "image/jpeg" }) });
      expect(response.status, reason).toBe(422);
      const body = await response.text();
      expect(body, reason).toContain(said);
      expect(value(body, "offer-title"), reason).toBe("Joulupöytä (TEST)");
      expect(body, reason).toContain(">Varaa pöytä ajoissa.</textarea>");
      expect([value(body, "offer-from"), value(body, "offer-to")], reason).toEqual(["2026-12-20", "2026-12-27"]);
      expect(value(body, "offer-description"), reason).toBe("Joulupöytä katettuna");
      expect(using.made.translated, reason).toEqual([]);
    }
  });

  it("before the form is sent, says a missing description or confirmation with the photo still picked", () => {
    const page = offersPage({ locale: "fi", nonce: "n", state: state(), today, form: emptyOfferForm("fi", today, ID) });
    expect(page).toContain('<p class="problem" id="photo-needs" role="alert" hidden data-description="Kuvan kuvaus puuttuu. Kerro lyhyesti, mitä kuvassa on." data-consent="Vahvistus puuttuu. Vahvista rastilla, että sinulla on oikeus käyttää kuvaa ja että kuvassa näkyvät ihmiset ovat antaneet luvan."></p>');
    const scripts = [...page.matchAll(/<script nonce="n">([\s\S]*?)<\/script>/g)].map((match) => match[1]);
    expect(scripts).toHaveLength(2);
    for (const script of scripts) expect(() => new Function(script)).not.toThrow();
    expect(scripts[0]).toContain("photo-needs");
    // With a photo already stored there is nothing to pick again, and no such check.
    expect(offersPage({ locale: "fi", nonce: "n", state: state(), today, form: { ...emptyOfferForm("fi", today, ID), photo: "22222222-2222-4222-8222-222222222222", description: "Pullia" } })).not.toContain("photo-needs");
  });
});

describe("the list of offers on the site", () => {
  it("puts each fact on its own line, never run together with a middle dot", () => {
    const page = offersPage({ locale: "fi", nonce: "n", state: state({ offers: [live] }), today, form: emptyOfferForm("fi", today, ID) });
    expect(page).toContain('Joulutorttu kahvin kanssa (TEST)<span class="when">1.–13.12.</span><span class="when">Näkyy kielillä: suomi, ruotsi</span>');
    expect(main(page)).not.toContain(" · ");
  });
});
