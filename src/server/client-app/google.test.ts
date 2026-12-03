/**
 * The client app's Google connection, without a database or a network: a
 * stand-in for Google that answers in the documented shapes
 * (google.fixtures.ts) and a database kept in memory. What must hold: a
 * token never leaves the server's hands or opens for another client; only a
 * state made in the same session connects; only a location Google lists is
 * chosen; every request is the documented one; and whatever Google does,
 * the answer is one in words and never an exception.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GOOGLE_SCOPE } from "@/lib/client-app/google";
import type { ClientHours } from "@/lib/client-app/hours";
import type { ClientOffer } from "@/lib/client-app/offers";
import { checkState, clientGoogle, openToken, sealToken, signState, type GoogleConfig, type GoogleDb, type GoogleNote, type StoredConnection } from "./google";
import { RANTALA, SECOND, TEST_ACCESS_TOKEN, TEST_CODE, TEST_REFRESH_TOKEN, apiError, fakeGoogle, type FakeGoogleOptions } from "./google.fixtures";

const config: GoogleConfig = { clientId: "test-client-id.apps.googleusercontent.com", clientSecret: "test-client-secret-value", key: randomBytes(32) };
const OWNER = "a".repeat(64);
const STAFF = "b".repeat(64);
const OTHER_OWNER = "c".repeat(64);
const ORIGIN = "https://studio.example.test";
const NOW = new Date("2026-12-07T08:00:00Z");
const day = { open: "07:00", close: "15:00" };
const hours: ClientHours = { week: { mon: null, tue: day, wed: day, thu: day, fri: day, sat: day, sun: null }, exceptions: [{ from: "2026-12-24", to: "2026-12-25", hours: null }] };
const offer: ClientOffer = { id: "33333333-3333-4333-8333-333333333331", from: "2026-12-07", to: "2026-12-13", language: "fi", words: { fi: { title: "Laskiaispullat koko viikon", text: "Tuoreita joka aamu." } } };

interface Row {
  refreshToken: string;
  account: string | null;
  location: string | null;
  locationTitle: string | null;
  broken: boolean;
  hoursSentAt: string | null;
  hoursError: string | null;
  posts: Record<string, string>;
  sent: number;
  read: number;
}

/** A database in memory, with the rules of the real one: a session finds its own client, and only an owner connects. */
function memory() {
  const users: Record<string, { clientId: string; role: "owner" | "staff" }> = { [OWNER]: { clientId: "client-rantala", role: "owner" }, [STAFF]: { clientId: "client-rantala", role: "staff" }, [OTHER_OWNER]: { clientId: "client-axivo", role: "owner" } };
  const rows = new Map<string, Row>();
  const notes: { client: string; note: GoogleNote }[] = [];
  const db: GoogleDb = {
    connection: async (token) => {
      const user = users[token];
      if (!user) return null;
      const row = rows.get(user.clientId);
      return { clientId: user.clientId, role: user.role, connected: Boolean(row), refreshToken: row?.refreshToken ?? null, account: row?.account ?? null, location: row?.location ?? null, locationTitle: row?.locationTitle ?? null, broken: row?.broken ?? false, hoursSentAt: row?.hoursSentAt ?? null, hoursError: row?.hoursError ?? null, posts: row?.posts ?? {} } satisfies StoredConnection;
    },
    connect: async (token, sealed) => {
      const user = users[token];
      if (user?.role !== "owner") return false;
      rows.set(user.clientId, { refreshToken: sealed, account: null, location: null, locationTitle: null, broken: false, hoursSentAt: null, hoursError: null, posts: {}, sent: 0, read: 0 });
      return true;
    },
    choose: async (token, account, location, title) => {
      const user = users[token];
      const row = user?.role === "owner" ? rows.get(user.clientId) : undefined;
      if (!row) return false;
      Object.assign(row, { account, location, locationTitle: title });
      return true;
    },
    disconnect: async (token) => {
      const user = users[token];
      return user?.role === "owner" ? rows.delete(user.clientId) : false;
    },
    use: async (token, kind) => {
      const row = users[token] ? rows.get(users[token].clientId) : undefined;
      if (!row) return "refused";
      if ((kind === "send" && row.sent >= 60) || (kind === "read" && row.read >= 300)) return "limit";
      if (kind === "send") row.sent++;
      else row.read++;
      return "ok";
    },
    note: async (token, note) => {
      const user = users[token];
      const row = user ? rows.get(user.clientId) : undefined;
      if (!user || !row) return;
      notes.push({ client: user.clientId, note });
      if (note.broken) row.broken = true;
      if (note.what === "hours") Object.assign(row, note.ok ? { hoursSentAt: NOW.toISOString(), hoursError: null } : { hoursError: note.reason ?? "failed" });
      if (note.what === "post" && note.ok && note.post) row.posts[note.offer] = note.post;
      if (note.what === "post_removed" && note.ok) delete row.posts[note.offer];
    },
  };
  return { db, rows, notes };
}

function setup(options: FakeGoogleOptions = {}, configured: GoogleConfig | null = config) {
  const store = memory();
  const net = fakeGoogle(options);
  const google = clientGoogle({ config: configured, fetch: net.fetch, now: () => NOW, db: store.db });
  /** The owner goes to Google and comes back with a code. */
  const connect = async (token = OWNER) => {
    const state = new URL(google.authUrl(token, ORIGIN)!).searchParams.get("state")!;
    return google.connect(token, ORIGIN, { code: TEST_CODE, state, error: "" });
  };
  return { ...store, net, google, connect };
}

/** Everything that is kept or shown: no token may be in it. */
const kept = (made: ReturnType<typeof setup>, ...more: unknown[]) => JSON.stringify([[...made.rows.entries()], made.notes, ...more]);

describe("the refresh token at rest", () => {
  it("is encrypted, opens for its own client only, and not when anything in it is changed", () => {
    const sealed = sealToken(config.key, "client-rantala", TEST_REFRESH_TOKEN);
    expect(sealed).toMatch(/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$/);
    expect(sealed).not.toContain(TEST_REFRESH_TOKEN);
    expect(openToken(config.key, "client-rantala", sealed)).toBe(TEST_REFRESH_TOKEN);
    // Another client, another key, a changed value: nothing.
    expect(openToken(config.key, "client-axivo", sealed)).toBeNull();
    expect(openToken(randomBytes(32), "client-rantala", sealed)).toBeNull();
    const [version, iv, tag, text] = sealed.split(".");
    expect(openToken(config.key, "client-rantala", [version, iv, tag, `${text.slice(0, -2)}AA`].join("."))).toBeNull();
    expect(openToken(config.key, "client-rantala", [version, iv, "A".repeat(22), text].join("."))).toBeNull();
    for (const junk of [null, "", "v1.a.b", TEST_REFRESH_TOKEN, "v2.a.b.c"]) expect(openToken(config.key, "client-rantala", junk)).toBeNull();
    // The same token twice is not the same text twice.
    expect(sealToken(config.key, "client-rantala", TEST_REFRESH_TOKEN)).not.toBe(sealed);
  });
});

describe("the state that goes to Google and back", () => {
  it("is good for the session it was made in, for ten minutes, and for nothing else", () => {
    const state = signState(config.key, OWNER, NOW);
    expect(checkState(config.key, OWNER, state, NOW)).toBe(true);
    expect(checkState(config.key, OWNER, state, new Date(NOW.getTime() + 9 * 60_000))).toBe(true);
    expect(checkState(config.key, OWNER, state, new Date(NOW.getTime() + 11 * 60_000))).toBe(false);
    // Another session's state: someone who starts connecting themselves cannot finish it in the owner's session.
    expect(checkState(config.key, OTHER_OWNER, state, NOW)).toBe(false);
    expect(checkState(randomBytes(32), OWNER, state, NOW)).toBe(false);
    const [expires, nonce, mac] = state.split(".");
    // A later expiry written into it does not hold.
    expect(checkState(config.key, OWNER, [String(Number(expires) + 3_600_000), nonce, mac].join("."), new Date(NOW.getTime() + 11 * 60_000))).toBe(false);
    for (const junk of ["", "a.b.c", `${expires}.${nonce}`, `${expires}.${nonce}.`, "constructor"]) expect(checkState(config.key, OWNER, junk, NOW)).toBe(false);
    // The session's token is not in it.
    expect(state).not.toContain(OWNER);
  });
});

describe("connecting", () => {
  it("sends the owner to Google asking for the one right, offline, with the app's own address to come back to", () => {
    const { google } = setup();
    const url = new URL(google.authUrl(OWNER, ORIGIN)!);
    expect(`${url.origin}${url.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: config.clientId, redirect_uri: "https://studio.example.test/app/google/callback", response_type: "code", scope: GOOGLE_SCOPE, access_type: "offline", prompt: "consent" });
    expect(url.href).not.toContain(config.clientSecret);
  });

  it("exchanges the code, keeps the refresh token encrypted, and chooses the location when the profile has one", async () => {
    const made = setup();
    expect(await made.connect()).toBe("ok");
    const exchange = made.net.requests[0];
    expect(exchange).toMatchObject({ step: "code", method: "POST", url: "https://oauth2.googleapis.com/token" });
    expect(Object.fromEntries(new URLSearchParams(exchange.body))).toEqual({ code: TEST_CODE, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: "https://studio.example.test/app/google/callback", grant_type: "authorization_code" });
    const row = made.rows.get("client-rantala")!;
    expect(openToken(config.key, "client-rantala", row.refreshToken)).toBe(TEST_REFRESH_TOKEN);
    expect(row).toMatchObject({ account: "accounts/111", location: "locations/222", locationTitle: "Kahvila Rantala (TEST)" });
    expect(await made.google.status(OWNER)).toEqual({ connected: true, broken: false, location: { title: "Kahvila Rantala (TEST)" }, hours: { sentAt: null, error: null }, posted: [] });
    // Neither token is in anything that is kept or shown.
    const all = kept(made, await made.google.status(OWNER), await made.google.status(STAFF));
    expect(all).not.toContain(TEST_REFRESH_TOKEN);
    expect(all).not.toContain(TEST_ACCESS_TOKEN);
    // The other client has nothing.
    expect(await made.google.status(OTHER_OWNER)).toEqual({ connected: false });
  });

  it("leaves the choice to the owner when the profile has several locations, and takes only one Google lists", async () => {
    const made = setup({ locations: [RANTALA, SECOND] });
    expect(await made.connect()).toBe("ok");
    expect((await made.google.status(OWNER))).toMatchObject({ connected: true, location: null });
    const listed = await made.google.locations(OWNER);
    expect(listed).toEqual({ ok: true, locations: [{ account: "accounts/111", location: "locations/222", title: "Kahvila Rantala (TEST)", address: "Testikatu 1, 20100 Turku" }, { account: "accounts/111", location: "locations/333", title: "Kahvila Rantala, satama (TEST)", address: "Satamakatu 2, 20100 Turku" }] });
    const asked = made.net.requests.filter((request) => request.step === "locations").at(-1)!;
    expect(asked.url).toBe("https://mybusinessbusinessinformation.googleapis.com/v1/accounts/111/locations?readMask=name,title,storefrontAddress&pageSize=100");
    expect(asked.headers.Authorization).toBe(`Bearer ${TEST_ACCESS_TOKEN}`);
    // Somebody else's location, by its name: Google does not list it for this account, so it is not chosen.
    expect(await made.google.choose(OWNER, "accounts/999", "locations/888")).toEqual({ ok: false, reason: "not_found" });
    expect(await made.google.choose(OWNER, "accounts/111", "locations/888")).toEqual({ ok: false, reason: "not_found" });
    expect(made.rows.get("client-rantala")!.location).toBeNull();
    expect(await made.google.choose(OWNER, "accounts/111", "locations/333")).toEqual({ ok: true });
    // The title is Google's, not a form's.
    expect(made.rows.get("client-rantala")).toMatchObject({ location: "locations/333", locationTitle: "Kahvila Rantala, satama (TEST)" });
  });

  it("refuses an answer that was not asked for from this session, before Google is asked anything", async () => {
    const made = setup();
    const foreign = new URL(made.google.authUrl(OTHER_OWNER, ORIGIN)!).searchParams.get("state")!;
    for (const state of [foreign, "", "1.2.3"]) expect(await made.google.connect(OWNER, ORIGIN, { code: TEST_CODE, state, error: "" })).toBe("state");
    expect(made.net.requests).toEqual([]);
    expect(made.rows.size).toBe(0);
  });

  it("says in words when the owner said no, when Google gave no lasting permission, and when Google refused", async () => {
    const denied = setup();
    const state = new URL(denied.google.authUrl(OWNER, ORIGIN)!).searchParams.get("state")!;
    expect(await denied.google.connect(OWNER, ORIGIN, { code: "", state, error: "access_denied" })).toBe("denied");
    expect(denied.net.requests).toEqual([]);
    expect(await setup({ noRefreshToken: true }).connect()).toBe("no_refresh_token");
    const refused = setup({ fail: { code: { status: 400, body: { error: "invalid_grant", error_description: "Bad Request" } } } });
    expect(await refused.connect()).toBe("failed");
    expect(refused.rows.size).toBe(0);
    expect(await setup({ down: true }).connect()).toBe("failed");
  });

  it("is the owner's alone", async () => {
    const made = setup();
    expect(await made.connect(STAFF)).toBe("refused");
    expect(made.rows.size).toBe(0);
    await made.connect();
    expect(await made.google.disconnect(STAFF)).toBe(false);
    expect(await made.google.choose(STAFF, "accounts/111", "locations/222")).toMatchObject({ ok: false });
    expect(made.rows.has("client-rantala")).toBe(true);
  });

  it("without a Google client configured, is nothing but a notice", async () => {
    const made = setup({}, null);
    expect(made.google.configured).toBe(false);
    expect(made.google.authUrl(OWNER, ORIGIN)).toBeNull();
    expect(await made.google.sendHours(OWNER, hours, "2026-12-07")).toBeNull();
    expect(await made.google.reviews(OWNER)).toBeNull();
    expect(made.net.requests).toEqual([]);
  });

  it("disconnecting tells Google to forget the access and deletes the stored token, even when Google does not answer", async () => {
    const made = setup();
    await made.connect();
    expect(await made.google.disconnect(OWNER)).toBe(true);
    const revoke = made.net.requests.at(-1)!;
    expect(revoke).toMatchObject({ step: "revoke", method: "POST", url: "https://oauth2.googleapis.com/revoke", body: new URLSearchParams({ token: TEST_REFRESH_TOKEN }).toString() });
    expect(made.rows.size).toBe(0);
    expect(await made.google.status(OWNER)).toEqual({ connected: false });
    const down = setup();
    await down.connect();
    down.net.options.down = true;
    expect(await down.google.disconnect(OWNER)).toBe(true);
    expect(down.rows.size).toBe(0);
  });
});

describe("the opening hours to Google", () => {
  it("are sent with locations.patch to the chosen location, with only the two fields named, and noted as sent", async () => {
    const made = setup();
    await made.connect();
    made.net.requests.length = 0;
    expect(await made.google.sendHours(STAFF, hours, "2026-12-07")).toEqual({ ok: true });
    expect(made.net.requests.map((request) => request.step)).toEqual(["refresh", "patch"]);
    expect(Object.fromEntries(new URLSearchParams(made.net.requests[0].body))).toEqual({ client_id: config.clientId, client_secret: config.clientSecret, refresh_token: TEST_REFRESH_TOKEN, grant_type: "refresh_token" });
    const patch = made.net.requests[1];
    expect(patch).toMatchObject({ method: "PATCH", url: "https://mybusinessbusinessinformation.googleapis.com/v1/locations/222?updateMask=regularHours,specialHours" });
    expect(patch.headers).toEqual({ Authorization: `Bearer ${TEST_ACCESS_TOKEN}`, "Content-Type": "application/json" });
    const body = JSON.parse(patch.body) as { regularHours: { periods: unknown[] }; specialHours: { specialHourPeriods: unknown[] } };
    expect(Object.keys(body)).toEqual(["regularHours", "specialHours"]);
    expect(body.regularHours.periods).toHaveLength(5);
    expect(body.specialHours.specialHourPeriods).toEqual([{ startDate: { year: 2026, month: 12, day: 24 }, closed: true }, { startDate: { year: 2026, month: 12, day: 25 }, closed: true }]);
    expect(made.notes).toEqual([{ client: "client-rantala", note: { what: "hours", ok: true } }]);
    expect((await made.google.status(OWNER))).toMatchObject({ hours: { sentAt: NOW.toISOString(), error: null } });
  });

  it("does nothing, and asks Google nothing, for a client that is not connected or has no location chosen", async () => {
    const made = setup({ locations: [RANTALA, SECOND] });
    expect(await made.google.sendHours(OWNER, hours, "2026-12-07")).toBeNull();
    await made.connect();
    made.net.requests.length = 0;
    expect(await made.google.sendHours(OWNER, hours, "2026-12-07")).toBeNull();
    // The other client is not connected, whatever the first one is.
    expect(await made.google.sendHours(OTHER_OWNER, hours, "2026-12-07")).toBeNull();
    expect(made.net.requests).toEqual([]);
    expect(made.notes).toEqual([]);
  });

  it("says why in words when Google refuses, notes Google's own message, and never throws", async () => {
    const cases: [FakeGoogleOptions, string, RegExp][] = [
      [{ fail: { patch: apiError(403, "PERMISSION_DENIED", "The caller does not have permission") } }, "no_access", /403 PERMISSION_DENIED The caller does not have permission/],
      [{ fail: { patch: apiError(404, "NOT_FOUND", "Requested entity was not found.") } }, "not_found", /404 NOT_FOUND/],
      [{ fail: { patch: apiError(400, "INVALID_ARGUMENT", "Request contains an invalid argument.") } }, "refused", /400 INVALID_ARGUMENT/],
      [{ fail: { patch: apiError(429, "RESOURCE_EXHAUSTED", "Quota exceeded for quota metric 'Requests'") } }, "busy", /429 RESOURCE_EXHAUSTED/],
      [{ fail: { patch: { status: 503, body: "<html>Service Unavailable</html>" } } }, "failed", /^503$/],
    ];
    for (const [options, reason, noted] of cases) {
      const made = setup(options);
      await made.connect();
      expect(await made.google.sendHours(OWNER, hours, "2026-12-07"), reason).toEqual({ ok: false, reason });
      expect(made.notes.at(-1)!.note).toMatchObject({ what: "hours", ok: false, reason: expect.stringMatching(noted) });
      expect((await made.google.status(OWNER))).toMatchObject({ broken: false, hours: { sentAt: null, error: expect.any(String) } });
      expect(kept(made)).not.toContain(TEST_ACCESS_TOKEN);
    }
    const down = setup();
    await down.connect();
    down.net.options.down = true;
    expect(await down.google.sendHours(OWNER, hours, "2026-12-07")).toEqual({ ok: false, reason: "failed" });
  });

  it("marks the connection as broken when Google no longer takes the refresh token, and then asks Google nothing more", async () => {
    const made = setup();
    await made.connect();
    made.net.options.refreshToken = null;
    expect(await made.google.sendHours(OWNER, hours, "2026-12-07")).toEqual({ ok: false, reason: "reconnect" });
    expect(made.notes.at(-1)!.note).toMatchObject({ what: "hours", ok: false, broken: true });
    expect(await made.google.status(STAFF)).toMatchObject({ connected: true, broken: true });
    made.net.requests.length = 0;
    expect(await made.google.sendHours(OWNER, hours, "2026-12-07")).toEqual({ ok: false, reason: "reconnect" });
    expect(await made.google.reviews(OWNER)).toEqual({ ok: false, reason: "reconnect" });
    expect(made.net.requests).toEqual([]);
    // Connecting again mends it.
    made.net.options.refreshToken = TEST_REFRESH_TOKEN;
    expect(await made.connect()).toBe("ok");
    expect(await made.google.sendHours(OWNER, hours, "2026-12-07")).toEqual({ ok: true });
  });

  it("stops at the day's limit before Google is asked", async () => {
    const made = setup();
    await made.connect();
    made.rows.get("client-rantala")!.sent = 60;
    made.net.requests.length = 0;
    expect(await made.google.sendHours(OWNER, hours, "2026-12-07")).toEqual({ ok: false, reason: "limit" });
    expect(made.net.requests).toEqual([]);
  });
});

describe("one client's connection in another client's hands", () => {
  it("does not open: a row copied to another client is never used to ask Google anything", async () => {
    const made = setup();
    await made.connect();
    // The whole row of Rantala, put under Axivo as someone with the database in their hands could.
    made.rows.set("client-axivo", { ...made.rows.get("client-rantala")! });
    made.net.requests.length = 0;
    expect(await made.google.sendHours(OTHER_OWNER, hours, "2026-12-07")).toEqual({ ok: false, reason: "reconnect" });
    expect(await made.google.postOffer(OTHER_OWNER, offer, "https://axivo.example.test")).toEqual({ ok: false, reason: "reconnect" });
    expect(made.net.requests).toEqual([]);
    expect(made.rows.get("client-axivo")!.broken).toBe(true);
    // Rantala's own still works.
    expect(await made.google.sendHours(OWNER, hours, "2026-12-07")).toEqual({ ok: true });
  });
});

describe("an offer as a Google post", () => {
  it("is created under the chosen location, remembered by the offer, and deleted when the offer is removed", async () => {
    const made = setup();
    await made.connect();
    made.net.requests.length = 0;
    expect(await made.google.postOffer(OWNER, offer, "https://kahvila.example.test")).toEqual({ ok: true });
    const post = made.net.requests.at(-1)!;
    expect(post).toMatchObject({ step: "post", method: "POST", url: "https://mybusiness.googleapis.com/v4/accounts/111/locations/222/localPosts" });
    expect(JSON.parse(post.body)).toMatchObject({ languageCode: "fi", topicType: "EVENT", summary: "Tuoreita joka aamu.", event: { title: "Laskiaispullat koko viikon" }, callToAction: { actionType: "LEARN_MORE", url: "https://kahvila.example.test" } });
    expect(made.rows.get("client-rantala")!.posts).toEqual({ [offer.id]: "accounts/111/locations/222/localPosts/9001" });
    expect((await made.google.status(OWNER))).toMatchObject({ posted: [offer.id] });
    expect(await made.google.removePost(OWNER, offer.id)).toEqual({ ok: true });
    expect(made.net.requests.at(-1)).toMatchObject({ step: "delete", method: "DELETE", url: "https://mybusiness.googleapis.com/v4/accounts/111/locations/222/localPosts/9001" });
    expect(made.rows.get("client-rantala")!.posts).toEqual({});
    expect(made.notes.map((entry) => `${entry.note.what} ${entry.note.ok}`)).toEqual(["post true", "post_removed true"]);
  });

  it("deletes only a post it made for this client's own location, and a post that is already gone counts as removed", async () => {
    const made = setup();
    await made.connect();
    made.net.requests.length = 0;
    // No post is remembered for this offer: nothing is asked.
    expect(await made.google.removePost(OWNER, offer.id)).toBeNull();
    for (const name of ["accounts/999/locations/888/localPosts/1", "accounts/111/locations/222/reviews/r1", "constructor"]) {
      made.rows.get("client-rantala")!.posts = { [offer.id]: name };
      expect(await made.google.removePost(OWNER, offer.id), name).toBeNull();
    }
    expect(made.net.requests).toEqual([]);
    expect(await made.google.removePost(OWNER, "constructor")).toBeNull();
    made.rows.get("client-rantala")!.posts = { [offer.id]: "accounts/111/locations/222/localPosts/9001" };
    made.net.options.fail = { delete: apiError(404, "NOT_FOUND", "Requested entity was not found.") };
    expect(await made.google.removePost(OWNER, offer.id)).toEqual({ ok: true });
  });

  it("published again replaces its earlier post, and makes none when the earlier one cannot be removed", async () => {
    const made = setup();
    await made.connect();
    expect(await made.google.postOffer(OWNER, offer, "https://kahvila.example.test")).toEqual({ ok: true });
    made.net.requests.length = 0;
    // Again: the earlier post is deleted first, then one new post. Never two posts for one offer.
    expect(await made.google.postOffer(OWNER, offer, "https://kahvila.example.test")).toEqual({ ok: true });
    expect(made.net.requests.filter((request) => request.step !== "refresh").map((request) => `${request.method} ${request.step}`)).toEqual(["DELETE delete", "POST post"]);
    expect(Object.keys(made.rows.get("client-rantala")!.posts)).toEqual([offer.id]);
    // Google will not delete the earlier post: nothing new is posted, and the earlier post is still remembered.
    const earlier = made.rows.get("client-rantala")!.posts[offer.id];
    made.net.options.fail = { delete: apiError(500, "INTERNAL", "Internal error encountered.") };
    made.net.requests.length = 0;
    const outcome = await made.google.postOffer(OWNER, offer, "https://kahvila.example.test");
    expect(outcome).toMatchObject({ ok: false });
    expect(made.net.requests.some((request) => request.step === "post")).toBe(false);
    expect(made.rows.get("client-rantala")!.posts).toEqual({ [offer.id]: earlier });
  });

  it("is noted as failed when Google's answer does not name the post", async () => {
    const made = setup({ fail: { post: { status: 200, body: { name: "https://evil.example.test/x" } } } });
    await made.connect();
    expect(await made.google.postOffer(OWNER, offer, "https://kahvila.example.test")).toEqual({ ok: false, reason: "failed" });
    expect(made.rows.get("client-rantala")!.posts).toEqual({});
  });
});

describe("reviews", () => {
  it("are read from the chosen location and handed on, and nothing of them is kept", async () => {
    const made = setup();
    await made.connect();
    made.net.requests.length = 0;
    const result = await made.google.reviews(STAFF);
    expect(result).toMatchObject({ ok: true, reviews: { average: 4.6, total: 31, reviews: [{ by: "Maija Testinen (TEST)", stars: 5, answered: true }, { by: "", stars: 3, answered: false }] } });
    expect(made.net.requests.at(-1)).toMatchObject({ step: "reviews", method: "GET", url: "https://mybusiness.googleapis.com/v4/accounts/111/locations/222/reviews?pageSize=10&orderBy=updateTime%20desc" });
    expect(kept(made)).not.toContain("Maija");
    expect(made.notes).toEqual([]);
    expect(made.rows.get("client-rantala")!.read).toBe(1);
  });

  it("answer in words when Google refuses, and are nothing for a client that is not connected", async () => {
    const made = setup({ fail: { reviews: apiError(403, "PERMISSION_DENIED", "Google My Business API has not been used in project 1 before or it is disabled.") } });
    expect(await made.google.reviews(OWNER)).toBeNull();
    await made.connect();
    expect(await made.google.reviews(OWNER)).toEqual({ ok: false, reason: "no_access" });
    expect(await made.google.reviews(OTHER_OWNER)).toBeNull();
    expect(await made.google.reviews("d".repeat(64))).toBeNull();
  });
});
