/**
 * Part 3 attacked by its own builder, kept as tests: what a signed-in client
 * user, a tampered form or a half-set-up server could do to the lunch menu
 * and the Google connection. (The red team's own files, redteam.test.ts and
 * tests/db/client-app-redteam.test.ts, are untouched and still pass.) Every
 * name is an invented TEST one.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { ClientContent, ClientHours } from "@/lib/client-app/hours";
import { handleClientApp, SESSION_COOKIE, type ClientAppDeps } from "./app";
import { ClientAppNotReady, type ClientAppState, type ClientAppStore } from "./contract";
import { clientGoogle, type ClientGoogle, type GoogleDb, type StoredConnection } from "./google";
import { TEST_CODE, fakeGoogle } from "./google.fixtures";
import { googlePage } from "./google-pages";
import type { ClientPublishDeps } from "./publish";

const TOKEN = "a".repeat(64);
const STAFF = "b".repeat(64);
const NOW = "2026-12-07T08:00:00Z";
const day = { open: "07:00", close: "15:00" };
const hours: ClientHours = { week: { mon: null, tue: day, wed: day, thu: day, fri: day, sat: day, sun: null }, exceptions: [] };
const state = (more: Partial<ClientAppState> = {}, role: "owner" | "staff" = "owner"): ClientAppState => ({
  user: { email: `${role}@kahvila.example.test`, role },
  client: "Kahvila Rantala (TEST)",
  studio: "Studio (TEST)",
  studioEmail: null,
  site: { url: "https://kahvila.example.test", locale: "fi", locales: ["fi", "sv"], specHours: null, industry: "cafe_restaurant" },
  publishingEnabled: true,
  publishing: false,
  hours,
  offers: [],
  products: {},
  lunch: null,
  shopRead: null,
  canUndo: false,
  changes: [],
  staff: null,
  ...more,
});

function app(current: (role: "owner" | "staff") => ClientAppState, google?: ClientGoogle | null) {
  const started: ClientContent[] = [];
  const publishing = { startChange: async (_token: string, content: ClientContent) => (started.push(content), { ok: false as const, reason: "busy" as const }), now: () => Date.parse(NOW) } as unknown as ClientPublishDeps;
  const store = {
    state: async (token: string) => (token === TOKEN ? current("owner") : token === STAFF ? current("staff") : null),
    publishing: () => publishing,
    translate: async () => ({ ok: true, languages: {} }),
  } as unknown as ClientAppStore;
  const ask = async (method: "GET" | "POST", path: string, form: Record<string, string> = {}, as = TOKEN): Promise<Response> => {
    const host = "studio.example.test";
    const headers: Record<string, string> = { host, "accept-language": "fi", cookie: `${SESSION_COOKIE}=${as}` };
    if (method === "POST") Object.assign(headers, { origin: `https://${host}`, "content-type": "application/x-www-form-urlencoded" });
    const deps: ClientAppDeps = { enabled: true, store, now: () => new Date(NOW), nonce: "n", later: () => undefined, origin: `https://${host}`, google };
    return handleClientApp(new Request(`https://${host}/app${path ? `/${path}` : ""}`, { method, headers, body: method === "POST" ? new URLSearchParams(form).toString() : undefined }), path.split("?")[0].split("/").filter(Boolean), deps);
  };
  return { ask, started };
}

describe("the lunch form in hostile hands", () => {
  it("leaves out a carried translation that could not be a dish's name, instead of publishing it or getting stuck on it", async () => {
    const cafe = app(() => state());
    const translations = { Lohikeitto: { sv: "<img src=x onerror=alert(1)>" }, Lihapullat: { sv: "x".repeat(200) }, Puuro: { sv: "  Gröt  " }, Keitto: { sv: "Sop‮pa" } };
    await cafe.ask("POST", "lunch/publish", { language: "fi", lunch: JSON.stringify({ days: { "2026-12-07": "Lohikeitto\nLihapullat\nPuuro\nKeitto" }, translations }) });
    expect(cafe.started).toEqual([{ lunch: { language: "fi", days: [{ date: "2026-12-07", dishes: [{ words: { fi: "Lohikeitto" } }, { words: { fi: "Lihapullat" } }, { words: { fi: "Puuro", sv: "Gröt" } }, { words: { fi: "Keitto" } }] }] } }]);
  });

  it("reads names every object has, and junk in the hidden field, as nothing", async () => {
    const cafe = app(() => state());
    const preview = await cafe.ask("POST", "lunch/preview", { language: "constructor", lunch: JSON.stringify({ translations: { constructor: { sv: "X" }, __proto__: { sv: "Y" } }, days: "no" }), "day_2026-12-07": "constructor\n__proto__\ntoString L" });
    expect(preview.status).toBe(200);
    for (const lunch of ["{", "[]", "null", "7", JSON.stringify({ days: { "2026-12-07": 5, "2026-12-08": ["Keitto"] }, translations: [1, 2] }), "x".repeat(200_000)]) {
      const response = await cafe.ask("POST", "lunch/publish", { language: "fi", lunch });
      expect(response.status, lunch.slice(0, 20)).toBeLessThan(500);
    }
    // None of those had a dish in it: at most an empty lunch was asked for, never anything else.
    for (const sent of cafe.started) expect(sent).toEqual({ lunch: { language: "fi", days: [] } });
  });

  it("takes a lunch only for a day the form offers today, however the field is named", async () => {
    const cafe = app(() => state());
    await cafe.ask("POST", "lunch/publish", { language: "fi", "day_2026-12-06": "Eilinen", "day_2027-06-01": "Kesä", "day_../../etc": "x", lunch: JSON.stringify({ days: { "2026-12-05": "Toissapäiväinen", "2030-01-01": "Tuleva", "2026-12-08": "Tiistain keitto" } }) });
    expect(cafe.started).toEqual([{ lunch: { language: "fi", days: [{ date: "2026-12-08", dishes: [{ words: { fi: "Tiistain keitto" } }] }] } }]);
  });

  it("does not let staff of a business that is no café reach the lunch by its address", async () => {
    const shop = app((role) => state({ site: { url: "https://kauppa.example.test", locale: "fi", locales: ["fi"], specHours: null, industry: "retail" } }, role));
    for (const path of ["lunch/preview", "lunch/publish", "lunch/edit"]) expect((await shop.ask("POST", path, { "day_2026-12-07": "Keitto" }, STAFF)).status).toBe(404);
    expect(shop.started).toEqual([]);
  });
});

describe("Google on a server that is only half set up", () => {
  const rowless: GoogleDb = {
    connection: async () => {
      throw new ClientAppNotReady();
    },
    connect: async () => false,
    choose: async () => false,
    disconnect: async () => false,
    use: async () => "refused",
    note: async () => undefined,
  };

  it("with the switch on but the database without its Google table, the app works as without Google", async () => {
    const net = fakeGoogle();
    const google = clientGoogle({ config: { clientId: "id", clientSecret: "secret", key: randomBytes(32) }, fetch: net.fetch, now: () => new Date(NOW), db: rowless });
    const cafe = app((role) => state({}, role), google);
    const home = await cafe.ask("GET", "");
    expect(home.status).toBe(200);
    expect(await home.text()).not.toContain("/app/google");
    expect((await cafe.ask("GET", "google")).status).toBe(404);
    expect((await cafe.ask("GET", "reviews")).status).toBe(404);
    expect((await cafe.ask("GET", "offers")).status).toBe(200);
    // The publish is asked for as always (this store answers "busy"), and Google is asked nothing.
    expect((await cafe.ask("POST", "hours/closed-today")).status).toBe(409);
    expect(cafe.started).toHaveLength(1);
    expect((await cafe.ask("GET", `google/callback?code=${TEST_CODE}&state=1.2.3`)).headers.get("location")).toBe("/app/google?problem=state");
    expect(net.requests).toEqual([]);
  });
});

describe("Google in the hands of someone signed in", () => {
  function connected(more: Partial<StoredConnection> = {}) {
    const net = fakeGoogle();
    const config = { clientId: "id", clientSecret: "secret", key: randomBytes(32) };
    let uses = 0;
    const db: GoogleDb = {
      connection: async (token) => ({ clientId: "client-rantala", role: token === TOKEN ? "owner" : "staff", connected: true, refreshToken: null, account: "accounts/111", location: "locations/222", locationTitle: 'Kahvila <script>alert(1)</script> "Rantala"', broken: false, hoursSentAt: null, hoursError: null, posts: {}, ...more }),
      connect: async () => false,
      choose: async () => false,
      disconnect: async () => false,
      use: async () => (uses++, "ok"),
      note: async () => undefined,
    };
    return { net, google: clientGoogle({ config, fetch: net.fetch, now: () => new Date(NOW), db }), uses: () => uses };
  }

  it("sends nothing to Google while the studio has turned the client's publishing off", async () => {
    const made = connected();
    const cafe = app((role) => state({ publishingEnabled: false }, role), made.google);
    expect((await cafe.ask("POST", "google/send-hours", {}, STAFF)).headers.get("location")).toBe("/app");
    expect(made.uses()).toBe(0);
    expect(made.net.requests).toEqual([]);
  });

  it("writes a location's name from Google as text on every screen", async () => {
    const made = connected();
    const cafe = app((role) => state({}, role), made.google);
    for (const path of ["", "google"]) {
      const page = await (await cafe.ask("GET", path)).text();
      expect(page, path).toContain("Kahvila &lt;script&gt;alert(1)&lt;/script&gt; &quot;Rantala&quot;");
      expect(page, path).not.toContain("<script>alert(1)</script>");
    }
    const choosing = googlePage({ locale: "fi", nonce: "n", state: state(), status: { connected: true, broken: false, location: null, hours: { sentAt: null, error: null }, posted: [] }, locations: { ok: true, locations: [{ account: "accounts/111", location: "locations/222", title: '"><script>alert(2)</script>', address: "<b>Katu</b> 1" }] } });
    expect(choosing).not.toContain("<script>alert(2)</script>");
    expect(choosing).not.toContain("<b>Katu</b>");
  });

  it("uses a connection whose stored names are not Google's for nothing", async () => {
    for (const bad of [{ account: "accounts/111/../../v1/accounts" }, { location: "locations/222?updateMask=title" }, { location: "https://evil.example.test/x" }]) {
      const made = connected(bad);
      const cafe = app((role) => state({}, role), made.google);
      expect((await cafe.ask("POST", "google/send-hours")).headers.get("location")).toBe("/app");
      expect((await cafe.ask("GET", "reviews")).status).toBe(404);
      expect(made.net.requests).toEqual([]);
    }
  });

  it("answers a made-up outcome in a link with no sentence, and never an error", async () => {
    const made = connected();
    const cafe = app((role) => state({}, role), made.google);
    for (const path of ["?google=constructor", "?google=__proto__", "google?problem=toString&done=valueOf", "offers?google=hasOwnProperty&done=published"]) expect((await cafe.ask("GET", path)).status, path).toBe(200);
  });
});
