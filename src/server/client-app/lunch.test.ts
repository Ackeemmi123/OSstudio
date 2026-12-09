/**
 * The client app's Lunch screen at the request handler: who has it, the form
 * and what it reads, the translations (only new dishes are sent, each stands
 * or falls by itself), and what goes to the one way to the site. Every name
 * is an invented TEST one.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { ClientContent } from "@/lib/client-app/hours";
import type { ClientLunch } from "@/lib/client-app/lunch";
import { handleClientApp, SESSION_COOKIE, type ClientAppDeps } from "./app";
import type { ClientAppState, ClientAppStore } from "./contract";
import { lunchFormFromState, lunchPage } from "./lunch";
import { homePage } from "./pages";
import { publishClientContent, type ClientPublishDeps } from "./publish";
import { translateForClient, type TranslationRequest } from "./translate";
import { APP_LOCALES } from "./words";

const TOKEN = "a".repeat(64);
// Monday 7 December 2026, 10:00 in Finland.
const NOW = "2026-12-07T08:00:00Z";
const state = (more: Partial<ClientAppState> = {}, site: Partial<NonNullable<ClientAppState["site"]>> = {}): ClientAppState => ({
  user: { email: "omistaja@kahvila.example.test", role: "owner" },
  client: "Kahvila Rantala (TEST)",
  studio: "Studio (TEST)",
  studioEmail: null,
  site: { url: "https://kahvila.example.test", locale: "fi", locales: ["fi", "sv"], specHours: null, industry: "cafe_restaurant", ...site },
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

const stored: ClientLunch = { language: "fi", days: [{ date: "2026-12-07", dishes: [{ words: { fi: "Lohikeitto", sv: "Laxsoppa" }, diets: ["L", "G"], price: 1290 }] }] };

interface Made {
  translated: TranslationRequest[];
  started: ClientContent[];
}

/** A store whose translation is "<language>: <text>" for every text but one containing INVENT, which gains a name and a number. */
function store(current: ClientAppState, start: "ok" | "busy" = "ok"): { store: ClientAppStore; made: Made } {
  const made: Made = { translated: [], started: [] };
  const publishing = {
    startChange: async (_token: string, content: ClientContent) => {
      made.started.push(content);
      return { ok: false as const, reason: start === "ok" ? ("unchanged" as const) : ("busy" as const) };
    },
    now: () => Date.parse(NOW),
  } as unknown as ClientPublishDeps;
  const value = {
    state: async (token: string) => (token === TOKEN ? current : null),
    translate: async (_token: string, request: TranslationRequest) => {
      made.translated.push(request);
      return translateForClient(request, {
        begin: async () => ({ ok: true, client: current.client, industry: null }),
        call: async (input) => ({ translations: input.texts.map((text) => ({ path: text.path, text: text.text.includes("INVENT") ? "Soppa av Saarinen 24" : `${text.text} på svenska`, note: "" })) }),
        note: async () => undefined,
      });
    },
    publishing: () => publishing,
  } as unknown as ClientAppStore;
  return { store: value, made };
}

async function ask(method: "GET" | "POST", path: string, using: ClientAppStore, form: Record<string, string> = {}, signedIn = true): Promise<Response> {
  const host = "studio.example.test";
  const headers: Record<string, string> = { host, "accept-language": "fi" };
  if (signedIn) headers.cookie = `${SESSION_COOKIE}=${TOKEN}`;
  if (method === "POST") Object.assign(headers, { origin: `https://${host}`, "content-type": "application/x-www-form-urlencoded" });
  const request = new Request(`https://${host}/app/${path}`, { method, headers, body: method === "POST" ? new URLSearchParams(form).toString() : undefined });
  const deps: ClientAppDeps = { enabled: true, store: using, now: () => new Date(NOW), nonce: "n", later: () => undefined, origin: "https://studio.example.test" };
  return handleClientApp(request, path.split("/").filter(Boolean), deps);
}

/** The hidden field the preview carries to the publish. */
const carriedFrom = (page: string) => /name="lunch" value="([^"]*)"/.exec(page)![1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

describe("who has the Lunch screen", () => {
  it("a café or restaurant has it, on Home and at its address", async () => {
    const cafe = store(state());
    expect(await (await ask("GET", "", cafe.store)).text()).toContain('href="/app/lunch"');
    const page = await ask("GET", "lunch", cafe.store);
    expect(page.status).toBe(200);
    const body = await page.text();
    // Monday: this week's seven days, each with its own field.
    expect(body.match(/<textarea /g)).toHaveLength(7);
    expect(body).toContain('<label for="day_2026-12-07">Maanantai 7.12.</label>');
    expect(body).toContain("L laktoositon");
  });

  it("another kind of business does not: no button, and the address is not found", async () => {
    const other = store(state({}, { industry: "trades" }));
    // No menu row to it (the page's script names /app/lunch/edit on every page, as where kept text goes back to).
    expect(await (await ask("GET", "", other.store)).text()).not.toContain('href="/app/lunch"');
    expect((await ask("GET", "lunch", other.store)).status).toBe(404);
    expect((await ask("POST", "lunch/publish", other.store, { "day_2026-12-07": "Keitto" })).status).toBe(404);
    expect(other.made.started).toEqual([]);
    // A client that already has a lunch on its site keeps the screen, whatever its spec says now.
    const had = store(state({ lunch: stored }, { industry: "trades" }));
    expect((await ask("GET", "lunch", had.store)).status).toBe(200);
  });

  it("someone signed out gets the sign-in page, and a post gets nowhere", async () => {
    const cafe = store(state());
    const page = await ask("GET", "lunch", cafe.store, {}, false);
    expect(await page.text()).toContain('action="/app/code"');
    expect((await ask("POST", "lunch/publish", cafe.store, { "day_2026-12-07": "Keitto" }, false)).status).toBe(303);
    expect(cafe.made.started).toEqual([]);
  });
});

describe("the lunch form", () => {
  it("comes back with the stored lunch as the lines it was written as", () => {
    const form = lunchFormFromState(stored, "sv", "2026-12-07");
    // A lunch is edited in the language it was written in, whatever the app's language is now.
    expect(form.language).toBe("fi");
    expect(form.days["2026-12-07"]).toBe("Lohikeitto L, G 12,90 €");
    expect(form.translations).toEqual({ Lohikeitto: { sv: "Laxsoppa" } });
    // On Tuesday, Monday's lunch is no longer in the form.
    expect(Object.values(lunchFormFromState(stored, "fi", "2026-12-08").days).join("")).toBe("");
  });

  it("refuses an empty list when there is no lunch to take away, and a day with too many dishes, in words", async () => {
    const cafe = store(state());
    const empty = await ask("POST", "lunch/preview", cafe.store, { language: "fi", "day_2026-12-07": "  \n " });
    expect(empty.status).toBe(422);
    expect(await empty.text()).toContain("Kirjoita vähintään yksi ruoka.");
    const many = await ask("POST", "lunch/preview", cafe.store, { language: "fi", "day_2026-12-08": Array.from({ length: 9 }, (_, n) => `Keitto ${n + 1} L`).join("\n") });
    expect(many.status).toBe(422);
    const body = await many.text();
    expect(body).toContain('aria-describedby="day_2026-12-08_problem"');
    expect(body).toContain("Tälle päivälle on kirjoitettu yli 8 ruokaa. Poista ylimääräiset tai siirrä ne toiselle päivälle.");
    // What was typed comes back.
    expect(body).toContain("Keitto 9 L");
    expect(cafe.made.translated).toEqual([]);
  });

  it("does not read a day the form does not offer", async () => {
    const cafe = store(state());
    const page = await ask("POST", "lunch/preview", cafe.store, { language: "fi", "day_2026-12-06": "Eilinen keitto", "day_2027-01-01": "Uudenvuoden keitto", "day_2026-12-07": "Lohikeitto" });
    const body = await page.text();
    expect(body).not.toContain("Eilinen");
    expect(body).not.toContain("Uudenvuoden");
  });
});

describe("the preview", () => {
  it("shows how each line was read, and sends only new dishes to be translated", async () => {
    const cafe = store(state({ lunch: stored }));
    const page = await ask("POST", "lunch/preview", cafe.store, { language: "fi", lunch: JSON.stringify({ translations: { Lohikeitto: { sv: "Laxsoppa" } } }), "day_2026-12-07": "Lohikeitto L, G 12,90\nKasvislasagne VEG", "day_2026-12-08": "Lihapullat 11,50 €\nLohikeitto L, G" });
    expect(page.status).toBe(200);
    const body = await page.text();
    // The salmon soup was on the list before: it keeps its translation and is not sent again. Each new dish is sent once.
    expect(cafe.made.translated).toHaveLength(1);
    expect(Object.values(cafe.made.translated[0].texts).map((entry) => entry.text)).toEqual(["Kasvislasagne", "Lihapullat"]);
    expect(cafe.made.translated[0].each).toBe(true);
    expect(body).toContain("Maanantai 7.12.");
    // In the client's own language each mark is a chip that says what it means; the price stands apart.
    expect(body).toContain('Lohikeitto<span class="chips" lang="fi"><span class="chip"><b>L</b> laktoositon</span><span class="chip"><b>G</b> gluteeniton</span></span></span><span class="price">12,90 €</span>');
    expect(body).toContain("Måndag 7.12");
    expect(body).toContain("Laxsoppa");
    expect(body).toContain("Kasvislasagne på svenska");
    const carried = JSON.parse(carriedFrom(body)) as { days: Record<string, string>; translations: Record<string, Record<string, string>> };
    expect(carried.days["2026-12-08"]).toBe("Lihapullat 11,50 €\nLohikeitto L, G");
    expect(carried.translations.Lihapullat).toEqual({ sv: "Lihapullat på svenska" });
  });

  it("keeps a dish in the client's own words when its translation adds something, and says so", async () => {
    const cafe = store(state());
    const page = await ask("POST", "lunch/preview", cafe.store, { language: "fi", "day_2026-12-07": "Lohikeitto\nKeitto INVENT" });
    const body = await page.text();
    expect(body).toContain("Yhdelle ruoalle emme saaneet varmaa käännöstä kielelle ruotsi.");
    expect(body).not.toContain("Saarinen");
    const carried = JSON.parse(carriedFrom(body)) as { translations: Record<string, Record<string, string>> };
    expect(carried.translations).toEqual({ Lohikeitto: { sv: "Lohikeitto på svenska" }, "Keitto INVENT": {} });
  });

  it("asks for no translation on a site in one language", async () => {
    const cafe = store(state({}, { locales: ["fi"] }));
    const page = await ask("POST", "lunch/preview", cafe.store, { language: "fi", "day_2026-12-07": "Lohikeitto" });
    expect(page.status).toBe(200);
    expect(cafe.made.translated).toEqual([]);
  });

  it("writes what was typed as text, never as markup", async () => {
    const cafe = store(state({}, { locales: ["fi"] }));
    const rude = await ask("POST", "lunch/preview", cafe.store, { language: "fi", "day_2026-12-07": '<script>alert(1)</script>\n"Keitto" & leipä' });
    const body = await rude.text();
    expect(rude.status).toBe(422);
    expect(body).not.toContain("<script>alert");
    expect(body).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(body).toContain("&quot;Keitto&quot; &amp; leipä");
  });
});

describe("publishing the lunch", () => {
  it("sends the lunch as the checks read it, with the translations for the site's own languages only", async () => {
    const cafe = store(state());
    const lunch = JSON.stringify({ days: { "2026-12-07": "Lohikeitto L, G 12,90" }, translations: { Lohikeitto: { sv: "Laxsoppa", en: "Salmon soup" } } });
    const response = await ask("POST", "lunch/publish", cafe.store, { language: "fi", lunch });
    expect(cafe.made.started).toEqual([{ lunch: { language: "fi", days: [{ date: "2026-12-07", dishes: [{ words: { fi: "Lohikeitto", sv: "Laxsoppa" }, diets: ["L", "G"], price: 1290 }] }] } }]);
    // The store here answers "unchanged": the screen says so in words.
    expect(response.status).toBe(409);
    expect(await response.text()).toContain("Et muuttanut mitään");
  });

  it("drops a carried translation that adds a fact, whatever the hidden field says", async () => {
    const cafe = store(state());
    const lunch = JSON.stringify({ days: { "2026-12-07": "Lohikeitto" }, translations: { Lohikeitto: { sv: "Laxsoppa, ring Saarinen 040 1234567" } } });
    await ask("POST", "lunch/publish", cafe.store, { language: "fi", lunch });
    expect(cafe.made.started).toEqual([{ lunch: { language: "fi", days: [{ date: "2026-12-07", dishes: [{ words: { fi: "Lohikeitto" } }] }] } }]);
  });

  it("sends a lunch without days when the list is emptied, which takes the lunch away", async () => {
    const cafe = store(state({ lunch: stored }));
    await ask("POST", "lunch/publish", cafe.store, { language: "fi", lunch: JSON.stringify({ days: { "2026-12-07": "" }, translations: {} }) });
    expect(cafe.made.started).toEqual([{ lunch: { language: "fi", days: [] } }]);
  });

  it("refuses a lunch that is not right before the database is asked", async () => {
    const asked: string[] = [];
    const deps = { startChange: async () => (asked.push("start"), { ok: false, reason: "busy" }), now: () => Date.parse(NOW) } as unknown as ClientPublishDeps;
    const bad = { language: "fi", days: [{ date: "2026-12-06", dishes: [{ words: { fi: "Eilinen keitto" } }] }] };
    expect(await publishClientContent(TOKEN, { kind: "lunch", lunch: bad }, { origin: "https://studio.example.test", startedAt: 0 }, deps)).toEqual({ ok: false, reason: "invalid", lunchProblems: [{ code: "ended", day: "2026-12-06" }] });
    expect(asked).toEqual([]);
  });
});

describe("the Lunch screen as HTML", () => {
  const pages = (locale: (typeof APP_LOCALES)[number]) => {
    const current = state({ lunch: stored, changes: [{ kind: "change", status: "published", at: NOW, by: "omistaja@kahvila.example.test", what: ["lunch"] }] });
    const form = lunchFormFromState(stored, "fi", "2026-12-07");
    return {
      form: lunchPage({ locale, nonce: "n", state: current, today: "2026-12-07", form, done: "published" }),
      preview: lunchPage({ locale, nonce: "n", state: current, today: "2026-12-07", form: { ...form, days: { ...form.days, "2026-12-08": "<b>Keitto</b>" } }, preview: true }),
      home: homePage({ locale, nonce: "n", state: current, today: "2026-12-07", iPhone: false }),
    };
  };

  it("has a script that parses, labels every field, one main heading, and escapes what was typed", () => {
    for (const locale of APP_LOCALES) {
      for (const [name, page] of Object.entries(pages(locale))) {
        const script = /<script nonce="n">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? "";
        expect(() => new Function(script), `${locale} ${name}`).not.toThrow();
        const body = page.replace(/<script[\s\S]*?<\/script>/g, "");
        for (const field of body.matchAll(/<(input|textarea|select)\b([^>]*)>/g)) {
          if (/type="(hidden|checkbox)"/.test(field[2])) continue;
          const id = /\bid="([^"]+)"/.exec(field[2])?.[1];
          expect(id, `${locale} ${name}: ${field[0]}`).toBeTruthy();
          expect(body, `${locale} ${name}: a label for ${id}`).toContain(`<label for="${id}"`);
        }
        expect(body.match(/<h1[ >]/g) ?? [], `${locale} ${name}`).toHaveLength(1);
        expect(body, `${locale} ${name}`).not.toContain("<b>Keitto</b>");
      }
    }
  });

  it("offers Share with today's lunch after a publish, and names the change on Home", () => {
    const { form, home } = pages("fi");
    expect(form).toContain('data-text="Lounaslista – Maanantai 7.12.\nLohikeitto L, G 12,90 €"');
    expect(form).toContain('data-url="https://kahvila.example.test"');
    expect(home).toContain("Lounaslistaa muutettiin");
  });
});

/** A textarea's text as the page holds it. */
const fieldText = (page: string, date: string) => {
  const found = new RegExp(`<textarea id="day_${date}"[^>]*>([^<]*)</textarea>`).exec(page)?.[1] ?? "";
  return found.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
};

describe("copying the day before's dishes", () => {
  it("offers each day after the first a button that names the day it copies, and says to a screen reader where to", async () => {
    const body = await (await ask("GET", "lunch", store(state({ lunch: stored })).store)).text();
    // Monday: seven days, so six buttons; today's field has none.
    expect(body.match(/formaction="\/app\/lunch\/copy"/g)).toHaveLength(6);
    expect(body).toContain('<button type="submit" class="quiet" formaction="/app/lunch/copy" name="copy" value="2026-12-08" data-copy-from="day_2026-12-07" data-copy-to="day_2026-12-08">Kopioi maanantain ruoat<span class="sr"> tiistaille</span></button>');
    expect(body).toContain("Kopioi lauantain ruoat<span class=\"sr\"> sunnuntaille</span>");
    expect(body).not.toContain('value="2026-12-07" data-copy-from');
    for (const [locale, words] of [["sv", "Kopiera måndagens rätter<span class=\"sr\"> till tisdag</span>"], ["en", "Copy Monday's dishes<span class=\"sr\"> to Tuesday</span>"]] as const) {
      expect(lunchPage({ locale, nonce: "n", state: state({ lunch: stored }), today: "2026-12-07", form: lunchFormFromState(stored, "fi", "2026-12-07") }), locale).toContain(words.replace("'", "&#39;"));
    }
  });

  it("copies without the page's script: every day comes back as typed, the day gets the dishes it did not have, and its field the focus", async () => {
    const cafe = store(state());
    const typed = { language: "fi", lunch: JSON.stringify({ translations: { Lohikeitto: { sv: "Laxsoppa" } } }), "day_2026-12-07": "Lohikeitto L, G 12,90\nKasvislasagne VEG", "day_2026-12-08": "Kasvislasagne VEG\nLihakeitto", "day_2026-12-09": "Kalakeitto <b>" };
    const page = await ask("POST", "lunch/copy", cafe.store, { ...typed, copy: "2026-12-08" });
    expect(page.status).toBe(200);
    const body = await page.text();
    expect(fieldText(body, "2026-12-07")).toBe("Lohikeitto L, G 12,90\nKasvislasagne VEG");
    expect(fieldText(body, "2026-12-08")).toBe("Kasvislasagne VEG\nLihakeitto\nLohikeitto L, G 12,90");
    expect(fieldText(body, "2026-12-09")).toBe("Kalakeitto <b>");
    expect(body).toMatch(/<textarea id="day_2026-12-08"[^>]* autofocus/);
    expect(body.match(/ autofocus/g)).toHaveLength(1);
    // The translations carried so far come back too, and nothing was translated or published.
    expect(body).toContain("Laxsoppa");
    expect(cafe.made.translated).toEqual([]);
    expect(cafe.made.started).toEqual([]);
  });

  it("changes nothing for the first day, or a day the form does not offer", async () => {
    const cafe = store(state());
    const typed = { language: "fi", "day_2026-12-07": "Lohikeitto", "day_2026-12-08": "" };
    for (const copy of ["2026-12-07", "2026-12-06", "2027-01-01", "constructor"]) {
      const body = await (await ask("POST", "lunch/copy", cafe.store, { ...typed, copy })).text();
      expect(fieldText(body, "2026-12-07"), copy).toBe("Lohikeitto");
      expect(fieldText(body, "2026-12-08"), copy).toBe("");
      expect(body, copy).not.toContain(" autofocus");
    }
  });

  it("has a script of its own that parses, and the copy works without it", () => {
    const page = lunchPage({ locale: "fi", nonce: "n", state: state({ lunch: stored }), today: "2026-12-07", form: lunchFormFromState(stored, "fi", "2026-12-07") });
    const scripts = [...page.matchAll(/<script nonce="n">([\s\S]*?)<\/script>/g)].map((match) => match[1]);
    expect(scripts).toHaveLength(2);
    for (const script of scripts) expect(() => new Function(script)).not.toThrow();
    expect(scripts[0]).toContain("data-copy-from");
  });
});

describe("the preview as its own step", () => {
  it("names the step, puts the way back to the form at the top, and ends with its one action", async () => {
    const body = await (await ask("POST", "lunch/preview", store(state()).store, { language: "fi", "day_2026-12-07": "Lohikeitto L, G 12,90" })).text();
    const main = /<main id="main">([\s\S]*)<\/main>/.exec(body)![1];
    expect(main.match(/<h1>[^<]*<\/h1>/g)).toEqual(["<h1>Tarkista ennen julkaisua</h1>"]);
    // The way back is the form with everything typed, not the link to Home.
    expect(main).not.toContain('href="/app"');
    expect(main.indexOf('action="/app/lunch/edit"')).toBeLessThan(main.indexOf("<h1>"));
    expect(main).toMatch(/<button class="back">[\s\S]*Muuta listaa<\/button>/);
    const buttons = [...main.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((match) => match[1]);
    expect(buttons.at(-1)).toBe("Näyttää hyvältä, julkaise");
    // The one action is the bottom bar's, with the note said while the publish runs, and the form's last thing.
    expect(main).toMatch(/<div class="bar"><p class="note" data-working role="status" hidden>[^<]+<\/p><button class="go">Näyttää hyvältä, julkaise<\/button><\/div>\s*<\/form>\s*$/);
    expect(main.match(/<div class="bar">/g)).toHaveLength(1);
  });

  it("says what publishing an empty list does", async () => {
    const body = await (await ask("POST", "lunch/preview", store(state({ lunch: stored })).store, { language: "fi", "day_2026-12-07": "" })).text();
    expect(body).toContain("Lista on tyhjä. Kun julkaiset, lounaslista poistuu sivustolta.");
    expect(body).toContain('<button class="go">Poista lounaslista sivustolta</button></div>');
    expect(body).not.toContain("Näyttää hyvältä, julkaise");
  });
});

describe("the diet marks in the preview", () => {
  it("shows each mark as a chip that says what it means, in the app's language, on the client's own list only", async () => {
    const page = (locale: "fi" | "sv" | "en") => lunchPage({ locale, nonce: "n", state: state(), today: "2026-12-07", form: { language: "fi", days: { "2026-12-07": "Lohikeitto L, G 12,90\nKasvislasagne VEG\nLeipä" }, translations: { Lohikeitto: { sv: "Laxsoppa" } } }, preview: true });
    expect(page("fi")).toContain('<span class="chips" lang="fi"><span class="chip"><b>L</b> laktoositon</span><span class="chip"><b>G</b> gluteeniton</span></span>');
    expect(page("fi")).toContain('<span class="chip"><b>VEG</b> kasvisruoka</span>');
    expect(page("sv")).toContain('<span class="chips" lang="sv"><span class="chip"><b>L</b> laktosfri</span><span class="chip"><b>G</b> glutenfri</span></span>');
    expect(page("en")).toContain('<span class="chip"><b>VEG</b> vegetarian</span>');
    // Three chips in all: the Swedish card shows the marks as the site writes them, and a dish without marks has none.
    expect(page("fi").match(/class="chip"/g)).toHaveLength(3);
    expect(page("fi")).toContain('Laxsoppa<span class="when">L, G</span>');
    // No fact is run together with a middle dot.
    expect(/<main[\s\S]*<\/main>/.exec(page("fi"))![0]).not.toContain(" · ");
  });

  it("names marks written in small letters, which would be part of the name, and fixes them with one tap", async () => {
    const cafe = store(state({}, { locales: ["fi"] }));
    const typed = { language: "fi", "day_2026-12-07": "Broileripasta l, g 11,50\nLohikeitto L, G", "day_2026-12-08": "Pihvi 200 g" };
    const body = await (await ask("POST", "lunch/preview", cafe.store, typed)).text();
    expect(body).toContain('<span class="problem" lang="fi">”l, g” jää osaksi ruoan nimeä, koska merkinnät luetaan vain isoilla kirjaimilla.</span>');
    // A weight is not a mark.
    expect(body.match(/class="problem"/g)).toHaveLength(1);
    const fix = /<form method="post" action="\/app\/lunch\/preview">([\s\S]*?)<\/form>/.exec(body)![1];
    expect(fix).toContain('<input type="hidden" name="fix" value="marks">');
    expect(fix).toContain(">Korjaa merkinnät isoiksi kirjaimiksi</button>");
    // The tap: the same list again, the marks read, the other lines as typed.
    const fixed = await (await ask("POST", "lunch/preview", cafe.store, { language: "fi", lunch: carriedFrom(fix), fix: "marks" })).text();
    expect(JSON.parse(carriedFrom(fixed)).days).toMatchObject({ "2026-12-07": "Broileripasta L, G 11,50 €\nLohikeitto L, G", "2026-12-08": "Pihvi 200 g" });
    expect(fixed).toContain('Broileripasta<span class="chips" lang="fi"><span class="chip"><b>L</b> laktoositon</span><span class="chip"><b>G</b> gluteeniton</span></span></span><span class="price">11,50 €</span>');
    expect(fixed).not.toContain('class="problem"');
    expect(fixed).not.toContain('name="fix"');
  });
});

describe("a mistake in the lunch form", () => {
  it("names the line a dish is on, counting only lines that are dishes, and keeps everything typed", async () => {
    const cafe = store(state());
    const long = "Lohikeitto, jossa on lohta, perunaa, porkkanaa, purjoa, tilliä ja kermaa, sekä ruisleipää";
    const body = await (await ask("POST", "lunch/preview", cafe.store, { language: "fi", "day_2026-12-07": `Kasvislasagne VEG\n\n${long}`, "day_2026-12-08": "Lihakeitto" })).text();
    expect(body).toContain('<p class="problem" id="day_2026-12-07_problem" role="alert">Rivi 3: Ruoan nimessä on yli 80 merkkiä. Lyhennä sitä.</p>');
    expect(fieldText(body, "2026-12-07")).toBe(`Kasvislasagne VEG\n\n${long}`);
    expect(fieldText(body, "2026-12-08")).toBe("Lihakeitto");
    expect(cafe.made.translated).toEqual([]);
  });

  it("names a character the site cannot show, in each language, and keeps it typed as text", async () => {
    for (const [locale, said] of [["fi", "Rivi 1: Ruoan nimessä on merkki &lt; tai &gt;. Poista se."], ["sv", "Rad 1: Rättens namn har tecknet &lt; eller &gt;. Ta bort det."], ["en", "Line 1: The dish&#39;s name has the character &lt; or &gt;. Remove it."]] as const) {
      const form = { language: "fi" as const, days: { "2026-12-07": "Keitto <b>", "2026-12-08": "" }, translations: {} };
      const page = lunchPage({ locale, nonce: "n", state: state(), today: "2026-12-07", form, problems: [{ code: "characters", day: "2026-12-07", dish: 0 }] });
      expect(page, locale).toContain(said);
      expect(fieldText(page, "2026-12-07"), locale).toBe("Keitto <b>");
    }
  });
});
