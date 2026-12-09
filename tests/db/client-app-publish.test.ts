/**
 * The client app's one way to the published site, against a local Supabase
 * stack: an edit is checked, a publish is opened, the site is built and
 * recorded, and Undo goes back. Each test tries a way around it. The last
 * part walks the whole way through the app's own request handler, with the
 * mail and the hosting writing to a folder.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { ClientHours } from "@/lib/client-app/hours";
import { handleClientApp, SESSION_COOKIE } from "@/server/client-app/app";
import { whoOf } from "@/server/client-app/pages";
import { clientAppStore } from "@/server/client-app/store";
import { admin, createStudio, createUser, type TestUser } from "./helpers";
import { address, bakeryHours, clientOwner, clientStaff, lastMail, publishAsStudio, publishedClient, publishedPage, rows, type TestClient } from "./client-app-helpers";

let owner: TestUser;
let studio: string;

beforeAll(async () => {
  owner = await createUser("publish-owner");
  studio = await createStudio(owner, "Client publish test");
});

type Opened = { publishId: string; content: { hours: ClientHours } | null; hostingProject: string; spec: unknown };
const start = (token: string, content: unknown) => admin.rpc("start_client_change", { p_token: token, p_content: content });
const startUndo = (token: string) => admin.rpc("start_client_undo", { p_token: token });
const finish = (publishId: string, hostingProject: string) => admin.rpc("finish_client_publish", { p_publish: publishId, p_deployment: { hosting_project: hostingProject, deployment_id: `dpl_${randomUUID().slice(0, 8)}` }, p_ms: 1234 });
const fail = (publishId: string) => admin.rpc("fail_client_publish", { p_publish: publishId, p_reason: "test" });
const state = async (token: string) => (await admin.rpc("client_app_state", { p_token: token })).data as { hours: ClientHours | null; canUndo: boolean; changes: { kind: string; status: string }[]; publishing: boolean };
const live = async (client: TestClient) => (await rows<{ id: string; started_by: string; content_version_id: string | null; spec_version: number; hosting_project: string }>("select id, started_by, content_version_id, spec_version, hosting_project from public.site_publications where client_id = $1 and status = 'live'", [client.clientId]))[0];
const liveVersion = async (client: TestClient) => (await rows<{ live_version_id: string | null }>("select live_version_id from public.client_apps where client_id = $1", [client.clientId]))[0].live_version_id;
const count = async (table: string, client: TestClient) => (await rows<{ n: number }>(`select count(*)::int as n from public.${table} where client_id = $1`, [client.clientId]))[0].n;

/** Opens and finishes a publish of these hours, as the server does when the hosting has the site. */
async function publish(token: string, client: TestClient, hours: ClientHours): Promise<string> {
  const opened = await start(token, { hours });
  if (opened.error) throw new Error(opened.error.message);
  const done = await finish((opened.data as Opened).publishId, client.hostingProject);
  if (done.error) throw new Error(done.error.message);
  return done.data as string;
}

const later = (): ClientHours => ({ ...bakeryHours(), week: { ...bakeryHours().week, tue: { open: "09:00", close: "15:00" } } });

describe("the checks cannot be skipped", () => {
  let client: TestClient;
  let token: string;
  beforeAll(async () => {
    client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    token = (await clientOwner(owner, client)).token;
  });

  it("refuse content that is not right, with the reason, and store nothing", async () => {
    const hours = bakeryHours();
    const exception = (value: Record<string, unknown>) => ({ hours: { ...hours, exceptions: [{ from: "2026-12-24", to: "2026-12-24", hours: null, ...value }] } });
    const cases: [string, unknown][] = [
      ["shape", null],
      ["shape", "Ti–La 7–15"],
      ["unchanged", {}],
      ["shape", { hours, published: true }],
      // "offers" and "products" are kinds of content since part 2; any other key is still refused.
      ["shape", { hours, lunch: [] }],
      ["shape", { hours: { ...hours, status: "live" } }],
      ["shape", { hours: { week: { ...hours.week, holiday: null }, exceptions: [] } }],
      ["shape", { hours: { week: { mon: null }, exceptions: [] } }],
      ["shape", { hours: { ...hours, week: { ...hours.week, tue: { open: "07:00", close: "15:00", note: "x" } } } }],
      ["shape", { hours: { ...hours, week: { ...hours.week, tue: "7–15" } } }],
      ["time", { hours: { ...hours, week: { ...hours.week, tue: { open: "7", close: "15" } } } }],
      ["time", { hours: { ...hours, week: { ...hours.week, tue: { open: "24:00", close: "25:00" } } } }],
      ["time", { hours: { ...hours, week: { ...hours.week, tue: { open: 7, close: 15 } } } }],
      ["order", { hours: { ...hours, week: { ...hours.week, tue: { open: "15:00", close: "07:00" } } } }],
      ["order", { hours: { ...hours, week: { ...hours.week, tue: { open: "07:00", close: "07:00" } } } }],
      ["date", exception({ from: "2026-02-30" })],
      ["date", exception({ to: "tomorrow" })],
      ["date", exception({ from: 20261224 })],
      ["dates_order", exception({ from: "2026-12-26" })],
      ["too_far", exception({ from: "2099-01-01", to: "2099-01-02" })],
      ["too_long", exception({ to: "2099-01-02" })],
      ["order", exception({ hours: { open: "12:00", close: "08:00" } })],
      ["shape", exception({ html: "<p>" })],
      ["shape", exception({ note: 7 })],
      ["note_long", exception({ note: "x".repeat(61) })],
      ["note_characters", exception({ note: "<script>alert(1)</script>" })],
      ["note_characters", exception({ note: "<img src=x onerror=alert(1)>" })],
      ["note_characters", exception({ note: "Joulu\nrivi" })],
      ["too_many", { hours: { ...hours, exceptions: Array.from({ length: 21 }, (_, i) => ({ from: `2027-01-${String(i + 1).padStart(2, "0")}`, to: `2027-01-${String(i + 1).padStart(2, "0")}`, hours: null })) } }],
      ["shape", { hours: { ...hours, exceptions: [{ from: "2026-12-24", to: "2026-12-24" }] } }],
    ];
    for (const [reason, content] of cases) {
      const refused = await start(token, content);
      expect(refused.error?.code, JSON.stringify(content)).toBe("22023");
      expect(refused.error?.details, JSON.stringify(content)).toBe(reason);
    }
    expect(await count("client_content_versions", client)).toBe(0);
    expect(await count("client_publishes", client)).toBe(0);
    expect((await live(client)).started_by).toBe("studio");
  });

  it("record a publication only for a publish the checks opened, once, in the site's own hosting project", async () => {
    const before = await live(client);
    // Calling the last step directly: no such publish.
    expect((await finish(randomUUID(), client.hostingProject)).error?.code).toBe("P0002");
    // Nobody but the server may call it at all.
    expect((await owner.client.rpc("finish_client_publish", { p_publish: randomUUID(), p_deployment: {}, p_ms: 0 })).error).not.toBeNull();
    expect((await owner.client.rpc("start_client_change", { p_token: token, p_content: { hours: bakeryHours() } })).error).not.toBeNull();

    const opened = (await start(token, { hours: bakeryHours() })).data as Opened;
    // A deployment somewhere else is not this site.
    expect((await finish(opened.publishId, "prj_someone_else")).error?.code).toBe("22023");
    expect((await admin.rpc("finish_client_publish", { p_publish: opened.publishId, p_deployment: { hosting_project: client.hostingProject }, p_ms: 1 })).error?.code).toBe("22023");
    expect((await live(client)).id).toBe(before.id);
    // The right one is recorded once.
    expect((await finish(opened.publishId, client.hostingProject)).error).toBeNull();
    expect((await finish(opened.publishId, client.hostingProject)).error?.code).toBe("P0002");
    // A publish that failed cannot be finished afterwards.
    const second = (await start(token, { hours: later() })).data as Opened;
    expect((await fail(second.publishId)).error).toBeNull();
    expect((await finish(second.publishId, client.hostingProject)).error?.code).toBe("P0002");
    expect(await state(token)).toMatchObject({ hours: bakeryHours(), changes: [{ kind: "change", status: "failed" }, { kind: "change", status: "published" }] });
  });

  it("record what started the publication, the content version, who, before and after, and how long it took", async () => {
    const now = await live(client);
    expect(now).toMatchObject({ started_by: "client", spec_version: client.specVersion, hosting_project: client.hostingProject });
    expect(now.content_version_id).toBe(await liveVersion(client));
    const [version] = await rows<{ content: unknown; version: number }>("select content, version from public.client_content_versions where id = $1", [now.content_version_id]);
    expect(version).toEqual({ content: { hours: bakeryHours() }, version: 1 });
    const earlier = await rows<{ status: string }>("select status from public.site_publications where id = $1", [client.publicationId]);
    expect(earlier).toEqual([{ status: "previous" }]);
    const log = await rows<{ action: string; actor: { kind: string; role: string }; before: unknown; after: unknown; detail: { ms?: number; reason?: string } }>("select action, actor, before, after, detail from public.client_changes where client_id = $1 and action like '%publish%' order by id", [client.clientId]);
    expect(log).toMatchObject([
      { action: "content.published", actor: { kind: "client", role: "owner" }, before: null, after: { hours: bakeryHours() }, detail: { ms: 1234 } },
      { action: "publish.failed", actor: { kind: "client" }, detail: { reason: "test" } },
    ]);
    const [run] = await rows<{ duration_ms: number; status: string }>("select duration_ms, status from public.client_publishes where client_id = $1 and status = 'published'", [client.clientId]);
    expect(run).toEqual({ duration_ms: 1234, status: "published" });
    // The studio's members see it in the activity feed.
    const feed = await owner.client.from("activity_events").select("event_type, description").eq("entity_id", client.clientId).eq("event_type", "client_app.published");
    expect(feed.data).toEqual([{ event_type: "client_app.published", description: "The client changed the opening hours in the client app, and the site was published" }]);
  });

  it("refuse the same hours again: nothing has changed", async () => {
    const same = await start(token, { hours: bakeryHours() });
    expect(same.error).toMatchObject({ code: "22023", details: "unchanged" });
  });
});

describe("one publish at a time", () => {
  it("lets one of two publishes started at the same moment through", async () => {
    const client = await publishedClient(owner, studio, "Two at once (TEST)");
    const boss = await clientOwner(owner, client);
    const staff = await clientStaff(boss.token);
    const both = await Promise.all([start(boss.token, { hours: bakeryHours() }), start(staff.token, { hours: later() }), start(boss.token, { hours: later() })]);
    expect(both.filter((result) => !result.error)).toHaveLength(1);
    expect(both.filter((result) => result.error).map((result) => result.error!.code)).toEqual(["55006", "55006"]);
    expect(await count("client_publishes", client)).toBe(1);
    expect(await state(boss.token)).toMatchObject({ publishing: true });
  });

  it("refuses Undo while a change is being built, and a change while an Undo is", async () => {
    const client = await publishedClient(owner, studio, "Undo mid-build (TEST)");
    const { token } = await clientOwner(owner, client);
    await publish(token, client, bakeryHours());
    const building = (await start(token, { hours: later() })).data as Opened;
    expect((await startUndo(token)).error?.code).toBe("55006");
    await finish(building.publishId, client.hostingProject);
    const undoing = (await startUndo(token)).data as Opened;
    expect((await start(token, { hours: bakeryHours() })).error?.code).toBe("55006");
    expect((await startUndo(token)).error?.code).toBe("55006");
    await finish(undoing.publishId, client.hostingProject);
    expect(await state(token)).toMatchObject({ hours: bakeryHours(), publishing: false });
  });

  it("closes a publish that was cut off after ten minutes, and never finishes it", async () => {
    const client = await publishedClient(owner, studio, "Cut off (TEST)");
    const { token } = await clientOwner(owner, client);
    const lost = (await start(token, { hours: bakeryHours() })).data as Opened;
    expect((await start(token, { hours: later() })).error?.code).toBe("55006");
    await rows("update public.client_publishes set started_at = now() - interval '11 minutes' where id = $1", [lost.publishId]);
    const next = await start(token, { hours: later() });
    expect(next.error).toBeNull();
    expect((await finish(lost.publishId, client.hostingProject)).error?.code).toBe("P0002");
    expect((await finish((next.data as Opened).publishId, client.hostingProject)).error).toBeNull();
    expect(await state(token)).toMatchObject({ hours: later() });
  });

  it("fails when the studio published the site anew meanwhile, and says what is live now", async () => {
    const client = await publishedClient(owner, studio, "Meanwhile (TEST)");
    const { token } = await clientOwner(owner, client);
    const opened = (await start(token, { hours: bakeryHours() })).data as Opened;
    const studioPublication = await publishAsStudio(client, owner, studio);
    expect((await finish(opened.publishId, client.hostingProject)).error?.code).toBe("55006");
    const [{ deployment_id: deployment }] = await rows<{ deployment_id: string }>("select deployment_id from public.site_publications where id = $1", [studioPublication]);
    expect((await fail(opened.publishId)).data).toEqual({ hostingProject: client.hostingProject, deploymentId: deployment });
    expect((await live(client)).id).toBe(studioPublication);
    expect(await liveVersion(client)).toBeNull();
  });
});

describe("limits and switches", () => {
  it("takes 20 publishes a day per client, failed ones too, and starts again the next day", async () => {
    const client = await publishedClient(owner, studio, "Twenty (TEST)");
    const other = await publishedClient(owner, studio, "Twenty-one (TEST)");
    const { token } = await clientOwner(owner, client);
    const { token: otherToken } = await clientOwner(owner, other);
    for (let i = 0; i < 20; i++) {
      const opened = await start(token, { hours: { ...bakeryHours(), week: { ...bakeryHours().week, tue: { open: "07:00", close: `15:${10 + i}` } } } });
      expect(opened.error, `publish ${i + 1}`).toBeNull();
      if (i % 2) await fail((opened.data as Opened).publishId);
      else await finish((opened.data as Opened).publishId, client.hostingProject);
    }
    expect((await start(token, { hours: bakeryHours() })).error?.code).toBe("54000");
    expect((await startUndo(token)).error?.code).toBe("54000");
    // Another client's day is its own.
    expect((await start(otherToken, { hours: bakeryHours() })).error).toBeNull();
    await rows("update public.client_publishes set started_at = started_at - interval '1 day', finished_at = finished_at - interval '1 day' where client_id = $1", [client.clientId]);
    expect((await start(token, { hours: bakeryHours() })).error).toBeNull();
  });

  it("needs exactly one published site", async () => {
    const client = await publishedClient(owner, studio, "No site (TEST)");
    const { token } = await clientOwner(owner, client);
    await rows("update public.site_publications set status = 'previous' where client_id = $1", [client.clientId]);
    expect((await start(token, { hours: bakeryHours() })).error?.code).toBe("P0002");
    expect(await state(token)).toMatchObject({ site: null });
    expect(await count("client_publishes", client)).toBe(0);
  });
});

describe("Undo", () => {
  let client: TestClient;
  let token: string;
  beforeAll(async () => {
    client = await publishedClient(owner, studio, "Undo (TEST)");
    token = (await clientOwner(owner, client)).token;
  });

  it("has nothing to undo before the first change", async () => {
    expect(await state(token)).toMatchObject({ canUndo: false, hours: null });
    expect((await startUndo(token)).error?.code).toBe("P0001");
  });

  it("goes back one version: the content and the publication both end on the old one", async () => {
    await publish(token, client, bakeryHours());
    const first = await liveVersion(client);
    await publish(token, client, later());
    const second = await liveVersion(client);
    expect(second).not.toBe(first);
    expect(await state(token)).toMatchObject({ canUndo: true, hours: later() });

    const undo = (await startUndo(token)).data as Opened;
    // The site is built from the old content.
    expect(undo.content).toEqual({ hours: bakeryHours() });
    expect((await finish(undo.publishId, client.hostingProject)).error).toBeNull();
    expect(await liveVersion(client)).toBe(first);
    expect(await live(client)).toMatchObject({ started_by: "client", content_version_id: first });
    expect(await state(token)).toMatchObject({ canUndo: false, hours: bakeryHours(), changes: [{ kind: "undo", status: "published" }, { kind: "change" }, { kind: "change" }] });
    // What the studio's next publish reads as the client's content is the old version, so the undone change does not come back.
    const read = await owner.client.from("client_apps").select("live_version_id").eq("client_id", client.clientId).single();
    expect(read.data).toEqual({ live_version_id: first });
    const log = await rows<{ action: string; before: unknown; after: unknown }>("select action, before, after from public.client_changes where client_id = $1 order by id desc limit 1", [client.clientId]);
    expect(log).toEqual([{ action: "change.undone", before: { hours: later() }, after: { hours: bakeryHours() } }]);
    // One step only: an Undo is not undone.
    expect((await startUndo(token)).error?.code).toBe("P0001");
  });

  it("goes back to the spec's own hours when the first change is undone", async () => {
    const fresh = await publishedClient(owner, studio, "Undo first (TEST)");
    const boss = await clientOwner(owner, fresh);
    await publish(boss.token, fresh, bakeryHours());
    const undo = (await startUndo(boss.token)).data as Opened;
    expect(undo.content).toBeNull();
    await finish(undo.publishId, fresh.hostingProject);
    expect(await liveVersion(fresh)).toBeNull();
    expect(await live(fresh)).toMatchObject({ started_by: "client", content_version_id: null });
    expect(await state(boss.token)).toMatchObject({ hours: null, canUndo: false });
  });

  it("follows the site when the studio restores an earlier publication", async () => {
    const fresh = await publishedClient(owner, studio, "Restore (TEST)");
    const boss = await clientOwner(owner, fresh);
    await publish(boss.token, fresh, bakeryHours());
    expect(await state(boss.token)).toMatchObject({ hours: bakeryHours(), canUndo: true });
    expect((await admin.rpc("restore_site_publication", { p_publication: fresh.publicationId })).error).toBeNull();
    // The restored site was built before the client's change: the app shows that, and offers no Undo of something the site no longer shows.
    expect(await liveVersion(fresh)).toBeNull();
    expect(await state(boss.token)).toMatchObject({ hours: null, canUndo: false });
    expect((await startUndo(boss.token)).error?.code).toBe("P0001");
  });
});

describe("the records", () => {
  it("are append-only: the log and the content versions cannot be changed, even by the database owner", async () => {
    const client = await publishedClient(owner, studio, "Records (TEST)");
    const { token } = await clientOwner(owner, client);
    await publish(token, client, bakeryHours());
    for (const sql of [
      "update public.client_changes set action = 'nothing.happened' where client_id = $1",
      "delete from public.client_changes where client_id = $1",
      "update public.client_content_versions set content = '{}'::jsonb where client_id = $1",
      "update public.client_content_versions set version = 99 where client_id = $1",
      "delete from public.client_content_versions where client_id = $1",
    ]) {
      await expect(rows(sql, [client.clientId]), sql).rejects.toThrow(/append-only|never changed/);
    }
    await expect(rows("truncate public.client_changes")).rejects.toThrow();
    // The server's own role has no direct access to them at all.
    for (const table of ["client_changes", "client_content_versions", "client_publishes", "client_users", "client_sessions"]) {
      expect((await admin.from(table).select("*").limit(1)).error, table).not.toBeNull();
      expect((await admin.from(table).delete().eq("client_id", client.clientId)).error, table).not.toBeNull();
    }
    expect(await count("client_changes", client)).toBeGreaterThan(0);
  });

  it("keep a studio publication from carrying another client's content version", async () => {
    const one = await publishedClient(owner, studio, "Own content (TEST)");
    const two = await publishedClient(owner, studio, "Other content (TEST)");
    const { token } = await clientOwner(owner, one);
    await publish(token, one, bakeryHours());
    const version = await liveVersion(one);
    const record = (site: TestClient) => admin.rpc("record_site_publication", {
      p_publication: { id: randomUUID(), studio_id: studio, client_id: site.clientId, project_id: site.projectId, spec_id: site.specId, spec_version: site.specVersion, approved_build_id: null, hosting_project: site.hostingProject, deployment_id: "dpl_x", deployment_url: "https://x.example.test", domain: "", form_key: randomUUID().replace(/-/g, ""), form_recipient: "", site_name: "Test (TEST)", published_by: { kind: "human", name: "Owner", userId: owner.id }, content_version_id: version },
    });
    // Built with content that is not what client two's site shows (they keep none): refused, and nothing of theirs moves.
    const before = await live(two);
    expect((await record(two)).error?.code).toBe("55006");
    expect(await live(two)).toEqual(before);
    expect(before.content_version_id).toBeNull();
    expect((await record(one)).error).toBeNull();
    expect(await live(one)).toMatchObject({ started_by: "studio", content_version_id: version });
  });

  it("go when the client is anonymised: users, sessions, codes, log and content", async () => {
    const client = await publishedClient(owner, studio, "Forgotten (TEST)");
    const boss = await clientOwner(owner, client);
    await clientStaff(boss.token);
    await publish(boss.token, client, bakeryHours());
    await rows("select private.anonymise_client($1, true)", [client.clientId]);
    for (const table of ["client_users", "client_changes", "client_content_versions", "client_publishes", "client_apps"]) expect(await count(table, client), table).toBe(0);
    expect(await rows("select 1 from public.client_sessions s where not exists (select 1 from public.client_users u where u.id = s.user_id)")).toHaveLength(0);
    expect(JSON.stringify(await rows("select * from public.client_login_codes where user_id is not null and user_id not in (select id from public.client_users)"))).toBe("[]");
    expect(await state(boss.token)).toBeNull();
    expect(JSON.stringify(await rows("select * from public.site_publications where client_id = $1", [client.clientId]))).not.toContain(boss.email);
  });
});

describe("the whole way, through the app's own requests", () => {
  const origin = "http://127.0.0.1:3100";
  const pending: Promise<unknown>[] = [];
  const app = async (method: "GET" | "POST", path: string, options: { cookie?: string; form?: Record<string, string>; origin?: string | null; enabled?: boolean } = {}) => {
    const headers: Record<string, string> = { host: "127.0.0.1:3100", "accept-language": "sv" };
    if (options.cookie) headers.cookie = options.cookie;
    if (method === "POST" && options.origin !== null) headers.origin = options.origin ?? origin;
    if (method === "POST") headers["content-type"] = "application/x-www-form-urlencoded";
    const [pathname] = path.split("?");
    const response = await handleClientApp(new Request(`${origin}/app${path ? `/${path}` : ""}`, { method, headers, body: method === "POST" ? new URLSearchParams(options.form ?? {}).toString() : undefined }), pathname.split("/").filter(Boolean), {
      enabled: options.enabled ?? true,
      store: clientAppStore(),
      now: () => new Date(),
      nonce: "test-nonce",
      later: (work) => void pending.push(work()),
    });
    await Promise.all(pending.splice(0));
    return response;
  };
  /** The opening-hours form as a browser posts it. */
  const hoursForm = (hours: ClientHours, extra: Record<string, string> = {}) => {
    const form: Record<string, string> = {};
    for (const [day, value] of Object.entries(hours.week)) {
      if (value) Object.assign(form, { [`${day}_open`]: value.open, [`${day}_close`]: value.close });
      else form[`${day}_closed`] = "1";
    }
    return { ...form, ...extra };
  };

  let client: TestClient;
  let email: string;
  let cookie: string;

  beforeAll(async () => {
    client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    email = address("leipuri");
    expect((await owner.client.rpc("invite_client_owner", { p_client: client.clientId, p_email: email })).error).toBeNull();
  });

  it("answers 404 everywhere while the app is switched off", async () => {
    for (const [method, path] of [["GET", ""], ["GET", "hours"], ["GET", "manifest.webmanifest"], ["GET", "icon-192.png"], ["POST", "code"], ["POST", "sign-in"], ["POST", "hours"], ["POST", "undo"]] as const) {
      const response = await app(method, path, { enabled: false, form: { email } });
      expect(response.status, `${method} /app/${path}`).toBe(404);
      expect(await response.text()).toBe("Not found.");
    }
  });

  it("signs in with the e-mailed code, and says the same to an address it does not know", async () => {
    const page = await app("POST", "code", { form: { email } });
    const unknown = await app("POST", "code", { form: { email: "nobody@client-app.test" } });
    expect(page.status).toBe(200);
    expect(unknown.status).toBe(200);
    // The same page but for the address typed, and what is made from it alone (whoOf, for kept text): nothing says whether the address is known.
    expect((await unknown.text()).replaceAll("nobody@client-app.test", email).replaceAll(whoOf("nobody@client-app.test"), whoOf(email))).toBe(await page.text());
    expect(lastMail("nobody@client-app.test")).toBeNull();
    const mail = lastMail(email)!;
    expect(mail.subject).toContain(mail.code);
    expect(mail.text).toContain("Leipomo Rantala (TEST)");
    expect(mail.text).toContain(`${origin}/app`);

    const wrong = await app("POST", "sign-in", { form: { email, code: mail.code === "000000" ? "000001" : "000000" } });
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("set-cookie")).toBeNull();
    const signedIn = await app("POST", "sign-in", { form: { email, code: mail.code } });
    expect(signedIn.status).toBe(303);
    const set = signedIn.headers.get("set-cookie")!;
    expect(set).toMatch(new RegExp(`^${SESSION_COOKIE}=[0-9a-f]{64}; Path=/app; HttpOnly; SameSite=Lax; Max-Age=5184000$`));
    cookie = set.split(";")[0];
    const home = await (await app("GET", "", { cookie })).text();
    expect(home).toContain("Din webbplats är uppe");
    // Before the first change the app shows the hours the site's own text gives.
    expect(home).toContain("Mån–fre 8–16");
  });

  it("starts the week from what the site says, publishes Tuesday's new hours in each language, and undoes them", async () => {
    const form = await (await app("GET", "hours", { cookie })).text();
    expect(form).toContain('name="mon_open" type="time" value="08:00"');
    expect(form).toContain('name="sat_closed" value="1" data-closes checked');

    // The bakery's real week: Tuesday to Saturday 7–15. The answer is the status screen; the build runs after it.
    expect((await app("POST", "hours", { cookie, form: hoursForm(bakeryHours()) })).headers.get("location")).toMatch(/^\/app\/publish\?from=hours&t=\d+&after=\d+$/);
    expect(publishedPage("kontakt/index.html")).toContain("<dt>Tis–Lör</dt><dd>7–15</dd>");
    expect(publishedPage("fi/yhteystiedot/index.html")).toContain("<dt>Ti–La</dt><dd>7–15</dd>");
    expect(publishedPage("index.html")).not.toContain("Mån–fre 8–16");

    // Tuesday opens at 9 from now on, and the bakery is closed over Christmas.
    const tuesday = hoursForm(later(), { ex_from_0: "2026-12-24", ex_to_0: "2026-12-26", ex_kind_0: "closed", ex_note_0: "Joulu" });
    const done = await app("POST", "hours", { cookie, form: tuesday });
    expect(done.status).toBe(303);
    expect(done.headers.get("location")).toMatch(/^\/app\/publish\?from=hours&t=\d+&after=\d+$/);
    for (const [file, tue, rest] of [["kontakt/index.html", "<dt>Tis</dt><dd>9–15</dd>", "<dt>Ons–Lör</dt><dd>7–15</dd>"], ["fi/yhteystiedot/index.html", "<dt>Ti</dt><dd>9–15</dd>", "<dt>Ke–La</dt><dd>7–15</dd>"]]) {
      expect(publishedPage(file), file).toContain(tue);
      expect(publishedPage(file), file).toContain(rest);
      expect(publishedPage(file), file).not.toContain("Joulu");
    }
    // The status screen, read from the database: live with the time, the reminder of Google, and Undo.
    const status = await (await app("GET", done.headers.get("location")!.slice("/app/".length), { cookie })).text();
    expect(status).toMatch(/Publicerad kl\. \d{1,2}\.\d{2}/);
    expect(status).toContain('data-journey="live"');
    expect(status).toContain("Kom ihåg Google också");
    expect(status).toContain('action="/app/undo"');
    expect(await (await app("GET", "", { cookie })).text()).toContain('action="/app/undo"');
    expect(await live(client)).toMatchObject({ started_by: "client", spec_version: client.specVersion, content_version_id: await liveVersion(client) });
    const [run] = await rows<{ duration_ms: number }>("select duration_ms from public.client_publishes where client_id = $1 and status = 'published' order by finished_at desc limit 1", [client.clientId]);
    expect(run.duration_ms).toBeGreaterThanOrEqual(0);

    const undone = await app("POST", "undo", { cookie });
    expect(undone.headers.get("location")).toMatch(/^\/app\/publish\?from=undo&t=\d+&after=\d+$/);
    expect(publishedPage("kontakt/index.html")).toContain("<dt>Tis–Lör</dt><dd>7–15</dd>");
    expect(publishedPage("kontakt/index.html")).not.toContain("9–15");
    expect(publishedPage("fi/yhteystiedot/index.html")).toContain("<dt>Ti–La</dt><dd>7–15</dd>");
    expect(await (await app("GET", undone.headers.get("location")!.slice("/app/".length), { cookie })).text()).toContain("Webbplatsen visar den tidigare versionen igen.");
    const after = await (await app("GET", "", { cookie })).text();
    expect(after).not.toContain('action="/app/undo"');
    const [version] = await rows<{ content: unknown }>("select content from public.client_content_versions where id = $1", [(await live(client)).content_version_id]);
    expect(version.content).toEqual({ hours: bakeryHours() });
  });

  it("explains a mistake in words beside the field, publishes nothing, and writes what was typed as text", async () => {
    const before = await live(client);
    const form = hoursForm(bakeryHours(), { tue_open: "15:00", tue_close: "07:00", ex_from_0: "2026-12-24", ex_note_0: '<script>alert("x")</script>' });
    const response = await app("POST", "hours", { cookie, form });
    expect(response.status).toBe(422);
    const page = await response.text();
    expect(page).toContain('id="tue_problem" role="alert">Stängningstiden måste vara efter öppningstiden.');
    expect(page).toContain("Anteckningen kan inte innehålla tecknen &lt; och &gt;.");
    expect(page).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(page).not.toContain('<script>alert("x")');
    expect((await live(client)).id).toBe(before.id);
    expect(response.headers.get("content-security-policy")).toContain("script-src 'nonce-test-nonce'");
  });

  it("takes forms only from its own pages, and only with a good session", async () => {
    const before = await live(client);
    const elsewhere = await app("POST", "hours", { cookie, form: hoursForm(later()), origin: "https://evil.example" });
    expect(elsewhere.status).toBe(403);
    for (const path of ["hours", "undo", "hours/closed-today", "people/invite"]) {
      const signedOut = await app("POST", path, { form: hoursForm(later()) });
      expect(signedOut.status).toBe(303);
      expect(signedOut.headers.get("location")).toBe("/app");
      const forged = await app("POST", path, { cookie: `${SESSION_COOKIE}=${"0".repeat(64)}`, form: hoursForm(later()) });
      expect(forged.headers.get("location")).toBe("/app");
    }
    expect(await (await app("GET", "hours")).text()).toContain("Logga in");
    expect((await live(client)).id).toBe(before.id);
  });

  it("lets the owner invite one staff member, who can change the hours but not the people", async () => {
    const staffEmail = address("apulainen");
    expect((await app("POST", "people/invite", { cookie, form: { email: staffEmail } })).headers.get("location")).toBe("/app/people?done=invited");
    expect(await (await app("GET", "people", { cookie })).text()).toContain(staffEmail);
    const mail = lastMail(staffEmail)!;
    const signedIn = await app("POST", "sign-in", { form: { email: staffEmail, code: mail.code } });
    const staffCookie = signedIn.headers.get("set-cookie")!.split(";")[0];
    expect((await app("GET", "people", { cookie: staffCookie })).status).toBe(404);
    expect((await app("POST", "people/remove", { cookie: staffCookie })).status).toBe(404);
    expect((await app("POST", "people/invite", { cookie: staffCookie, form: { email: address("kaveri") } })).status).toBe(404);
    expect(await (await app("GET", "", { cookie: staffCookie })).text()).not.toContain('href="/app/people"');
    expect((await app("POST", "hours", { cookie: staffCookie, form: hoursForm(later()) })).headers.get("location")).toMatch(/^\/app\/publish\?from=hours&/);
    // Removed by the owner, the staff member's open app is signed out on its next request.
    expect((await app("POST", "people/remove", { cookie })).headers.get("location")).toBe("/app/people?done=removed");
    expect(await (await app("GET", "", { cookie: staffCookie })).text()).toContain("Logga in");
    expect((await app("POST", "hours", { cookie: staffCookie, form: hoursForm(bakeryHours()) })).headers.get("location")).toBe("/app");
    expect(publishedPage("kontakt/index.html")).toContain("<dt>Tis</dt><dd>9–15</dd>");
  });

  it("signs out", async () => {
    const out = await app("POST", "sign-out", { cookie });
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(await (await app("GET", "", { cookie })).text()).toContain("Logga in");
  });
});
