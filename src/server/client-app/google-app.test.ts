/**
 * Google in the client app, at the request handler. With the switch off
 * nothing changes; with it on but no Google client, a notice; the owner
 * alone connects; a publish is a publish whatever Google answers; and no
 * token is ever in a page, a redirect or a cookie. Every name is an invented
 * TEST one.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { ClientContent, ClientHours } from "@/lib/client-app/hours";
import type { BuiltSite } from "@/server/site-builds/build";
import { handleClientApp, SESSION_COOKIE, type ClientAppDeps } from "./app";
import { homePage } from "./pages";
import type { ClientAppState, ClientAppStore } from "./contract";
import { clientGoogle, type ClientGoogle, type GoogleConfig, type GoogleDb, type StoredConnection } from "./google";
import { REVIEWS, SECOND, RANTALA, TEST_ACCESS_TOKEN, TEST_CODE, TEST_REFRESH_TOKEN, apiError, fakeGoogle, type FakeGoogleOptions } from "./google.fixtures";
import type { ClientPublishContext, ClientPublishDeps } from "./publish";

const config: GoogleConfig = { clientId: "test-client-id.apps.googleusercontent.com", clientSecret: "test-client-secret-value", key: randomBytes(32) };
const OWNER = "a".repeat(64);
const STAFF = "b".repeat(64);
const NOW = "2026-12-07T08:00:00Z";
const HOST = "studio.example.test";
const day = { open: "07:00", close: "15:00" };
const hours: ClientHours = { week: { mon: null, tue: day, wed: day, thu: day, fri: day, sat: day, sun: null }, exceptions: [] };

/** The status screen a publish answers with, for a publish started from `from`. */
const journey = (from: string) => new RegExp(`^/app/publish\\?from=${encodeURIComponent(from)}&t=\\d+&after=\\d+`);

const stateOf = (role: "owner" | "staff", more: Partial<ClientAppState> = {}): ClientAppState => ({
  user: { email: `${role}@kahvila.example.test`, role },
  client: "Kahvila Rantala (TEST)",
  studio: "Studio (TEST)",
  studioEmail: null,
  site: { url: "https://kahvila.example.test", locale: "fi", locales: ["fi"], specHours: null },
  publishingEnabled: true,
  publishing: false,
  hours,
  offers: [],
  products: {},
  lunch: null,
  shopRead: null,
  canUndo: true,
  changes: [],
  staff: null,
  ...more,
});

/** A whole app in memory: a store whose publishes succeed, one client's Google row, and the stand-in for Google. */
function world(options: FakeGoogleOptions = {}, google: "off" | "soon" | "on" = "on") {
  const net = fakeGoogle(options);
  const published: ClientContent[] = [];
  const notes: unknown[] = [];
  let live: ClientContent = { hours };
  let row: (Omit<StoredConnection, "clientId" | "role" | "connected"> & { refreshToken: string }) | null = null;
  // What the site's own text says of the hours, and what an Undo goes back to (by default, nothing changes).
  let specHours: Record<string, string> | null = null;
  let undoTo: ClientContent | null = null;
  const roleOf = (token: string) => (token === OWNER ? ("owner" as const) : token === STAFF ? ("staff" as const) : null);
  const context = { publishId: "publish-1", studioId: "studio", clientId: "client-rantala", clientName: "Kahvila Rantala (TEST)", projectId: "11111111-2222-4333-8444-555555555555", specVersion: 3, spec: {}, content: null, hostingProject: "prj_site", domain: "kahvila.example.test", address: "https://kahvila.example.test", formKey: "form-key", approval: null, publishedOn: "2026-11-21", images: [], documents: [] } satisfies ClientPublishContext;
  const publishing: ClientPublishDeps = {
    startChange: async (_token, content) => {
      published.push(content);
      live = { ...live, ...content };
      return { ok: true, context };
    },
    startUndo: async () => {
      if (undoTo) live = undoTo;
      return { ok: true, context };
    },
    startRefresh: async () => ({ ok: true, context }),
    build: async () => ({ files: [{ path: "index.html", body: new TextEncoder().encode("<h1>Kahvila</h1>"), contentType: "text/html" }] }) as BuiltSite,
    hosting: { upload: async (body) => ({ sha: `sha-${body.byteLength}`, size: body.byteLength }), deploy: async (_name, _files, projectId) => ({ id: "dpl_new", url: "https://new.example.test", projectId: projectId ?? "", readyState: "READY" }), waitReady: async () => undefined, promote: async () => undefined },
    finish: async () => ({ ok: true }),
    fail: async () => null,
    now: () => Date.parse(NOW),
  };
  const store = {
    state: async (token: string) => (roleOf(token) ? stateOf(roleOf(token)!, { hours: live.hours ?? null, offers: live.offers ?? [], site: { url: "https://kahvila.example.test", locale: "fi", locales: ["fi"], specHours } }) : null),
    publishing: () => publishing,
    translate: async () => ({ ok: true, languages: {} }),
  } as unknown as ClientAppStore;
  const db: GoogleDb = {
    connection: async (token) => (roleOf(token) ? { clientId: "client-rantala", role: roleOf(token)!, connected: Boolean(row), refreshToken: row?.refreshToken ?? null, account: row?.account ?? null, location: row?.location ?? null, locationTitle: row?.locationTitle ?? null, broken: row?.broken ?? false, hoursSentAt: row?.hoursSentAt ?? null, hoursError: row?.hoursError ?? null, posts: row?.posts ?? {} } : null),
    connect: async (token, sealed) => {
      if (roleOf(token) !== "owner") return false;
      row = { refreshToken: sealed, account: null, location: null, locationTitle: null, broken: false, hoursSentAt: null, hoursError: null, posts: {} };
      return true;
    },
    choose: async (token, account, location, title) => {
      if (roleOf(token) !== "owner" || !row) return false;
      Object.assign(row, { account, location, locationTitle: title });
      return true;
    },
    disconnect: async (token) => {
      if (roleOf(token) !== "owner" || !row) return false;
      row = null;
      return true;
    },
    use: async () => (row ? "ok" : "refused"),
    note: async (_token, note) => {
      notes.push(note);
      if (!row) return;
      if (note.broken) row.broken = true;
      if (note.what === "hours") Object.assign(row, note.ok ? { hoursSentAt: NOW, hoursError: null } : { hoursError: note.reason ?? "failed" });
      if (note.what === "post" && note.ok && note.post) row.posts[note.offer] = note.post;
      if (note.what === "post_removed" && note.ok) delete row.posts[note.offer];
    },
  };
  const connection: ClientGoogle | null = google === "off" ? null : clientGoogle({ config: google === "soon" ? null : config, fetch: net.fetch, now: () => new Date(NOW), db });
  const seen: string[] = [];
  // Work after the answer (the publish's build and hosting, then Google) runs before the test looks, as it would on the server.
  const pending: Promise<unknown>[] = [];
  async function ask(method: "GET" | "POST", path: string, as: string | null = OWNER, form: Record<string, string> = {}): Promise<Response> {
    const headers: Record<string, string> = { host: HOST, "accept-language": "fi" };
    if (as) headers.cookie = `${SESSION_COOKIE}=${as}`;
    if (method === "POST") Object.assign(headers, { origin: `https://${HOST}`, "content-type": "application/x-www-form-urlencoded" });
    const request = new Request(`https://${HOST}/app${path ? `/${path}` : ""}`, { method, headers, body: method === "POST" ? new URLSearchParams(form).toString() : undefined });
    const deps: ClientAppDeps = { enabled: true, store, now: () => new Date(NOW), nonce: "n", later: (work) => void pending.push(work()), origin: `https://${HOST}`, google: connection };
    const response = await handleClientApp(request, path.split("?")[0].split("/").filter(Boolean), deps);
    await Promise.all(pending.splice(0));
    // Everything a browser gets: the page, where it is sent, and its cookies.
    seen.push(`${response.headers.get("location") ?? ""}\n${response.headers.get("set-cookie") ?? ""}\n${await response.clone().text()}`);
    return response;
  }
  /** The owner connects: out to Google with the app's state, and back with a code. */
  async function connect(as = OWNER): Promise<Response> {
    const out = await ask("GET", "google/connect", as);
    const state = new URL(out.headers.get("location")!).searchParams.get("state")!;
    return ask("GET", `google/callback?code=${encodeURIComponent(TEST_CODE)}&state=${encodeURIComponent(state)}`, as);
  }
  return {
    ask, connect, net, published, notes, seen, row: () => row,
    siteSays: (text: Record<string, string>) => { specHours = text; },
    undoGoesTo: (content: ClientContent) => { undoTo = content; },
  };
}

describe("with the Google switch off", () => {
  it("there is no Google screen, link or request, and a publish is as it was", async () => {
    const off = world({}, "off");
    for (const path of ["google", "google/connect", "google/callback?code=x&state=y", "reviews"]) expect((await off.ask("GET", path)).status, path).toBe(404);
    for (const path of ["google/location", "google/disconnect", "google/send-hours"]) expect((await off.ask("POST", path)).status, path).toBe(404);
    const home = await (await off.ask("GET", "?done=published&google=sent")).text();
    expect(home).not.toContain("/app/google");
    expect(home).not.toContain("/app/reviews");
    // The reminder to update Google by hand is still there, as before.
    expect(home).toContain("Muista myös Google");
    const done = await off.ask("POST", "hours", OWNER, { tue_open: "08:00", tue_close: "16:00", mon_closed: "1", wed_closed: "1", thu_closed: "1", fri_closed: "1", sat_closed: "1", sun_closed: "1" });
    expect(done.headers.get("location")).toMatch(journey("hours"));
    expect(off.published).toHaveLength(1);
    expect(off.net.requests).toEqual([]);
    expect(await (await off.ask("GET", "offers")).text()).not.toContain('name="google"');
  });
});

describe("with the switch on and no Google client configured", () => {
  it("the owner's screen says coming soon, and nothing else of Google exists", async () => {
    const soon = world({}, "soon");
    const page = await soon.ask("GET", "google");
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Tulossa pian");
    expect((await soon.ask("GET", "google/connect")).status).toBe(404);
    expect((await soon.ask("GET", "reviews")).status).toBe(404);
    expect((await soon.ask("POST", "google/send-hours")).status).toBe(404);
    expect((await soon.ask("GET", "google", STAFF)).status).toBe(404);
    const done = await soon.ask("POST", "hours/closed-today");
    expect(done.headers.get("location")).toMatch(journey("hours/closed-today"));
    expect(soon.net.requests).toEqual([]);
  });
});

describe("the door sign on Home", () => {
  it("closes today with one tap, then offers to open again, and opening again takes only today's closing away", async () => {
    const off = world({}, "off");
    // Monday is closed every week in these hours: nothing to close, and nothing to open again.
    const before = await (await off.ask("GET", "")).text();
    expect(before).not.toContain('action="/app/hours/open-today"');
    expect(before).not.toContain('action="/app/hours/closed-today"');

    expect((await off.ask("POST", "hours/closed-today")).headers.get("location")).toMatch(journey("hours/closed-today"));
    const closed = await (await off.ask("GET", "")).text();
    expect(closed).toContain('action="/app/hours/open-today"');
    expect(closed).toContain("Avoinna taas tänään");

    expect((await off.ask("POST", "hours/open-today")).headers.get("location")).toMatch(journey("hours/open-today"));
    const last = off.published.at(-1)!;
    expect(last.hours!.exceptions.some((exception) => exception.from === "2026-12-07" && exception.to === "2026-12-07")).toBe(false);
    expect(last.hours!.week).toEqual(hours.week);
    const opened = await (await off.ask("GET", "")).text();
    expect(opened).not.toContain('action="/app/hours/open-today"');
  });

  it("on an open day offers to close today, in the sign's own block, and offers nothing when told not to", () => {
    const open = homePage({ locale: "fi", nonce: "n", state: stateOf("owner"), today: "2026-12-08", iPhone: false, canCloseToday: true });
    expect(open).toContain('<section class="sign open"');
    expect(open).toMatch(/<form method="post" action="\/app\/hours\/closed-today" data-slow><button class="sign-action">Suljettu tänään<\/button><\/form>\s*<\/section>/);
    const not = homePage({ locale: "fi", nonce: "n", state: stateOf("owner"), today: "2026-12-08", iPhone: false });
    expect(not).not.toContain('action="/app/hours/closed-today"');
    expect(not).not.toContain('action="/app/hours/open-today"');
  });
});

describe("connecting from the app", () => {
  it("takes the owner to Google and back, chooses the one location, and shows no token anywhere", async () => {
    const on = world();
    const before = await (await on.ask("GET", "google")).text();
    expect(before).toContain('href="/app/google/connect"');
    expect(before).toContain("Emme tallenna arvosteluja");
    const out = await on.ask("GET", "google/connect");
    expect(out.status).toBe(303);
    const to = new URL(out.headers.get("location")!);
    expect(to.origin).toBe("https://accounts.google.com");
    expect(to.searchParams.get("redirect_uri")).toBe("https://studio.example.test/app/google/callback");
    const back = await on.connect();
    expect(back.headers.get("location")).toBe("/app/google?done=connected");
    const page = await (await on.ask("GET", "google?done=connected")).text();
    expect(page).toContain("Yhdistetty: Kahvila Rantala (TEST)");
    const home = await (await on.ask("GET", "")).text();
    expect(home).toContain("Yhdistetty: Kahvila Rantala (TEST)");
    expect(home).toContain('action="/app/google/send-hours"');
    for (const secret of [TEST_REFRESH_TOKEN, TEST_ACCESS_TOKEN, config.clientSecret, TEST_CODE, on.row()!.refreshToken]) expect(on.seen.join("\n").includes(secret), secret.slice(0, 12)).toBe(false);
  });

  it("lets the owner choose among several locations, and takes no location Google does not list", async () => {
    const on = world({ locations: [RANTALA, SECOND] });
    await on.connect();
    const page = await (await on.ask("GET", "google")).text();
    expect(page).toContain('value="accounts/111/locations/222"');
    expect(page).toContain("Satamakatu 2, 20100 Turku");
    for (const location of ["accounts/999/locations/888", "accounts/111/locations/888", "locations/222", "accounts/111/locations/222/x", ""]) {
      const refused = await on.ask("POST", "google/location", OWNER, { location });
      expect(refused.headers.get("location"), location).toBe("/app/google?problem=not_found");
    }
    expect(on.row()!.location).toBeNull();
    expect((await on.ask("POST", "google/location", OWNER, { location: "accounts/111/locations/333" })).headers.get("location")).toBe("/app/google?done=chosen");
    expect(on.row()).toMatchObject({ location: "locations/333", locationTitle: "Kahvila Rantala, satama (TEST)" });
  });

  it("is the owner's alone: staff have no screen, cannot connect, come back from Google, choose or disconnect", async () => {
    const on = world();
    for (const path of ["google", "google/connect", "google/callback?code=x&state=y"]) expect((await on.ask("GET", path, STAFF)).status, path).toBe(404);
    await on.connect();
    for (const path of ["google/location", "google/disconnect"]) expect((await on.ask("POST", path, STAFF, { location: "accounts/111/locations/222" })).status, path).toBe(404);
    expect(on.row()).not.toBeNull();
    // Signed out: the sign-in page, or back to it. Never the connection.
    expect(await (await on.ask("GET", "google", null)).text()).toContain('action="/app/code"');
    expect((await on.ask("GET", `google/callback?code=${TEST_CODE}&state=x`, null)).headers.get("location")).toBe("/app");
    expect((await on.ask("POST", "google/disconnect", null)).headers.get("location")).toBe("/app");
    expect(on.row()).not.toBeNull();
  });

  it("refuses a callback whose state was not made in this session, and one Google sent back as denied", async () => {
    const on = world();
    const bad = await on.ask("GET", `google/callback?code=${TEST_CODE}&state=1.2.3`);
    expect(bad.headers.get("location")).toBe("/app/google?problem=state");
    expect(on.net.requests).toEqual([]);
    expect(await (await on.ask("GET", "google?problem=state")).text()).toContain("Yhdistäminen keskeytyi");
    const out = await on.ask("GET", "google/connect");
    const state = new URL(out.headers.get("location")!).searchParams.get("state")!;
    expect((await on.ask("GET", `google/callback?error=access_denied&state=${encodeURIComponent(state)}`)).headers.get("location")).toBe("/app/google?problem=denied");
    expect(on.row()).toBeNull();
    // A made-up problem in the link is no sentence at all, and never a crash.
    expect((await on.ask("GET", "google?problem=constructor")).status).toBe(200);
  });

  it("disconnects: the row is gone, Google is told, and the app is as before connecting", async () => {
    const on = world();
    await on.connect();
    expect((await on.ask("POST", "google/disconnect")).headers.get("location")).toBe("/app/google?done=disconnected");
    expect(on.row()).toBeNull();
    expect(on.net.requests.at(-1)!.step).toBe("revoke");
    expect(await (await on.ask("GET", "google?done=disconnected")).text()).toContain("Yhteys Googleen on katkaistu.");
    expect((await on.ask("GET", "reviews")).status).toBe(404);
  });
});

describe("publishing the hours with Google connected", () => {
  const form = { tue_open: "08:00", tue_close: "16:00", mon_closed: "1", wed_closed: "1", thu_closed: "1", fri_closed: "1", sat_closed: "1", sun_closed: "1" };

  it("sends the published hours to Google after the publish, and Home says so", async () => {
    const on = world();
    await on.connect();
    on.net.requests.length = 0;
    const done = await on.ask("POST", "hours", STAFF, form);
    expect(done.headers.get("location")).toMatch(journey("hours"));
    expect(on.net.requests.map((request) => request.step)).toEqual(["refresh", "patch"]);
    expect(JSON.parse(on.net.requests[1].body).regularHours.periods).toEqual([{ openDay: "TUESDAY", openTime: { hours: 8, minutes: 0 }, closeDay: "TUESDAY", closeTime: { hours: 16, minutes: 0 } }]);
    expect(on.notes).toEqual([{ what: "hours", ok: true }]);
    const home = await (await on.ask("GET", "?done=published", STAFF)).text();
    expect(home).toContain("Aukioloajat lähetetty Googleen ✓");
    // The app sent them itself: no reminder to do it by hand.
    expect(home).not.toContain("Muista myös Google");
  });

  it("publishes the site all the same when Google refuses, fails or does not answer, and says which", async () => {
    const cases: FakeGoogleOptions[] = [{ fail: { patch: apiError(403, "PERMISSION_DENIED", "The caller does not have permission") } }, { fail: { patch: { status: 500, body: "boom" } } }, { fail: { refresh: { status: 500, body: "boom" } } }];
    for (const options of cases) {
      const on = world();
      await on.connect();
      Object.assign(on.net.options, options);
      const done = await on.ask("POST", "hours", OWNER, form);
      expect(done.headers.get("location")).toMatch(journey("hours"));
      expect(on.published).toHaveLength(1);
      expect(on.notes.at(-1)).toMatchObject({ what: "hours", ok: false });
      const home = await (await on.ask("GET", "?done=published")).text();
      expect(home).toContain("Aukioloajat eivät menneet Googleen. Sivustosi on päivitetty.");
      expect(home).toContain('action="/app/google/send-hours"');
    }
    const down = world();
    await down.connect();
    down.net.options.down = true;
    expect((await down.ask("POST", "hours/closed-today")).headers.get("location")).toMatch(journey("hours/closed-today"));
    expect((await down.ask("POST", "undo")).headers.get("location")).toMatch(journey("undo"));
  });

  it("after an Undo back to the site's own hours, sends the week the site's text says, and nothing when it cannot be read", async () => {
    const back = world();
    await back.connect();
    back.siteSays({ fi: "Ti–La 7–15" });
    back.undoGoesTo({});
    back.net.requests.length = 0;
    expect((await back.ask("POST", "undo")).headers.get("location")).toMatch(journey("undo"));
    const patch = back.net.requests.find((request) => request.step === "patch");
    expect(patch).toBeDefined();
    const sent = JSON.parse(patch!.body) as { regularHours: { periods: { openDay: string }[] } };
    expect(sent.regularHours.periods.map((period) => period.openDay)).toEqual(["TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"]);

    const unread = world();
    await unread.connect();
    unread.siteSays({ fi: "Soita ja kysy" });
    unread.undoGoesTo({});
    unread.net.requests.length = 0;
    expect((await unread.ask("POST", "undo")).headers.get("location")).toMatch(journey("undo"));
    expect(unread.net.requests.some((request) => request.step === "patch")).toBe(false);
  });

  it("sends nothing to Google when the publish itself is refused", async () => {
    const on = world();
    await on.connect();
    on.net.requests.length = 0;
    const refused = await on.ask("POST", "hours", OWNER, { tue_open: "16:00", tue_close: "08:00" });
    expect(refused.status).toBe(422);
    expect(on.net.requests).toEqual([]);
  });

  it("sends the live hours again when asked, staff included, and tells how it went", async () => {
    const on = world({ fail: { patch: apiError(429, "RESOURCE_EXHAUSTED", "Quota exceeded") } });
    await on.connect();
    const failed = await on.ask("POST", "google/send-hours", STAFF);
    expect(failed.headers.get("location")).toBe("/app?google=busy");
    expect(await (await on.ask("GET", "?google=busy", STAFF)).text()).toContain("Google on juuri nyt ruuhkainen.");
    on.net.options.fail = {};
    expect((await on.ask("POST", "google/send-hours", STAFF)).headers.get("location")).toBe("/app?google=sent");
    expect(await (await on.ask("GET", "?google=sent", STAFF)).text()).toContain("Lähetetty Googleen ✓");
    expect((await on.ask("GET", "?google=constructor")).status).toBe(200);
  });

  it("tells everyone when the connection has stopped working, and only the owner how to mend it", async () => {
    const on = world();
    await on.connect();
    on.net.options.refreshToken = null;
    expect((await on.ask("POST", "hours", OWNER, form)).headers.get("location")).toMatch(journey("hours"));
    expect(on.row()!.broken).toBe(true);
    const owner = await (await on.ask("GET", "")).text();
    expect(owner).toContain("Yhteys Googleen ei enää toimi. Yhdistä uudelleen.");
    expect(owner).toContain('href="/app/google"');
    const staff = await (await on.ask("GET", "", STAFF)).text();
    expect(staff).toContain("Omistajan pitää yhdistää Google uudelleen.");
    expect(staff).not.toContain('href="/app/google"');
  });
});

describe("an offer with the Google tick", () => {
  const offer = { id: "33333333-3333-4333-8333-333333333331", title: "Laskiaispullat koko viikon", text: "Tuoreita joka aamu.", from: "2026-12-07", to: "2026-12-13", language: "fi", photo: "", description: "", translations: "{}" };

  it("shows the tick only when Google is connected, posts only when it is ticked, and removes the post with the offer", async () => {
    const on = world();
    expect(await (await on.ask("POST", "offers/preview", OWNER, offer)).text()).not.toContain('name="google"');
    await on.connect();
    expect(await (await on.ask("POST", "offers/preview", OWNER, offer)).text()).toContain('<input type="checkbox" name="google" value="1"> Julkaise myös Googlessa');
    on.net.requests.length = 0;
    // Not ticked: the site only.
    expect((await on.ask("POST", "offers/publish", OWNER, offer)).headers.get("location")).toMatch(new RegExp(`${journey("offers/publish").source}&id=${offer.id}&share=1$`));
    expect(on.net.requests).toEqual([]);
    // Ticked: the post goes after the answer, once the site is live, and the offer's row says so.
    const ticked = await on.ask("POST", "offers/publish", OWNER, { ...offer, google: "1" });
    expect(ticked.headers.get("location")).toMatch(journey("offers/publish"));
    expect(on.net.requests.at(-1)).toMatchObject({ step: "post", url: "https://mybusiness.googleapis.com/v4/accounts/111/locations/222/localPosts" });
    expect(await (await on.ask("GET", `offers?done=published&share=${offer.id}`)).text()).toContain("myös Googlessa");
    expect((await on.ask("POST", "offers/remove", OWNER, { id: offer.id })).headers.get("location")).toMatch(new RegExp(`${journey("offers/remove").source}&id=${offer.id}$`));
    expect(on.net.requests.at(-1)!.step).toBe("delete");
    expect(on.row()!.posts).toEqual({});
  });

  it("publishes the offer on the site whatever Google answers, and never calls a post that did not go one on Google", async () => {
    const on = world({ fail: { post: apiError(400, "INVALID_ARGUMENT", "Request contains an invalid argument.") } });
    await on.connect();
    const done = await on.ask("POST", "offers/publish", OWNER, { ...offer, google: "1" });
    expect(done.headers.get("location")).toMatch(journey("offers/publish"));
    expect(on.published).toHaveLength(1);
    expect(on.notes.at(-1)).toMatchObject({ what: "post", ok: false });
    // The post's own answer comes after the answer to the client, so it is no note on the page any more (see the report):
    // the offer's row simply does not say it is on Google.
    const page = await (await on.ask("GET", `offers?done=published&share=${offer.id}`)).text();
    expect(page).toContain("Laskiaispullat koko viikon");
    expect(page).not.toContain("myös Googlessa");
  });
});

describe("the Reviews screen", () => {
  it("shows the latest reviews as text, with a link to answer on Google", async () => {
    const on = world();
    expect((await on.ask("GET", "reviews")).status).toBe(404);
    await on.connect();
    const page = await (await on.ask("GET", "reviews", STAFF)).text();
    expect(page).toContain("Keskiarvo 4,6 / 5 · 31 arvostelua");
    expect(page).toContain("Maija Testinen (TEST)");
    expect(page).toContain('aria-label="5 / 5 tähteä"');
    expect(page).toContain("Olet vastannut");
    expect(page).toContain("Nimetön");
    // A reviewer's text is text.
    expect(page).toContain("Paras pulla &lt;b&gt;ikinä&lt;/b&gt;!");
    expect(page).not.toContain("<b>ikinä</b>");
    expect(page).toContain('href="https://business.google.com/"');
    // The reviewer's picture is another site's file: not shown, not asked for.
    expect(page).not.toContain(REVIEWS.reviews[0].reviewer.profilePhotoUrl!);
    expect(page.match(/<h1[ >]/g)).toHaveLength(1);
  });

  it("says why in words when Google does not give them", async () => {
    const on = world({ fail: { reviews: apiError(403, "PERMISSION_DENIED", "Google My Business API has not been used in project 1") } });
    await on.connect();
    const page = await on.ask("GET", "reviews");
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Google ei antanut lupaa tähän.");
  });
});
