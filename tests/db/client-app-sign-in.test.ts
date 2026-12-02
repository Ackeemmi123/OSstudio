/**
 * The client app's sign-in and isolation, against a local Supabase stack.
 * Two invented TEST clients in one studio, and a second studio: a client's
 * people reach only their own client, only through a good session, and
 * never Studio OS's own functions. Each "attack" here is one someone could
 * really try.
 */
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { addMember, admin, anonClient, createStudio, createUser, env, type TestUser } from "./helpers";
import { address, bakeryHours, clientOwner, clientStaff, publishedClient, rows, signIn, type TestClient } from "./client-app-helpers";

let owner: TestUser;
let member: TestUser;
let viewer: TestUser;
let outsider: TestUser;
let studio: string;
let rantala: TestClient;
let axivo: TestClient;

beforeAll(async () => {
  [owner, member, viewer, outsider] = await Promise.all([createUser("app-owner"), createUser("app-member"), createUser("app-viewer"), createUser("app-outsider")]);
  studio = await createStudio(owner, "Client app test");
  await addMember(owner, studio, member, "member");
  await addMember(owner, studio, viewer, "viewer");
  await createStudio(outsider, "Elsewhere");
  rantala = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
  axivo = await publishedClient(owner, studio, "Axivo (TEST)");
});

const state = async (token: string) => (await admin.rpc("client_app_state", { p_token: token })).data as { client: string; user: { email: string; role: string }; staff: { email: string } | null } | null;
const requestCode = async (email: string) => (await admin.rpc("request_client_login_code", { p_email: email })).data as { limited: boolean; code?: string };
const tryCode = async (email: string, code: string) => (await admin.rpc("client_sign_in", { p_email: email, p_code: code })).data as { token: string } | null;
const wrong = (code: string) => String((Number(code) + 1) % 1000000).padStart(6, "0");

describe("signing in with a code", () => {
  it("signs the user in once, and keeps only hashes of the code and the session", async () => {
    const email = address("owner");
    await owner.client.rpc("invite_client_owner", { p_client: rantala.clientId, p_email: email });
    const asked = await requestCode(email);
    expect(asked.code).toMatch(/^\d{6}$/);
    const session = await tryCode(email, asked.code!);
    expect(session?.token).toMatch(/^[0-9a-f]{64}$/);
    expect(await state(session!.token)).toMatchObject({ client: "Leipomo Rantala (TEST)", user: { email, role: "owner" } });
    // The same code a second time is refused.
    expect(await tryCode(email, asked.code!)).toBeNull();
    // Neither the code nor the token is anywhere in the tables, only their hashes.
    const stored = JSON.stringify([await rows("select * from public.client_login_codes"), await rows("select * from public.client_sessions")]);
    expect(stored).not.toContain(session!.token);
    expect(stored).not.toContain(`"${asked.code}"`);
    const [code] = await rows<{ code_hash: string; minutes: number }>("select code_hash, round(extract(epoch from (expires_at - created_at)) / 60)::int as minutes from public.client_login_codes where used_at is not null order by created_at desc limit 1");
    expect(code.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(code.minutes).toBe(10);
    const [stays] = await rows<{ days: number }>("select round(extract(epoch from (expires_at - created_at)) / 86400)::int as days from public.client_sessions order by created_at desc limit 1");
    expect(stays.days).toBe(60);
  });

  it("gives an unknown address the same answer as a known one, and five code e-mails an hour to both", async () => {
    const known = (await clientOwner(owner, axivo)).email;
    const unknown = address("nobody");
    // Each code is ended by five wrong tries, so the next request makes (and e-mails) a new one.
    const endCode = async (email: string) => {
      for (let i = 0; i < 5; i++) expect(await tryCode(email, "000000")).toBeNull();
    };
    // The server builds its reply from `limited` alone; the code never leaves the server.
    // Four more for the known address: one code was used to sign in above, so the fourth here is its fifth e-mail.
    for (let i = 0; i < 4; i++) {
      expect((await requestCode(known)).limited).toBe(false);
      await endCode(known);
    }
    for (let i = 0; i < 5; i++) {
      expect(await requestCode(unknown)).toEqual({ limited: false });
      await endCode(unknown);
    }
    expect(await requestCode(known)).toEqual({ limited: true });
    expect(await requestCode(unknown)).toEqual({ limited: true });
    // However the address is written.
    expect(await requestCode(`  ${known.toUpperCase()} `)).toEqual({ limited: true });
    // Something that is not an address gets the same plain answer and is not stored.
    expect(await requestCode("not an address")).toEqual({ limited: false });
    expect(await requestCode("<script>@example.test")).toEqual({ limited: false });
    // Nothing about an unknown address is kept but the hash of it.
    expect(JSON.stringify(await rows("select * from public.client_login_codes"))).not.toContain(unknown);
  });

  it("stops after five wrong tries: then even the right code is refused", async () => {
    const { email } = await clientOwner(owner, await publishedClient(owner, studio, "Guess (TEST)"));
    const asked = await requestCode(email);
    for (let i = 0; i < 5; i++) expect(await tryCode(email, wrong(asked.code!))).toBeNull();
    expect(await tryCode(email, asked.code!)).toBeNull();
    // A new code works again.
    const again = await requestCode(email);
    expect(await tryCode(email, again.code!)).not.toBeNull();
  });

  it("counts guesses made at the same moment as one after the other", async () => {
    const { email } = await clientOwner(owner, await publishedClient(owner, studio, "Parallel (TEST)"));
    const asked = await requestCode(email);
    const guesses = Array.from({ length: 12 }, (_, i) => String((Number(asked.code) + 1 + i) % 1000000).padStart(6, "0"));
    expect((await Promise.all(guesses.map((guess) => tryCode(email, guess)))).every((result) => result === null)).toBe(true);
    const [row] = await rows<{ attempts: number }>("select attempts from public.client_login_codes where code_hash is not null and user_id = (select id from public.client_users where email = $1) order by created_at desc limit 1", [email]);
    expect(row.attempts).toBe(12);
    expect(await tryCode(email, asked.code!)).toBeNull();
  });

  it("sends nothing new while the e-mailed code is good, never counts asking against the address, and keeps no code as written", async () => {
    const { email } = await clientOwner(owner, await publishedClient(owner, studio, "Same code (TEST)"));
    const mine = "(select id from public.client_users where email = $1)";
    const first = (await requestCode(email)) as { limited: boolean; code?: string; mail?: boolean };
    expect(first).toMatchObject({ limited: false, mail: true });
    // Asked again, any number of times: no new e-mail, no new row, nothing used up.
    const spares: string[] = [];
    for (let i = 0; i < 12; i++) {
      const again = (await requestCode(email)) as { limited: boolean; code?: string; mail?: boolean };
      expect(again).toMatchObject({ limited: false, mail: false });
      spares.push(again.code!);
    }
    expect((await rows(`select 1 from public.client_login_codes where used_at is null and user_id = ${mine}`, [email])).length).toBe(1);
    // Nothing in the table is a code as written: not the e-mailed one, not a spare.
    const stored = JSON.stringify(await rows(`select * from public.client_login_codes where user_id = ${mine}`, [email]));
    for (const code of [first.code!, ...spares]) expect(stored).not.toContain(`"${code}"`);
    expect(Object.keys((await rows(`select * from public.client_login_codes where user_id = ${mine} limit 1`, [email]))[0]).sort()).toEqual(["attempts", "code_hash", "created_at", "email_hash", "expires_at", "id", "spare_hash", "used_at", "user_id"]);
    // An earlier spare is dead (one wrong try); the code in the inbox still signs the person in.
    if (!spares.slice(-1).concat(first.code!).includes(spares[0])) expect(await tryCode(email, spares[0])).toBeNull();
    expect(await tryCode(email, first.code!)).not.toBeNull();
  });

  it("keeps the hour's fifth code good until a new one may be e-mailed, so the inbox never holds only dead codes", async () => {
    const { email } = await clientOwner(owner, await publishedClient(owner, studio, "Fifth code (TEST)"));
    const mine = "(select id from public.client_users where email = $1)";
    // Someone asks all hour: each code runs its ten minutes, and the next request makes a new one. Here the first e-mail went 50 minutes ago.
    await rows(`update public.client_login_codes set created_at = now() - interval '50 minutes' where user_id = ${mine}`, [email]);
    for (const minutesAgo of [40, 30, 20]) {
      expect(await requestCode(email)).toMatchObject({ limited: false, mail: true });
      await rows(`update public.client_login_codes set created_at = now() - make_interval(mins => $2), expires_at = now() - make_interval(mins => $2 - 10) where used_at is null and expires_at > now() and user_id = ${mine}`, [email, minutesAgo]);
    }
    // The fifth e-mail of the hour.
    const fifth = (await requestCode(email)) as { limited: boolean; code?: string; mail?: boolean };
    expect(fifth).toMatchObject({ limited: false, mail: true });
    const [kept] = await rows<{ minutes: number }>(`select round(extract(epoch from (expires_at - now())) / 60)::int as minutes from public.client_login_codes where used_at is null and expires_at > now() and user_id = ${mine}`, [email]);
    // Good for ten more minutes: until the first e-mail is an hour old and a new one may go.
    expect(kept.minutes).toBe(10);
    // The same again, but with the hour's first e-mail only 40 minutes old: the fifth code then has to last 20 minutes.
    await rows(`update public.client_login_codes set created_at = created_at + interval '10 minutes' where user_id = ${mine} and created_at < now() - interval '45 minutes'`, [email]);
    await rows(`delete from public.client_login_codes where used_at is null and expires_at > now() and user_id = ${mine}`, [email]);
    expect(await requestCode(email)).toMatchObject({ limited: false, mail: true });
    const [longer] = await rows<{ minutes: number }>(`select round(extract(epoch from (expires_at - now())) / 60)::int as minutes from public.client_login_codes where used_at is null and expires_at > now() and user_id = ${mine}`, [email]);
    expect(longer.minutes).toBe(20);
    // Whoever asks meanwhile gets that same code and no e-mail, and it signs the owner in.
    const own = (await requestCode(email)) as { limited: boolean; code?: string; mail?: boolean };
    expect(own).toMatchObject({ limited: false, mail: false });
    expect(await tryCode(email, own.code!)).not.toBeNull();
  });

  it("refuses a code after ten minutes, and anything that is not six digits", async () => {
    const { email } = await clientOwner(owner, await publishedClient(owner, studio, "Old code (TEST)"));
    await requestCode(email);
    const second = await requestCode(email);
    // The second request e-mails nothing; the first code is the one in the inbox and stays good until it runs out.
    expect((second as { mail?: boolean }).mail).toBe(false);
    await rows("update public.client_login_codes set created_at = now() - interval '11 minutes', expires_at = now() - interval '1 minute' where code_hash is not null and used_at is null and user_id = (select id from public.client_users where email = $1)", [email]);
    expect(await tryCode(email, second.code!)).toBeNull();
    for (const code of ["", "12345", "1234567", "abcdef", "12 345", "' or 1=1 --"]) expect(await tryCode(email, code)).toBeNull();
  });
});

describe("a session that is no longer good", () => {
  it("gets the same answer whatever the reason: signed out, expired, removed, app off, unknown, malformed", async () => {
    const client = await publishedClient(owner, studio, "Sessions (TEST)");
    const boss = await clientOwner(owner, client);

    const signedOut = await signIn(boss.email);
    await admin.rpc("client_sign_out", { p_token: signedOut });
    const expired = await signIn(boss.email);
    await rows("update public.client_sessions set created_at = now() - interval '61 days', expires_at = now() - interval '1 day' where token_hash = encode(sha256(convert_to($1, 'UTF8')), 'hex')", [expired]);
    const staff = await clientStaff(boss.token);
    expect(await state(staff.token)).toMatchObject({ user: { role: "staff" } });
    await admin.rpc("client_remove_staff", { p_token: boss.token });

    for (const token of [signedOut, expired, staff.token, "0".repeat(64), "not-a-token", "", `${boss.token}00`, boss.token.toUpperCase()]) {
      expect(await state(token), token).toBeNull();
      const change = await admin.rpc("start_client_change", { p_token: token, p_content: { hours: bakeryHours() } });
      expect(change.error?.code, token).toBe("42501");
      expect((await admin.rpc("start_client_undo", { p_token: token })).error?.code, token).toBe("42501");
      expect((await admin.rpc("client_invite_staff", { p_token: token, p_email: address("x") })).error?.code, token).toBe("42501");
      expect((await admin.rpc("client_remove_staff", { p_token: token })).error?.code, token).toBe("42501");
    }
    // The removed staff member cannot ask for a way back in either: no code is made for them.
    expect((await requestCode(staff.email)).code).toBeUndefined();

    // The studio turns the app off: the owner's good session stops at once, and no code is made.
    expect(await state(boss.token)).not.toBeNull();
    await owner.client.rpc("set_client_app", { p_client: client.clientId, p_enabled: false });
    expect(await state(boss.token)).toBeNull();
    expect((await admin.rpc("start_client_change", { p_token: boss.token, p_content: { hours: bakeryHours() } })).error?.code).toBe("42501");
    expect((await requestCode(boss.email)).code).toBeUndefined();
  });

  it("ends when the studio removes the user or names a new owner", async () => {
    const client = await publishedClient(owner, studio, "Replaced (TEST)");
    const first = await clientOwner(owner, client);
    const second = await clientOwner(owner, client);
    expect(await state(first.token)).toBeNull();
    expect(await state(second.token)).toMatchObject({ user: { email: second.email, role: "owner" } });
    const [{ id }] = await rows<{ id: string }>("select id from public.client_users where email = $1 and removed_at is null", [second.email]);
    expect((await owner.client.rpc("remove_client_user", { p_user: id })).error).toBeNull();
    expect(await state(second.token)).toBeNull();
  });
});

describe("two clients", () => {
  let rantalaOwner: { email: string; token: string };
  let rantalaStaff: { email: string; token: string };
  let axivoOwner: { email: string; token: string };

  beforeAll(async () => {
    rantalaOwner = await clientOwner(owner, rantala);
    rantalaStaff = await clientStaff(rantalaOwner.token);
    axivoOwner = { email: (await rows<{ email: string }>("select email from public.client_users where client_id = $1 and role = 'owner' and removed_at is null", [axivo.clientId]))[0].email, token: "" };
    // The earlier test used up this hour's codes for Axivo's owner; a fresh owner signs in instead.
    axivoOwner = await clientOwner(owner, axivo);
  });

  it("each see only their own client, and no function takes a client id from them", async () => {
    expect(await state(rantalaOwner.token)).toMatchObject({ client: "Leipomo Rantala (TEST)" });
    expect(await state(axivoOwner.token)).toMatchObject({ client: "Axivo (TEST)" });
    expect(JSON.stringify(await state(rantalaOwner.token))).not.toContain("Axivo (TEST)");
    expect(JSON.stringify(await state(rantalaOwner.token))).not.toContain(axivoOwner.email);
    // Every function the server calls for a client takes the session token (or the e-mail and code) and nothing that names a client.
    const functions = await rows<{ name: string; args: string }>(
      "select p.proname as name, pg_get_function_identity_arguments(p.oid) as args from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = any($1)",
      [["request_client_login_code", "client_sign_in", "client_sign_out", "client_app_state", "client_invite_staff", "client_remove_staff", "start_client_change", "start_client_undo"]],
    );
    expect(functions).toHaveLength(8);
    for (const fn of functions) expect(fn.args, fn.name).not.toMatch(/uuid|client|studio/);
  });

  it("cannot be crossed by swapping what a request carries", async () => {
    // Extra parameters that name the other client are not parameters at all.
    expect((await admin.rpc("start_client_change", { p_token: rantalaOwner.token, p_content: { hours: bakeryHours() }, p_client: axivo.clientId })).error).not.toBeNull();
    expect((await admin.rpc("client_app_state", { p_token: rantalaOwner.token, p_client: axivo.clientId })).error).not.toBeNull();
    // A client id inside the content is refused with the rest of it.
    for (const content of [{ hours: bakeryHours(), client_id: axivo.clientId }, { hours: { ...bakeryHours(), clientId: axivo.clientId } }]) {
      expect((await admin.rpc("start_client_change", { p_token: rantalaOwner.token, p_content: content })).error?.code).toBe("22023");
    }
    // One client's owner cannot take the other's people: the address is already someone's, and nothing changes there.
    expect((await admin.rpc("client_remove_staff", { p_token: rantalaOwner.token })).error).toBeNull();
    expect((await admin.rpc("client_invite_staff", { p_token: rantalaOwner.token, p_email: axivoOwner.email })).error?.code).toBe("23505");
    expect(await state(axivoOwner.token)).toMatchObject({ client: "Axivo (TEST)", user: { role: "owner" } });
    // Removing "the staff member" only ever means one's own.
    const axivoStaff = await clientStaff(axivoOwner.token);
    await admin.rpc("client_remove_staff", { p_token: rantalaOwner.token });
    expect(await state(axivoStaff.token)).toMatchObject({ client: "Axivo (TEST)", user: { role: "staff" } });
    rantalaStaff = await clientStaff(rantalaOwner.token);
  });

  it("let staff change the hours but not do the owner's things", async () => {
    expect(await state(rantalaStaff.token)).toMatchObject({ user: { role: "staff" }, staff: null });
    expect((await admin.rpc("client_invite_staff", { p_token: rantalaStaff.token, p_email: address("friend") })).error?.code).toBe("42501");
    expect((await admin.rpc("client_remove_staff", { p_token: rantalaStaff.token })).error?.code).toBe("42501");
    expect(await state(rantalaStaff.token)).not.toBeNull();
    // A second staff member is refused: one at a time.
    expect((await admin.rpc("client_invite_staff", { p_token: rantalaOwner.token, p_email: address("second") })).error?.code).toBe("23505");
    // Staff may open a change to the hours (it is closed again here, unpublished).
    const opened = await admin.rpc("start_client_change", { p_token: rantalaStaff.token, p_content: { hours: bakeryHours() } });
    expect(opened.error).toBeNull();
    await admin.rpc("fail_client_publish", { p_publish: (opened.data as { publishId: string }).publishId, p_reason: "test" });
  });
});

describe("a client session and Studio OS", () => {
  it("is not a Supabase user: it opens none of Studio OS's functions or tables", async () => {
    const { token } = await clientOwner(owner, await publishedClient(owner, studio, "Not a user (TEST)"));
    // The token as a bearer token, as an API key would be sent, and a plain anonymous visitor.
    const withToken = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
    for (const visitor of [withToken, anonClient()]) {
      expect((await visitor.rpc("create_studio", { p_name: "Mine now", p_display_name: "Client" })).error).not.toBeNull();
      expect((await visitor.rpc("load_studio", { p_studio: studio })).error).not.toBeNull();
      for (const table of ["studios", "clients", "site_specs", "site_publications", "client_apps", "client_users", "client_sessions", "client_login_codes", "client_changes", "client_content_versions", "client_publishes"]) {
        const read = await visitor.from(table).select("*").limit(1);
        expect(read.error !== null || (read.data ?? []).length === 0, table).toBe(true);
      }
      expect((await visitor.rpc("client_app_state", { p_token: token })).error).not.toBeNull();
      expect((await visitor.rpc("start_client_change", { p_token: token, p_content: { hours: bakeryHours() } })).error).not.toBeNull();
    }
    expect(await rows("select 1 from auth.users where email like '%@client-app.test'")).toHaveLength(0);
  });

  it("has functions only the server may call, and tables nobody reads directly but the studio's members", async () => {
    const grants = await rows<{ name: string; anon: boolean; authenticated: boolean; service: boolean }>(
      `select p.proname as name, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
              has_function_privilege('service_role', p.oid, 'execute') as service
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and (p.proname like '%client_app%' or p.proname like 'client\\_%' or p.proname like '%\\_client\\_%' and p.proname ~ 'login|change|undo|publish|owner|user')`,
    );
    const byName = Object.fromEntries(grants.map((g) => [g.name, `${g.anon ? "anon " : ""}${g.authenticated ? "authenticated " : ""}${g.service ? "service_role" : ""}`.trim()]));
    expect(byName).toMatchObject({
      request_client_login_code: "service_role", client_sign_in: "service_role", client_sign_out: "service_role", client_app_state: "service_role",
      client_invite_staff: "service_role", client_remove_staff: "service_role", start_client_change: "service_role", start_client_undo: "service_role",
      finish_client_publish: "service_role", fail_client_publish: "service_role",
      set_client_app: "authenticated", invite_client_owner: "authenticated", remove_client_user: "authenticated", set_client_publishing: "authenticated",
    });
    const tables = await rows<{ name: string; anon: boolean; service: boolean; member_writes: boolean }>(
      `select c.relname as name, has_table_privilege('anon', c.oid, 'select') as anon,
              has_table_privilege('service_role', c.oid, 'select, insert, update, delete') as service,
              has_table_privilege('authenticated', c.oid, 'insert, update, delete') as member_writes, c.relrowsecurity as rls
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = any($1)`,
      [["client_apps", "client_users", "client_sessions", "client_login_codes", "client_changes", "client_content_versions", "client_publishes"]],
    );
    expect(tables).toHaveLength(7);
    for (const table of tables) expect(table, table.name).toMatchObject({ anon: false, service: false, member_writes: false, rls: true });
    // Sessions and codes are not readable even by the studio's owner.
    expect((await owner.client.from("client_sessions").select("*")).error).not.toBeNull();
    expect((await owner.client.from("client_login_codes").select("*")).error).not.toBeNull();
  });

  it("lets only the studio's own people see its clients' users and log, and only owners switch the app or invite", async () => {
    const client = await publishedClient(owner, studio, "Studio side (TEST)");
    const boss = await clientOwner(owner, client);
    for (const person of [owner, member, viewer]) {
      expect((await person.client.from("client_users").select("email").eq("client_id", client.clientId)).data).toEqual([{ email: boss.email }]);
      expect(((await person.client.from("client_changes").select("action").eq("client_id", client.clientId)).data ?? []).map((row) => row.action).sort()).toEqual(["app.switched", "user.invited"]);
      expect((await person.client.from("client_apps").select("enabled").eq("client_id", client.clientId)).data).toEqual([{ enabled: true }]);
    }
    for (const table of ["client_users", "client_changes", "client_apps", "client_content_versions", "client_publishes"]) {
      expect((await outsider.client.from(table).select("*").eq("client_id", client.clientId)).data ?? [], table).toHaveLength(0);
    }
    for (const person of [member, viewer, outsider]) {
      expect((await person.client.rpc("set_client_app", { p_client: client.clientId, p_enabled: false })).error?.code).toBe("42501");
      expect((await person.client.rpc("invite_client_owner", { p_client: client.clientId, p_email: address("mine") })).error?.code).toBe("42501");
      const [{ id }] = await rows<{ id: string }>("select id from public.client_users where email = $1", [boss.email]);
      expect((await person.client.rpc("remove_client_user", { p_user: id })).error?.code).toBe("42501");
    }
    // Members (not viewers, not other studios) turn publishing off at once, and on again.
    for (const person of [viewer, outsider]) expect((await person.client.rpc("set_client_publishing", { p_client: client.clientId, p_enabled: false })).error?.code).toBe("42501");
    expect((await member.client.rpc("set_client_publishing", { p_client: client.clientId, p_enabled: false })).error).toBeNull();
    expect((await admin.rpc("start_client_change", { p_token: boss.token, p_content: { hours: bakeryHours() } })).error?.code).toBe("0A000");
    expect(await state(boss.token)).toMatchObject({ publishingEnabled: false });
    expect((await member.client.rpc("set_client_publishing", { p_client: client.clientId, p_enabled: true })).error).toBeNull();
    // An invitation needs the app to be on, and a real address that is nobody's yet.
    const off = await publishedClient(owner, studio, "Off (TEST)");
    await owner.client.rpc("set_client_app", { p_client: off.clientId, p_enabled: false });
    expect((await owner.client.rpc("invite_client_owner", { p_client: off.clientId, p_email: address("early") })).error?.code).toBe("22023");
    expect((await owner.client.rpc("invite_client_owner", { p_client: client.clientId, p_email: "not an address" })).error?.code).toBe("22023");
    expect((await owner.client.rpc("invite_client_owner", { p_client: rantala.clientId, p_email: boss.email })).error?.code).toBe("23505");
    expect(await state(boss.token)).toMatchObject({ client: "Studio side (TEST)" });
  });
});
