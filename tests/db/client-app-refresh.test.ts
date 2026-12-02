/**
 * The nightly rebuild, against a local Supabase stack. The clock is moved by
 * hand: a site is made to look as if it was built some days ago, with
 * content whose dates have passed since, the way time would leave it.
 *
 * What must hold: only a client with the client app and its publishing on
 * is rebuilt, only when something dated passed since the live build, once a
 * day, apart from the client's 20 changes, as "system" and in the log; and a
 * failure leaves the live site as it is.
 */
process.env.CLIENT_APP_ENABLED = "1";

import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { todayInFinland } from "@/lib/client-app/hours";
import { refreshClientSites } from "@/server/client-app/refresh";
import { clientAppStore, runClientRefresh } from "@/server/client-app/store";
import { admin, anonClient, createStudio, createUser, type TestUser } from "./helpers";
import { bakeryHours, clientOwner, publishedClient, publishedPage, rows, type TestClient } from "./client-app-helpers";

let owner: TestUser;
let studio: string;
const origin = "https://studio.example.test";
const today = todayInFinland(new Date());
const day = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
const offer = (title: string, from: number, to: number) => ({ id: randomUUID(), from: day(from), to: day(to), language: "sv", words: { sv: { title }, fi: { title: `${title} (fi)` } } });

/** Makes the client's site look as it would some days after it was built with this content. */
async function aged(client: TestClient, content: unknown, builtDaysAgo: number): Promise<string> {
  const [{ id }] = await rows<{ id: string }>("insert into public.client_content_versions (studio_id, client_id, version, content) values ($1, $2, coalesce((select max(version) from public.client_content_versions where client_id = $2), 0) + 1, $3) returning id", [studio, client.clientId, JSON.stringify(content)]);
  await rows("update public.client_apps set live_version_id = $1 where client_id = $2", [id, client.clientId]);
  await rows("update public.site_publications set created_at = now() - make_interval(days => $1), content_version_id = $2 where client_id = $3 and status = 'live'", [builtDaysAgo, id, client.clientId]);
  return id;
}
const due = async () => ((await admin.rpc("client_refreshes_due")).data as { clientId: string; reason: string }[]);
const dueFor = async (client: TestClient) => (await due()).find((entry) => entry.clientId === client.clientId)?.reason ?? null;
const live = async (client: TestClient) => (await rows<{ id: string; started_by: string; content_version_id: string | null; published_by: { kind: string } }>("select id, started_by, content_version_id, published_by from public.site_publications where client_id = $1 and status = 'live'", [client.clientId]))[0];
const content = async (client: TestClient) => (await rows<{ content: { offers?: { words: { sv: { title: string } } }[]; products?: unknown } }>("select v.content from public.client_apps a join public.client_content_versions v on v.id = a.live_version_id where a.client_id = $1", [client.clientId]))[0].content;

beforeAll(async () => {
  owner = await createUser("refresh-owner");
  studio = await createStudio(owner, "Client refresh test");
});

describe("which sites the nightly rebuild takes", () => {
  it("takes a client whose offer, exception or sold-out mark passed since the site was built, and says which", async () => {
    const offers = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    await aged(offers, { offers: [offer("Förra veckans", -8, -1), offer("Den här veckans", -1, 5)] }, 2);
    expect(await dueFor(offers)).toBe("offers");
    const hours = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    await aged(hours, { hours: { ...bakeryHours(), exceptions: [{ from: day(-3), to: day(-1), hours: null }] } }, 3);
    expect(await dueFor(hours)).toBe("hours");
    const soldOut = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    await aged(soldOut, { products: { p1: { soldOutOn: day(-1) } } }, 1);
    expect(await dueFor(soldOut)).toBe("products");
  });

  it("leaves a site alone when nothing dated has passed since it was built", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    // Built long ago, with hours and an offer that still holds, an exception still to come, and one that ended before the build.
    await aged(client, { hours: { ...bakeryHours(), exceptions: [{ from: day(-30), to: day(-20), hours: null }, { from: day(3), to: day(4), hours: null }] }, offers: [offer("Den här veckans", -9, 0)], products: { p1: { soldOutOn: today } } }, 10);
    expect(await dueFor(client)).toBeNull();
    expect((await admin.rpc("start_client_refresh", { p_client: client.clientId })).error).toMatchObject({ code: "22023", details: "unchanged" });
    // Built today: whatever the content says, there is nothing new to leave out.
    const fresh = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    await aged(fresh, { offers: [offer("Förra veckans", -8, -1)] }, 0);
    expect(await dueFor(fresh)).toBeNull();
    // A client that keeps nothing in the app is never due.
    const empty = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    await rows("update public.site_publications set created_at = now() - interval '9 days' where client_id = $1", [empty.clientId]);
    expect(await dueFor(empty)).toBeNull();
  });

  it("never takes a client without the client app, with the app off, with publishing off, or anonymised", async () => {
    const stale = { offers: [offer("Förra veckans", -8, -1)] };
    const off = await publishedClient(owner, studio, "Axivo (TEST)");
    await aged(off, stale, 2);
    expect((await owner.client.rpc("set_client_app", { p_client: off.clientId, p_enabled: false })).error).toBeNull();
    const paused = await publishedClient(owner, studio, "Axivo (TEST)");
    await aged(paused, stale, 2);
    expect((await owner.client.rpc("set_client_publishing", { p_client: paused.clientId, p_enabled: false })).error).toBeNull();
    const never = await publishedClient(owner, studio, "Axivo (TEST)");
    await aged(never, stale, 2);
    await rows("delete from public.client_apps where client_id = $1", [never.clientId]);
    const before = await Promise.all([off, paused, never].map(live));
    for (const client of [off, paused, never]) {
      expect(await dueFor(client), client.clientId).toBeNull();
      expect((await admin.rpc("start_client_refresh", { p_client: client.clientId })).error?.code, client.clientId).toBe("0A000");
    }
    expect((await admin.rpc("start_client_refresh", { p_client: randomUUID() })).error?.code).toBe("0A000");
    // A whole run changes nothing of theirs.
    await runClientRefresh(origin);
    expect(await Promise.all([off, paused, never].map(live))).toEqual(before);
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_publishes where client_id = any ($1)", [[off.clientId, paused.clientId, never.clientId]]))[0].n).toBe(0);
  });

  it("is the server's alone to start", async () => {
    for (const client of [anonClient(), owner.client]) {
      expect((await client.rpc("client_refreshes_due")).error).not.toBeNull();
      expect((await client.rpc("start_client_refresh", { p_client: randomUUID() })).error).not.toBeNull();
    }
  });
});

describe("a nightly rebuild", () => {
  let client: TestClient;
  let token: string;
  let agedVersion: string;
  let before: Awaited<ReturnType<typeof live>>;

  beforeAll(async () => {
    client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    token = (await clientOwner(owner, client)).token;
    agedVersion = await aged(client, { hours: bakeryHours(), offers: [offer("Förra veckans erbjudande", -8, -1), offer("Den här veckans erbjudande", -1, 5)], products: { p1: { soldOutOn: day(-1) } } }, 2);
    before = await live(client);
  });

  it("builds and publishes the site without what has passed, as system, and writes it to the log", async () => {
    const report = await runClientRefresh(origin);
    expect(report).toMatchObject({ failed: 0 });
    expect((report as { refreshed: number }).refreshed).toBeGreaterThanOrEqual(1);
    const now = await live(client);
    expect(now.id).not.toBe(before.id);
    expect(now).toMatchObject({ started_by: "system", published_by: { kind: "system" } });
    expect(now.content_version_id).not.toBe(agedVersion);
    // The content lost what had run out, and nothing else.
    const kept = await content(client);
    expect(kept.offers!.map((entry) => entry.words.sv.title)).toEqual(["Den här veckans erbjudande"]);
    expect(kept.products).toEqual({});
    expect((await rows<{ kind: string; status: string; user_id: string | null; reason: string }>("select kind, status, user_id, reason from public.client_publishes where client_id = $1", [client.clientId]))).toEqual([{ kind: "refresh", status: "published", user_id: null, reason: "offers" }]);
    const logged = await rows<{ actor: { kind: string }; detail: { passed: string } }>("select actor, detail from public.client_changes where client_id = $1 and action = 'site.refreshed'", [client.clientId]);
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ actor: { kind: "system" }, detail: { passed: "offers" } });
    expect((await rows<{ description: string }>("select description from public.activity_events where entity_id = $1 and event_type = 'client_app.published'", [client.clientId]))[0].description).toContain("nightly rebuild");
  });

  it("is not repeated the same day, and a second run publishes nothing", async () => {
    const now = await live(client);
    expect(await dueFor(client)).toBeNull();
    await runClientRefresh(origin);
    expect((await live(client)).id).toBe(now.id);
    // Even made to look stale again, once a day is the most.
    await aged(client, { offers: [offer("Förra veckans erbjudande", -8, -1)] }, 2);
    expect(await dueFor(client)).toBeNull();
    expect((await admin.rpc("start_client_refresh", { p_client: client.clientId })).error?.code).toBe("0A000");
  });

  it("does not use up the client's 20 changes a day, and the client's changes do not stop it", async () => {
    for (let n = 0; n < 20; n++) {
      const opened = await admin.rpc("start_client_change", { p_token: token, p_content: { hours: { ...bakeryHours(), exceptions: [{ from: day(10 + n), to: day(10 + n), hours: null }] } } });
      expect(opened.error, String(n)).toBeNull();
      await admin.rpc("fail_client_publish", { p_publish: (opened.data as { publishId: string }).publishId, p_reason: "test" });
    }
    expect((await admin.rpc("start_client_change", { p_token: token, p_content: { hours: bakeryHours() } })).error?.code).toBe("54000");
    // Another client at its limit is still rebuilt.
    const busy = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const busyToken = (await clientOwner(owner, busy)).token;
    for (let n = 0; n < 20; n++) {
      const opened = await admin.rpc("start_client_change", { p_token: busyToken, p_content: { hours: { ...bakeryHours(), exceptions: [{ from: day(10 + n), to: day(10 + n), hours: null }] } } });
      await admin.rpc("fail_client_publish", { p_publish: (opened.data as { publishId: string }).publishId, p_reason: "test" });
    }
    await aged(busy, { offers: [offer("Förra veckans", -8, -1)] }, 2);
    expect((await admin.rpc("start_client_refresh", { p_client: busy.clientId })).error).toBeNull();
  });
});

describe("a nightly rebuild of opening hours", () => {
  it("takes the ended exception off the site, keeps the same content version, and leaves Undo to the client", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    const hours = { ...bakeryHours(), exceptions: [{ from: day(-3), to: day(-1), hours: null }, { from: day(20), to: day(20), hours: null }] };
    const version = await aged(client, { hours }, 3);
    const report = await refreshClientSites({ due: async () => [{ clientId: client.clientId, reason: "hours" }], publishing: clientAppStore()!.publishing()!, origin, now: () => Date.now() });
    expect(report).toEqual({ due: 1, refreshed: 1, failed: 0, left: 0 });
    const now = await live(client);
    expect(now).toMatchObject({ started_by: "system", content_version_id: version });
    // The site shows the week and the exception to come, not the one that ended.
    const [, endMonth, endDay] = day(-1).split("-").map(Number);
    const [, nextMonth, nextDay] = day(20).split("-").map(Number);
    expect(publishedPage("fi/index.html")).toContain("Ti–La 7–15");
    expect(publishedPage("fi/index.html")).toContain(`Suljettu ${nextDay}.${nextMonth}.`);
    expect(publishedPage("fi/index.html")).not.toContain(`${endDay}.${endMonth}.`);
    // The app still shows the client's own hours.
    expect(((await admin.rpc("client_app_state", { p_token: token })).data as { hours: unknown }).hours).toEqual(hours);
  });
});

describe("a nightly rebuild that fails", () => {
  it("closes the publish with the reason, leaves the live site as it is, and gives up after three tries", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const version = await aged(client, { offers: [offer("Förra veckans", -8, -1)] }, 2);
    const before = await live(client);
    const publishing = clientAppStore()!.publishing()!;
    const broken = { ...publishing, build: async () => Promise.reject(new Error("the build broke")) };
    for (let n = 1; n <= 3; n++) {
      expect(await dueFor(client), String(n)).toBe("offers");
      expect(await refreshClientSites({ due: async () => [{ clientId: client.clientId, reason: "offers" }], publishing: broken, origin, now: () => Date.now() })).toEqual({ due: 1, refreshed: 0, failed: 1, left: 0 });
    }
    expect(await live(client)).toEqual(before);
    expect((await rows<{ live_version_id: string }>("select live_version_id from public.client_apps where client_id = $1", [client.clientId]))[0].live_version_id).toBe(version);
    const tries = await rows<{ status: string; reason: string }>("select status, reason from public.client_publishes where client_id = $1", [client.clientId]);
    expect(tries.map((entry) => entry.status)).toEqual(["failed", "failed", "failed"]);
    expect(tries[0].reason).toContain("the build broke");
    expect((await rows("select 1 from public.client_changes where client_id = $1 and action = 'publish.failed'", [client.clientId])).length).toBe(3);
    // After three failures it is left for tomorrow, and for a person to look at.
    expect(await dueFor(client)).toBeNull();
    expect((await admin.rpc("start_client_refresh", { p_client: client.clientId })).error?.code).toBe("0A000");
  });

  it("does nothing at all while the client app is switched off on the server", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    await aged(client, { offers: [offer("Förra veckans", -8, -1)] }, 2);
    const before = await live(client);
    process.env.CLIENT_APP_ENABLED = "";
    try {
      expect(await runClientRefresh(origin)).toEqual({ skipped: "off" });
    } finally {
      process.env.CLIENT_APP_ENABLED = "1";
    }
    expect(await live(client)).toEqual(before);
  });
});
