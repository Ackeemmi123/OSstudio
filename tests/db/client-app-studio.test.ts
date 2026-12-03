/**
 * Studio OS's side of the client app, against a local Supabase stack: the
 * server route behind the client's page (/api/client-app) called as an
 * owner, a member, a viewer and someone from another studio, and what a
 * studio publish reads as the client's content.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { StudioClientApp } from "@/lib/client-app/studio";
import { changeText } from "@/lib/client-app/studio";
import { GET, POST } from "@/app/api/client-app/route";
import { liveClientContent } from "@/server/client-app/studio";
import { addMember, admin, createStudio, createUser, type TestUser } from "./helpers";
import { address, bakeryHours, lastMail, publishedClient, signIn, type TestClient } from "./client-app-helpers";

let owner: TestUser;
let member: TestUser;
let viewer: TestUser;
let outsider: TestUser;
let studio: string;
let client: TestClient;

beforeAll(async () => {
  process.env.CLIENT_APP_ENABLED = "1";
  [owner, member, viewer, outsider] = await Promise.all([createUser("side-owner"), createUser("side-member"), createUser("side-viewer"), createUser("side-outsider")]);
  studio = await createStudio(owner, "Client app studio side");
  await addMember(owner, studio, member, "member");
  await addMember(owner, studio, viewer, "viewer");
  await createStudio(outsider, "Elsewhere");
  client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
});
afterAll(() => {
  delete process.env.CLIENT_APP_ENABLED;
});

async function bearer(user: TestUser | null): Promise<Record<string, string>> {
  if (!user) return {};
  const { data } = await user.client.auth.getSession();
  return { authorization: `Bearer ${data.session!.access_token}` };
}
const read = async (user: TestUser | null, clientId = client.clientId) => GET(new Request(`http://127.0.0.1:3100/api/client-app?clientId=${clientId}`, { headers: await bearer(user) }));
const change = async (user: TestUser | null, body: Record<string, unknown>) =>
  POST(new Request("http://127.0.0.1:3100/api/client-app", { method: "POST", headers: { ...(await bearer(user)), "content-type": "application/json" }, body: JSON.stringify({ clientId: client.clientId, ...body }) }));

describe("the client app on a client's page in Studio OS", () => {
  it("is not there at all while the client app is switched off on the server", async () => {
    delete process.env.CLIENT_APP_ENABLED;
    try {
      expect((await read(owner)).status).toBe(404);
      expect((await read(null)).status).toBe(404);
      expect((await change(owner, { action: "switch", enabled: false })).status).toBe(404);
      expect((await change(owner, { action: "invite", email: address("early") })).status).toBe(404);
    } finally {
      process.env.CLIENT_APP_ENABLED = "1";
    }
    expect(((await (await read(owner)).json()) as StudioClientApp).enabled).toBe(true);
  });

  it("needs a signed-in studio member", async () => {
    expect((await read(null)).status).toBe(401);
    expect((await change(null, { action: "switch", enabled: false })).status).toBe(401);
    const forged = await GET(new Request(`http://127.0.0.1:3100/api/client-app?clientId=${client.clientId}`, { headers: { authorization: "Bearer not-a-session" } }));
    expect(forged.status).toBe(401);
  });

  it("lets an owner invite the client's owner, whose invitation is the code e-mail in the site's language", async () => {
    const email = address("omistaja");
    const invited = await change(owner, { action: "invite", email });
    expect(invited.status).toBe(200);
    expect(await invited.json()).toEqual({ ok: true, mailed: true });
    const mail = lastMail(email)!;
    // The test site's main language is Swedish.
    expect(mail.subject).toBe(`Din inloggningskod: ${mail.code}`);
    expect(mail.text).toContain("http://127.0.0.1:3100/app");
    expect((await admin.rpc("client_sign_in", { p_email: email, p_code: mail.code })).data).toMatchObject({ role: "owner" });

    const seen = (await (await read(viewer)).json()) as StudioClientApp;
    expect(seen).toMatchObject({ enabled: true, publishingEnabled: true, users: [{ email, role: "owner" }] });
    expect(seen.changes.map(changeText)).toEqual([`Invited ${email} (owner)`, "Client app turned on (was off)"]);
    expect(seen.changes[0].by).toBe("Owner");

    expect((await change(owner, { action: "invite", email: "not an address" })).status).toBe(400);
    expect((await change(owner, { action: "remove", userId: seen.users[0].id })).status).toBe(200);
    expect(((await (await read(owner)).json()) as StudioClientApp).users).toEqual([]);
  });

  it("lets members turn the client's publishing off at once, and only owners do the rest", async () => {
    const email = address("omistaja");
    await change(owner, { action: "invite", email });
    const token = await signIn(email);
    for (const person of [member, viewer, outsider]) {
      expect((await change(person, { action: "switch", enabled: false })).status, person.email).toBe(403);
      expect((await change(person, { action: "invite", email: address("mine") })).status, person.email).toBe(403);
    }
    for (const person of [viewer, outsider]) expect((await change(person, { action: "publishing", enabled: false })).status, person.email).toBe(403);
    expect((await admin.rpc("start_client_change", { p_token: token, p_content: { hours: bakeryHours() } })).error).toBeNull();

    expect((await change(member, { action: "publishing", enabled: false })).status).toBe(200);
    expect((await admin.rpc("start_client_undo", { p_token: token })).error?.code).toBe("0A000");
    const seen = (await (await read(member)).json()) as StudioClientApp;
    expect(seen.publishingEnabled).toBe(false);
    expect(changeText(seen.changes[0])).toBe("Publishing turned off (was on)");
    expect(seen.changes[0].by).toBe("member");
    expect((await change(member, { action: "publishing", enabled: true })).status).toBe(200);
  });

  it("shows someone from another studio nothing about the client", async () => {
    const seen = (await (await read(outsider)).json()) as StudioClientApp;
    expect(seen).toEqual({ enabled: false, publishingEnabled: true, users: [], changes: [] });
  });

  it("refuses requests it does not understand", async () => {
    expect((await read(owner, "not-a-client")).status).toBe(400);
    expect((await change(owner, { action: "delete-everything" })).status).toBe(400);
    expect((await change(owner, { action: "switch", enabled: "yes" })).status).toBe(400);
    expect((await change(owner, { action: "remove", userId: "1; drop table clients" })).status).toBe(400);
  });
});

describe("a studio publish", () => {
  it("draws the content version the client's site shows now, and none before the client's first change", async () => {
    const fresh = await publishedClient(owner, studio, "Axivo (TEST)");
    expect(await liveClientContent(owner.client, fresh.clientId)).toBeNull();
    const email = address("omistaja");
    await owner.client.rpc("invite_client_owner", { p_client: fresh.clientId, p_email: email });
    const token = await signIn(email);
    const opened = (await admin.rpc("start_client_change", { p_token: token, p_content: { hours: bakeryHours() } })).data as { publishId: string };
    // Not yet: the change is still being published.
    expect(await liveClientContent(owner.client, fresh.clientId)).toBeNull();
    await admin.rpc("finish_client_publish", { p_publish: opened.publishId, p_deployment: { hosting_project: fresh.hostingProject, deployment_id: "dpl_one" }, p_ms: 1 });
    const live = await liveClientContent(owner.client, fresh.clientId);
    expect(live?.content).toEqual({ hours: bakeryHours() });
    expect(live?.versionId).toMatch(/^[0-9a-f-]{36}$/);
    // After Undo, the next studio publish reads the spec's own hours again: the undone change does not come back.
    const undo = (await admin.rpc("start_client_undo", { p_token: token })).data as { publishId: string };
    await admin.rpc("finish_client_publish", { p_publish: undo.publishId, p_deployment: { hosting_project: fresh.hostingProject, deployment_id: "dpl_two" }, p_ms: 1 });
    expect(await liveClientContent(owner.client, fresh.clientId)).toBeNull();
    // Someone outside the studio reads nothing.
    expect(await liveClientContent(outsider.client, fresh.clientId)).toBeNull();
  });
});
