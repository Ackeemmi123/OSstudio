/**
 * The client app's Google connection, against a local Supabase stack, with a
 * stand-in for Google that answers in the documented shapes
 * (src/server/client-app/google.fixtures.ts). Two TEST clients.
 *
 * What must hold: the table is closed to everyone, the service role
 * included; only the functions reach it, by a client user's session, and
 * only the owner connects, chooses and disconnects; one client never sees,
 * uses or changes another's connection; a token is nowhere but encrypted in
 * its own row; a publish is a publish whatever Google answers; and with the
 * switch off nothing of it exists.
 */
import { randomBytes, randomUUID } from "node:crypto";

process.env.CLIENT_APP_ENABLED = "1";
process.env.CLIENT_APP_GOOGLE_ENABLED = "1";
process.env.CLIENT_APP_GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
process.env.CLIENT_APP_GOOGLE_CLIENT_SECRET = "test-client-secret-value";
process.env.CLIENT_APP_GOOGLE_TOKEN_KEY = randomBytes(32).toString("hex");

import { beforeAll, describe, expect, it } from "vitest";
import type { ClientHours } from "@/lib/client-app/hours";
import { handleClientApp, SESSION_COOKIE } from "@/server/client-app/app";
import { clientAppGoogleConfig } from "@/server/client-app/config";
import { openToken, sealToken } from "@/server/client-app/google";
import { TEST_ACCESS_TOKEN, TEST_CODE, TEST_REFRESH_TOKEN, apiError, fakeGoogle, type FakeGoogleOptions } from "@/server/client-app/google.fixtures";
import { clientAppGoogle, clientAppStore } from "@/server/client-app/store";
import { admin, anonClient, createStudio, createUser, type TestUser } from "./helpers";
import { bakeryHours, clientOwner, clientStaff, publishedClient, publishedPage, rows, type TestClient } from "./client-app-helpers";

let owner: TestUser;
let stranger: TestUser;
let studio: string;
let rantala: TestClient;
let axivo: TestClient;
let rantalaToken: string;
let rantalaStaff: string;
let axivoToken: string;

const key = () => clientAppGoogleConfig()!.key;
const sealedFor = (client: TestClient, token = TEST_REFRESH_TOKEN) => sealToken(key(), client.clientId, token);
const connection = async (token: string) => (await admin.rpc("client_google_connection", { p_token: token })).data as { clientId: string; role: string; connected: boolean; refreshToken: string | null; account: string | null; location: string | null; locationTitle: string | null; broken: boolean; hoursSentAt: string | null; hoursError: string | null; posts: Record<string, string> } | null;
const connect = (token: string, sealed: string) => admin.rpc("client_google_connect", { p_token: token, p_refresh_token: sealed });
const choose = (token: string, location = "locations/222") => admin.rpc("client_google_choose", { p_token: token, p_account: "accounts/111", p_location: location, p_title: "Kahvila Rantala (TEST)" });
const note = (token: string, value: unknown) => admin.rpc("client_google_note", { p_token: token, p_note: value });
const use = (token: string, kind: string) => admin.rpc("client_google_use", { p_token: token, p_kind: kind });
const log = (client: TestClient) => rows<{ action: string; actor: { email?: string; kind: string }; detail: Record<string, unknown> }>("select action, actor, detail from public.client_changes where client_id = $1 and action like 'google.%' order by id", [client.clientId]);
const OFFER = "33333333-3333-4333-8333-333333333331";

beforeAll(async () => {
  owner = await createUser("google-owner");
  stranger = await createUser("google-stranger");
  studio = await createStudio(owner, "Client Google test");
  await createStudio(stranger, "Another studio");
  rantala = await publishedClient(owner, studio, "Kahvila Rantala (TEST)");
  axivo = await publishedClient(owner, studio, "Axivo (TEST)");
  rantalaToken = (await clientOwner(owner, rantala)).token;
  rantalaStaff = (await clientStaff(rantalaToken)).token;
  axivoToken = (await clientOwner(owner, axivo)).token;
});

describe("the connection in the database", () => {
  it("is made by the owner only, and kept as the server sealed it", async () => {
    expect(await connection(rantalaToken)).toMatchObject({ clientId: rantala.clientId, role: "owner", connected: false, refreshToken: null });
    // Staff and someone signed out: refused.
    expect((await connect(rantalaStaff, sealedFor(rantala))).error?.code).toBe("42501");
    expect((await connect("f".repeat(64), sealedFor(rantala))).error?.code).toBe("42501");
    // A token as Google gave it is not what the table takes: only what the server sealed.
    expect((await connect(rantalaToken, TEST_REFRESH_TOKEN)).error).not.toBeNull();
    expect((await connect(rantalaToken, "")).error).not.toBeNull();
    expect((await connection(rantalaToken))!.connected).toBe(false);

    const sealed = sealedFor(rantala);
    expect((await connect(rantalaToken, sealed)).error).toBeNull();
    const now = (await connection(rantalaToken))!;
    expect(now).toMatchObject({ connected: true, refreshToken: sealed, account: null, location: null, broken: false, hoursSentAt: null, posts: {} });
    expect(openToken(key(), rantala.clientId, now.refreshToken)).toBe(TEST_REFRESH_TOKEN);
    // Staff of the same client see that it is connected (the hours they publish are sent with it), and cannot change it.
    expect(await connection(rantalaStaff)).toMatchObject({ role: "staff", connected: true });
    expect((await choose(rantalaStaff)).error?.code).toBe("42501");
    expect((await admin.rpc("client_google_disconnect", { p_token: rantalaStaff })).error?.code).toBe("42501");
    expect((await choose(rantalaToken)).error).toBeNull();
    expect(await connection(rantalaToken)).toMatchObject({ account: "accounts/111", location: "locations/222", locationTitle: "Kahvila Rantala (TEST)" });
    // Names that are not Google's are refused by the table itself.
    for (const [account, location] of [["accounts/111", "locations/2 2"], ["111", "locations/222"], ["accounts/111", "accounts/111/locations/222"], ["accounts/111", "../locations/222"]]) {
      expect((await admin.rpc("client_google_choose", { p_token: rantalaToken, p_account: account, p_location: location, p_title: "x" })).error, `${account} ${location}`).not.toBeNull();
    }
    expect(await connection(rantalaToken)).toMatchObject({ location: "locations/222" });
  });

  it("is one client's own: the other client never sees it, uses it or changes it", async () => {
    expect(await connection(axivoToken)).toMatchObject({ clientId: axivo.clientId, connected: false, refreshToken: null, location: null });
    // Without a connection of its own, the other client can choose, note, count and disconnect nothing.
    expect((await choose(axivoToken)).error?.code).toBe("P0002");
    expect((await note(axivoToken, { what: "hours", ok: true })).error?.code).toBe("P0002");
    expect((await use(axivoToken, "send")).error?.code).toBe("P0002");
    expect((await admin.rpc("client_google_disconnect", { p_token: axivoToken })).data).toBe(false);
    // Its own connection is its own row, and disconnecting it leaves the first client's alone.
    expect((await connect(axivoToken, sealedFor(axivo, "1//another-token"))).error).toBeNull();
    expect((await admin.rpc("client_google_choose", { p_token: axivoToken, p_account: "accounts/999", p_location: "locations/888", p_title: "Axivo (TEST)" })).error).toBeNull();
    expect(await connection(rantalaToken)).toMatchObject({ account: "accounts/111", location: "locations/222" });
    expect((await admin.rpc("client_google_disconnect", { p_token: axivoToken })).data).toBe(true);
    expect((await connection(axivoToken))!.connected).toBe(false);
    expect((await connection(rantalaToken))!.connected).toBe(true);
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_google_connections where client_id = $1", [rantala.clientId]))[0].n).toBe(1);
    // No function takes a client: there is no way to name another one.
    expect((await admin.rpc("client_google_connection", { p_token: axivoToken, p_client: rantala.clientId })).error).not.toBeNull();
  });

  it("is closed to everyone but those functions: no person and not the service role reads or writes the table", async () => {
    for (const client of [anonClient(), owner.client, stranger.client, admin]) {
      const read = await client.from("client_google_connections").select("*");
      expect(read.error !== null || (read.data ?? []).length === 0).toBe(true);
      expect((await client.from("client_google_connections").insert({ client_id: axivo.clientId, studio_id: studio, refresh_token: sealedFor(axivo) })).error).not.toBeNull();
      await client.from("client_google_connections").update({ location: "locations/1", account: "accounts/1" }).eq("client_id", rantala.clientId);
      await client.from("client_google_connections").delete().eq("client_id", rantala.clientId);
    }
    expect(await connection(rantalaToken)).toMatchObject({ connected: true, location: "locations/222" });
    // The functions are the server's alone: not a visitor's, and not a studio member's with the client's own session token.
    for (const client of [anonClient(), owner.client, stranger.client]) {
      for (const [name, args] of [["client_google_connection", { p_token: rantalaToken }], ["client_google_connect", { p_token: rantalaToken, p_refresh_token: sealedFor(rantala) }], ["client_google_choose", { p_token: rantalaToken, p_account: "accounts/1", p_location: "locations/1", p_title: "x" }], ["client_google_disconnect", { p_token: rantalaToken }], ["client_google_use", { p_token: rantalaToken, p_kind: "send" }], ["client_google_note", { p_token: rantalaToken, p_note: { what: "hours", ok: true } }]] as const) {
        const called = await client.rpc(name, args);
        expect(called.error, name).not.toBeNull();
        expect(called.data, name).toBeNull();
      }
    }
    expect(await connection(rantalaToken)).toMatchObject({ connected: true, location: "locations/222", hoursSentAt: null });
  });

  it("notes how each sending went, in the row and in the log, and never a token", async () => {
    expect((await note(rantalaStaff, { what: "hours", ok: false, reason: "403 PERMISSION_DENIED The caller does not have permission" })).error).toBeNull();
    expect(await connection(rantalaToken)).toMatchObject({ hoursSentAt: null, hoursError: "403 PERMISSION_DENIED The caller does not have permission" });
    expect((await note(rantalaToken, { what: "hours", ok: true })).error).toBeNull();
    const sent = (await connection(rantalaToken))!;
    expect(sent.hoursError).toBeNull();
    expect(Date.parse(sent.hoursSentAt!)).toBeGreaterThan(Date.now() - 60_000);
    const post = "accounts/111/locations/222/localPosts/9001";
    expect((await note(rantalaToken, { what: "post", ok: true, offer: OFFER, post })).error).toBeNull();
    expect((await connection(rantalaToken))!.posts).toEqual({ [OFFER]: post });
    expect((await note(rantalaToken, { what: "post_removed", ok: false, offer: OFFER, reason: "503" })).error).toBeNull();
    expect((await connection(rantalaToken))!.posts).toEqual({ [OFFER]: post });
    expect((await note(rantalaToken, { what: "post_removed", ok: true, offer: OFFER })).error).toBeNull();
    expect((await connection(rantalaToken))!.posts).toEqual({});
    // What is not a note is refused.
    for (const bad of [null, [], { what: "tokens", ok: true }, { what: "post", ok: true, offer: OFFER }, { what: "post", ok: true, offer: OFFER, post: "https://evil.example.test/x" }, { what: "post", ok: true, offer: "constructor", post }, { what: "post_removed", ok: true }, { what: "hours", ok: false, reason: "x".repeat(5000) }]) {
      expect((await note(rantalaToken, bad)).error?.code, JSON.stringify(bad).slice(0, 60)).toBe("22023");
    }
    expect((await note("f".repeat(64), { what: "hours", ok: true })).error?.code).toBe("42501");
    const entries = await log(rantala);
    expect(entries.map((entry) => entry.action)).toEqual(["google.connected", "google.location_chosen", "google.hours_failed", "google.hours_sent", "google.post_sent", "google.post_not_removed", "google.post_removed"]);
    expect(entries[2]).toMatchObject({ actor: { kind: "client", role: "staff" }, detail: { reason: "403 PERMISSION_DENIED The caller does not have permission" } });
    // Nothing a studio's member can read holds a token, sealed or not.
    const readable = JSON.stringify([await log(rantala), (await owner.client.from("client_changes").select("*").eq("client_id", rantala.clientId)).data, (await owner.client.from("client_apps").select("*").eq("client_id", rantala.clientId)).data]);
    expect(readable).not.toContain(TEST_REFRESH_TOKEN);
    expect(readable).not.toContain(sent.refreshToken!);
    expect(readable).not.toContain("v1.");
  });

  it("counts what is sent and read each day, and stops a client at its limit", async () => {
    expect((await use(rantalaToken, "everything")).error?.code).toBe("22023");
    expect((await use("f".repeat(64), "send")).error?.code).toBe("42501");
    await rows("update public.client_google_connections set used_on = (now() at time zone 'Europe/Helsinki')::date, sent = 59, read = 299 where client_id = $1", [rantala.clientId]);
    expect((await use(rantalaStaff, "send")).error).toBeNull();
    expect((await use(rantalaToken, "send")).error?.code).toBe("54000");
    expect((await use(rantalaToken, "read")).error).toBeNull();
    expect((await use(rantalaToken, "read")).error?.code).toBe("54000");
    // A new day starts from nothing.
    await rows("update public.client_google_connections set used_on = used_on - 1 where client_id = $1", [rantala.clientId]);
    expect((await use(rantalaToken, "send")).error).toBeNull();
    expect((await rows<{ sent: number; read: number }>("select sent, read from public.client_google_connections where client_id = $1", [rantala.clientId]))[0]).toEqual({ sent: 1, read: 0 });
  });

  it("connecting again starts clean: no location, no posts, not broken", async () => {
    expect((await note(rantalaToken, { what: "connection", ok: false, reason: "400 invalid_grant", broken: true })).error).toBeNull();
    expect((await connection(rantalaToken))!.broken).toBe(true);
    expect((await connect(rantalaToken, sealedFor(rantala))).error).toBeNull();
    expect(await connection(rantalaToken)).toMatchObject({ connected: true, broken: false, account: null, location: null, hoursSentAt: null, hoursError: null, posts: {} });
  });

  it("stops being reachable when the client's app is turned off or the user is removed, and goes when the client is anonymised", async () => {
    const client = await publishedClient(owner, studio, "Kahvila Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    const staff = (await clientStaff(token)).token;
    expect((await connect(token, sealedFor(client))).error).toBeNull();
    expect((await admin.rpc("client_remove_staff", { p_token: token })).error).toBeNull();
    expect(await connection(staff)).toBeNull();
    expect((await note(staff, { what: "hours", ok: true })).error?.code).toBe("42501");
    expect((await owner.client.rpc("set_client_app", { p_client: client.clientId, p_enabled: false })).error).toBeNull();
    expect(await connection(token)).toBeNull();
    expect((await connect(token, sealedFor(client))).error?.code).toBe("42501");
    // The row is kept while the app is only off, and is gone with the client's data.
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_google_connections where client_id = $1", [client.clientId]))[0].n).toBe(1);
    await rows("select private.anonymise_client($1, true)", [client.clientId]);
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_google_connections where client_id = $1", [client.clientId]))[0].n).toBe(0);
  });

  it("goes with the owner who made it: a new owner, or no owner, and the former owner's Google account is not used again", async () => {
    const count = async (client: TestClient) => (await rows<{ n: number }>("select count(*)::int as n from public.client_google_connections where client_id = $1", [client.clientId]))[0].n;
    const client = await publishedClient(owner, studio, "Kahvila Rantala (TEST)");
    const first = (await clientOwner(owner, client)).token;
    expect((await connect(first, sealedFor(client))).error).toBeNull();
    const othersBefore = await count(axivo);

    // The studio names a new owner: the connection is deleted, the new owner sees "not connected", and the log says why.
    const second = (await clientOwner(owner, client)).token;
    expect(await count(client)).toBe(0);
    expect(await connection(second)).toMatchObject({ role: "owner", connected: false, refreshToken: null });
    expect((await log(client)).at(-1)).toMatchObject({ action: "google.disconnected", actor: { kind: "system" }, detail: { reason: "owner_removed" } });

    // The studio removes the owner: the same. Another client's connection is never touched.
    expect((await connect(second, sealedFor(client))).error).toBeNull();
    const [{ id }] = await rows<{ id: string }>("select id from public.client_users where client_id = $1 and role = 'owner' and removed_at is null", [client.clientId]);
    expect((await owner.client.rpc("remove_client_user", { p_user: id })).error).toBeNull();
    expect(await count(client)).toBe(0);
    expect(await count(axivo)).toBe(othersBefore);

    // A staff member leaving takes nothing with them.
    const third = (await clientOwner(owner, client)).token;
    expect((await connect(third, sealedFor(client))).error).toBeNull();
    await clientStaff(third);
    expect((await admin.rpc("client_remove_staff", { p_token: third })).error).toBeNull();
    expect(await count(client)).toBe(1);
  });
});

describe("Google through the app's own request handler", () => {
  const origin = "https://studio.example.test";
  let client: TestClient;
  let other: TestClient;
  let cookie: string;
  let staffCookie: string;
  let otherCookie: string;
  let net: ReturnType<typeof fakeGoogle>;
  const seen: string[] = [];

  async function app(method: "GET" | "POST", path: string, options: { cookie?: string; form?: Record<string, string>; google?: "off" } = {}): Promise<Response> {
    const headers: Record<string, string> = { host: "studio.example.test", "accept-language": "fi" };
    if (options.cookie) headers.cookie = options.cookie;
    let body: FormData | undefined;
    if (method === "POST") {
      headers.origin = origin;
      body = new FormData();
      for (const [name, value] of Object.entries(options.form ?? {})) body.append(name, value);
    }
    const [pathname] = path.split("?");
    // A publish's build and hosting, and then Google, run after the answer (Next's after()); the test looks once they are done.
    const pending: Promise<unknown>[] = [];
    const response = await handleClientApp(new Request(`${origin}/app${path ? `/${path}` : ""}`, { method, headers, body }), pathname.split("/").filter(Boolean), { enabled: true, store: clientAppStore(), now: () => new Date(), nonce: "test-nonce", later: (work) => void pending.push(work()), origin, google: options.google === "off" ? null : clientAppGoogle(net.fetch) });
    await Promise.all(pending);
    seen.push(`${response.headers.get("location") ?? ""}\n${response.headers.get("set-cookie") ?? ""}\n${await response.clone().text()}`);
    return response;
  }
  const hoursForm = (hours: ClientHours, extra: Record<string, string> = {}) => {
    const form: Record<string, string> = {};
    for (const [day, value] of Object.entries(hours.week)) {
      if (value) Object.assign(form, { [`${day}_open`]: value.open, [`${day}_close`]: value.close });
      else form[`${day}_closed`] = "1";
    }
    return { ...form, ...extra };
  };
  const later = (): ClientHours => ({ ...bakeryHours(), week: { ...bakeryHours().week, tue: { open: "09:00", close: "15:00" } } });
  const publications = async (site: TestClient) => (await rows<{ n: number }>("select count(*)::int as n from public.site_publications where client_id = $1 and started_by = 'client'", [site.clientId]))[0].n;
  const using = (options: FakeGoogleOptions = {}) => {
    net = fakeGoogle(options);
  };

  beforeAll(async () => {
    client = await publishedClient(owner, studio, "Kahvila Rantala (TEST)");
    other = await publishedClient(owner, studio, "Axivo (TEST)");
    const ownerToken = (await clientOwner(owner, client)).token;
    cookie = `${SESSION_COOKIE}=${ownerToken}`;
    staffCookie = `${SESSION_COOKIE}=${(await clientStaff(ownerToken)).token}`;
    otherCookie = `${SESSION_COOKIE}=${(await clientOwner(owner, other)).token}`;
    using();
  });

  it("connects the owner's Google profile: out to Google, back with a code, the token sealed in the client's own row", async () => {
    expect((await app("GET", "google", { cookie: staffCookie })).status).toBe(404);
    const out = await app("GET", "google/connect", { cookie });
    const state = new URL(out.headers.get("location")!).searchParams.get("state")!;
    // The other client's owner cannot finish what this owner started.
    expect((await app("GET", `google/callback?code=${encodeURIComponent(TEST_CODE)}&state=${encodeURIComponent(state)}`, { cookie: otherCookie })).headers.get("location")).toBe("/app/google?problem=state");
    expect((await connection(otherCookie.split("=")[1]))!.connected).toBe(false);
    const back = await app("GET", `google/callback?code=${encodeURIComponent(TEST_CODE)}&state=${encodeURIComponent(state)}`, { cookie });
    expect(back.headers.get("location")).toBe("/app/google?done=connected");
    const row = (await connection(cookie.split("=")[1]))!;
    expect(row).toMatchObject({ connected: true, account: "accounts/111", location: "locations/222", locationTitle: "Kahvila Rantala (TEST)" });
    expect(openToken(key(), client.clientId, row.refreshToken)).toBe(TEST_REFRESH_TOKEN);
    expect(await (await app("GET", "google?done=connected", { cookie })).text()).toContain("Yhdistetty: Kahvila Rantala (TEST)");
    expect((await log(client)).map((entry) => entry.action)).toEqual(["google.connected", "google.location_chosen"]);
  });

  it("publishes the hours on the site and sends the same hours to Google, staff too", async () => {
    net.requests.length = 0;
    const done = await app("POST", "hours", { cookie: staffCookie, form: hoursForm(bakeryHours(), { ex_from_0: "2027-01-01", ex_kind_0: "closed" }) });
    expect(done.headers.get("location")).toMatch(/^\/app\/publish\?from=hours&t=\d+&after=\d+$/);
    expect(publishedPage("kontakt/index.html")).toContain("<dt>Tis–Lör</dt><dd>7–15</dd>");
    const patch = net.requests.find((request) => request.step === "patch")!;
    expect(patch.url).toBe("https://mybusinessbusinessinformation.googleapis.com/v1/locations/222?updateMask=regularHours,specialHours");
    const sent = JSON.parse(patch.body) as { regularHours: { periods: { openDay: string }[] }; specialHours: { specialHourPeriods: unknown[] } };
    expect(sent.regularHours.periods.map((period) => period.openDay)).toEqual(["TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"]);
    expect(sent.specialHours.specialHourPeriods).toEqual([{ startDate: { year: 2027, month: 1, day: 1 }, closed: true }]);
    const home = await (await app("GET", "?done=published", { cookie: staffCookie })).text();
    expect(home).toContain("Aukioloajat lähetetty Googleen ✓");
    expect((await log(client)).at(-1)).toMatchObject({ action: "google.hours_sent", actor: { kind: "client", role: "staff" } });
  });

  it("publishes the site exactly the same when Google refuses or does not answer, and says so on Home and in the log", async () => {
    const before = await publications(client);
    using({ fail: { patch: apiError(403, "PERMISSION_DENIED", "The caller does not have permission") } });
    expect((await app("POST", "hours", { cookie, form: hoursForm(later()) })).headers.get("location")).toMatch(/^\/app\/publish\?from=hours&t=\d+&after=\d+$/);
    expect(publishedPage("kontakt/index.html")).toContain("<dt>Tis</dt><dd>9–15</dd>");
    expect(await publications(client)).toBe(before + 1);
    expect(await connection(cookie.split("=")[1])).toMatchObject({ hoursError: expect.stringContaining("403 PERMISSION_DENIED") });
    expect((await log(client)).at(-1)).toMatchObject({ action: "google.hours_failed", detail: { reason: expect.stringContaining("PERMISSION_DENIED") } });
    expect(await (await app("GET", "", { cookie })).text()).toContain("Aukioloajat eivät menneet Googleen. Sivustosi on päivitetty.");
    using({ down: true });
    expect((await app("POST", "hours", { cookie, form: hoursForm(bakeryHours()) })).headers.get("location")).toMatch(/^\/app\/publish\?from=hours&t=\d+&after=\d+$/);
    expect(publishedPage("kontakt/index.html")).toContain("<dt>Tis–Lör</dt><dd>7–15</dd>");
    expect(await publications(client)).toBe(before + 2);
    // Sending again, once Google answers, mends it. The site is not published again for it.
    using();
    expect((await app("POST", "google/send-hours", { cookie })).headers.get("location")).toBe("/app?google=sent");
    expect(await publications(client)).toBe(before + 2);
    expect(await connection(cookie.split("=")[1])).toMatchObject({ hoursError: null });
  });

  it("sends nothing to Google for a client that is not connected, and never with another client's connection", async () => {
    using();
    expect((await app("POST", "hours", { cookie: otherCookie, form: hoursForm(bakeryHours()) })).headers.get("location")).toMatch(/^\/app\/publish\?from=hours&t=\d+&after=\d+$/);
    expect(net.requests).toEqual([]);
    expect((await app("GET", "reviews", { cookie: otherCookie })).status).toBe(404);
    // The first client's whole row put under the other client, as someone with the database in their hands could.
    await rows("insert into public.client_google_connections (client_id, studio_id, refresh_token, account, location, location_title) select $2, studio_id, refresh_token, account, location, location_title from public.client_google_connections where client_id = $1", [client.clientId, other.clientId]);
    expect((await app("POST", "hours", { cookie: otherCookie, form: hoursForm(later()) })).headers.get("location")).toMatch(/^\/app\/publish\?from=hours&t=\d+&after=\d+$/);
    // The sealed token does not open for the other client: nothing went to Google, and the copied connection is marked as not working.
    expect(net.requests).toEqual([]);
    expect(await connection(otherCookie.split("=")[1])).toMatchObject({ connected: true, broken: true });
    expect((await log(other)).at(-1)).toMatchObject({ action: "google.hours_failed" });
    await rows("delete from public.client_google_connections where client_id = $1", [other.clientId]);
  });

  it("shows the reviews without keeping them, and takes the connection away on disconnect", async () => {
    using();
    const page = await (await app("GET", "reviews", { cookie: staffCookie })).text();
    expect(page).toContain("Maija Testinen (TEST)");
    const everything = JSON.stringify(await rows("select row_to_json(c) as c from public.client_changes c where client_id = $1", [client.clientId])) + JSON.stringify(await rows("select row_to_json(g) as g from public.client_google_connections g where client_id = $1", [client.clientId]));
    expect(everything).not.toContain("Maija");
    expect((await app("POST", "google/disconnect", { cookie: staffCookie })).status).toBe(404);
    expect((await app("POST", "google/disconnect", { cookie })).headers.get("location")).toBe("/app/google?done=disconnected");
    expect(net.requests.at(-1)!.step).toBe("revoke");
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_google_connections where client_id = $1", [client.clientId]))[0].n).toBe(0);
    expect((await log(client)).at(-1)!.action).toBe("google.disconnected");
    // Nothing a browser was ever sent held a token, the secret or the code.
    const sent = seen.join("\n");
    for (const secret of [TEST_REFRESH_TOKEN, TEST_ACCESS_TOKEN, process.env.CLIENT_APP_GOOGLE_CLIENT_SECRET!, process.env.CLIENT_APP_GOOGLE_TOKEN_KEY!, TEST_CODE]) expect(sent.includes(secret), secret.slice(0, 10)).toBe(false);
    expect(/v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\./.test(sent)).toBe(false);
  });

  it("with the Google switch off, is not there at all, and a publish asks the database nothing about Google", async () => {
    using();
    expect((await app("GET", "google", { cookie, google: "off" })).status).toBe(404);
    expect((await app("GET", "reviews", { cookie, google: "off" })).status).toBe(404);
    expect(await (await app("GET", "", { cookie, google: "off" })).text()).not.toContain("/app/google");
    expect((await app("POST", "hours", { cookie, google: "off", form: hoursForm(later()) })).headers.get("location")).toMatch(/^\/app\/publish\?from=hours&t=\d+&after=\d+$/);
    expect(net.requests).toEqual([]);
    const saved = process.env.CLIENT_APP_GOOGLE_ENABLED;
    delete process.env.CLIENT_APP_GOOGLE_ENABLED;
    expect(clientAppGoogle()).toBeNull();
    process.env.CLIENT_APP_GOOGLE_ENABLED = saved;
    // On, but without the client id: configured is false, and the screen says "coming soon".
    const id = process.env.CLIENT_APP_GOOGLE_CLIENT_ID;
    delete process.env.CLIENT_APP_GOOGLE_CLIENT_ID;
    expect(clientAppGoogle()!.configured).toBe(false);
    expect(await (await app("GET", "google", { cookie })).text()).toContain("Tulossa pian");
    process.env.CLIENT_APP_GOOGLE_CLIENT_ID = id;
    expect(randomUUID()).toBeTruthy();
  });
});
