/**
 * The client app's fixes after the red team, against a local Supabase
 * stack: what the red team's own tests (client-app-redteam.test.ts) do not
 * pin down. Inviting people without telling or holding anything, staff who
 * leave with their owner, the limits on invitations, and a client's
 * translations counted apart from the studio's own agent runs.
 * Every client and address is an invented TEST one.
 */
process.env.CLIENT_APP_ENABLED = "1";
process.env.STUDIO_AGENT_PROVIDER = "fixture";

import { beforeAll, describe, expect, it } from "vitest";
import { handleClientApp, SESSION_COOKIE } from "@/server/client-app/app";
import { SupabaseIntakeStore } from "@/server/agents/supabase-intake-store";
import { clientAppStore } from "@/server/client-app/store";
import { admin, anonClient, createStudio, createUser, type TestUser } from "./helpers";
import { address, clientOwner, clientStaff, lastMail, publishedClient, rows, signIn } from "./client-app-helpers";

let owner: TestUser;
let studio: string;
let other: TestUser;
let otherStudio: string;

const origin = "https://studio.example.test";
/** A form posted to the app's own request handler, with the work it leaves for after the response done. */
async function post(path: string, token: string, form: Record<string, string>): Promise<Response> {
  const pending: Promise<unknown>[] = [];
  const response = await handleClientApp(
    new Request(`${origin}/app/${path}`, { method: "POST", headers: { host: "studio.example.test", origin, cookie: `${SESSION_COOKIE}=${token}`, "content-type": "application/x-www-form-urlencoded", "accept-language": "en" }, body: new URLSearchParams(form).toString() }),
    path.split("/"),
    { enabled: true, store: clientAppStore(), now: () => new Date(), nonce: "test-nonce", later: (work) => void pending.push(work()) },
  );
  await Promise.all(pending);
  return response;
}
const state = async (token: string) => (await admin.rpc("client_app_state", { p_token: token })).data as { client: string; user: { email: string; role: string }; staff: { email: string } | null } | null;
const invite = (token: string, email: string) => admin.rpc("client_invite_staff", { p_token: token, p_email: email });
const users = (clientId: string) => rows<{ email: string; role: string; placeholder: boolean; removed: boolean }>("select email, role, placeholder, removed_at is not null as removed from public.client_users where client_id = $1 order by created_at", [clientId]);
const requestCode = async (email: string) => (await admin.rpc("request_client_login_code", { p_email: email })).data as { limited: boolean; code?: string; client?: string };

beforeAll(async () => {
  owner = await createUser("fixes-owner");
  studio = await createStudio(owner, "Client app fixes");
  other = await createUser("fixes-other");
  otherStudio = await createStudio(other, "Another studio");
});

describe("inviting an address that signs in to another client", () => {
  it("looks to the inviting owner exactly like inviting a free address, on the answer and on the People screen", async () => {
    const mine = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const twin = await publishedClient(owner, studio, "Leipomo Rantala 2 (TEST)");
    const theirs = await publishedClient(other, otherStudio, "Axivo (TEST)");
    const theirOwner = await clientOwner(other, theirs);
    const boss = (await clientOwner(owner, mine)).token;
    const twinBoss = (await clientOwner(owner, twin)).token;
    const free = address("free");

    const known = await post("people/invite", boss, { email: theirOwner.email });
    const unknown = await post("people/invite", twinBoss, { email: free });
    expect([known.status, known.headers.get("location")]).toEqual([303, "/app/people?done=invited"]);
    expect([unknown.status, unknown.headers.get("location")]).toEqual([303, "/app/people?done=invited"]);
    // Both owners see the address they invited as their staff member, and can remove it.
    expect((await state(boss))?.staff).toEqual({ email: theirOwner.email });
    expect((await state(twinBoss))?.staff).toEqual({ email: free });
    // The free address got its invitation. The other client's owner got nothing, and nothing of theirs changed.
    expect(lastMail(free)?.text).toContain("Leipomo Rantala 2 (TEST)");
    expect(lastMail(theirOwner.email)).toBeNull();
    expect(await state(theirOwner.token)).toMatchObject({ client: "Axivo (TEST)", user: { role: "owner" } });
    // The kept invitation is nobody's user: a code asked for that address is for their own client, never for the inviter's.
    expect(await users(mine.clientId)).toContainEqual({ email: theirOwner.email, role: "staff", placeholder: true, removed: false });
    expect((await requestCode(theirOwner.email)).client).toBe("Axivo (TEST)");
    expect(await state(await signIn(theirOwner.email))).toMatchObject({ client: "Axivo (TEST)", user: { role: "owner" } });
    // Removing it works as for any staff member.
    expect((await post("people/remove", boss, {})).headers.get("location")).toBe("/app/people?done=removed");
    expect((await state(boss))?.staff).toBeNull();
    // Both invitations are in the log alike.
    for (const client of [mine, twin]) expect((await rows("select 1 from public.client_changes where client_id = $1 and action = 'user.invited' and actor ->> 'kind' = 'client'", [client.clientId])).length).toBe(1);
  });

  it("gives the same answers whichever was invited first, because a new invitation replaces one nobody answered", async () => {
    const mine = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const theirs = await publishedClient(other, otherStudio, "Axivo (TEST)");
    const taken = (await clientOwner(other, theirs)).email;
    const boss = (await clientOwner(owner, mine)).token;
    const free = address("free");
    for (const email of [free, taken, free, taken]) {
      const answer = await post("people/invite", boss, { email });
      expect([answer.status, answer.headers.get("location")], email).toEqual([303, "/app/people?done=invited"]);
      expect((await state(boss))?.staff).toEqual({ email });
    }
    // One staff member at a time, all the same: the earlier invitations are removed.
    expect((await users(mine.clientId)).filter((user) => user.role === "staff" && !user.removed)).toEqual([{ email: taken, role: "staff", placeholder: true, removed: false }]);
    // The replaced invitation's code is dead: the free address cannot sign in to this client any more.
    expect((await requestCode(free)).code).toBeUndefined();
  });

  it("still refuses a second staff member once the first has signed in, and the owner's own address", async () => {
    const mine = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const boss = await clientOwner(owner, mine);
    const own = await post("people/invite", boss.token, { email: boss.email });
    expect(own.status).toBe(400);
    expect(await own.text()).toContain("That address already has access to the app. Enter someone else&#39;s address.");
    const staff = await clientStaff(boss.token);
    expect((await invite(boss.token, address("second"))).error).toMatchObject({ code: "23505", details: "staff_exists" });
    expect((await post("people/invite", boss.token, { email: address("second") })).status).toBe(400);
    expect((await state(boss.token))?.staff).toEqual({ email: staff.email });
    expect(await state(staff.token)).toMatchObject({ user: { role: "staff" } });
  });
});

describe("an address invited as staff that nobody has answered", () => {
  it("goes to a studio that names it as the owner of its own client, and the first inviter sees no difference", async () => {
    const mine = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const theirs = await publishedClient(other, otherStudio, "Axivo (TEST)");
    const boss = (await clientOwner(owner, mine)).token;
    const wanted = address("owner-to-be");
    expect((await invite(boss, wanted)).error).toBeNull();
    expect((await requestCode(wanted)).client).toBe("Leipomo Rantala (TEST)");

    expect((await other.client.rpc("invite_client_owner", { p_client: theirs.clientId, p_email: wanted })).error).toBeNull();
    // The address is the other client's owner now, and signs in there only.
    expect((await requestCode(wanted)).client).toBe("Axivo (TEST)");
    expect(await state(await signIn(wanted))).toMatchObject({ client: "Axivo (TEST)", user: { role: "owner" } });
    // The first inviter still sees their invitation, which is now a placeholder, and nothing in their log says why.
    expect((await state(boss))?.staff).toEqual({ email: wanted });
    expect(await users(mine.clientId)).toContainEqual({ email: wanted, role: "staff", placeholder: true, removed: false });
    expect((await rows<{ action: string }>("select action from public.client_changes where client_id = $1 order by id", [mine.clientId])).map((row) => row.action)).toEqual(["app.switched", "user.invited", "user.invited"]);
  });

  it("is not taken from a staff member who has signed in, and gives way to another client's invitation only after 14 days", async () => {
    const mine = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const theirs = await publishedClient(other, otherStudio, "Axivo (TEST)");
    const boss = (await clientOwner(owner, mine)).token;
    const theirBoss = (await clientOwner(other, theirs)).token;
    // Signed in: the address is theirs, and no studio takes it.
    const staff = await clientStaff(boss);
    expect((await other.client.rpc("invite_client_owner", { p_client: theirs.clientId, p_email: staff.email })).error?.code).toBe("23505");
    expect(await state(staff.token)).toMatchObject({ client: "Leipomo Rantala (TEST)", user: { role: "staff" } });
    await admin.rpc("client_remove_staff", { p_token: boss });

    // Not answered: another client's owner cannot take it at once (their invitation is kept as a placeholder)...
    const pending = address("pending");
    expect((await invite(boss, pending)).error).toBeNull();
    expect((await invite(theirBoss, pending)).error).toMatchObject({ code: "23505", details: "taken" });
    expect((await post("people/invite", theirBoss, { email: pending })).headers.get("location")).toBe("/app/people?done=invited");
    expect(await users(theirs.clientId)).toContainEqual({ email: pending, role: "staff", placeholder: true, removed: false });
    // ...but after 14 days without an answer the address is free for them.
    await rows("update public.client_users set created_at = now() - interval '15 days' where email = $1 and client_id = $2", [pending, mine.clientId]);
    expect((await post("people/invite", theirBoss, { email: pending })).headers.get("location")).toBe("/app/people?done=invited");
    expect((await requestCode(pending)).client).toBe("Axivo (TEST)");
    expect(await users(mine.clientId)).toContainEqual({ email: pending, role: "staff", placeholder: true, removed: false });
  });
});

describe("staff and the owner who invited them", () => {
  it("leave together when the studio names a new owner: the staff member is signed out and cannot ask for a code", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const first = await clientOwner(owner, client);
    const staff = await clientStaff(first.token);
    expect(await state(staff.token)).toMatchObject({ user: { role: "staff" } });

    const second = await clientOwner(owner, client);
    expect(await state(first.token)).toBeNull();
    expect(await state(staff.token), "the old owner's staff member is still signed in under the new owner").toBeNull();
    expect((await requestCode(staff.email)).code).toBeUndefined();
    expect((await state(second.token))?.staff).toBeNull();
    expect((await users(client.clientId)).filter((user) => !user.removed)).toEqual([{ email: second.email, role: "owner", placeholder: false, removed: false }]);
    // Both removals are in the log, by the studio member who named the new owner.
    const removed = await rows<{ before: { email: string }; kind: string }>("select before, actor ->> 'kind' as kind from public.client_changes where client_id = $1 and action = 'user.removed' order by id", [client.clientId]);
    expect(removed.map((row) => [row.before.email, row.kind])).toEqual([[first.email, "human"], [staff.email, "human"]]);
    // The new owner invites their own.
    expect((await invite(second.token, address("new-staff"))).error).toBeNull();
  });

  it("leave together when the studio removes the owner, and naming the same owner again changes nothing", async () => {
    const client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const boss = await clientOwner(owner, client);
    const staff = await clientStaff(boss.token);
    // The same address again: nobody is removed.
    expect((await owner.client.rpc("invite_client_owner", { p_client: client.clientId, p_email: boss.email })).error).toBeNull();
    expect(await state(staff.token)).toMatchObject({ user: { role: "staff" } });
    const [row] = await rows<{ id: string }>("select id from public.client_users where email = $1 and removed_at is null", [boss.email]);
    expect((await owner.client.rpc("remove_client_user", { p_user: row.id })).error).toBeNull();
    expect(await state(boss.token)).toBeNull();
    expect(await state(staff.token)).toBeNull();
    expect((await users(client.clientId)).filter((user) => !user.removed)).toEqual([]);
  });
});

describe("the limit on invitations", () => {
  it("stops inviting and removing in a loop after five a day, whatever the addresses are", async () => {
    const mine = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const theirs = await publishedClient(other, otherStudio, "Axivo (TEST)");
    const taken = (await clientOwner(other, theirs)).email;
    const boss = (await clientOwner(owner, mine)).token;
    const mailed: string[] = [];
    // Free addresses and one that is somebody else's: each counts the same.
    const invited = [address("a"), taken, address("b"), address("c"), address("d")];
    for (const email of invited) {
      expect((await post("people/invite", boss, { email })).headers.get("location"), email).toBe("/app/people?done=invited");
      if (lastMail(email)) mailed.push(email);
      await post("people/remove", boss, {});
    }
    expect(mailed).toEqual(invited.filter((email) => email !== taken));
    // The sixth is refused in words, for a free address and for a taken one alike, and nothing is sent or kept.
    for (const email of [address("e"), taken]) {
      const refused = await post("people/invite", boss, { email });
      expect(refused.status).toBe(400);
      expect(await refused.text()).toContain("Five invitations have been sent today already.");
      expect(lastMail(email)).toBeNull();
    }
    expect((await invite(boss, address("f"))).error?.code).toBe("54000");
    expect((await admin.rpc("client_hold_staff_invitation", { p_token: boss, p_email: taken })).error?.code).toBe("54000");
    expect((await state(boss))?.staff).toBeNull();
    // The studio's own invitation of an owner is not one of the five.
    expect((await owner.client.rpc("invite_client_owner", { p_client: mine.clientId, p_email: address("new-owner") })).error).toBeNull();
  });
});

describe("a client's translations and the studio's own agent runs", () => {
  it("are counted apart: neither uses up the other's hour, and a client stops at ten an hour", async () => {
    const mine = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    const token = (await clientOwner(owner, mine)).token;
    const store = clientAppStore()!;
    const request = { from: "sv" as const, to: ["sv" as const, "fi" as const], texts: { title: { text: "Lussekatter hela veckan", max: 80 } } };
    const hourAgo = () => new Date(Date.now() - 3_600_000).toISOString();
    const studioRuns = () => new SupabaseIntakeStore(admin, admin, studio, { id: "design", taskType: "design.translate" }).runsSince(hourAgo());

    // Three translations by the client: three runs in the ledger, asked for by no member, and none of the studio's hour used.
    for (let n = 0; n < 3; n++) expect(await store.translate(token, request)).toMatchObject({ ok: true, languages: { fi: { ok: true } } });
    const runs = await rows<{ requested_by: string | null; status: string }>("select requested_by, status from public.agent_runs where client_id = $1", [mine.clientId]);
    expect(runs).toEqual(Array.from({ length: 3 }, () => ({ requested_by: null, status: "succeeded" })));
    expect(await studioRuns()).toBe(0);

    // The studio's members use up their hour (30 runs). The client still gets a translation.
    await rows(
      `insert into public.agent_runs (studio_id, client_id, agent, task_type, idempotency_key, status, "trigger", runner, model, requested_by)
       select studio_id, client_id, agent, task_type, 'member-run-' || n, 'succeeded', "trigger", runner, model, $2
       from (select * from public.agent_runs where client_id = $1 limit 1) one, generate_series(1, 30) n`,
      [mine.clientId, owner.id],
    );
    expect(await studioRuns()).toBe(30);
    expect(await store.translate(token, request)).toMatchObject({ ok: true, languages: { fi: { ok: true } } });
    expect(await studioRuns()).toBe(30);

    // The client's own limit: ten requests an hour. The eleventh is refused before any model call.
    for (let n = 4; n < 10; n++) expect((await store.translate(token, request)).ok, String(n)).toBe(true);
    expect(await store.translate(token, request)).toEqual({ ok: false, reason: "limit_hour" });
    expect((await rows("select 1 from public.agent_runs where client_id = $1 and requested_by is null", [mine.clientId])).length).toBe(10);
    // Another client of the same studio has its own ten.
    const twin = await publishedClient(owner, studio, "Leipomo Rantala 2 (TEST)");
    expect((await store.translate((await clientOwner(owner, twin)).token, request)).ok).toBe(true);
  });
});

describe("the new functions", () => {
  it("are closed to visitors and signed-in people, and run with a fixed search path", async () => {
    const made = ["client_hold_staff_invitation", "client_staff_inviter", "remove_client_staff"];
    const functions = await rows<{ name: string; anon: boolean; authenticated: boolean; path: string | null }>(
      `select p.proname as name, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
         (select c from unnest(p.proconfig) c where c like 'search_path=%') as path
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.proname = any ($1) order by p.proname`,
      [made],
    );
    expect(functions).toEqual(made.map((name) => ({ name, anon: false, authenticated: false, path: 'search_path=""' })));
    for (const who of [anonClient(), owner.client]) expect((await who.rpc("client_hold_staff_invitation", { p_token: "0".repeat(64), p_email: address("x") })).error).not.toBeNull();
    // Without a session it does nothing, like every function a client's request reaches.
    expect((await admin.rpc("client_hold_staff_invitation", { p_token: "0".repeat(64), p_email: address("x") })).error?.code).toBe("42501");
  });
});
