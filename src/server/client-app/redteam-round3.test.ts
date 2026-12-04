/**
 * Round 3 attacked: what a person, a tampered link or a slow server could do to the publish
 * journey, the state lines and the editors. Every name is an invented TEST one.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { handleClientApp, SESSION_COOKIE, type ClientAppDeps } from "./app";
import type { ClientAppState, ClientAppStore } from "./contract";
import type { ClientPublishDeps } from "./publish";

const TOKEN = "a".repeat(64);
const NOW = "2026-12-07T08:00:00Z";
const base = (more: Partial<ClientAppState> = {}): ClientAppState => ({
  user: { email: "omistaja@kahvila.example.test", role: "owner" },
  client: "Kahvila Rantala (TEST)",
  studio: "Studio (TEST)",
  studioEmail: null,
  site: { url: "https://kahvila.example.test", locale: "fi", locales: ["fi", "sv"], specHours: null, industry: "cafe_restaurant", shop: { domain: "kahvila-test.myshopify.com" }, products: [{ id: "p1", title: { fi: "Kahvipaketti (TEST)" } }] },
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

function app(current: ClientAppState) {
  const publishing = { startChange: async () => ({ ok: false as const, reason: "busy" as const }), now: () => Date.parse(NOW) } as unknown as ClientPublishDeps;
  const store = { state: async (token: string) => (token === TOKEN ? current : null), publishing: () => publishing, readShop: async () => undefined, translate: async () => ({ ok: true, languages: {} }) } as unknown as ClientAppStore;
  return async (method: "GET" | "POST", path: string, form: Record<string, string> = {}): Promise<Response> => {
    const host = "studio.example.test";
    const headers: Record<string, string> = { host, "accept-language": "fi", cookie: `${SESSION_COOKIE}=${TOKEN}` };
    if (method === "POST") Object.assign(headers, { origin: `https://${host}`, "content-type": "application/x-www-form-urlencoded" });
    const deps: ClientAppDeps = { enabled: true, store, now: () => new Date(NOW), nonce: "n", later: () => undefined, origin: `https://${host}` };
    return handleClientApp(new Request(`https://${host}/app/${path}`, { method, headers, body: method === "POST" ? new URLSearchParams(form).toString() : undefined }), path.split("?")[0].split("/").filter(Boolean), deps);
  };
}

describe("hostile values in a link or a form", () => {
  const evil = `"><img src=x onerror=alert(1)></script><script>alert(2)</script>{{7*7}}javascript:alert(3)`;
  const q = encodeURIComponent(evil);
  const loud = (page: string) => !/<img src=x|<script>alert|onerror=alert\(1\)>|"><img/.test(page);
  it("never reach the page unescaped from a query parameter", async () => {
    const ask = app(base({ publishing: true, changes: [{ at: "2026-12-07T07:00:00Z", status: "published", kind: "change", what: ["hours"] } as never] }));
    for (const path of ["", "hours", "offers", "products", "lunch", "publish", "publish/status", "google", "people"]) {
      const res = await ask("GET", `${path}?refused=${q}&done=${q}&share=${q}&google=${q}&problem=${q}&from=${q}&id=${q}&after=${q}&t=${q}&view=${q}`);
      expect(loud(await res.text()), path).toBe(true);
    }
  });
  it("never reach the retry form or the poll address from the followed publish", async () => {
    const ask = app(base({ publishing: false, changes: [{ at: "2026-12-07T07:00:00Z", status: "failed", kind: "change", what: ["hours"] } as never] }));
    expect(loud(await (await ask("GET", `publish?from=hours&id=${q}&after=0&share=1&t=1`)).text())).toBe(true);
    const status = await (await ask("GET", `publish/status?from=hours&id=${q}&after=0`)).text();
    expect(loud(JSON.parse(status).html)).toBe(true);
  });
  it("typed into the offer, lunch and product forms come back escaped", async () => {
    const ask = app(base());
    const offer = await (await ask("POST", "offers/publish", { id: "44444444-4444-4444-8444-444444444444", language: "fi", title: evil, text: evil, from: "2026-12-20", to: "2026-12-27", description: evil })).text();
    expect(loud(offer)).toBe(true);
    expect(offer).toContain("&lt;img src=x");
    const product = await (await ask("POST", "products/publish", { id: "p1", language: "fi", text: evil, description: evil, photo: evil })).text();
    expect(loud(product)).toBe(true);
    const lunch = await (await ask("POST", "lunch/preview", { language: "fi", day_2026_12_07: evil, "day_2026-12-07": `${evil} ${evil} 9,50`, lunch: JSON.stringify({ translations: { [evil]: { sv: evil } } }) })).text();
    expect(loud(lunch)).toBe(true);
  });
});

describe("a link that names a publish the person did not start", () => {
  const failed = (at: string) => base({ changes: [{ at, status: "failed", kind: "change", what: ["hours"] } as never], canUndo: true });
  const now = Date.parse(NOW);
  const ONE_TAP = ["undo", "hours/closed-today", "hours/open-today", "products/sold-out", "products/back", "offers/remove"];
  it("does not offer a one-tap Try again (Undo, close today, remove) without the time the person pressed Publish", async () => {
    const ask = app(failed("2026-12-07T07:59:00Z"));
    for (const from of ONE_TAP) {
      const page = await (await ask("GET", `publish?from=${from}&id=p1&after=0`)).text();
      expect(page, from).toContain("Ei julkaistu");
      expect(page, from).not.toContain(`action="/app/${from}"`);
    }
  });
  it("does not offer it for a failure that is old, and does for the one just seen", async () => {
    const old = app(failed("2026-12-06T07:00:00Z"));
    const stale = await (await old("GET", `publish?from=undo&after=0&t=${now - 60_000}`)).text();
    expect(stale).not.toContain('action="/app/undo"');
    const fresh = app(failed("2026-12-07T07:59:30Z"));
    expect(await (await fresh("GET", `publish?from=undo&after=0&t=${now - 60_000}`)).text()).toContain('action="/app/undo"');
  });
});

describe("lunch words that echo a typed line", () => {
  it("say it escaped, on the line message and the marks hint, in every language", async () => {
    for (const lang of ["fi", "sv", "en"]) {
      const ask = app(base());
      const lines = ["Keitto <img src=x onerror=alert(1)> vl 9,50", `${"x".repeat(300)}<img src=x onerror=alert(1)>`, "<img src=x onerror=alert(1)> (g, m) -5", "Kala <svg onload=alert(1)> (vl, g) 12"].join("\n");
      const res = await ask("POST", "lunch/preview", { language: lang, "day_2026-12-07": lines });
      const page = await res.text();
      expect(page, lang).not.toMatch(/<img src=x|<svg onload/);
      expect(page, lang).toContain("&lt;");
    }
  });
});

describe("the hours editor", () => {
  const evil = `"><img src=x onerror=alert(1)>`;
  const row = (i: number, more: Record<string, string> = {}) => ({ [`ex_from_${i}`]: "2026-12-24", [`ex_to_${i}`]: "2026-12-26", [`ex_kind_${i}`]: "open", [`ex_open_${i}`]: "10:00", [`ex_close_${i}`]: "14:00", [`ex_note_${i}`]: `Joulu ${i}`, ...more });
  it("shows hostile exception fields escaped, with the person's words kept", async () => {
    const ask = app(base());
    const page = await (await ask("POST", "hours", { mon_open: evil, mon_close: evil, ...row(0, { ex_note_0: evil, ex_from_0: evil, ex_open_0: evil, ex_was_0: evil }) })).text();
    expect(page).not.toMatch(/"><img src=x|<img src=x/);
    expect(page).toContain("&lt;img src=x");
  });
  it("past the limit of rows it refuses in words and keeps the rows typed", async () => {
    const ask = app(base());
    const form: Record<string, string> = {};
    for (let i = 0; i < 30; i++) Object.assign(form, row(i, { [`ex_from_${i}`]: `2027-01-${String(i + 1).padStart(2, "0")}`, [`ex_to_${i}`]: "", [`ex_note_${i}`]: `Muistiin ${i}` }));
    const res = await ask("POST", "hours", form);
    expect([409, 422]).toContain(res.status);
    const page = await res.text();
    expect(page).toContain("Muistiin 0");
    expect(page).toContain("Muistiin 22");
  });
});

describe("who may read or start a publish", () => {
  const call = (path: string, init: { method?: string; headers?: Record<string, string>; token?: string | null; enabled?: boolean } = {}) => {
    const host = "studio.example.test";
    const publishing = { startChange: async () => ({ ok: false as const, reason: "busy" as const }) } as unknown as ClientPublishDeps;
    const store = { state: async (token: string) => (token === TOKEN ? base({ publishing: true }) : null), publishing: () => publishing } as unknown as ClientAppStore;
    const headers: Record<string, string> = { host, ...(init.token === null ? {} : { cookie: `${SESSION_COOKIE}=${init.token ?? TOKEN}` }), ...init.headers };
    const deps: ClientAppDeps = { enabled: init.enabled ?? true, store: init.enabled === false ? null : store, now: () => new Date(NOW), nonce: "n", later: () => undefined, origin: `https://${host}` };
    return handleClientApp(new Request(`https://${host}/app/${path}`, { method: init.method ?? "GET", headers, body: init.method === "POST" ? new URLSearchParams({ id: "p1" }).toString() : undefined }), path.split("/"), deps);
  };
  it("the status answer is never JSON without a good session, and not at all when the app is off", async () => {
    for (const path of ["publish/status", "publish/status?view=home"]) {
      const none = await call(path, { token: null });
      expect(none.headers.get("content-type")).not.toContain("json");
      const wrong = await call(path, { token: "b".repeat(64) });
      expect(wrong.headers.get("content-type")).not.toContain("json");
      expect((await call(path, { enabled: false })).status).toBe(404);
    }
  });
  it("every publish route refuses a cross-site post before anything is read", async () => {
    for (const path of ["hours", "hours/closed-today", "hours/open-today", "undo", "offers/publish", "offers/remove", "products/sold-out", "products/back", "products/publish", "lunch/publish"]) {
      const attacks: Record<string, string>[] = [{ origin: "https://evil.example.test" }, { origin: "null" }, { origin: "null", "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "cross-site" }];
      for (const headers of attacks) {
        expect((await call(path, { method: "POST", headers })).status, `${path} ${JSON.stringify(headers)}`).toBe(403);
      }
    }
  });
});

describe("a product note refused by the database", () => {
  it("comes back on the same screen with the text still in the box, not as a bare redirect", async () => {
    const ask = app(base());
    const res = await ask("POST", "products/publish", { id: "p1", language: "fi", text: "Uusi paahto (TEST), vain tällä viikolla." });
    expect(res.status).toBe(409);
    expect(await res.text()).toContain("Uusi paahto (TEST), vain tällä viikolla.");
  });
});
