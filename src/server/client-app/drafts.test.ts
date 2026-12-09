/**
 * Text typed into an edit screen and sent after the sign-in had ended (round 3's red team: "text is lost when the
 * sign-in runs out"). The page's script keeps it on the phone for an hour; the sign-in page says so; Home offers it back
 * to the screen's own form, never straight to a publish. Every name is an invented TEST one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { handleClientApp, SESSION_COOKIE, type ClientAppDeps } from "./app";
import type { ClientAppState, ClientAppStore } from "./contract";
import { codePage, DRAFT_MS, DRAFT_TARGETS, homePage, SCRIPT, shell, signInPage, whoOf } from "./pages";
import { APP_LOCALES, WORDS } from "./words";

const TOKEN = "b".repeat(64);
const NOW = "2026-12-09T08:00:00Z";
const KEY = "client-app-kept";
const RIITTA = whoOf("riitta@kahvila.example.test");
const OTHER = whoOf("toinen@kahvila.example.test");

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

/** The app with a store that records whether anything was published or translated. */
function app(current: ClientAppState) {
  const publishing = vi.fn(() => null);
  const translate = vi.fn(async () => ({ ok: true, languages: {} }));
  const store = { state: async (token: string) => (token === TOKEN ? current : null), publishing, readShop: async () => undefined, translate } as unknown as ClientAppStore;
  const post = async (path: string, form: Record<string, string>): Promise<Response> => {
    const host = "studio.example.test";
    const headers = { host, "accept-language": "fi", cookie: `${SESSION_COOKIE}=${TOKEN}`, origin: `https://${host}`, "content-type": "application/x-www-form-urlencoded" };
    const deps: ClientAppDeps = { enabled: true, store, now: () => new Date(NOW), nonce: "n", later: () => undefined, origin: `https://${host}` };
    return handleClientApp(new Request(`https://${host}/app/${path}`, { method: "POST", headers, body: new URLSearchParams(form).toString() }), path.split("/"), deps);
  };
  return { post, publishing, translate };
}

describe("where kept text goes back to", () => {
  it("the hours form comes back as typed with do=keep, and nothing is published", async () => {
    const { post, publishing } = app(base());
    const res = await post("hours", { mon_open: "07:00", mon_close: "15:00", do: "keep" });
    expect([200, 422]).toContain(res.status);
    const page = await res.text();
    expect(page).toContain('value="07:00"');
    expect(page).toContain('action="/app/hours"');
    expect(publishing).not.toHaveBeenCalled();
  });

  it("a product's form opens again with the text typed: nothing read, translated or published", async () => {
    const { post, publishing, translate } = app(base());
    const res = await post("products/edit", { id: "p1", language: "fi", text: "Tumma paahto, 500 g (TEST)", description: "" });
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain(">Tumma paahto, 500 g (TEST)</textarea>");
    expect(page).toMatch(/<details open>/);
    expect(translate).not.toHaveBeenCalled();
    expect(publishing).not.toHaveBeenCalled();
  });

  it("a product that is not the client's is not found", async () => {
    const { post } = app(base());
    expect((await post("products/edit", { id: "not-ours", text: "x" })).status).toBe(404);
  });

  it("every place the script may send it back to answers with the form, and publishes nothing", async () => {
    const { post, publishing, translate } = app(base());
    const forms: Record<(typeof DRAFT_TARGETS)[number], Record<string, string>> = {
      "/app/hours": { mon_open: "08:00", mon_close: "16:00", do: "keep" },
      "/app/offers/edit": { id: "44444444-4444-4444-8444-444444444444", language: "fi", title: "Joulupullat (TEST)", text: "Koko viikon", from: "2026-12-20", to: "2026-12-27" },
      "/app/lunch/edit": { language: "fi", "day_2026-12-09": "Lohikeitto (L, G) 11,50" },
      "/app/products/edit": { id: "p1", language: "fi", text: "Vaalea paahto (TEST)" },
    };
    for (const target of DRAFT_TARGETS) {
      const res = await post(target.slice("/app/".length), forms[target]);
      expect([200, 422], target).toContain(res.status);
      const page = await res.text();
      const typed = Object.values(forms[target]).find((value) => /TEST|Lohikeitto|08:00/.test(value))!;
      expect(page, target).toContain(typed);
    }
    expect(publishing).not.toHaveBeenCalled();
    expect(translate).not.toHaveBeenCalled();
  });
});

describe("the pages", () => {
  it.each(APP_LOCALES)("%s: the sign-in and code pages carry the hidden note, Home the hidden form, with no address of its own", (locale) => {
    const w = WORDS[locale];
    for (const page of [signInPage({ locale, nonce: "n" }), codePage({ locale, nonce: "n", email: "omistaja@kahvila.example.test" })]) {
      expect(page).toContain(`<p class="note" id="draft-kept" role="status" hidden>${w.draftKept}</p>`);
    }
    const home = homePage({ locale, nonce: "n", state: base(), today: "2026-12-09", iPhone: true });
    expect(home).toContain(`<form method="post" id="draft" class="note" hidden aria-labelledby="draft-title"><strong id="draft-title">${w.draftTitle}</strong>${w.draftText}`);
    // Without the script it stays hidden and has nowhere to post: the script gives it the address of the kept form.
    expect(home).not.toMatch(/<form[^>]*id="draft"[^>]*action=/);
    expect(home).toContain(`<button>${w.draftOpen}</button><button type="button" class="quiet" id="draft-drop">${w.draftDrop}</button>`);
  });

  it("the words are each language's own, and none is left empty", () => {
    for (const key of ["draftKept", "draftTitle", "draftText", "draftPhoto", "draftOpen", "draftDrop"] as const) {
      for (const locale of APP_LOCALES) expect(WORDS[locale][key].trim().length, `${locale} ${key}`).toBeGreaterThan(5);
      expect(new Set(APP_LOCALES.map((locale) => WORDS[locale][key])).size, key).toBe(APP_LOCALES.length);
    }
    // The page says how long: it must say the same as DRAFT_MS.
    expect(DRAFT_MS).toBe(60 * 60 * 1000);
    expect(WORDS.en.draftText).toContain("for an hour");
  });
});

describe("whose it is", () => {
  it("the signed-in pages and the code page carry the same short value for one address, and never the address", () => {
    const signed = shell({ locale: "fi", nonce: "n", title: "t", body: "", path: "/app", signedIn: "Riitta@Kahvila.example.test" });
    const code = codePage({ locale: "fi", nonce: "n", email: "riitta@kahvila.example.test" });
    expect(signed).toContain(`<form method="post" action="/app/sign-out" data-who="${RIITTA}">`);
    expect(code).toContain(`<form method="post" action="/app/sign-in" novalidate data-who="${RIITTA}">`);
    expect(RIITTA).toMatch(/^[0-9a-f]{16}$/);
    expect(RIITTA).not.toBe(OTHER);
    expect(signed.match(/data-who="[^"]*"/)![0]).not.toContain("kahvila");
  });
});

/** Just enough of a page for the script: which forms it has (and whose), the draft elements, a phone's storage, and the submit listener. */
function page(kind: "signed-in" | "sign-in" | "code", who = RIITTA, storage = new Map<string, string>()) {
  const localStorage = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v), removeItem: (k: string) => void storage.delete(k) };
  const element = (id: string) => {
    const listeners: Record<string, () => void> = {};
    return { id, hidden: true, attrs: {} as Record<string, string>, children: [] as { name: string; value: string }[], setAttribute(name: string, value: string) { this.attrs[name] = value; }, appendChild(child: { name: string; value: string }) { this.children.push(child); }, addEventListener(type: string, fn: () => void) { listeners[type] = fn; }, click() { listeners.click?.(); } };
  };
  const elements = { draft: element("draft"), "draft-photo": element("draft-photo"), "draft-drop": element("draft-drop"), "draft-kept": element("draft-kept") };
  const form = (attrs: Record<string, string>) => ({ getAttribute: (name: string) => attrs[name] ?? null });
  const forms: Record<string, unknown> = {
    'form[action="/app/sign-out"]': kind === "signed-in" ? form({ "data-who": who }) : null,
    'form[action="/app/sign-in"]': kind === "code" ? form({ "data-who": who }) : null,
    'form[action="/app/code"],form[action="/app/sign-in"]': kind === "signed-in" ? null : form({}),
  };
  let submit: ((event: { target: unknown }) => void) | null = null;
  const document = {
    querySelector: (selector: string) => forms[selector] ?? null,
    querySelectorAll: () => [],
    getElementById: (id: string) => (elements as Record<string, unknown>)[id] ?? null,
    addEventListener: (type: string, fn: (event: { target: unknown }) => void) => { if (type === "submit") submit = fn; },
    createElement: () => ({ type: "", name: "", value: "" }),
    documentElement: { classList: { add() {}, remove() {} } },
  };
  const window = { addEventListener() {}, matchMedia: () => ({ matches: false }), navigator: {} };
  new Function("document", "window", "navigator", "localStorage", SCRIPT)(document, window, { onLine: true }, localStorage);
  return {
    storage,
    elements,
    send: (action: string, fields: { name: string; value?: string; type?: string; checked?: boolean; disabled?: boolean; files?: unknown[] }[], id = "") =>
      submit!({ target: { id, getAttribute: (name: string) => (name === "action" ? action : null), elements: fields.map((field) => ({ type: "text", value: "", ...field })) } }),
    kept: () => JSON.parse(storage.get(KEY) ?? "null") as { to: string; who: string; fields: [string, string][]; photo: boolean; state: string; at: number } | null,
  };
}

/** A phone's storage holding kept text. */
const holding = (draft: Record<string, unknown>) => new Map([[KEY, JSON.stringify({ v: 1, at: Date.parse(NOW), to: "/app/hours", who: RIITTA, fields: [], photo: false, state: "kept", ...draft })]]);

describe("the page's script", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
  });
  afterEach(() => vi.useRealTimers());

  it("keeps what a signed-in edit screen sends, with whose it is, but no photo, no button and nothing unticked", () => {
    const p = page("signed-in");
    p.send("/app/offers/preview", [
      { name: "id", value: "44444444-4444-4444-8444-444444444444", type: "hidden" },
      { name: "title", value: "Joulupullat (TEST)" },
      { name: "text", value: "Koko viikon", type: "textarea" },
      { name: "file", type: "file", files: [{}] },
      { name: "consent", value: "1", type: "checkbox", checked: false },
      { name: "go", value: "x", type: "submit" },
      { name: "off", value: "x", disabled: true },
    ]);
    expect(p.kept()).toEqual({ v: 1, at: Date.parse(NOW), to: "/app/offers/edit", who: RIITTA, photo: true, state: "sent", fields: [["id", "44444444-4444-4444-8444-444444444444"], ["title", "Joulupullat (TEST)"], ["text", "Koko viikon"]] });
  });

  it("uses a key of its own: the publish journey's kept form is left alone", () => {
    const p = page("signed-in", RIITTA, new Map([["client-app-draft", "{\"action\":\"/app/hours\"}"]]));
    p.send("/app/hours", [{ name: "mon_open", value: "07:00" }]);
    expect(p.storage.get("client-app-draft")).toBe("{\"action\":\"/app/hours\"}");
    expect(p.kept()?.to).toBe("/app/hours");
  });

  it("sends each screen back to its own form: the hours to themselves, the others to their edit step", () => {
    const p = page("signed-in");
    const cases: [string, string][] = [["/app/hours", "/app/hours"], ["/app/offers/publish", "/app/offers/edit"], ["/app/lunch/copy", "/app/lunch/edit"], ["/app/lunch/preview", "/app/lunch/edit"], ["/app/products/publish", "/app/products/edit"]];
    for (const [action, to] of cases) {
      p.send(action, [{ name: "x", value: "y" }]);
      expect(p.kept()?.to, action).toBe(to);
    }
  });

  it("keeps nothing for a form with nothing typed, for signing in, or on a page that is not signed in", () => {
    const signed = page("signed-in");
    for (const action of ["/app/undo", "/app/hours/closed-today", "/app/hours/open-today", "/app/offers/remove", "/app/products/sold-out", "/app/people/invite", "/app/language", "/app/code", "https://elsewhere.example.test/app/hours", "/app/offers/preview/x"]) {
      signed.send(action, [{ name: "x", value: "y" }]);
      expect(signed.kept(), action).toBeNull();
    }
    const out = page("sign-in");
    out.send("/app/hours", [{ name: "mon_open", value: "07:00" }]);
    expect(out.kept()).toBeNull();
  });

  it("the sign-in page right after the post marks it kept and says so; the code page says so to the same person only", () => {
    const p = page("signed-in");
    p.send("/app/hours", [{ name: "mon_open", value: "07:00" }]);
    const signIn = page("sign-in", RIITTA, p.storage);
    expect(signIn.kept()?.state).toBe("kept");
    expect(signIn.elements["draft-kept"].hidden).toBe(false);
    expect(page("code", RIITTA, signIn.storage).elements["draft-kept"].hidden).toBe(false);
    expect(page("code", OTHER, signIn.storage).elements["draft-kept"].hidden).toBe(true);
    // A sign-in page opened later, by anyone, says nothing of it.
    expect(page("sign-in", RIITTA, signIn.storage).elements["draft-kept"].hidden).toBe(true);
    expect(signIn.kept()).not.toBeNull();
  });

  it("Home after signing in fills its form for the kept screen, says a photo must be chosen again, and can forget it", () => {
    const home = page("signed-in", RIITTA, holding({ at: Date.parse(NOW) - 60_000, fields: [["mon_open", "07:00"], ["mon_close", "15:00"]], photo: true }));
    const box = home.elements.draft;
    expect(box.hidden).toBe(false);
    expect(box.attrs.action).toBe("/app/hours");
    expect(box.children.map((input) => [input.name, input.value])).toEqual([["mon_open", "07:00"], ["mon_close", "15:00"], ["do", "keep"]]);
    expect(home.elements["draft-photo"].hidden).toBe(false);
    home.elements["draft-drop"].click();
    expect(home.storage.has(KEY)).toBe(false);
    expect(box.hidden).toBe(true);
  });

  it("another person signing in on the phone never gets it: it is forgotten", () => {
    const other = page("signed-in", OTHER, holding({ to: "/app/offers/edit", fields: [["title", "Joulupullat (TEST)"]] }));
    expect(other.elements.draft.hidden).toBe(true);
    expect(other.storage.has(KEY)).toBe(false);
  });

  it("sending from Home keeps it until a signed-in screen answers, in case that sign-in has ended too", () => {
    const home = page("signed-in", RIITTA, holding({ to: "/app/offers/edit", fields: [["title", "Joulupullat (TEST)"]] }));
    expect(home.elements["draft-photo"].hidden).toBe(true);
    home.send("/app/offers/edit", [], "draft");
    expect(home.kept()?.state).toBe("sent");
    expect(home.kept()?.fields).toEqual([["title", "Joulupullat (TEST)"]]);
    expect(page("signed-in", RIITTA, home.storage).storage.has(KEY)).toBe(false);
  });

  it("forgets it after an hour, when it points anywhere but a form of ours or has no owner, and on signing out", () => {
    const old = page("signed-in", RIITTA, holding({ at: Date.parse(NOW) - DRAFT_MS - 1 }));
    expect(old.storage.has(KEY)).toBe(false);
    expect(old.elements.draft.hidden).toBe(true);
    for (const odd of [{ to: "/app/offers/publish" }, { to: "/app/undo" }, { to: "https://elsewhere.example.test/app/hours" }, { to: "javascript:alert(1)" }, { who: null }]) {
      const p = page("signed-in", RIITTA, holding({ fields: [["title", "x"]], ...odd }));
      expect(p.storage.has(KEY), JSON.stringify(odd)).toBe(false);
      expect(p.elements.draft.hidden, JSON.stringify(odd)).toBe(true);
    }
    const out = page("signed-in", RIITTA, holding({}));
    out.send("/app/sign-out", []);
    expect(out.storage.has(KEY)).toBe(false);
  });

  it("a signed-in screen that answered what was sent forgets it", () => {
    const p = page("signed-in", RIITTA, holding({ to: "/app/lunch/edit", fields: [["x", "y"]], state: "sent" }));
    expect(p.storage.has(KEY)).toBe(false);
    expect(p.elements.draft.hidden).toBe(true);
  });
});
