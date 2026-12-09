/**
 * The lunch menu in the client app, against a local Supabase stack. Two TEST
 * clients: one never sees or changes the other's lunch. The checks hold when
 * the database's functions are called directly. A day that is over drops
 * off through the nightly rebuild (the clock is moved by hand, as in
 * client-app-refresh.test.ts). The last part walks a week's lunch through
 * the app's own request handler, with a translation that is not a model's
 * (the test provider) and the hosting writing to a folder.
 */
process.env.STUDIO_AGENT_PROVIDER = "fixture";
process.env.CLIENT_APP_ENABLED = "1";

import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { todayInFinland } from "@/lib/client-app/hours";
import { lunchDayLabel, type ClientLunch } from "@/lib/client-app/lunch";
import { handleClientApp, SESSION_COOKIE } from "@/server/client-app/app";
import { refreshClientSites } from "@/server/client-app/refresh";
import { clientAppStore } from "@/server/client-app/store";
import { admin, anonClient, asDatabaseOwner, createStudio, createUser, type TestUser } from "./helpers";
import { bakeryHours, clientOwner, clientStaff, publishedClient, publishedPage, rows, type TestClient } from "./client-app-helpers";

let owner: TestUser;
let stranger: TestUser;
let studio: string;
let rantala: TestClient;
let axivo: TestClient;
let rantalaToken: string;
let axivoToken: string;

const today = todayInFinland(new Date());
const day = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);

const start = (token: string, content: unknown) => admin.rpc("start_client_change", { p_token: token, p_content: content });
const finish = (publishId: string, hostingProject: string) => admin.rpc("finish_client_publish", { p_publish: publishId, p_deployment: { hosting_project: hostingProject, deployment_id: `dpl_${randomUUID().slice(0, 8)}` }, p_ms: 10 });
const state = async (token: string) => (await admin.rpc("client_app_state", { p_token: token })).data as { hours: unknown; lunch: ClientLunch | null; offers: unknown[]; canUndo: boolean; changes: { what: string[] }[] } | null;
const lunch = (more: Partial<ClientLunch> = {}): ClientLunch => ({ language: "fi", days: [{ date: today, dishes: [{ words: { fi: "Lohikeitto", sv: "Laxsoppa" }, diets: ["L", "G"], price: 1290 }, { words: { fi: "Kasvislasagne" } }] }, { date: day(1), dishes: [{ words: { fi: "Lihapullat ja perunamuusi" } }] }], ...more });

async function publish(token: string, client: TestClient, content: unknown) {
  const opened = await start(token, content);
  if (opened.error) throw new Error(`${opened.error.message} ${opened.error.details ?? ""}`);
  const done = await finish((opened.data as { publishId: string }).publishId, client.hostingProject);
  if (done.error) throw new Error(done.error.message);
  return opened.data as { content: { hours?: unknown; lunch?: ClientLunch } };
}

/** Makes the client's site look as it would some days after it was built with this content. */
async function aged(client: TestClient, content: unknown, builtDaysAgo: number): Promise<string> {
  const [{ id }] = await rows<{ id: string }>("insert into public.client_content_versions (studio_id, client_id, version, content) values ($1, $2, coalesce((select max(version) from public.client_content_versions where client_id = $2), 0) + 1, $3) returning id", [studio, client.clientId, JSON.stringify(content)]);
  await rows("update public.client_apps set live_version_id = $1 where client_id = $2", [id, client.clientId]);
  await rows("update public.site_publications set created_at = now() - make_interval(days => $1), content_version_id = $2 where client_id = $3 and status = 'live'", [builtDaysAgo, id, client.clientId]);
  return id;
}

beforeAll(async () => {
  owner = await createUser("lunch-owner");
  stranger = await createUser("lunch-stranger");
  studio = await createStudio(owner, "Client lunch test");
  await createStudio(stranger, "Another studio");
  rantala = await publishedClient(owner, studio, "Kahvila Rantala (TEST)");
  axivo = await publishedClient(owner, studio, "Axivo (TEST)");
  rantalaToken = (await clientOwner(owner, rantala)).token;
  axivoToken = (await clientOwner(owner, axivo)).token;
});

describe("a client's lunch menu", () => {
  it("is kept beside the hours, and a change of one keeps the other", async () => {
    expect((await state(rantalaToken))!.lunch).toBeNull();
    await publish(rantalaToken, rantala, { hours: bakeryHours() });
    const opened = await publish(rantalaToken, rantala, { lunch: lunch() });
    expect(opened.content.hours).toEqual(bakeryHours());
    expect(opened.content.lunch).toEqual(lunch());
    const now = (await state(rantalaToken))!;
    expect(now.lunch).toEqual(lunch());
    expect(now.hours).toEqual(bakeryHours());
    expect(now.changes[0].what).toEqual(["lunch"]);
    expect(now.canUndo).toBe(true);
    // Changing the hours keeps the lunch.
    const closed = { ...bakeryHours(), exceptions: [{ from: day(3), to: day(3), hours: null }] };
    expect((await publish(rantalaToken, rantala, { hours: closed })).content.lunch).toEqual(lunch());
  });

  it("is one client's own: the other client never sees it, and cannot change it", async () => {
    const other = (await state(axivoToken))!;
    expect(other.lunch).toBeNull();
    expect(other.changes).toEqual([]);
    await publish(axivoToken, axivo, { lunch: lunch({ days: [{ date: today, dishes: [{ words: { fi: "Hernekeitto" } }] }] }) });
    expect((await state(rantalaToken))!.lunch).toEqual(lunch());
    expect((await state(axivoToken))!.lunch!.days[0].dishes[0].words.fi).toBe("Hernekeitto");
    // No request names a client: a field for one is refused as content that is not right.
    expect((await start(axivoToken, { lunch: lunch(), client_id: rantala.clientId })).error).toMatchObject({ code: "22023", details: "shape" });
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_content_versions where client_id = $1 and content -> 'lunch' -> 'days' -> 0 -> 'dishes' -> 0 -> 'words' ->> 'fi' = 'Hernekeitto'", [rantala.clientId]))[0].n).toBe(0);
  });

  it("is read by the studio's members and by nobody else", async () => {
    const mine = await owner.client.from("client_content_versions").select("content").eq("client_id", rantala.clientId);
    expect(mine.data!.some((row) => (row.content as { lunch?: unknown }).lunch)).toBe(true);
    expect((await stranger.client.from("client_content_versions").select("content").eq("client_id", rantala.clientId)).data ?? []).toEqual([]);
    expect((await anonClient().from("client_content_versions").select("content").eq("client_id", rantala.clientId)).data ?? []).toEqual([]);
    // Nobody writes a version directly, a member of the studio included.
    expect((await owner.client.from("client_content_versions").insert({ studio_id: studio, client_id: rantala.clientId, version: 99, content: { lunch: lunch() } })).error).not.toBeNull();
    // The functions are the server's alone.
    for (const client of [anonClient(), owner.client, stranger.client]) expect((await client.rpc("start_client_change", { p_token: rantalaToken, p_content: { lunch: lunch() } })).error).not.toBeNull();
  });

  it("can be changed by the staff member too", async () => {
    const staff = await clientStaff(axivoToken);
    await publish(staff.token, axivo, { lunch: lunch({ days: [{ date: today, dishes: [{ words: { fi: "Kanakeitto" } }] }] }) });
    expect((await state(axivoToken))!.lunch!.days[0].dishes[0].words.fi).toBe("Kanakeitto");
  });

  it("is taken away by a lunch without days, and Undo puts it back", async () => {
    const client = await publishedClient(owner, studio, "Kahvila Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    // Nothing to take away: nothing changes.
    expect((await start(token, { lunch: { language: "fi", days: [] } })).error).toMatchObject({ code: "22023", details: "unchanged" });
    await publish(token, client, { lunch: lunch() });
    const removed = await publish(token, client, { lunch: { language: "fi", days: [] } });
    expect(removed.content.lunch).toBeUndefined();
    expect((await state(token))!.lunch).toBeNull();
    const undo = await admin.rpc("start_client_undo", { p_token: token });
    expect(undo.error).toBeNull();
    expect((await finish((undo.data as { publishId: string }).publishId, client.hostingProject)).error).toBeNull();
    expect((await state(token))!.lunch).toEqual(lunch());
  });
});

describe("the database's own checks on a lunch", () => {
  const refused = async (value: unknown) => (await start(rantalaToken, { lunch: value })).error;
  const dish = (more: Record<string, unknown> = {}) => ({ words: { fi: "Keitto" }, ...more });
  const oneDay = (dishes: unknown[], date = day(2)) => ({ language: "fi", days: [{ date, dishes }] });

  it("refuse what is not a lunch, each with its reason", async () => {
    const cases: [unknown, string][] = [
      [[], "shape"],
      [{ language: "fi" }, "shape"],
      [{ language: "de", days: [{ date: today, dishes: [dish()] }] }, "shape"],
      [{ language: "fi", days: [{ date: today, dishes: [dish()] }], extra: 1 }, "shape"],
      [oneDay([dish()], "2026-02-30"), "date"],
      [oneDay([dish()], day(14)), "too_far"],
      [oneDay([]), "shape"],
      [oneDay(Array.from({ length: 9 }, () => dish())), "too_many_dishes"],
      [oneDay([{ words: { sv: "Bara svenska" } }]), "shape"],
      [oneDay([dish({ html: "<p>" })]), "shape"],
      [oneDay([{ words: { fi: "x".repeat(81) } }]), "dish_long"],
      [oneDay([{ words: { fi: "<b>Keitto</b>" } }]), "dish_characters"],
      [oneDay([{ words: { fi: "Kei​tto" } }]), "dish_characters"],
      [oneDay([{ words: { fi: "Keitto", sv: "<script>alert(1)</script>" } }]), "dish_characters"],
      [oneDay([dish({ diets: ["L", "X"] })]), "diets"],
      [oneDay([dish({ diets: ["L", "L"] })]), "diets"],
      [oneDay([dish({ diets: [] })]), "diets"],
      [oneDay([dish({ diets: "L" })]), "diets"],
      [oneDay([dish({ price: 0 })]), "price"],
      [oneDay([dish({ price: -5 })]), "price"],
      [oneDay([dish({ price: 12.5 })]), "price"],
      [oneDay([dish({ price: 100000 })]), "price"],
      [oneDay([dish({ price: "1290" })]), "price"],
      [{ language: "fi", days: [{ date: day(2), dishes: [dish()] }, { date: day(2), dishes: [dish()] }] }, "shape"],
      [{ language: "fi", days: [{ date: day(3), dishes: [dish()] }, { date: day(2), dishes: [dish()] }] }, "shape"],
      [{ language: "fi", days: Array.from({ length: 15 }, (_, n) => ({ date: day(n), dishes: [dish()] })) }, "too_many_days"],
    ];
    for (const [value, reason] of cases) expect(await refused(value), JSON.stringify(value).slice(0, 120)).toMatchObject({ code: "22023", details: reason });
    // None of it was stored.
    expect((await state(rantalaToken))!.lunch).toEqual(lunch());
  });

  it("drop a day that is already over instead of storing it", async () => {
    const client = await publishedClient(owner, studio, "Kahvila Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    // Only yesterday: nothing is left, so nothing changes.
    expect((await start(token, { lunch: oneDay([dish()], day(-1)) })).error).toMatchObject({ code: "22023", details: "unchanged" });
    const opened = await publish(token, client, { lunch: { language: "fi", days: [{ date: day(-1), dishes: [dish()] }, { date: today, dishes: [dish()] }] } });
    expect(opened.content.lunch!.days.map((entry) => entry.date)).toEqual([today]);
  });
});

describe("a day of lunch that is over", () => {
  it("is taken off the site by the nightly rebuild, and the rest stays", async () => {
    const client = await publishedClient(owner, studio, "Kahvila Rantala (TEST)");
    const token = (await clientOwner(owner, client)).token;
    // Built two days ago with the lunch of yesterday, today and tomorrow.
    const past: ClientLunch = { language: "sv", days: [{ date: day(-1), dishes: [{ words: { sv: "Gårdagens soppa" } }] }, { date: today, dishes: [{ words: { sv: "Dagens laxsoppa", fi: "Päivän lohikeitto" }, price: 1290 }] }, { date: day(1), dishes: [{ words: { sv: "Morgondagens gryta" } }] }] };
    await aged(client, { lunch: past }, 2);
    const due = (await admin.rpc("client_refreshes_due")).data as { clientId: string; reason: string }[];
    expect(due.find((entry) => entry.clientId === client.clientId)?.reason).toBe("lunch");
    // The rebuild of this one client (a whole run would also take whatever other tests left due).
    const publishing = clientAppStore()!.publishing()!;
    expect(await refreshClientSites({ due: async () => [{ clientId: client.clientId, reason: "lunch" }], publishing, origin: "https://studio.example.test", now: () => Date.now() })).toMatchObject({ refreshed: 1, failed: 0 });
    const now = (await state(token))!;
    expect(now.lunch!.days.map((entry) => entry.date)).toEqual([today, day(1)]);
    const home = publishedPage("index.html");
    expect(home).toContain("Dagens laxsoppa");
    expect(home).toContain("Morgondagens gryta");
    expect(home).not.toContain("Gårdagens soppa");
    expect(publishedPage("fi/index.html")).toContain("Päivän lohikeitto");
    const [log] = await rows<{ action: string; detail: { passed: string } }>("select action, detail from public.client_changes where client_id = $1 order by id desc limit 1", [client.clientId]);
    expect(log).toMatchObject({ action: "site.refreshed", detail: { passed: "lunch" } });
  });

  it("is not a reason to rebuild when the site was built after it", async () => {
    const client = await publishedClient(owner, studio, "Kahvila Rantala (TEST)");
    await aged(client, { lunch: { language: "sv", days: [{ date: day(-3), dishes: [{ words: { sv: "Soppa" } }] }, { date: today, dishes: [{ words: { sv: "Gryta" } }] }] } }, 1);
    const due = (await admin.rpc("client_refreshes_due")).data as { clientId: string }[];
    expect(due.some((entry) => entry.clientId === client.clientId)).toBe(false);
    expect((await admin.rpc("start_client_refresh", { p_client: client.clientId })).error).toMatchObject({ code: "22023", details: "unchanged" });
  });
});

describe("a week's lunch, through the app's own request handler", () => {
  const origin = "https://studio.example.test";
  let client: TestClient;
  let other: TestClient;
  let cookie: string;
  let otherCookie: string;
  // A publish's build and hosting run after the answer (Next's after()); the test looks once they are done.
  const pending: Promise<unknown>[] = [];

  async function app(method: "GET" | "POST", path: string, options: { cookie?: string; form?: Record<string, string> } = {}): Promise<Response> {
    const headers: Record<string, string> = { host: "studio.example.test", "accept-language": "fi" };
    if (options.cookie) headers.cookie = options.cookie;
    let body: FormData | undefined;
    if (method === "POST") {
      headers.origin = origin;
      body = new FormData();
      for (const [name, value] of Object.entries(options.form ?? {})) body.append(name, value);
    }
    const [pathname] = path.split("?");
    const response = await handleClientApp(new Request(`${origin}/app${path ? `/${path}` : ""}`, { method, headers, body }), pathname.split("/").filter(Boolean), { enabled: true, store: clientAppStore(), now: () => new Date(), nonce: "test-nonce", later: (work) => void pending.push(work()), origin });
    await Promise.all(pending.splice(0));
    return response;
  }
  const unescape = (value: string) => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  function hiddenFields(page: string, action: string): Record<string, string> {
    const form = page.split(`action="${action}"`)[1]?.split("</form>")[0] ?? "";
    return Object.fromEntries([...form.matchAll(/<input type="hidden" name="([a-z]+)" value="([^"]*)">/g)].map((match) => [match[1], unescape(match[2])]));
  }
  /** The site's spec says what kind of business it is; the Lunch screen is for cafés and restaurants. */
  const industry = (site: TestClient, value: string) =>
    asDatabaseOwner(async (db) => {
      // Past the rule that only a person changes a spec: the test stands in for the studio having drafted it so.
      await db.query("begin");
      await db.query("set local session_replication_role = replica");
      await db.query("update public.site_specs set spec = jsonb_set(spec, '{strategy,industry}', to_jsonb($2::text)) where id = $1", [site.specId, value]);
      await db.query("commit");
    });

  beforeAll(async () => {
    client = await publishedClient(owner, studio, "Kahvila Rantala (TEST)");
    other = await publishedClient(owner, studio, "Axivo (TEST)");
    cookie = `${SESSION_COOKIE}=${(await clientOwner(owner, client)).token}`;
    otherCookie = `${SESSION_COOKIE}=${(await clientOwner(owner, other)).token}`;
    await industry(client, "cafe_restaurant");
    await industry(other, "consulting");
  });

  it("shows the Lunch screen to a café's signed-in user, and to nobody else", async () => {
    expect(await (await app("GET", "lunch")).text()).toContain("Kirjaudu sisään");
    const page = await (await app("GET", "lunch", { cookie })).text();
    expect(page).toContain("Lounaslista");
    expect(page).toContain(`<label for="day_${today}">${lunchDayLabel(today, "fi")}</label>`);
    expect(await (await app("GET", "", { cookie })).text()).toContain('href="/app/lunch"');
    // A consulting firm has no Lunch screen, and posting to its address publishes nothing.
    expect((await app("GET", "lunch", { cookie: otherCookie })).status).toBe(404);
    // No menu row to it (the page's script names /app/lunch/edit on every page, as where kept text goes back to).
    expect(await (await app("GET", "", { cookie: otherCookie })).text()).not.toContain('href="/app/lunch"');
    expect((await app("POST", "lunch/publish", { cookie: otherCookie, form: { language: "fi", lunch: JSON.stringify({ days: { [today]: "Keitto" } }) } })).status).toBe(404);
    expect((await state(otherCookie.split("=")[1]))!.lunch).toBeNull();
    // Signed out: a post gets nowhere.
    expect((await app("POST", "lunch/publish", { form: { language: "fi", lunch: JSON.stringify({ days: { [today]: "Keitto" } }) } })).status).toBe(303);
    expect((await state(cookie.split("=")[1]))!.lunch).toBeNull();
  });

  it("previews how the lines were read with the translations, publishes, and shows the lunch on the site in both languages", async () => {
    const preview = await app("POST", "lunch/preview", { cookie, form: { language: "fi", [`day_${today}`]: "Lohikeitto L, G 12,90\nKasvislasagne VEG", [`day_${day(1)}`]: "Keitto FIXTURE_INVENT 9,50 €" } });
    expect(preview.status).toBe(200);
    const page = await preview.text();
    // Each mark is a chip that says what it means; the price stands apart.
    expect(page).toContain('<span class="chip"><b>L</b> laktoositon</span><span class="chip"><b>G</b> gluteeniton</span>');
    expect(page).toContain('<span class="price">12,90 €</span>');
    // The test provider's translation of one dish adds a name and a number: that dish keeps the client's own words.
    expect(page).toContain("Yhdelle ruoalle emme saaneet varmaa käännöstä kielelle ruotsi.");
    expect(page).not.toContain("Saarinen");
    // The request is in the log, and the studio got a note.
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_changes where client_id = $1 and action = 'translation.requested'", [client.clientId]))[0].n).toBe(1);
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_changes where client_id = $1 and action = 'translation.left_out'", [client.clientId]))[0].n).toBe(1);
    // Nothing is on the site yet.
    expect((await state(cookie.split("=")[1]))!.lunch).toBeNull();

    const published = await app("POST", "lunch/publish", { cookie, form: hiddenFields(page, "/app/lunch/publish") });
    expect(published.status).toBe(303);
    expect(published.headers.get("location")).toMatch(/^\/app\/publish\?from=lunch%2Fpublish&t=\d+&after=\d+&share=1$/);
    const now = (await state(cookie.split("=")[1]))!;
    expect(now.lunch!.days.map((entry) => entry.date)).toEqual([today, day(1)]);
    expect(now.lunch!.days[0].dishes[0]).toMatchObject({ words: { fi: "Lohikeitto", sv: expect.any(String) }, diets: ["L", "G"], price: 1290 });
    expect(now.lunch!.days[1].dishes[0]).toEqual({ words: { fi: "Keitto FIXTURE_INVENT" }, price: 950 });
    // The site is Swedish first, Finnish under /fi/.
    const fi = publishedPage("fi/index.html");
    expect(fi).toContain("Lounaslista");
    expect(fi).toContain(lunchDayLabel(today, "fi"));
    expect(fi).toContain("Lohikeitto");
    expect(fi).toContain("L = laktoositon, G = gluteeniton, VEG = kasvisruoka");
    const sv = publishedPage("index.html");
    expect(sv).toContain("Lunchmeny");
    expect(sv).toContain(lunchDayLabel(today, "sv"));
    expect(sv).toContain(now.lunch!.days[0].dishes[0].words.sv!);
    // No safe Swedish name: the dish is on the Swedish list in the client's own words.
    expect(sv).toContain("Keitto FIXTURE_INVENT");
    expect(publishedPage("site.css")).toContain(".lunch-day");
    // After the publish the screen offers today's lunch to share, and the form holds the list as written.
    const after = await (await app("GET", "lunch?done=published", { cookie })).text();
    expect(after).toContain('id="share"');
    expect(after).toContain("Lohikeitto L, G 12,90 €\nKasvislasagne VEG</textarea>");
  });

  it("does not translate again what was on the list before", async () => {
    const before = (await rows<{ n: number }>("select count(*)::int as n from public.client_changes where client_id = $1 and action = 'translation.requested'", [client.clientId]))[0].n;
    const form = hiddenFields(await (await app("GET", "lunch", { cookie })).text(), "/app/lunch/preview");
    const preview = await app("POST", "lunch/preview", { cookie, form: { ...form, [`day_${today}`]: "Lohikeitto L, G 12,90\nKasvislasagne VEG", [`day_${day(1)}`]: "" } });
    expect(preview.status).toBe(200);
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_changes where client_id = $1 and action = 'translation.requested'", [client.clientId]))[0].n).toBe(before);
    const published = await app("POST", "lunch/publish", { cookie, form: hiddenFields(await preview.text(), "/app/lunch/publish") });
    expect(published.status).toBe(303);
    const now = (await state(cookie.split("=")[1]))!;
    expect(now.lunch!.days.map((entry) => entry.date)).toEqual([today]);
    expect(now.lunch!.days[0].dishes[0].words.sv).toBeTruthy();
    expect(publishedPage("index.html")).not.toContain("FIXTURE_INVENT");
  });

  it("takes the lunch off the site when the list is emptied, and Undo brings it back", async () => {
    const preview = await app("POST", "lunch/preview", { cookie, form: { language: "fi", [`day_${today}`]: "" } });
    const page = await preview.text();
    expect(page).toContain("Lista on tyhjä.");
    const published = await app("POST", "lunch/publish", { cookie, form: hiddenFields(page, "/app/lunch/publish") });
    expect(published.headers.get("location")).toMatch(/^\/app\/publish\?from=lunch%2Fpublish&t=\d+&after=\d+$/);
    expect((await state(cookie.split("=")[1]))!.lunch).toBeNull();
    expect(publishedPage("index.html")).not.toContain("Lunchmeny");
    expect(publishedPage("site.css")).not.toContain(".lunch-day");
    expect((await app("POST", "undo", { cookie })).headers.get("location")).toMatch(/^\/app\/publish\?from=undo&t=\d+&after=\d+$/);
    expect(publishedPage("index.html")).toContain("Lunchmeny");
    expect((await state(cookie.split("=")[1]))!.lunch!.days).toHaveLength(1);
  });
});
