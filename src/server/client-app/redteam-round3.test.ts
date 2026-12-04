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

describe("a product note refused by the database", () => {
  it("comes back on the same screen with the text still in the box, not as a bare redirect", async () => {
    const ask = app(base());
    const res = await ask("POST", "products/publish", { id: "p1", language: "fi", text: "Uusi paahto (TEST), vain tällä viikolla." });
    expect(res.status).toBe(409);
    expect(await res.text()).toContain("Uusi paahto (TEST), vain tällä viikolla.");
  });
});
