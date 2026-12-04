/**
 * The publish journey, at the request handler: a publish is answered at once
 * with the status screen, the build and the hosting run only after the
 * answer, the screen names three steps and follows them, the end says when
 * the site went live, and a failure says the earlier version is still live.
 * The status screen and its JSON only ever show the signed-in client's own
 * publish. Every name is an invented TEST one.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { ClientContent, ClientHours } from "@/lib/client-app/hours";
import type { BuiltSite } from "@/server/site-builds/build";
import { handleClientApp, SESSION_COOKIE, type ClientAppDeps } from "./app";
import type { ClientAppState, ClientAppStore } from "./contract";
import { homePage } from "./pages";
import { publishClientContent, type ClientPublishContext, type ClientPublishDeps } from "./publish";
import { followFrom, homeJourney, journeyOf, journeyPath, markerOf, publishStatusPage, STOPPED_AFTER_MS, type Follow } from "./publish-status";
import { PUBLISH_WORDS } from "./words-publish";
import { APP_LOCALES } from "./words";

const OWNER = "a".repeat(64);
const STRANGER = "c".repeat(64);
const HOST = "studio.example.test";
/** Monday 7 December, 14.30 in Helsinki. */
const NOW = Date.parse("2026-12-07T12:30:00Z");
const day = { open: "07:00", close: "15:00" };
const hours: ClientHours = { week: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: null, sun: null }, exceptions: [] };
const OFFER = "33333333-3333-4333-8333-333333333331";
type Change = ClientAppState["changes"][number];

/** The other client: published once on Saturday, nothing running. Its words must never show to the owner, nor the owner's to it. */
const strangerState = (): ClientAppState => ({
  user: { email: "toinen@kahvila.example.test", role: "owner" },
  client: "Toinen Kahvila (TEST)",
  studio: "Studio (TEST)",
  studioEmail: null,
  site: { url: "https://toinen.example.test", locale: "fi", locales: ["fi"], specHours: null },
  publishingEnabled: true,
  publishing: false,
  hours,
  canUndo: true,
  changes: [{ kind: "change", status: "published", at: "2026-12-05T09:09:00.000000+00:00", by: "toinen@kahvila.example.test", what: ["hours"] }],
  staff: null,
});

/**
 * A whole app in memory whose database behaves like the real one where it matters here: one publish open at a time
 * (a second is "busy"), `publishing` while it is open, and the finished ones newest first in `changes`, at most five.
 * Work handed to `later` waits until the test runs it, as it would wait for the answer to be sent.
 */
function world(options: { build?: "ok" | "fails"; changes?: Change[]; canUndo?: boolean; studioEmail?: string | null } = {}) {
  let publishing = false;
  let changes: Change[] = options.changes ?? [{ kind: "change", status: "published", at: "2026-12-05T08:00:00.000000+00:00", by: "omistaja@kahvila.example.test", what: ["hours"] }];
  let live: ClientContent = { hours };
  let opened: { kind: "change" | "undo"; content: ClientContent } | null = null;
  let clock = Date.parse("2026-12-07T12:32:05Z");
  const calls: string[] = [];
  const later: (() => Promise<unknown>)[] = [];
  const asked: string[] = [];
  const context = { publishId: "publish-1", studioId: "studio", clientId: "client-rantala", clientName: "Kahvila Rantala (TEST)", projectId: "11111111-2222-4333-8444-555555555555", specVersion: 3, spec: {}, content: null, hostingProject: "prj_site", domain: "kahvila.example.test", address: "https://kahvila.example.test", formKey: "form-key", approval: null, publishedOn: "2026-11-21", images: [], documents: [] } satisfies ClientPublishContext;
  const close = (status: "published" | "failed") => {
    publishing = false;
    if (status === "published" && opened) live = opened.kind === "undo" ? { hours } : { ...live, ...opened.content };
    changes = [{ kind: opened?.kind ?? "change", status, at: new Date(clock).toISOString().replace("Z", "000+00:00"), by: "omistaja@kahvila.example.test", what: Object.keys(opened?.content ?? { hours: 1 }) }, ...changes].slice(0, 5);
    clock += 60_000;
  };
  const open = (kind: "change" | "undo", content: ClientContent) => {
    if (publishing) return { ok: false as const, reason: "busy" as const };
    publishing = true;
    opened = { kind, content };
    return { ok: true as const, context };
  };
  const deps: ClientPublishDeps = {
    startChange: async (_token, content) => (calls.push("start"), open("change", content)),
    startUndo: async () => (calls.push("start undo"), open("undo", {})),
    startRefresh: async () => ({ ok: false, reason: "unchanged" }),
    build: async () => {
      calls.push("build");
      if (options.build === "fails") throw new Error("not built");
      return { files: [{ path: "index.html", body: new TextEncoder().encode("<h1>Kahvila</h1>"), contentType: "text/html" }] } as BuiltSite;
    },
    hosting: {
      upload: async (body) => ({ sha: `sha-${body.byteLength}`, size: body.byteLength }),
      deploy: async (_name, _files, projectId) => (calls.push("deploy"), { id: "dpl_new", url: "https://new.example.test", projectId: projectId ?? "", readyState: "READY" }),
      waitReady: async () => undefined,
      promote: async () => undefined,
    },
    finish: async () => (calls.push("finish"), close("published"), { ok: true }),
    fail: async () => (calls.push("fail"), close("failed"), null),
    now: () => NOW,
  };
  const ownerState = (): ClientAppState => ({
    user: { email: "omistaja@kahvila.example.test", role: "owner" },
    client: "Kahvila Rantala (TEST)",
    studio: "Studio <TEST>",
    studioEmail: options.studioEmail ?? null,
    site: { url: "https://kahvila.example.test/?a=1&b=\"2\"", locale: "fi", locales: ["fi", "sv"], specHours: null, industry: "cafe_restaurant", shop: { domain: "kahvila-test.myshopify.com" }, products: [{ id: "p1", title: { fi: "Aamukahvi" }, checkoutId: "1001" }] },
    publishingEnabled: true,
    publishing,
    hours: live.hours ?? null,
    offers: live.offers ?? [],
    products: live.products ?? {},
    lunch: live.lunch ?? null,
    canUndo: options.canUndo ?? changes.some((change) => change.kind !== "refresh" && change.status === "published"),
    changes,
    staff: null,
  });
  const store = {
    state: async (token: string) => {
      asked.push(token === OWNER ? "owner" : token === STRANGER ? "stranger" : "nobody");
      return token === OWNER ? ownerState() : token === STRANGER ? strangerState() : null;
    },
    publishing: () => deps,
    readShop: async () => false,
    translate: async () => ({ ok: true, languages: {} }),
  } as unknown as ClientAppStore;
  async function ask(method: "GET" | "POST", path: string, as: string | null = OWNER, form: Record<string, string> = {}, at = NOW, locale = "fi"): Promise<Response> {
    const headers: Record<string, string> = { host: HOST, "accept-language": locale };
    if (as) headers.cookie = `${SESSION_COOKIE}=${as}`;
    if (method === "POST") Object.assign(headers, { origin: `https://${HOST}`, "content-type": "application/x-www-form-urlencoded" });
    const request = new Request(`https://${HOST}/app${path ? `/${path}` : ""}`, { method, headers, body: method === "POST" ? new URLSearchParams(form).toString() : undefined });
    const appDeps: ClientAppDeps = { enabled: true, store, now: () => new Date(at), nonce: "n", later: (work) => void later.push(work), origin: `https://${HOST}` };
    return handleClientApp(request, path.split("?")[0].split("/").filter(Boolean), appDeps);
  }
  return {
    ask, calls, asked,
    /** Sends the answer: the work after it runs now. */
    runLater: async () => {
      while (later.length) await later.shift()!();
    },
    waiting: () => later.length,
    state: ownerState,
    setPublishing: (value: boolean) => void (publishing = value),
  };
}

/** The opening-hours form as a browser posts it: open Monday to Friday, Tuesday as given. */
const hoursForm = (tue = "08:00"): Record<string, string> => ({ mon_open: "07:00", mon_close: "15:00", tue_open: tue, tue_close: "15:00", wed_open: "07:00", wed_close: "15:00", thu_open: "07:00", thu_close: "15:00", fri_open: "07:00", fri_close: "15:00", sat_closed: "1", sun_closed: "1" });
const location = (response: Response) => response.headers.get("location") ?? "";
const paramsOf = (to: string) => new URL(to, `https://${HOST}`).searchParams;

describe("a publish answers at once", () => {
  it("with the status screen, and the build, the hosting and the record run only after the answer", async () => {
    const app = world();
    const answer = await app.ask("POST", "hours", OWNER, hoursForm());
    expect(answer.status).toBe(303);
    const to = location(answer);
    expect(to).toMatch(/^\/app\/publish\?from=hours&t=\d+&after=\d+$/);
    expect(Number(paramsOf(to).get("t"))).toBe(NOW);
    // The marker is the newest entry of the client's list when the publish was opened.
    expect(Number(paramsOf(to).get("after"))).toBe(Date.parse("2026-12-05T08:00:00Z"));
    // Answered: the checks and the database's opening have run; nothing has been built yet.
    expect(app.calls).toEqual(["start"]);
    expect(app.waiting()).toBe(1);
    expect(app.state().publishing).toBe(true);
    await app.runLater();
    expect(app.calls).toEqual(["start", "build", "deploy", "finish"]);
    expect(app.state().publishing).toBe(false);
    expect(app.state().hours!.week.tue).toEqual({ open: "08:00", close: "15:00" });
  });

  it("from every kind of publish, naming where it came from and what Share is for", async () => {
    const app = world();
    const cases: [string, Record<string, string>, RegExp][] = [
      ["hours/closed-today", {}, /^\/app\/publish\?from=hours%2Fclosed-today&t=\d+&after=\d+$/],
      ["undo", {}, /^\/app\/publish\?from=undo&t=\d+&after=\d+$/],
      ["offers/publish", { id: OFFER, title: "Joulupullat", text: "Tuoreita.", from: "2026-12-07", to: "2026-12-13", language: "fi", photo: "", description: "", translations: "{}" }, new RegExp(`^/app/publish\\?from=offers%2Fpublish&t=\\d+&after=\\d+&id=${OFFER}&share=1$`)],
      ["offers/remove", { id: OFFER }, new RegExp(`^/app/publish\\?from=offers%2Fremove&t=\\d+&after=\\d+&id=${OFFER}$`)],
      ["products/sold-out", { id: "p1" }, /^\/app\/publish\?from=products%2Fsold-out&t=\d+&after=\d+&id=p1$/],
      ["products/back", { id: "p1" }, /^\/app\/publish\?from=products%2Fback&t=\d+&after=\d+&id=p1$/],
      ["lunch/publish", { language: "fi", lunch: JSON.stringify({ days: { "2026-12-07": "Lohikeitto" }, translations: {} }) }, /^\/app\/publish\?from=lunch%2Fpublish&t=\d+&after=\d+&share=1$/],
    ];
    for (const [path, form, expected] of cases) {
      const answer = await app.ask("POST", path, OWNER, form);
      expect([answer.status, location(answer)], path).toEqual([303, expect.stringMatching(expected)]);
      await app.runLater();
    }
  });

  it("refuses in the request what the checks or the database refuse, with everything typed still in the form", async () => {
    const app = world();
    // The checks: closing before opening.
    const wrong = await app.ask("POST", "hours", OWNER, { ...hoursForm(), tue_open: "16:00", tue_close: "08:00" });
    expect(wrong.status).toBe(422);
    const page = await wrong.text();
    expect(page).toContain('name="tue_open" type="time" value="16:00"');
    expect(page).toContain('name="tue_close" type="time" value="08:00"');
    expect(app.calls).toEqual([]);
    expect(app.waiting()).toBe(0);
    // The database: another publish is open (a double tap, or a colleague). Nothing more is opened or built.
    await app.ask("POST", "hours", OWNER, hoursForm("09:00"));
    const again = await app.ask("POST", "hours", OWNER, hoursForm("10:00"));
    expect(again.status).toBe(409);
    const busy = await again.text();
    expect(busy).toContain("Edellistä muutosta julkaistaan vielä");
    expect(busy).toContain('name="tue_open" type="time" value="10:00"');
    await app.runLater();
    expect(app.calls).toEqual(["start", "start", "build", "deploy", "finish"]);
  });

  it("is the one checked publish: the same steps in the same order, whether the rest runs now or after the answer", async () => {
    const run = () => {
      const calls: string[] = [];
      const deps = {
        startChange: async () => (calls.push("start"), { ok: true, context: { publishId: "p", studioId: "s", clientId: "c", clientName: "Kahvila (TEST)", projectId: "11111111-2222-4333-8444-555555555555", specVersion: 1, spec: {}, content: null, hostingProject: "prj", domain: null, address: "https://kahvila.example.test", formKey: "k", approval: null, publishedOn: "2026-11-21", images: [], documents: [] } }),
        build: async (_context: unknown, formAction: string) => (calls.push(`build ${formAction}`), { files: [{ path: "index.html", body: new Uint8Array(1), contentType: "text/html" }] }),
        hosting: { upload: async () => ({ sha: "x", size: 1 }), deploy: async (_n: string, _f: unknown, projectId?: string) => (calls.push("deploy"), { id: "d", url: "u", projectId: projectId ?? "", readyState: "READY" }), waitReady: async () => undefined, promote: async () => undefined },
        finish: async () => (calls.push("finish"), { ok: true }),
        fail: async () => null,
        now: () => NOW,
      } as unknown as ClientPublishDeps;
      return { calls, deps };
    };
    const now = run();
    expect(await publishClientContent("t", { kind: "hours", hours }, { origin: "https://studio.example.test", startedAt: NOW }, now.deps)).toMatchObject({ ok: true });
    const after = run();
    let rest: (() => Promise<unknown>) | null = null;
    expect(await publishClientContent("t", { kind: "hours", hours }, { origin: "https://studio.example.test", startedAt: NOW, rest: (finish) => void (rest = finish) }, after.deps)).toEqual({ ok: true, opened: true });
    expect(after.calls).toEqual(["start"]);
    expect(await rest!()).toMatchObject({ ok: true });
    expect(after.calls).toEqual(now.calls);
    // Hours that fail the checks are refused before the database is asked, with or without `rest`.
    expect(await publishClientContent("t", { kind: "hours", hours: { week: {} } }, { origin: "https://studio.example.test", startedAt: NOW, rest: () => undefined }, after.deps)).toMatchObject({ ok: false, reason: "invalid" });
  });
});

describe("the preview steps of offers and lunch, and the bottom bar", () => {
  const unescape = (value: string) => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  /** The hidden fields of the form that posts to an address, as a browser sends them back. */
  const fieldsOf = (page: string, action: string): Record<string, string> => {
    const start = page.indexOf(`<form method="post" action="${action}"`);
    const form = page.slice(start, page.indexOf("</form>", start));
    return Object.fromEntries([...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(([, name, value]) => [name, unescape(value)]));
  };
  /** The preview's one action: the bar's button, saying while the checks run that the change is being checked, as the form's last thing. */
  const bar = (action: string) => new RegExp(`<form method="post" action="${action.replace(/\//g, "\\/")}" data-slow>(?:(?!</form>)[\\s\\S])*<div class="bar"><p class="note" data-working role="status" hidden>Tarkistetaan muutosta…</p><button class="go">Näyttää hyvältä, julkaise</button></div>\\s*</form>`);

  it("end in “Näyttää hyvältä, julkaise” in the bar, and that publish goes through the journey to its end", async () => {
    const app = world();
    const offer = await (await app.ask("POST", "offers/preview", OWNER, { id: OFFER, language: "fi", title: "Joulupullat (TEST)", text: "Tuoreita.", from: "2026-12-07", to: "2026-12-13", description: "" })).text();
    expect(offer).toMatch(bar("/app/offers/publish"));
    expect(offer.match(/<div class="bar">/g)).toHaveLength(1);
    // The way back to the form is at the top, not a second action at the bottom.
    expect(offer.indexOf('action="/app/offers/edit"')).toBeLessThan(offer.indexOf("<h1>"));
    const sent = await app.ask("POST", "offers/publish", OWNER, fieldsOf(offer, "/app/offers/publish"));
    expect(location(sent)).toMatch(new RegExp(`^/app/publish\\?from=offers%2Fpublish&t=\\d+&after=\\d+&id=${OFFER}&share=1$`));
    expect(app.calls).toEqual(["start"]);
    await app.runLater();
    expect(app.state().offers?.map((entry) => entry.words.fi?.title)).toEqual(["Joulupullat (TEST)"]);
    const live = await (await app.ask("GET", location(sent).slice("/app/".length))).text();
    expect(live).toContain('data-journey="live"');
    expect(live).toContain(`href="/app/offers?done=published&amp;share=${OFFER}"`);

    const lunch = await (await app.ask("POST", "lunch/preview", OWNER, { language: "fi", "day_2026-12-07": "Lohikeitto L, G 12,90" })).text();
    expect(lunch).toMatch(bar("/app/lunch/publish"));
    expect(lunch.match(/<div class="bar">/g)).toHaveLength(1);
    expect(lunch.indexOf('action="/app/lunch/edit"')).toBeLessThan(lunch.indexOf("<h1>"));
    const served = await app.ask("POST", "lunch/publish", OWNER, fieldsOf(lunch, "/app/lunch/publish"));
    expect(location(served)).toMatch(/^\/app\/publish\?from=lunch%2Fpublish&t=\d+&after=\d+&share=1$/);
    await app.runLater();
    expect(app.state().lunch?.days.map((entry) => entry.date)).toEqual(["2026-12-07"]);
    expect(await (await app.ask("GET", location(served).slice("/app/".length))).text()).toContain('href="/app/lunch?done=published"');
  });

  it("keep everything typed when the publish is refused, on the same step", async () => {
    const app = world();
    app.setPublishing(true);
    const offer = { id: OFFER, title: "Joulupullat (TEST)", text: "Tuoreita.", from: "2026-12-07", to: "2026-12-13", language: "fi", photo: "", description: "", translations: "{}" };
    const busy = await app.ask("POST", "offers/publish", OWNER, offer);
    expect(busy.status).toBe(409);
    const page = await busy.text();
    expect(page).toContain("Edellistä muutosta julkaistaan vielä");
    expect(page).toMatch(bar("/app/offers/publish"));
    expect(fieldsOf(page, "/app/offers/publish")).toMatchObject({ title: "Joulupullat (TEST)", text: "Tuoreita.", from: "2026-12-07", to: "2026-12-13" });
    expect(app.calls).toEqual(["start"]);
  });
});

describe("the status screen", () => {
  it("while it runs: three named steps, the current one in words, and that the client may leave", async () => {
    const app = world();
    const to = location(await app.ask("POST", "hours", OWNER, hoursForm()));
    const page = await (await app.ask("GET", to.slice(5))).text();
    expect(page).toContain("<h1 class=\"headline\" id=\"journey-title\">Muutosta julkaistaan</h1>");
    expect(page).toMatch(/<li class="done"><span class="step-mark" aria-hidden="true"><svg[^]*?<span class="step-label">Tarkistetaan<\/span><span class="sr">, valmis<\/span>/);
    expect(page).toContain('<li class="now" aria-current="step"><span class="step-mark" aria-hidden="true"></span><span class="step-text"><span class="step-label">Rakennetaan</span><span class="step-state">käynnissä</span>');
    expect(page).toContain('<li class="todo"><span class="step-mark" aria-hidden="true"></span><span class="step-text"><span class="step-label">Verkossa</span><span class="sr">, odottaa</span>');
    expect(page).toContain("Voit poistua sivulta – julkaisu jatkuu");
    expect(page).not.toContain("Pidä sivu auki");
    // It asks for the next step itself, and says each change to a screen reader.
    expect(page).toContain(`data-poll="/app/publish/status?${paramsOf(to).toString().replace(/&/g, "&amp;")}"`);
    expect(page).toContain('<p class="sr" id="journey-said" role="status" aria-live="polite"></p>');
  });

  it("at the end: live with the time, the site, Undo, and the Google reminder for hours", async () => {
    const app = world();
    const to = location(await app.ask("POST", "hours", OWNER, hoursForm()));
    await app.runLater();
    const page = await (await app.ask("GET", to.slice(5))).text();
    // 12.32.05 UTC is 14.32 in Helsinki.
    expect(page).toContain('<section class="journey live" aria-labelledby="journey-title" data-journey="live"><h1 class="headline" id="journey-title">Verkossa klo 14.32</h1>');
    expect(page).toContain("Muutos näkyy nyt sivustollasi.");
    expect(page).toContain('<a class="button on-pine" href="https://kahvila.example.test/?a=1&amp;b=&quot;2&quot;" rel="noopener noreferrer" target="_blank">Katso sivusto</a>');
    expect(page).toContain('<form method="post" action="/app/undo" class="journey-undo" data-slow><button class="quiet small">Kumoa</button></form>');
    expect(page).toContain("Muista myös Google");
    expect(page).not.toContain(" data-poll=\"");
    // A day later the time carries its date.
    expect(await (await app.ask("GET", to.slice(5), OWNER, {}, NOW + 86_400_000)).text()).toContain("Verkossa 7.12. klo 14.32");
  });

  it("at the end of an offer: Share, and no Google reminder", async () => {
    const app = world();
    const to = location(await app.ask("POST", "offers/publish", OWNER, { id: OFFER, title: "Joulupullat", text: "Tuoreita.", from: "2026-12-07", to: "2026-12-13", language: "fi", photo: "", description: "", translations: "{}" }));
    await app.runLater();
    const page = await (await app.ask("GET", to.slice(5))).text();
    expect(page).toContain(`<a class="button quiet" href="/app/offers?done=published&amp;share=${OFFER}">Jaa myös somessa</a>`);
    expect(page).not.toContain("Muista myös Google");
  });

  it("after a failure: the earlier version is still live, what to do, and Try again with what was typed", async () => {
    const app = world({ build: "fails", studioEmail: "studio@example.test" });
    const to = location(await app.ask("POST", "hours", OWNER, hoursForm()));
    await app.runLater();
    expect(app.calls).toEqual(["start", "build", "fail"]);
    const page = await (await app.ask("GET", to.slice(5))).text();
    expect(page).toContain('<h1 class="headline" id="journey-title">Ei julkaistu</h1>');
    expect(page).toContain('<li class="stopped"><span class="step-mark" aria-hidden="true"><svg');
    expect(page).toContain('<span class="step-state">ei onnistunut</span>');
    expect(page).toContain("<strong>Sivustollasi näkyy yhä aiempi versio.</strong>");
    expect(page).toContain("Yritä uudelleen hetken kuluttua. Jos julkaisu ei vieläkään onnistu, ota yhteyttä: Studio &lt;TEST&gt;.");
    expect(page).toContain('href="mailto:studio@example.test"');
    // What was typed comes back from the phone into this form (the script); without it, the way back to the screen.
    expect(page).toContain('<form method="post" action="/app/hours" data-retry="typed"');
    expect(page).toMatch(/data-retry="typed" data-allowed="[^"]*\/app\/lunch\/publish[^"]*" data-slow hidden><button>Yritä uudelleen<\/button><\/form>/);
    expect(page).toContain('<a class="button quiet" href="/app/hours">Tee muutos uudelleen</a>');
    expect(page).toContain('<p class="hint" data-kept hidden>Muutoksesi on tallessa tässä puhelimessa.</p>');
    expect(page).not.toContain("Kumoa</button>");
  });

  it("after a failure of a one-tap publish: Try again works without the script", async () => {
    const app = world({ build: "fails" });
    const closed = location(await app.ask("POST", "hours/closed-today"));
    await app.runLater();
    expect(await (await app.ask("GET", closed.slice(5))).text()).toContain('<div class="retry"><form method="post" action="/app/hours/closed-today" data-slow><button>Yritä uudelleen</button></form></div>');
    const removed = location(await app.ask("POST", "offers/remove", OWNER, { id: OFFER }));
    await app.runLater();
    expect(await (await app.ask("GET", removed.slice(5))).text()).toContain(`<form method="post" action="/app/offers/remove" data-slow><input type="hidden" name="id" value="${OFFER}"><button>Yritä uudelleen</button></form>`);
  });

  it("says a publish has stopped once it has run longer than the server lets it, or vanished without an end", async () => {
    const app = world();
    const to = location(await app.ask("POST", "hours", OWNER, hoursForm()));
    expect(await (await app.ask("GET", to.slice(5), OWNER, {}, NOW + STOPPED_AFTER_MS - 1000)).text()).toContain("Muutosta julkaistaan");
    const late = await (await app.ask("GET", to.slice(5), OWNER, {}, NOW + STOPPED_AFTER_MS + 1000)).text();
    expect(late).toContain("Julkaisu ei valmistunut");
    expect(late).toContain("Emme saaneet vahvistusta siitä, että muutos on verkossa.");
    // Not "did not work": nobody knows whether it went live.
    expect(late).toContain('<span class="step-label">Rakennetaan</span><span class="step-state">ei vahvistusta</span>');
    expect(late).not.toContain("ei onnistunut");
    // The database no longer counts it as open (after ten minutes), and it never finished.
    app.setPublishing(false);
    expect(await (await app.ask("GET", to.slice(5))).text()).toContain("Julkaisu ei valmistunut");
  });

  it("speaks Swedish and English as well", async () => {
    const app = world();
    const to = location(await app.ask("POST", "hours", OWNER, hoursForm()));
    const sv = await (await app.ask("GET", to.slice(5), OWNER, {}, NOW, "sv")).text();
    expect(sv).toContain("Kontrolleras");
    expect(sv).toContain("Byggs");
    expect(sv).toContain("Du kan lämna sidan – publiceringen fortsätter");
    const en = await (await app.ask("GET", to.slice(5), OWNER, {}, NOW, "en")).text();
    expect(en).toContain("You can leave this page – publishing continues");
    await app.runLater();
    expect(await (await app.ask("GET", to.slice(5), OWNER, {}, NOW, "sv")).text()).toContain("Publicerad kl. 14.32");
    expect(await (await app.ask("GET", to.slice(5), OWNER, {}, NOW, "en")).text()).toContain("Live at 14:32");
  });
});

describe("the status JSON", () => {
  it("says the step, the sentence for a screen reader, and the block to show; Home asks only for the step", async () => {
    const app = world();
    const to = location(await app.ask("POST", "hours", OWNER, hoursForm()));
    const query = paramsOf(to).toString();
    const running = await app.ask("GET", `publish/status?${query}`);
    expect(running.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(running.headers.get("cache-control")).toBe("no-store");
    expect(running.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await running.json()).toMatchObject({ step: "building", said: "Muutosta julkaistaan", html: expect.stringContaining("Rakennetaan") });
    expect(await (await app.ask("GET", `publish/status?view=home&${query}`)).json()).toEqual({ step: "building" });
    await app.runLater();
    const done = (await (await app.ask("GET", `publish/status?${query}`)).json()) as { step: string; said: string; html: string };
    expect(done.step).toBe("live");
    expect(done.said).toBe("Verkossa klo 14.32. Muutos näkyy nyt sivustollasi.");
    expect(done.html).toContain('data-journey="live"');
  });

  it("only ever shows the signed-in client's own publish: not to a stranger, and nothing without a session", async () => {
    const app = world();
    const to = location(await app.ask("POST", "hours", OWNER, hoursForm()));
    const query = paramsOf(to).toString();
    await app.runLater();
    app.asked.length = 0;
    // The other client, with the owner's own link: its own state, never the owner's site or time.
    const json = await (await app.ask("GET", `publish/status?${query}`, STRANGER)).text();
    const page = await (await app.ask("GET", `publish?${query}`, STRANGER)).text();
    for (const seen of [json, page]) {
      expect(seen).not.toContain("kahvila.example.test/?a");
      expect(seen).not.toContain("14.32");
      expect(seen).not.toContain("Kahvila Rantala");
    }
    // Its own publish of Saturday is the first after the owner's marker: that is all it sees.
    expect(JSON.parse(json).html).toContain("Verkossa 5.12. klo 11.09");
    expect(page).toContain("https://toinen.example.test");
    // Following nothing, it shows its own latest: Saturday's.
    expect(await (await app.ask("GET", "publish", STRANGER)).text()).toContain("Verkossa 5.12. klo 11.09");
    expect(app.asked.every((who) => who === "stranger")).toBe(true);
    // Signed out: the JSON is not there at all, and the screen is the sign-in page.
    for (const as of [null, "f".repeat(64), "not-a-token"]) {
      const answer = await app.ask("GET", `publish/status?${query}`, as);
      expect(answer.status).toBe(404);
      expect(await answer.text()).toBe("Not found.");
      const screen = await (await app.ask("GET", `publish?${query}`, as)).text();
      expect(screen).toContain('action="/app/code"');
      expect(screen).not.toContain('class="journey');
    }
  });

  it("takes nothing from the link into the page but checked values", async () => {
    const app = world();
    const evil = `publish?from=${encodeURIComponent("hours\"><script>alert(1)</script>")}&id=${encodeURIComponent("<img src=x onerror=alert(1)>")}&after=${encodeURIComponent("1 or 1=1")}&t=-5&share=1`;
    const page = await (await app.ask("GET", evil)).text();
    expect(page).not.toContain("<script>alert");
    expect(page).not.toContain("<img src=x");
    expect(page).not.toContain("1 or 1=1");
    expect(followFrom(new URLSearchParams(evil.split("?")[1]))).toEqual({ from: null, after: null, startedAt: null, id: null, share: true });
    // The switch off: no status screen and no JSON.
    const off = await handleClientApp(new Request(`https://${HOST}/app/publish/status`, { headers: { cookie: `${SESSION_COOKIE}=${OWNER}` } }), ["publish", "status"], { enabled: false, store: null, now: () => new Date(NOW), nonce: "n", later: () => undefined });
    expect(off.status).toBe(404);
  });
});

describe("Home while a publish runs", () => {
  it("shows the steps, small, under the door sign, offers no second publish, and goes on by itself", async () => {
    const app = world();
    await app.ask("POST", "hours", OWNER, hoursForm());
    const home = await (await app.ask("GET", "")).text();
    const after = markerOf(app.state());
    expect(home).toContain(`<section class="journey compact" aria-labelledby="journey-title" data-poll="/app/publish/status?view=home&amp;after=${after}" data-home="/app?after=${after}">`);
    expect(home).toContain("Rakennetaan");
    expect(home).toContain("Voit poistua sivulta – julkaisu jatkuu");
    expect(home).toContain(`href="/app/publish?after=${after}"`);
    expect(home.indexOf('class="sign')).toBeLessThan(home.indexOf("journey compact"));
    // Neither the door sign nor Undo starts a second publish while one runs.
    expect(home).not.toContain('action="/app/hours/closed-today"');
    expect(home).not.toContain('action="/app/undo"');
    await app.runLater();
    // When it ends, the running block opens Home again with ?after=…: how it went, and Undo back in its place.
    const ended = await (await app.ask("GET", `?after=${after}`)).text();
    // Quiet (not the sign's pine): the door sign stays the one bold thing on Home.
    expect(ended).toMatch(/<section class="journey compact done" aria-labelledby="journey-title" data-journey="live"><h2 class="headline" id="journey-title"><svg aria-hidden="true" [^]*?<\/svg>Verkossa klo 14\.32<\/h2>/);
    expect(ended).toContain('action="/app/undo"');
    expect(ended).toContain('action="/app/hours/closed-today"');
    // Opened any other way, Home shows no block: Recent changes says the rest.
    expect(await (await app.ask("GET", "")).text()).not.toContain('class="journey');
  });

  it("says on Home how a publish that failed ended, with the way to the status screen", async () => {
    const app = world({ build: "fails" });
    await app.ask("POST", "hours", OWNER, hoursForm());
    const after = markerOf(app.state());
    await app.runLater();
    const ended = await (await app.ask("GET", `?after=${after}`)).text();
    expect(ended).toContain('<section class="journey compact failed"');
    expect(ended).toContain("Sivustollasi näkyy yhä aiempi versio.");
    expect(ended).toContain(`href="/app/publish?after=${after}"`);
    // Undo stays beside the change that is live (Saturday's), never beside the publish that failed.
    const rows = ended.split("<li>").slice(1);
    expect(rows[0]).toContain("Julkaisu ei onnistunut");
    expect(rows[0]).not.toContain("/app/undo");
    expect(rows[1]).toContain("Aukioloaikoja muutettiin");
    expect(rows[1]).toContain('action="/app/undo"');
  });
});

describe("which publish the screen follows", () => {
  const change = (at: string, more: Partial<Change> = {}): Change => ({ kind: "change", status: "published", at, by: null, ...more });
  const base = strangerState();
  const follow = (after: number | null, startedAt: number | null = null): Pick<Follow, "after" | "startedAt"> => ({ after, startedAt });

  it("is the first of the client's own to finish after the marker, whatever came before or after it", () => {
    const marker = Date.parse("2026-12-07T10:00:00Z");
    // A publish cut off earlier was closed as failed when this one opened: it is older than the marker.
    const changes = [change("2026-12-07T10:05:00Z", { by: "colleague" }), change("2026-12-07T10:03:00Z", { kind: "refresh" }), change("2026-12-07T10:01:00Z", { by: "me" }), change("2026-12-07T10:00:00.000000+00:00", { status: "failed" })];
    const journey = journeyOf({ ...base, changes }, follow(marker), NOW);
    expect(journey).toMatchObject({ step: "live", change: { by: "me" }, latest: false });
    expect(journeyOf({ ...base, changes: [change("2026-12-07T10:01:00Z", { status: "failed" }), ...changes.slice(3)] }, follow(marker), NOW)).toMatchObject({ step: "failed" });
  });

  it("says nothing it cannot know: a list that has moved on past it, or no publish at all", () => {
    const five = [5, 4, 3, 2, 1].map((minute) => change(`2026-12-07T10:0${minute}:00Z`));
    expect(journeyOf({ ...base, changes: five }, follow(Date.parse("2026-12-07T09:00:00Z")), NOW)).toEqual({ step: "none" });
    expect(journeyOf({ ...base, changes: [] }, follow(null), NOW)).toEqual({ step: "none" });
    // Home followed a nightly rebuild: it ended, and it was not the client's, so nothing is said (never "did not finish").
    expect(journeyOf({ ...base, changes: [change("2026-12-07T01:00:00Z", { kind: "refresh" })] }, follow(Date.parse("2026-12-06T12:00:00Z")), NOW)).toEqual({ step: "none" });
    expect(journeyOf({ ...base, publishing: true }, follow(null, NOW), NOW + STOPPED_AFTER_MS + 1)).toEqual({ step: "stopped" });
  });

  it("builds and reads its own address", () => {
    const followed: Follow = { from: "products/sold-out", after: 1796301125123, startedAt: NOW, id: "p1", share: false };
    const path = journeyPath(followed);
    expect(path).toBe(`/app/publish?from=products%2Fsold-out&t=${NOW}&after=1796301125123&id=p1`);
    expect(followFrom(paramsOf(path))).toEqual(followed);
  });
});

describe("every screen's script", () => {
  it("still parses with the journey's part in it, in every language", () => {
    const state = strangerState();
    for (const locale of APP_LOCALES) {
      const pages = [
        homePage({ locale, nonce: "n", state: { ...state, publishing: true }, today: "2026-12-07", iPhone: false, journey: homeJourney({ locale, state: { ...state, publishing: true }, after: null, now: new Date(NOW) }) }),
        publishStatusPage({ locale, nonce: "n", state, follow: { from: "hours", after: 0, startedAt: NOW, id: null, share: false }, journey: { step: "building" }, now: new Date(NOW), sendsToGoogle: false }),
      ];
      for (const page of pages) {
        const script = /<script nonce="n">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? "";
        expect(script).toContain("client-app-draft");
        expect(() => new Function(script), locale).not.toThrow();
        // One main heading.
        expect(page.match(/<h1[ >]/g) ?? [], locale).toHaveLength(1);
      }
    }
  });

  it("never says the client must keep the page open, and never calls anything invalid", () => {
    for (const locale of APP_LOCALES) {
      const words = JSON.stringify(PUBLISH_WORDS[locale]) + PUBLISH_WORDS[locale].failedWhat("S") + PUBLISH_WORDS[locale].liveAt("1", "2");
      expect(words.toLowerCase()).not.toMatch(/invalid|virheellinen|ogiltig|pidä sivu|håll sidan|keep the page/);
    }
  });
});
