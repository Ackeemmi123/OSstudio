/**
 * Red team: attacks on the client app's guarantees, against a local
 * Supabase stack. Written by someone who did not build the app.
 *
 * Each test is one attack. A test that FAILS marks a hole that is open;
 * a test that passes is an attack that did not get through, kept so it
 * never does. Nothing here fixes anything.
 *
 * The holes this file proves (failing while they exist):
 *   1. a change that starts while another publish finishes is built on the
 *      content from before that publish, and silently takes it back;
 *   2. a studio publish that read the client's content before the client's
 *      Undo puts the undone change back on the site, and the app and the
 *      site then disagree;
 *   3. a publish that was already open lands after the studio turned the
 *      client's publishing, or the whole client app, off;
 *   4. the owner's "invite staff" tells whether an address is another
 *      client's user, and holds an address so no other client can have it;
 *   5. an undone change comes back inside another change that started
 *      while the Undo was being recorded (the early read of hole 1);
 *   6. a stranger who asks for five sign-in codes an hour for an owner's
 *      address keeps the owner from getting one.
 */
process.env.CLIENT_APP_ENABLED = "1";

import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { todayInFinland, type ClientHours } from "@/lib/client-app/hours";
import { handleClientApp, SESSION_COOKIE } from "@/server/client-app/app";
import { clientAppStore } from "@/server/client-app/store";
import { liveClientContent } from "@/server/client-app/studio";
import { admin, anonClient, asDatabaseOwner, createStudio, createUser, type TestUser } from "./helpers";
import { address, bakeryHours, clientOwner, clientStaff, publishedClient, rows, signIn, type TestClient } from "./client-app-helpers";

let owner: TestUser;
let studio: string;
let stranger: TestUser;
let strangerStudio: string;

const today = todayInFinland(new Date());
const day = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
const later = (): ClientHours => ({ ...bakeryHours(), week: { ...bakeryHours().week, tue: { open: "09:00", close: "15:00" } } });
const offer = (title: string) => ({ id: randomUUID(), from: today, to: day(6), language: "sv", words: { sv: { title } } });

type Opened = { publishId: string; content: { hours?: ClientHours; offers?: unknown[] } | null };
const start = (token: string, content: unknown) => admin.rpc("start_client_change", { p_token: token, p_content: content });
const startUndo = (token: string) => admin.rpc("start_client_undo", { p_token: token });
const deployment = (client: TestClient) => ({ hosting_project: client.hostingProject, deployment_id: `dpl_${randomUUID().slice(0, 8)}` });
const finish = (publishId: string, client: TestClient) => admin.rpc("finish_client_publish", { p_publish: publishId, p_deployment: deployment(client), p_ms: 1 });
const live = async (client: TestClient) => (await rows<{ id: string; started_by: string; content_version_id: string | null }>("select id, started_by, content_version_id from public.site_publications where client_id = $1 and status = 'live'", [client.clientId]))[0];
const liveVersion = async (client: TestClient) => (await rows<{ live_version_id: string | null }>("select live_version_id from public.client_apps where client_id = $1", [client.clientId]))[0].live_version_id;
const liveContent = async (client: TestClient) => (await rows<{ content: { hours?: ClientHours; offers?: unknown[] } }>("select v.content from public.client_apps a join public.client_content_versions v on v.id = a.live_version_id where a.client_id = $1", [client.clientId]))[0]?.content ?? null;

/** Opens and finishes a publish, as the server does when the hosting has the site. Returns the content version that is live after it. */
async function publish(token: string, client: TestClient, content: unknown): Promise<string> {
  const opened = await start(token, content);
  if (opened.error) throw new Error(opened.error.message);
  const done = await finish((opened.data as Opened).publishId, client);
  if (done.error) throw new Error(done.error.message);
  return (await liveVersion(client))!;
}
async function undo(token: string, client: TestClient): Promise<void> {
  const opened = await startUndo(token);
  if (opened.error) throw new Error(opened.error.message);
  const done = await finish((opened.data as Opened).publishId, client);
  if (done.error) throw new Error(done.error.message);
}

beforeAll(async () => {
  owner = await createUser("redteam-owner");
  studio = await createStudio(owner, "Client red team");
  stranger = await createUser("redteam-stranger");
  strangerStudio = await createStudio(stranger, "Another studio");
});

/* -------------------------------------------------------------------------- */
/* Guarantee 2: no edit reaches the site but through the checks               */
/* -------------------------------------------------------------------------- */

describe("ATTACK a change that starts while another publish finishes", () => {
  /*
   * start_client_change (migration 20261203000500) reads the live version
   * and merges the request into it BEFORE it takes the client's lock in
   * client_publish_gate. finish_client_publish holds that lock while it moves
   * the client to a new version. A change that arrives in that moment waits
   * for the lock with the old version already in hand, passes the gate (the
   * other publish is now closed) and stores "old version + its own kind".
   * Here the owner's new Tuesday hours are being published when the staff
   * member adds an offer: the offer's version has last week's hours again.
   */
  it("keeps what that publish changed: new hours are not taken back by an offer added at that moment", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    const staff = (await clientStaff(token)).token;
    const before = await publish(token, client, { hours: bakeryHours() });
    const opened = await start(token, { hours: later() });
    expect(opened.error).toBeNull();
    const publishId = (opened.data as Opened).publishId;

    const raced = await asDatabaseOwner(async (db) => {
      await db.query("begin");
      // The lock finish_client_publish takes first; held here so the order of the two requests is certain.
      await db.query("select pg_advisory_xact_lock(hashtextextended('client_publish:' || $1::text, 0))", [client.clientId]);
      const racing = Promise.resolve(start(staff, { offers: [offer("Lussekatter")] })).then((result) => result);
      // Wait until the staff member's request stands at the client's lock.
      for (let tries = 0; tries < 100; tries++) {
        const waiting = await db.query("select count(*)::int as n from pg_locks where locktype = 'advisory' and not granted");
        if (waiting.rows[0].n > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      await db.query("select public.finish_client_publish($1::uuid, $2::jsonb, 1)", [publishId, JSON.stringify(deployment(client))]);
      await db.query("commit");
      return racing;
    });

    // The owner's hours are live.
    const hoursVersion = await liveVersion(client);
    expect(hoursVersion).not.toBe(before);
    expect((await liveContent(client))?.hours).toEqual(later());
    // The staff member's request may be refused, or may add the offer to the hours that are live. It may not bring the old hours back.
    if (!raced.error) {
      const content = (raced.data as Opened).content;
      expect(content?.hours, "the offer's version was built on the hours from before the publish that had just finished").toEqual(later());
      const [version] = await rows<{ previous_version_id: string | null }>("select v.previous_version_id from public.client_publishes p join public.client_content_versions v on v.id = p.to_version_id where p.id = $1", [(raced.data as Opened).publishId]);
      expect(version.previous_version_id, "Undo of the offer would skip the hours change").toBe(hoursVersion);
    }
  });

  it("is answered 'busy' when it arrives while the other publish is still being built (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    expect((await start(token, { hours: bakeryHours() })).error).toBeNull();
    expect((await start(token, { offers: [offer("Lussekatter")] })).error?.code).toBe("55006");
    expect((await startUndo(token)).error?.code).toBe("55006");
    expect((await admin.rpc("start_client_refresh", { p_client: client.clientId })).error).not.toBeNull();
  });
});

describe("ATTACK a studio publish that crosses a client's change", () => {
  /*
   * /api/site-publish reads the client's live content version first
   * (liveClientContent), then builds and deploys for a minute or more, then
   * calls record_site_publication with that version's id. A client's own
   * publish is refused when the studio published meanwhile (55006), but
   * nothing checks the other way round: record_site_publication takes any
   * version of the client and does not look at client_apps.live_version_id.
   */
  it("does not put a change back on the site that the client undid while the studio's site was being built", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    const closedToday: ClientHours = { ...bakeryHours(), exceptions: [{ from: today, to: today, hours: null }] };
    await publish(token, client, { hours: bakeryHours() });
    const undone = await publish(token, client, { hours: closedToday });

    // The studio's publish starts: it reads what the client's site shows now ("closed today").
    const read = await liveClientContent(owner.client, client.clientId);
    expect(read?.versionId).toBe(undone);
    // While the studio's site is being built, the client undoes "closed today". The site is open again.
    await undo(token, client);
    expect(await liveVersion(client)).not.toBe(undone);
    expect((await liveContent(client))?.hours?.exceptions).toEqual([]);

    // The studio's build is ready and is recorded, with the content it was built with.
    const recorded = await admin.rpc("record_site_publication", {
      p_publication: {
        id: randomUUID(), studio_id: studio, client_id: client.clientId, project_id: client.projectId, spec_id: client.specId, spec_version: client.specVersion, approved_build_id: null,
        hosting_project: client.hostingProject, deployment_id: `dpl_${randomUUID().slice(0, 8)}`, deployment_url: `https://site-${client.hostingProject}.example.test`, domain: "",
        form_key: randomUUID().replace(/-/g, ""), form_recipient: "kontakt@example.test", site_name: "Leipomo Rantala (TEST)", published_by: { kind: "human", name: "Owner", userId: owner.id }, content_version_id: read!.versionId,
      },
    });

    // Either the studio's publish is refused (it was built with content that is no longer the client's), or the two agree.
    if (!recorded.error) {
      const site = await live(client);
      expect(site.content_version_id, "the live site was built with the change the client undid").not.toBe(undone);
      expect(site.content_version_id, "the app shows one thing and the site another").toBe(await liveVersion(client));
    }
  });
});

describe("ATTACK a publish that is open when the studio pulls the switch", () => {
  /*
   * docs/client-app.md: owners and members "turn the client's publishing off
   * at once", and turning the app off makes sessions "stop working at once".
   * Both are checked when a publish opens. finish_client_publish checks
   * neither, so a change opened a second before the switch is recorded as
   * live a minute after it.
   */
  it("does not land after the client's publishing was turned off", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    const opened = await start(token, { hours: bakeryHours() });
    expect(opened.error).toBeNull();
    expect((await owner.client.rpc("set_client_publishing", { p_client: client.clientId, p_enabled: false })).error).toBeNull();
    const done = await finish((opened.data as Opened).publishId, client);
    expect(done.error, "a publish was recorded after publishing was turned off").not.toBeNull();
    expect((await live(client)).started_by).toBe("studio");
    expect(await liveVersion(client)).toBeNull();
  });

  it("does not land after the client app was turned off for the client", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    const opened = await start(token, { hours: bakeryHours() });
    expect(opened.error).toBeNull();
    expect((await owner.client.rpc("set_client_app", { p_client: client.clientId, p_enabled: false })).error).toBeNull();
    const done = await finish((opened.data as Opened).publishId, client);
    expect(done.error, "a publish was recorded after the client app was turned off").not.toBeNull();
    expect((await live(client)).started_by).toBe("studio");
  });

  it("opens nothing new once the switch is off (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    await publish(token, client, { hours: bakeryHours() });
    expect((await owner.client.rpc("set_client_publishing", { p_client: client.clientId, p_enabled: false })).error).toBeNull();
    expect((await start(token, { hours: later() })).error?.code).toBe("0A000");
    expect((await startUndo(token)).error?.code).toBe("0A000");
    expect((await owner.client.rpc("set_client_app", { p_client: client.clientId, p_enabled: false })).error).toBeNull();
    expect((await start(token, { hours: later() })).error?.code).toBe("42501");
    expect((await admin.rpc("client_app_state", { p_token: token })).data).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Guarantee 1: one client never sees or changes another's                    */
/* -------------------------------------------------------------------------- */

describe("ATTACK the owner's 'invite staff' as a way to another client", () => {
  const origin = "https://studio.example.test";
  async function post(path: string, cookie: string, form: Record<string, string>): Promise<Response> {
    const pending: Promise<unknown>[] = [];
    const response = await handleClientApp(new Request(`${origin}/app/${path}`, { method: "POST", headers: { host: "studio.example.test", origin, cookie, "content-type": "application/x-www-form-urlencoded", "accept-language": "fi" }, body: new URLSearchParams(form).toString() }), path.split("/"), { enabled: true, store: clientAppStore(), now: () => new Date(), nonce: "test-nonce", later: (work) => void pending.push(work()) });
    await Promise.all(pending);
    return response;
  }

  /*
   * Sign-in never says whether an address is a user's. "Invite staff" does:
   * private.add_client_user refuses an address that signs in to ANY client
   * of ANY studio (23505), and the People screen shows that as its own
   * message. A client's owner can so ask, address by address, who uses the
   * client app elsewhere.
   */
  it("answers the same for an address that is another client's user as for one that is nobody's", async () => {
    const mine = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const theirs = await publishedClient(stranger, strangerStudio, "Axivo (TEST)");
    const cookie = `${SESSION_COOKIE}=${(await clientOwner(owner, mine)).token}`;
    const theirOwner = (await clientOwner(stranger, theirs)).email;

    const known = await post("people/invite", cookie, { email: theirOwner });
    const unknown = await post("people/invite", cookie, { email: address("nobody") });
    expect({ status: known.status, to: known.headers.get("location") }, "the app told one client's owner that an address is a user of another client").toEqual({ status: unknown.status, to: unknown.headers.get("location") });
  });

  /*
   * And the other way round: an address a client's owner invited as staff
   * cannot be made the owner of any other client, in any studio, until that
   * owner lets it go. One client so decides who another client's owner
   * cannot be.
   */
  it("cannot hold an address so that another studio's client cannot have it as its owner", async () => {
    const mine = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const theirs = await publishedClient(stranger, strangerStudio, "Axivo (TEST)");
    const token = (await clientOwner(owner, mine)).token;
    const wanted = address("their-owner-to-be");
    expect((await admin.rpc("client_invite_staff", { p_token: token, p_email: wanted })).error).toBeNull();
    const invited = await stranger.client.rpc("invite_client_owner", { p_client: theirs.clientId, p_email: wanted });
    expect(invited.error, "another studio could not invite its own client's owner, because a different client had taken the address").toBeNull();
  });

  it("never signs the invited address in to anything but the inviting client (no hole)", async () => {
    const mine = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const theirs = await publishedClient(stranger, strangerStudio, "Axivo (TEST)");
    const token = (await clientOwner(owner, mine)).token;
    const theirOwner = await clientOwner(stranger, theirs);
    // Inviting the other client's owner changes nothing of theirs: their session, their role and their client stay.
    expect((await admin.rpc("client_invite_staff", { p_token: token, p_email: theirOwner.email })).error?.code).toBe("23505");
    const state = (await admin.rpc("client_app_state", { p_token: theirOwner.token })).data as { client: string; user: { role: string } };
    expect(state).toMatchObject({ client: "Axivo (TEST)", user: { role: "owner" } });
    expect((await rows("select 1 from public.client_users where email = $1 and client_id = $2", [theirOwner.email, mine.clientId])).length).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Guarantee 3: Undo never brings back an undone change                       */
/* -------------------------------------------------------------------------- */

describe("ATTACK getting an undone change back without publishing it again", () => {
  /*
   * The same early read as in "a change that starts while another publish
   * finishes", against Undo. The owner undoes "closed today"; at the moment
   * the Undo is recorded, the staff member adds an offer. The offer's request
   * read the content before the Undo, waits for the client's lock, and then
   * stores "closed today + the offer" as the new version. Publishing the
   * offer puts the undone hours back on the site.
   */
  it("does not come back inside another change that started while the Undo was being recorded", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    const staff = (await clientStaff(token)).token;
    const closedToday: ClientHours = { ...bakeryHours(), exceptions: [{ from: today, to: today, hours: null }] };
    const kept = await publish(token, client, { hours: bakeryHours() });
    const undone = await publish(token, client, { hours: closedToday });
    const opened = await startUndo(token);
    expect(opened.error).toBeNull();

    const raced = await asDatabaseOwner(async (db) => {
      await db.query("begin");
      await db.query("select pg_advisory_xact_lock(hashtextextended('client_publish:' || $1::text, 0))", [client.clientId]);
      const racing = Promise.resolve(start(staff, { offers: [offer("Lussekatter")] })).then((result) => result);
      for (let tries = 0; tries < 100; tries++) {
        const waiting = await db.query("select count(*)::int as n from pg_locks where locktype = 'advisory' and not granted");
        if (waiting.rows[0].n > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      await db.query("select public.finish_client_publish($1::uuid, $2::jsonb, 1)", [(opened.data as Opened).publishId, JSON.stringify(deployment(client))]);
      await db.query("commit");
      return racing;
    });

    // The Undo is recorded: the site is open today again.
    expect(await liveVersion(client)).toBe(kept);
    if (!raced.error) {
      const content = (raced.data as Opened).content;
      expect(content?.hours?.exceptions, "the offer's version has the undone 'closed today' in it again").toEqual([]);
      const [version] = await rows<{ previous_version_id: string | null }>("select v.previous_version_id from public.client_publishes p join public.client_content_versions v on v.id = p.to_version_id where p.id = $1", [(raced.data as Opened).publishId]);
      expect(version.previous_version_id, "the offer's version was made from the undone one").not.toBe(undone);
    }
  });

  it("is refused by every way a client has: Undo again, an empty change, a failed publish, the nightly rebuild (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    const kept = await publish(token, client, { hours: bakeryHours() });
    // The change that is undone: other hours, with an exception that ended yesterday (so a nightly rebuild has a reason).
    const undone = await publish(token, client, { hours: { ...later(), exceptions: [{ from: day(-2), to: day(-1), hours: null }] } });
    await undo(token, client);
    expect(await liveVersion(client)).toBe(kept);
    const seen = new Set<string | null>();
    const look = async () => void seen.add(await liveVersion(client)).add((await live(client)).content_version_id);

    // Undo again: an Undo is not undone.
    expect((await startUndo(token)).error?.code).toBe("P0001");
    await look();
    // An empty change: nothing has run out, so nothing is published.
    expect((await start(token, {})).error).toMatchObject({ code: "22023", details: "unchanged" });
    // A change that fails on the way leaves the site where it was, and Undo still has nothing.
    const failed = await start(token, { offers: [offer("Lussekatter")] });
    expect((await admin.rpc("fail_client_publish", { p_publish: (failed.data as Opened).publishId, p_reason: "test" })).error).toBeNull();
    expect((await startUndo(token)).error?.code).toBe("P0001");
    await look();
    // The nightly rebuild: the site looks two days old, and the version that is live has nothing dated.
    await rows("update public.site_publications set created_at = now() - interval '2 days' where client_id = $1 and status = 'live'", [client.clientId]);
    expect((await admin.rpc("start_client_refresh", { p_client: client.clientId })).error).toMatchObject({ code: "22023", details: "unchanged" });
    expect((await startUndo(token)).error?.code).toBe("P0001");
    await look();
    // A finished publish cannot be finished a second time to move the client again.
    const again = await rows<{ id: string }>("select id from public.client_publishes where client_id = $1 and to_version_id = $2", [client.clientId, undone]);
    expect((await finish(again[0].id, client)).error?.code).toBe("P0002");
    await look();
    expect(seen.has(undone)).toBe(false);
    expect((await admin.rpc("client_app_state", { p_token: token })).data).toMatchObject({ canUndo: false });
  });

  it("stays undone through a nightly rebuild that follows the Undo (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    // The version Undo goes back to has an exception that ended yesterday; the undone one does not.
    const kept = await publish(token, client, { hours: { ...bakeryHours(), exceptions: [{ from: day(-2), to: day(-1), hours: null }] } });
    const undone = await publish(token, client, { hours: later() });
    await undo(token, client);
    await rows("update public.site_publications set created_at = now() - interval '2 days' where client_id = $1 and status = 'live'", [client.clientId]);
    const refresh = await admin.rpc("start_client_refresh", { p_client: client.clientId });
    expect(refresh.error).toBeNull();
    expect((await finish((refresh.data as Opened).publishId, client)).error).toBeNull();
    expect(await liveVersion(client)).toBe(kept);
    expect((await live(client)).started_by).toBe("system");
    // After the rebuild the client's latest own step is still the Undo.
    expect((await startUndo(token)).error?.code).toBe("P0001");
    expect(await liveVersion(client)).not.toBe(undone);
  });
});

/* -------------------------------------------------------------------------- */
/* Guarantee 4: the nightly rebuild                                           */
/* -------------------------------------------------------------------------- */

describe("ATTACK making the nightly rebuild touch a site it should not", () => {
  const due = async (client: TestClient) => ((await admin.rpc("client_refreshes_due")).data as { clientId: string }[]).some((entry) => entry.clientId === client.clientId);

  it("leaves alone a site whose content has no date in it, however old the site is (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    await publish(token, client, { hours: bakeryHours() });
    await rows("update public.site_publications set created_at = now() - interval '400 days' where client_id = $1 and status = 'live'", [client.clientId]);
    expect(await due(client)).toBe(false);
    expect((await admin.rpc("start_client_refresh", { p_client: client.clientId })).error).toMatchObject({ code: "22023", details: "unchanged" });
  });

  it("is not started by dates a client typed that are not dates, or that lie in the future (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    await publish(token, client, { hours: { ...bakeryHours(), exceptions: [{ from: day(1), to: day(300), hours: null }] }, offers: [{ ...offer("Lussekatter"), from: day(1), to: day(2) }] });
    await rows("update public.site_publications set created_at = now() - interval '30 days' where client_id = $1 and status = 'live'", [client.clientId]);
    expect(await due(client)).toBe(false);
    expect((await admin.rpc("start_client_refresh", { p_client: client.clientId })).error).toMatchObject({ code: "22023", details: "unchanged" });
  });

  it("waits for a client's own publish, and that wait is not one of its three tries (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    await publish(token, client, { hours: { ...bakeryHours(), exceptions: [{ from: day(-2), to: day(-1), hours: null }] } });
    await rows("update public.site_publications set created_at = now() - interval '2 days' where client_id = $1 and status = 'live'", [client.clientId]);
    expect(await due(client)).toBe(true);
    const own = await start(token, { hours: later() });
    expect(own.error).toBeNull();
    for (let tries = 0; tries < 4; tries++) expect((await admin.rpc("start_client_refresh", { p_client: client.clientId })).error?.code).toBe("55006");
    expect((await rows("select 1 from public.client_publishes where client_id = $1 and kind = 'refresh'", [client.clientId])).length).toBe(0);
    // The client's publish lands: the site is new, so nothing is left to rebuild.
    expect((await finish((own.data as Opened).publishId, client)).error).toBeNull();
    expect(await due(client)).toBe(false);
  });

  it("cannot be asked for by a client's session, a studio member or a visitor (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    for (const who of [anonClient(), owner.client, stranger.client]) {
      expect((await who.rpc("start_client_refresh", { p_client: client.clientId })).error).not.toBeNull();
      expect((await who.rpc("client_refreshes_due")).error).not.toBeNull();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Guarantee 7: client users and Studio OS                                    */
/* -------------------------------------------------------------------------- */

describe("ATTACK reaching the database as a client, a visitor or a member of another studio", () => {
  it("finds every client-app function closed to visitors, and all but the studio's four closed to signed-in people (no hole)", async () => {
    // Every function the client app's migrations (20261203000100 to 700) create or replace.
    const made = ["add_client_user", "anonymise_client", "calling_member", "client_actor", "client_content_changed", "client_content_plain", "client_content_problem", "client_content_tidy", "client_day_hours_problem", "client_hours_problem", "client_is_date", "client_offers_problem", "client_owns_photo", "client_products_problem", "client_publish_context", "client_publish_gate", "client_publish_gate_for", "client_refresh_allowed", "client_refresh_reason", "client_session_user", "client_text_problem", "guard_client_changes", "guard_client_content_version", "jsonb_keys", "remove_client_user", "sha256_hex", "client_add_photo", "client_app_state", "client_begin_translation", "client_invite_staff", "client_note_translation", "client_photo", "client_refreshes_due", "client_remove_staff", "client_sign_in", "client_sign_out", "fail_client_publish", "finish_client_publish", "invite_client_owner", "record_client_shop_read", "record_site_publication", "restore_site_publication", "request_client_login_code", "set_client_app", "set_client_publishing", "start_client_change", "start_client_refresh", "start_client_undo"];
    const functions = await rows<{ name: string; anon: boolean; authenticated: boolean; definer: boolean; path: string | null }>(
      `select p.oid::regprocedure::text as name, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
         p.prosecdef as definer, (select c from unnest(p.proconfig) c where c like 'search_path=%') as path
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private') and p.proname = any ($1)`,
      [made],
    );
    expect(functions.length).toBeGreaterThanOrEqual(made.length);
    const studioOnes = ["set_client_app(uuid,boolean)", "invite_client_owner(uuid,text)", "remove_client_user(uuid)", "set_client_publishing(uuid,boolean)"];
    const names = (list: typeof functions) => list.map((entry) => entry.name).sort();
    expect(names(functions.filter((entry) => entry.anon))).toEqual([]);
    expect(names(functions.filter((entry) => entry.authenticated))).toEqual(studioOnes.slice().sort());
    // Every one that runs with its owner's rights names its search path, so nothing a caller creates is picked up.
    expect(names(functions.filter((entry) => entry.definer && entry.path !== 'search_path=""'))).toEqual([]);
  });

  it("finds every client-app table behind row-level security, with no write for anyone but the functions (no hole)", async () => {
    const tables = ["client_apps", "client_users", "client_login_codes", "client_sessions", "client_changes", "client_content_versions", "client_publishes", "client_photos", "client_shop_reads"];
    const found = await rows<{ name: string; rls: boolean; writers: string[] | null; readers: string[] | null }>(
      `select c.relname as name, c.relrowsecurity as rls,
         (select array_agg(distinct g.grantee::text) from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name = c.relname and g.privilege_type <> 'SELECT' and g.grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')) as writers,
         (select array_agg(distinct g.grantee::text) from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name = c.relname and g.privilege_type = 'SELECT' and g.grantee in ('anon', 'PUBLIC')) as readers
       from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = any ($1)`,
      [tables],
    );
    expect(found.map((table) => table.name).sort()).toEqual(tables.slice().sort());
    for (const table of found) expect(table, table.name).toMatchObject({ rls: true, writers: null, readers: null });
  });

  it("gives a member of another studio none of a client's users, log, content, photos or shop read (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    await publish(token, client, { hours: bakeryHours() });
    expect((await admin.rpc("record_client_shop_read", { p_token: token, p_read: { domain: "shop.example.test", readAt: new Date().toISOString(), currency: "EUR", variants: {} } })).error).toBeNull();
    for (const table of ["client_apps", "client_users", "client_changes", "client_content_versions", "client_publishes", "client_photos", "client_shop_reads"]) {
      expect((await stranger.client.from(table).select("*").eq("client_id", client.clientId)).data ?? [], table).toEqual([]);
      expect((await anonClient().from(table).select("*").eq("client_id", client.clientId)).data ?? [], table).toEqual([]);
    }
    // Sessions and codes are nobody's to read, the studio's own owner included.
    for (const table of ["client_sessions", "client_login_codes"]) {
      for (const who of [stranger.client, owner.client, anonClient()]) expect((await who.from(table).select("*")).data ?? [], table).toEqual([]);
    }
    // And the studio's own switches are not theirs to pull.
    expect((await stranger.client.rpc("set_client_publishing", { p_client: client.clientId, p_enabled: false })).error?.code).toBe("42501");
    expect((await stranger.client.rpc("set_client_app", { p_client: client.clientId, p_enabled: false })).error?.code).toBe("42501");
    expect((await stranger.client.rpc("invite_client_owner", { p_client: client.clientId, p_email: address("taker") })).error?.code).toBe("42501");
  });
});

/* -------------------------------------------------------------------------- */
/* Guarantee 8: sign-in codes                                                 */
/* -------------------------------------------------------------------------- */

describe("ATTACK guessing a sign-in code", () => {
  it("gets 25 guesses an hour at one address and no more: five codes, five tries each (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const { email } = await clientOwner(owner, client);
    // clientOwner asked for one code already. Guess at it and at four more.
    let last = "";
    for (let codes = 1; codes <= 5; codes++) {
      if (codes > 1) {
        const asked = (await admin.rpc("request_client_login_code", { p_email: email })).data as { limited: boolean; code?: string };
        expect(asked.limited, `code ${codes}`).toBe(false);
        last = asked.code!;
      }
      for (let tries = 0; tries < 5; tries++) {
        const wrong = last === "000000" ? "000001" : "000000";
        expect((await admin.rpc("client_sign_in", { p_email: email, p_code: wrong })).data).toBeNull();
      }
      // The sixth try is refused even with the right code.
      if (last) expect((await admin.rpc("client_sign_in", { p_email: email, p_code: last })).data).toBeNull();
    }
    // No sixth code this hour, and upper case, spaces or a different spelling of the address do not get one either.
    for (const spelling of [email, email.toUpperCase(), `  ${email} `]) {
      expect(((await admin.rpc("request_client_login_code", { p_email: spelling })).data as { limited: boolean; code?: string })).toEqual({ limited: true });
    }
    const attempts = await rows<{ attempts: number }>("select attempts from public.client_login_codes where user_id = (select id from public.client_users where email = $1)", [email]);
    expect(attempts.length).toBe(5);
  });

  it("gets nothing from guessing at many codes at once: each is the newest one's try (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const email = address("owner");
    expect((await owner.client.rpc("invite_client_owner", { p_client: client.clientId, p_email: email })).error).toBeNull();
    const asked = (await admin.rpc("request_client_login_code", { p_email: email })).data as { code: string };
    const guesses = Array.from({ length: 40 }, (_, n) => String(100000 + n)).filter((guess) => guess !== asked.code);
    const answers = await Promise.all(guesses.map((guess) => admin.rpc("client_sign_in", { p_email: email, p_code: guess })));
    expect(answers.every((answer) => answer.data === null && answer.error === null)).toBe(true);
    // More than five wrong tries were made, so the right code is dead.
    expect((await admin.rpc("client_sign_in", { p_email: email, p_code: asked.code })).data).toBeNull();
    expect((await rows("select 1 from public.client_sessions s join public.client_users u on u.id = s.user_id where u.email = $1", [email])).length).toBe(0);
  });

  it("makes session tokens that cannot be guessed or derived from what is stored (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const { email, token } = await clientOwner(owner, client);
    const second = await signIn(email);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(second).not.toBe(token);
    const stored = await rows<{ token_hash: string }>("select s.token_hash from public.client_sessions s join public.client_users u on u.id = s.user_id where u.email = $1", [email]);
    expect(stored.length).toBe(2);
    // What is stored is not a session: neither the hash nor a token in another form signs anyone in.
    for (const value of [...stored.map((row) => row.token_hash), token.toUpperCase(), ` ${token}`, token.slice(0, 63), `${token}0`]) {
      expect((await admin.rpc("client_app_state", { p_token: value })).data, value).toBeNull();
    }
  });

  /*
   * The limit that stops guessing is five codes an hour per address,
   * whoever asks (request_client_login_code counts requests by the hash of
   * the address). A café's address is on its website. Anyone who asks for
   * five codes for it every hour keeps its owner from ever getting a code:
   * the owner's own request is answered "too many" and nothing is e-mailed.
   * Devices that are already signed in keep working; a new phone, or an
   * owner who was signed out, cannot get in. Each of the stranger's
   * requests also sends the owner an e-mail.
   */
  it("does not let a stranger who only knows the address keep its owner from signing in", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const email = address("owner");
    expect((await owner.client.rpc("invite_client_owner", { p_client: client.clientId, p_email: email })).error).toBeNull();
    // The stranger never sees a code and never tries one; asking is enough.
    for (let asked = 0; asked < 5; asked++) await admin.rpc("request_client_login_code", { p_email: email });
    const own = (await admin.rpc("request_client_login_code", { p_email: email })).data as { limited: boolean; code?: string };
    expect(own, "the owner asked for a code and got none, because someone else had asked five times").toMatchObject({ limited: false });
    expect(own.code).toMatch(/^[0-9]{6}$/);
  });
});

/* -------------------------------------------------------------------------- */
/* The photo upload, at the database                                          */
/* -------------------------------------------------------------------------- */

describe("ATTACK where a photo's file is stored", () => {
  const measured = { mimeType: "image/jpeg", byteSize: 1000, width: 640, height: 480, sha256: "a".repeat(64), description: "Pullia", consent: "I have the right to use this photo, and the people in it agreed.", agreed: true };

  it("stores it in the signed-in client's own folder, under a name the request cannot shape (no hole)", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const other = await publishedClient(stranger, strangerStudio, "Axivo (TEST)");
    const token = (await clientOwner(owner, client)).token;
    for (const id of ["../../x", `../${other.clientId}/${randomUUID()}`, `${strangerStudio}/${other.clientId}/${randomUUID()}`, `${randomUUID()}/../../x`, `${randomUUID()}.svg`, `${randomUUID()}%2f..`, "ABCDEF12-2222-4222-8222-222222222222", "", null, 7]) {
      const refused = await admin.rpc("client_add_photo", { p_token: token, p_photo: { ...measured, id } });
      expect(refused.error, JSON.stringify(id)).toMatchObject({ code: "22023" });
    }
    // Nothing a request says about a client, a studio, a path or an extension is read.
    const id = randomUUID();
    const added = await admin.rpc("client_add_photo", { p_token: token, p_photo: { ...measured, id, storagePath: `${strangerStudio}/${other.clientId}/${id}.html`, storage_path: "x.svg", client_id: other.clientId, studio_id: strangerStudio, extension: "svg", name: "../../evil.html" } });
    expect(added.error).toBeNull();
    expect(added.data).toEqual({ id, storagePath: `${studio}/${client.clientId}/${id}.jpg` });
    for (const mimeType of ["image/svg+xml", "text/html", "image/gif", "application/pdf", "image/jpeg; charset=utf-8", "IMAGE/JPEG", ""]) {
      expect((await admin.rpc("client_add_photo", { p_token: token, p_photo: { ...measured, id: randomUUID(), mimeType } })).error, mimeType).toMatchObject({ code: "22023" });
    }
    // The same id cannot be added twice, by its own client or another, so one photo's file is never written over.
    expect((await admin.rpc("client_add_photo", { p_token: token, p_photo: { ...measured, id } })).error).not.toBeNull();
    const otherToken = (await clientOwner(stranger, other)).token;
    expect((await admin.rpc("client_add_photo", { p_token: otherToken, p_photo: { ...measured, id } })).error).not.toBeNull();
    expect((await rows("select 1 from public.client_photos where client_id = $1", [other.clientId])).length).toBe(0);
  });
});
