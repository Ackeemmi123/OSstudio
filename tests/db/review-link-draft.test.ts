/**
 * The review link against a local Supabase stack: /s/<token>/ and its approval are served with
 * the service role, and they must tell a draft from an approved build, or the
 * client never gets the approval button. Every client and spec is invented.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { completeSpec } from "@/lib/site-spec/test-helpers";
import { shownToken } from "@/server/site-builds/same-link-store";
import { draftByToken } from "@/server/site-reviews/draft";
import { admin, createStudio, createUser, repositoryFor, type TestUser } from "./helpers";

let owner: TestUser;
let studio: string;

beforeAll(async () => {
  owner = await createUser("draft-link-owner");
  studio = await createStudio(owner, "Draft link test");
});

/** A client with a website project and a draft spec that can be approved. */
async function readySpec() {
  const repository = repositoryFor(owner, studio);
  await repository.load();
  const created = await repository.createClient({ name: `Draft Link Bakery ${randomUUID().slice(0, 6)} (test)` });
  for (const [key, value] of [["goal", "More cake pre-orders"], ["targetAudience", "Local families"], ["offering", "Celebration cakes"]] as const) {
    await repository.setContextField(created.id, key, { value, confidence: "confirmed" });
  }
  const project = await repository.createProject(created.id, { name: "Website", projectType: "website" });
  const client = (await repository.load()).clients.find((c) => c.id === created.id)!;
  const draft = await repository.startSiteSpec(project.id);
  const saved = await repository.saveSiteSpecDraft(draft, completeSpec(client));
  return { repository, client, project, spec: saved };
}

/** Stores a build of a spec version the way the build route does, and returns its link token. */
async function build(spec: { id: string; version: number }, clientId: string, projectId: string): Promise<string> {
  const id = randomUUID();
  const token = randomUUID().replace(/-/g, "") + "drf";
  const { error } = await admin.rpc("record_site_build", {
    p_build: {
      id, studio_id: studio, client_id: clientId, project_id: projectId, spec_id: spec.id, spec_version: spec.version,
      design_system: "services@0.1", storage_prefix: `${studio}/${id}`, file_count: 3, byte_count: 1200, checks: [],
      share_token: token, expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
      created_by: { kind: "human", name: "Owner", userId: owner.id },
    },
  });
  if (error) throw error;
  return token;
}

describe("the review link, asked with the service role", () => {
  it("offers the approval on a build of an approved version", async () => {
    const { repository, client, project, spec } = await readySpec();
    const approved = await repository.approveSiteSpec(await repository.submitSiteSpec(spec));
    const token = await build(approved, client.id, project.id);
    await expect(draftByToken(admin, token)).resolves.toBe(false);
  });

  it("takes comments only on a build made before the approval", async () => {
    const { repository, client, project, spec } = await readySpec();
    const unapproved = await build(spec, client.id, project.id);
    await expect(draftByToken(admin, unapproved)).resolves.toBe(true);

    await repository.approveSiteSpec(await repository.submitSiteSpec(spec));
    await expect(draftByToken(admin, unapproved)).resolves.toBe(true);
  });

  it("tells which build the link shows, so an approval can be taken", async () => {
    const { repository, client, project, spec } = await readySpec();
    const approved = await repository.approveSiteSpec(await repository.submitSiteSpec(spec));
    const token = await build(approved, client.id, project.id);
    await expect(shownToken(admin, token)).resolves.toBe(token);
    await expect(draftByToken(admin, "x".repeat(40))).resolves.toBe(false);
  });

  it("keeps the tables closed, and the question to the server", async () => {
    const { client, project, spec } = await readySpec();
    const token = await build(spec, client.id, project.id);
    expect((await admin.from("site_builds").select("created_at").limit(1)).error?.message).toMatch(/permission denied/);
    expect((await owner.client.rpc("site_build_is_draft", { p_token: token })).error).not.toBeNull();
  });
});
