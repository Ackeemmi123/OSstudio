/**
 * The client app's mistakes, as design plan v2 orders them: each says what
 * happened and what to do, never "invalid" and never "reload the page"
 * (which would lose what was typed), and the screens keep what was typed.
 * Here: the words of offers, photos, the lunch and the e-mail fields, and
 * the e-mail fields of sign-in and People at the request handler. The
 * offers and lunch screens' own cases are in offers-step.test.ts and
 * lunch.test.ts. Every name is an invented TEST one.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { handleClientApp, SESSION_COOKIE, type ClientAppDeps } from "./app";
import type { ClientAppState, ClientAppStore } from "./contract";
import { LUNCH_WORDS } from "./words-lunch";
import { OFFER_WORDS } from "./words-offers";
import { APP_LOCALES, WORDS } from "./words";

const TOKEN = "a".repeat(64);
const state: ClientAppState = {
  user: { email: "omistaja@kahvila.example.test", role: "owner" },
  client: "Kahvila Rantala (TEST)",
  studio: "Studio (TEST)",
  studioEmail: null,
  site: { url: "https://kahvila.example.test", locale: "fi", locales: ["fi"], specHours: null },
  publishingEnabled: true,
  publishing: false,
  hours: null,
  canUndo: false,
  changes: [],
  staff: null,
};

function store(refused: "taken" | "limit" | null) {
  const asked: string[] = [];
  const value = {
    state: async (token: string) => (token === TOKEN ? state : null),
    inviteStaff: async (_token: string, email: string) => (asked.push(email), refused ? { ok: false, refused } : { ok: true, mail: false }),
    requestCode: async (email: string) => (asked.push(email), { limited: false }),
  } as unknown as ClientAppStore;
  return { store: value, asked };
}

async function post(path: string, using: ClientAppStore, form: Record<string, string>, locale = "fi", signedIn = true): Promise<Response> {
  const host = "studio.example.test";
  const headers: Record<string, string> = { host, "accept-language": locale, origin: `https://${host}`, "content-type": "application/x-www-form-urlencoded" };
  if (signedIn) headers.cookie = `${SESSION_COOKIE}=${TOKEN}`;
  const deps: ClientAppDeps = { enabled: true, store: using, now: () => new Date("2026-12-07T08:00:00Z"), nonce: "n", later: () => undefined, origin: "https://studio.example.test" };
  return handleClientApp(new Request(`https://${host}/app/${path}`, { method: "POST", headers, body: new URLSearchParams(form).toString() }), path.split("/"), deps);
}

const fieldValue = (page: string, id: string) => new RegExp(`<input id="${id}"[^>]*value="([^"]*)"`).exec(page)?.[1];

describe("the words of a mistake", () => {
  const all = APP_LOCALES.flatMap((locale) => [
    ...Object.entries(OFFER_WORDS[locale].problems).map(([code, text]) => [`${locale} offer ${code}`, text]),
    ...Object.entries(OFFER_WORDS[locale].photoProblems).map(([code, text]) => [`${locale} photo ${code}`, text]),
    ...Object.entries(LUNCH_WORDS[locale].problems).map(([code, text]) => [`${locale} lunch ${code}`, text]),
    [`${locale} needConsent`, OFFER_WORDS[locale].needConsent],
    [`${locale} emailMissing`, WORDS[locale].emailMissing],
    [`${locale} notAnEmail`, WORDS[locale].notAnEmail],
    [`${locale} emailTaken`, WORDS[locale].emailTaken],
  ]);

  it("never call what was typed invalid, and never ask for a reload, which would lose it", () => {
    for (const [name, text] of all) expect(text, name).not.toMatch(/invalid|virheellinen|ogiltig|felaktig|lataa sivu|ladda om|reload/i);
  });

  it("say what happened and what to do: two sentences at least", () => {
    for (const [name, text] of all) expect(text.split(/(?<=[.!?:])\s+/).filter(Boolean).length, name).toBeGreaterThanOrEqual(2);
  });
});

describe("an e-mail address that is not one", () => {
  it("on sign-in: the address stays in the field, and an empty one is asked for", async () => {
    const using = store(null).store;
    const wrong = await (await post("code", using, { email: "anna.kahvila.fi" }, "fi", false)).text();
    expect(fieldValue(wrong, "email")).toBe("anna.kahvila.fi");
    expect(wrong).toContain("Tämä ei näytä sähköpostiosoitteelta. Tarkista se: osoite on muotoa nimi@yritys.fi.");
    const empty = await (await post("code", using, { email: "" }, "sv", false)).text();
    expect(empty).toContain("E-postadressen saknas. Skriv den, till exempel namn@foretag.fi.");
  });

  it("on People: every refusal keeps the address typed, in the field, with what to do", async () => {
    const cases = [
      [null, "anna.kahvila.fi", "Tämä ei näytä sähköpostiosoitteelta."],
      ["taken", "omistaja@kahvila.example.test", "Tällä osoitteella on jo pääsy sovellukseen. Kirjoita toisen henkilön osoite."],
      ["limit", "anna@kahvila.example.test", "Kutsuja on lähetetty tänään jo viisi. Yritä huomenna uudelleen."],
    ] as const;
    for (const [refused, email, said] of cases) {
      const using = store(refused);
      const response = await post("people/invite", using.store, { email });
      expect(response.status, email).toBe(400);
      const page = await response.text();
      expect(fieldValue(page, "staff"), email).toBe(email);
      expect(page, email).toContain(said);
      expect(page, email).toMatch(/<input id="staff"[^>]*aria-invalid="true" aria-describedby="staff-problem"/);
    }
    const empty = await (await post("people/invite", store(null).store, { email: " " }, "en")).text();
    expect(empty).toContain("The e-mail address is missing. Enter it, for example name@company.fi.");
    expect(fieldValue(empty, "staff")).toBe("");
  });

  it("writes the kept address as text, never as markup", async () => {
    const page = await (await post("people/invite", store(null).store, { email: '"><b>x' })).text();
    expect(page).not.toContain("<b>x");
    expect(fieldValue(page, "staff")).toBe("&quot;&gt;&lt;b&gt;x");
  });
});
