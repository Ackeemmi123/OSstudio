/**
 * The client app's fixes after the red team, at the request handler: what
 * the red team read but did not prove. The address in a sign-in e-mail and
 * in a published site's forms comes from configuration, never from the
 * request; a code that was e-mailed a moment ago is not e-mailed again; an
 * invitation that sends nothing answers like one that does.
 * Every name and address is an invented TEST one.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { handleClientApp, SESSION_COOKIE, type ClientAppDeps } from "./app";
import { clientAppOrigin, clientAppOriginFor } from "./config";
import type { ClientAppState, ClientAppStore, CodeRequest } from "./contract";
import { refusal } from "./pages";
import type { ClientPublishDeps } from "./publish";
import { WORDS } from "./words";

const TOKEN = "a".repeat(64);
const STATE: ClientAppState = {
  user: { email: "omistaja@leipomo.example.test", role: "owner" },
  client: "Leipomo Rantala (TEST)",
  studio: "Studio (TEST)",
  studioEmail: null,
  site: { url: "https://leipomo.example.test", locale: "fi", locales: ["fi"], specHours: null },
  publishingEnabled: true,
  publishing: false,
  hours: null,
  offers: [],
  products: {},
  shopRead: null,
  canUndo: false,
  changes: [],
  staff: null,
} as unknown as ClientAppState;

interface Made {
  mails: { to: string; subject: string; text: string }[];
  asked: string[];
  formActions: string[];
}

/** A store that answers a code request with `code`, takes any invitation, and notes what a publish would build with. */
function store(code: CodeRequest, invited: Awaited<ReturnType<ClientAppStore["inviteStaff"]>> = { ok: true, mail: true }): { store: ClientAppStore; made: Made } {
  const made: Made = { mails: [], asked: [], formActions: [] };
  const publishing = {
    startChange: async () => {
      made.asked.push("startChange");
      return { ok: false as const, reason: "busy" as const };
    },
  } as unknown as ClientPublishDeps;
  const value = {
    requestCode: async (email: string) => (made.asked.push(`requestCode ${email}`), code),
    state: async (token: string) => (token === TOKEN ? STATE : null),
    inviteStaff: async (_token: string, email: string) => (made.asked.push(`inviteStaff ${email}`), invited),
    sendMail: async (mail: Made["mails"][number]) => (made.mails.push(mail), true),
    publishing: () => publishing,
  } as unknown as ClientAppStore;
  return { store: value, made };
}

/** A request as a browser would send it to `host`, handled with the server's configured address `origin`. */
async function ask(method: "GET" | "POST", path: string, options: { store: ClientAppStore; host?: string; origin?: ClientAppDeps["origin"]; form?: Record<string, string>; signedIn?: boolean }): Promise<Response> {
  const host = options.host ?? "studio.example.test";
  const pending: Promise<unknown>[] = [];
  const headers: Record<string, string> = { host, "accept-language": "en" };
  if (options.signedIn) headers.cookie = `${SESSION_COOKIE}=${TOKEN}`;
  if (method === "POST") Object.assign(headers, { origin: `https://${host}`, "content-type": "application/x-www-form-urlencoded" });
  const request = new Request(`https://${host}/app/${path}`, { method, headers, body: method === "POST" ? new URLSearchParams(options.form ?? {}).toString() : undefined });
  const deps: ClientAppDeps = { enabled: true, store: options.store, now: () => new Date("2026-12-02T10:00:00Z"), nonce: "test-nonce", later: (work) => void pending.push(work()), ...("origin" in options ? { origin: options.origin } : {}) };
  const response = await handleClientApp(request, path.split("/").filter(Boolean), deps);
  await Promise.all(pending);
  return response;
}

const KNOWN: CodeRequest = { limited: false, code: "123456", mail: true, email: "omistaja@leipomo.example.test", client: "Leipomo Rantala (TEST)", studio: "Studio (TEST)" };

describe("the app's own address", () => {
  it("comes from configuration: CLIENT_APP_ORIGIN, or the production domain the hosting sets", () => {
    expect(clientAppOrigin({ CLIENT_APP_ORIGIN: "https://studio.example.fi" })).toBe("https://studio.example.fi");
    expect(clientAppOrigin({ CLIENT_APP_ORIGIN: " https://studio.example.fi/ " })).toBe("https://studio.example.fi");
    expect(clientAppOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "studio-os.example.app" })).toBe("https://studio-os.example.app");
    expect(clientAppOrigin({ CLIENT_APP_ORIGIN: "https://studio.example.fi", VERCEL_PROJECT_PRODUCTION_URL: "studio-os.example.app" })).toBe("https://studio.example.fi");
    expect(clientAppOrigin({ CLIENT_APP_ORIGIN: "http://localhost:3000" })).toBe("http://localhost:3000");
    expect(clientAppOrigin({})).toBeNull();
    // A setting that is not a plain https address is no address at all, and the hosting's is not used in its place.
    for (const wrong of ["http://studio.example.fi", "studio.example.fi", "https://studio.example.fi/app", "https://user:pw@studio.example.fi", "https://studio.example.fi?x=1", "javascript:alert(1)", "not an address"]) {
      expect(clientAppOrigin({ CLIENT_APP_ORIGIN: wrong, VERCEL_PROJECT_PRODUCTION_URL: "studio-os.example.app" }), wrong).toBeNull();
    }
    for (const wrong of ["evil.example/path", "evil.example@x", "https://evil.example", "a b"]) expect(clientAppOrigin({ VERCEL_PROJECT_PRODUCTION_URL: wrong }), wrong).toBeNull();
  });

  it("is never taken from a request, except by a server on this machine with nothing configured", () => {
    const configured = { CLIENT_APP_ORIGIN: "https://studio.example.fi" };
    expect(clientAppOriginFor("https://evil.example/app/code", configured)).toBe("https://studio.example.fi");
    expect(clientAppOriginFor("https://evil.example/app/code", {})).toBeNull();
    expect(clientAppOriginFor("http://127.0.0.1:3100/api/client-app", {})).toBe("http://127.0.0.1:3100");
    expect(clientAppOriginFor("http://localhost:3000/app", {})).toBe("http://localhost:3000");
    // Set, but wrong: no address, on this machine too.
    expect(clientAppOriginFor("http://localhost:3000/app", { CLIENT_APP_ORIGIN: "nonsense" })).toBeNull();
  });
});

describe("the link in a sign-in e-mail", () => {
  it("is the configured address, whatever host the request names", async () => {
    const { store: made, made: seen } = store(KNOWN);
    const response = await ask("POST", "code", { store: made, host: "evil.example", origin: "https://studio.example.fi", form: { email: KNOWN.email! } });
    expect(response.status).toBe(200);
    expect(seen.mails).toHaveLength(1);
    expect(seen.mails[0].text).toContain("Enter it at https://studio.example.fi/app\n");
    expect(seen.mails[0].text).not.toContain("evil.example");
  });

  it("is left out when the server does not know its own address, and the code still arrives", async () => {
    const { store: made, made: seen } = store(KNOWN);
    await ask("POST", "code", { store: made, host: "evil.example", origin: null, form: { email: KNOWN.email! } });
    expect(seen.mails).toHaveLength(1);
    expect(seen.mails[0].text).toContain("123456");
    expect(seen.mails[0].text).not.toMatch(/https?:|evil\.example|null|undefined/);
    for (const locale of ["fi", "sv", "en"] as const) {
      expect(WORDS[locale].mailText("123456", "Leipomo (TEST)", "Studio (TEST)", null)).not.toMatch(/null|undefined|https?:/);
      expect(WORDS[locale].mailText("123456", "Leipomo (TEST)", "Studio (TEST)", "https://studio.example.fi/app")).toContain("https://studio.example.fi/app");
    }
  });

  it("is the same in the invitation an owner sends to staff", async () => {
    const staff = { ...KNOWN, email: "apulainen@leipomo.example.test" };
    const { store: made, made: seen } = store(staff);
    const response = await ask("POST", "people/invite", { store: made, host: "evil.example", origin: "https://studio.example.fi", signedIn: true, form: { email: staff.email } });
    expect(response.headers.get("location")).toBe("/app/people?done=invited");
    expect(seen.mails.map((mail) => mail.to)).toEqual([staff.email]);
    expect(seen.mails[0].text).toContain("https://studio.example.fi/app");
    expect(seen.mails[0].text).not.toContain("evil.example");
  });
});

describe("where a published site's forms post", () => {
  it("is not built from the request: without a configured address nothing is published", async () => {
    const { store: made, made: seen } = store(KNOWN);
    const response = await ask("POST", "undo", { store: made, host: "evil.example", origin: null, signedIn: true });
    expect(response.headers.get("location")).toBe("/app?refused=failed");
    expect(seen.asked).toEqual([]);
  });
});

describe("a code that is already in the inbox", () => {
  it("is not e-mailed again when the database says so, and the page is the same", async () => {
    const first = store(KNOWN);
    const again = store({ ...KNOWN, mail: false });
    const pages = [await ask("POST", "code", { store: first.store, form: { email: KNOWN.email! } }), await ask("POST", "code", { store: again.store, form: { email: KNOWN.email! } })];
    expect(first.made.mails).toHaveLength(1);
    expect(again.made.mails).toEqual([]);
    expect(pages.map((page) => page.status)).toEqual([200, 200]);
    expect(await pages[0].text()).toBe(await pages[1].text());
  });
});

describe("an invitation that sends nothing", () => {
  it("answers like any other, asks for no code and sends no e-mail", async () => {
    const sent = store(KNOWN, { ok: true, mail: true });
    const held = store(KNOWN, { ok: true, mail: false });
    const form = { email: "joku@toinen.example.test" };
    const answers = [await ask("POST", "people/invite", { store: sent.store, signedIn: true, form }), await ask("POST", "people/invite", { store: held.store, signedIn: true, form })];
    expect(answers.map((answer) => [answer.status, answer.headers.get("location")])).toEqual([[303, "/app/people?done=invited"], [303, "/app/people?done=invited"]]);
    expect(sent.made.mails).toHaveLength(1);
    expect(held.made.mails).toEqual([]);
    expect(held.made.asked).toEqual([`inviteStaff ${form.email}`]);
  });

  it("says in words when the day's five invitations are used up", async () => {
    const { store: made } = store(KNOWN, { ok: false, refused: "limit" });
    const page = await ask("POST", "people/invite", { store: made, signedIn: true, form: { email: "joku@toinen.example.test" } });
    expect(page.status).toBe(400);
    expect(await page.text()).toContain("Five invitations have been sent today already. Try again tomorrow.");
  });
});

describe("why something was not published, from a link", () => {
  it("is a sentence for a known reason and nothing for anything else, inherited names included", () => {
    const w = WORDS.en;
    expect(refusal(w, "busy")).toBe(w.refusals.busy);
    for (const made of ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__", "nonsense", "", undefined]) expect(refusal(w, made), String(made)).toBe("");
  });
});
