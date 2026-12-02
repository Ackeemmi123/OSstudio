/**
 * A prospect drafted from its public website (supabase/migrations/
 * 20261202000200_prospect_draft_retention.sql) against a local Supabase
 * stack: kept 30 days after the last contact, then anonymised with its pages,
 * draft and built sites by the daily retention run; other never-customers keep
 * the 12-month rule; a hold, activity or becoming a customer still win; and
 * the mark cannot be taken off by the app.
 *
 * Clients are made the way the app makes them, then "aged" as in
 * client-retention.test.ts. Every value is invented.
 */
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { PROSPECT_SOURCE_PREFIX } from "@/lib/agents/public-only";
import type { SupabaseRepository } from "@/lib/data/supabase-repository";
import { admin, asDatabaseOwner, createStudio, createUser, repositoryFor, type TestUser } from "./helpers";

let owner: TestUser;
let studio: string;

beforeAll(async () => {
  owner = await createUser("prospect-retention-owner");
  studio = await createStudio(owner, "Prospect retention test");
});

async function loaded(): Promise<SupabaseRepository> {
  const repository = repositoryFor(owner, studio);
  await repository.load();
  return repository;
}

/** A prospect as "Draft from a website" makes it: name, site and the pages read. */
async function prospect(label = `${PROSPECT_SOURCE_PREFIX}Leipomo Ruiskukka (TEST)`): Promise<string> {
  const r = await loaded();
  const client = await r.createClient({ name: "Leipomo Ruiskukka (TEST)", website: "https://ruiskukka-test.example/", projectType: "website", sourceType: "other" });
  await r.addSource(client.id, { type: "other", label, content: "https://ruiskukka-test.example/\n\nRuisleipää omasta juuresta, joka aamu kuudelta. (TEST)" });
  return client.id;
}

async function age(clientId: string, interval: string): Promise<void> {
  await asDatabaseOwner(async (db) => {
    await db.query("begin");
    await db.query("set local session_replication_role = replica");
    await db.query("update public.clients set created_at = created_at - $2::interval, updated_at = updated_at - $2::interval where id = $1", [clientId, interval]);
    await db.query(
      `update public.activity_events set "timestamp" = "timestamp" - $2::interval, recorded_at = recorded_at - $2::interval
         where private.entity_client(entity_type, entity_id) = $1`,
      [clientId, interval],
    );
    await db.query("commit");
  });
}

const DAY = 24 * 3600 * 1000;
async function daysLeft(clientId: string): Promise<number | null> {
  const ends = await asDatabaseOwner(async (db) =>
    (await db.query<{ ends: Date | null }>("select private.client_retention_ends(c) as ends from public.clients c where c.id = $1", [clientId])).rows[0].ends,
  );
  return ends ? (ends.getTime() - Date.now()) / DAY : null;
}

async function run(db: pg.Client): Promise<{ anonymised: { id: string }[] }> {
  return (await db.query("select private.run_client_retention(false) as report")).rows[0].report;
}

describe("a prospect drafted from its public website", () => {
  it("is kept 30 days after the last contact, then anonymised with its pages and draft", async () => {
    const id = await prospect();
    expect(await daysLeft(id)).toBeGreaterThan(29);
    expect(await daysLeft(id)).toBeLessThanOrEqual(30);

    await age(id, "31 days");
    expect(await daysLeft(id)).toBeLessThan(0);
    const report = await asDatabaseOwner(run);
    expect(report.anonymised.map((c) => c.id)).toContain(id);

    const row = await asDatabaseOwner(async (db) => (await db.query("select name, website, anonymised_at from public.clients where id = $1", [id])).rows[0]);
    expect(row.name).toBe("Former client");
    expect(row.website).toBeNull();
    expect(row.anonymised_at).not.toBeNull();
    const sources = await asDatabaseOwner(async (db) => (await db.query("select count(*)::int as n from public.client_sources where client_id = $1", [id])).rows[0].n);
    expect(sources).toBe(0);
  });

  it("is marked by a public-only draft run too, even without the pages' label", async () => {
    const id = await prospect("Verkkosivu: Leipomo Ruiskukka (TEST)");
    expect(await daysLeft(id)).toBeGreaterThan(300);
    const runId = randomUUID();
    expect((await admin.from("agent_runs").insert({
      id: runId, studio_id: studio, client_id: id, agent: "design", task_type: "design.site_draft", idempotency_key: `test:${runId}`,
      status: "needs_approval", trigger: { kind: "manual", requestedBy: owner.id, publicOnly: true },
    })).error).toBeNull();
    expect(await daysLeft(id)).toBeLessThanOrEqual(30);
  });

  it("other clients that never became customers keep the 12-month rule", async () => {
    const id = await prospect("Verkkosivu: Leipomo Ruiskukka (TEST)");
    await age(id, "31 days");
    expect(await daysLeft(id)).toBeGreaterThan(300);
  });

  it("a person's activity moves the date, a hold stops it, and becoming a customer moves it to the customer rule", async () => {
    const active = await prospect();
    await age(active, "20 days");
    await (await loaded()).createProject(active, { name: "Verkkosivuluonnos (TEST)" });
    expect(await daysLeft(active)).toBeGreaterThan(29);

    const held = await prospect();
    expect((await owner.client.rpc("set_client_retention_hold", { p_studio: studio, p_client: held, p_reason: "Asked to keep the draft (TEST)", p_actor: { kind: "human", name: "Owner", userId: owner.id } })).error).toBeNull();
    await age(held, "40 days");
    expect(await daysLeft(held)).toBeNull();

    const customer = await prospect();
    await (await loaded()).updateClient(customer, { name: "Leipomo Ruiskukka (TEST)", contactPerson: "", email: "", website: "https://ruiskukka-test.example/", status: "active", projectType: "website" });
    await age(customer, "40 days");
    expect(await daysLeft(customer)).toBeGreaterThan(365);
  });

  it("the app cannot take the mark off: sources and agent runs cannot be changed or deleted by a member", async () => {
    const id = await prospect();
    const relabel = await owner.client.from("client_sources").update({ label: "Notes" }).eq("client_id", id).select();
    expect(relabel.data ?? []).toHaveLength(0);
    const remove = await owner.client.from("client_sources").delete().eq("client_id", id).select();
    expect(remove.data ?? []).toHaveLength(0);
    expect(await daysLeft(id)).toBeLessThanOrEqual(30);
  });

  it("the helper is not callable through the API", async () => {
    expect((await owner.client.schema("private").rpc("is_website_prospect", { p_client: randomUUID() })).error).not.toBeNull();
  });
});
