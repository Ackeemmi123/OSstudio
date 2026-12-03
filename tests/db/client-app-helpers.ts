import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ClientHours } from "@/lib/client-app/hours";
import type { SiteSpec } from "@/lib/site-spec/schema";
import { companySpecInTwoLanguages } from "@/lib/site-spec/test-helpers";
import { admin, asDatabaseOwner, repositoryFor, type TestUser } from "./helpers";

/**
 * Helpers for the client app's database tests: invented TEST clients with a
 * published site, their client-app users, and sign-in the way the server
 * does it (through the service role). Sign-in e-mails and published sites
 * are written to a folder instead of the mail service and the hosting.
 */
export const testFolder = mkdtempSync(path.join(tmpdir(), "client-app-db-"));
process.env.CLIENT_APP_TEST_FOLDER = testFolder;
process.env.STUDIO_ALLOW_TEST_PROVIDER = "1";

const day = { open: "07:00", close: "15:00" };
/** Tuesday to Saturday 7–15, closed Sunday and Monday. */
export const bakeryHours = (): ClientHours => ({ week: { mon: null, tue: day, wed: day, thu: day, fri: day, sat: day, sun: null }, exceptions: [] });

/** A company site in Swedish and Finnish whose spec says "Mån–fre 8–16" itself. */
export function siteSpec(): SiteSpec {
  const spec = companySpecInTwoLanguages();
  spec.assets = [];
  for (const section of spec.pages.flatMap((page) => page.sections)) {
    if ("mediaAssetId" in section) delete section.mediaAssetId;
    if (section.kind === "contact") section.hours = { sv: "Mån–fre 8–16\nLör–Sön stängt", fi: "Ma–Pe 8–16\nLa–Su suljettu" };
  }
  return spec;
}

export interface TestClient {
  clientId: string;
  projectId: string;
  specId: string;
  specVersion: number;
  publicationId: string;
  hostingProject: string;
}

/** A TEST client of the studio whose site is published, with the client app turned on. */
export async function publishedClient(owner: TestUser, studio: string, name: string): Promise<TestClient> {
  const repository = repositoryFor(owner, studio);
  await repository.load();
  const client = await repository.createClient({ name });
  const project = await repository.createProject(client.id, { name: "Website", projectType: "website" });
  const started = await repository.startSiteSpec(project.id);
  const saved = await repository.saveSiteSpecDraft(started, siteSpec());
  const hostingProject = `prj_${randomUUID().slice(0, 8)}`;
  const publicationId = await publishAsStudio({ clientId: client.id, projectId: project.id, specId: saved.id, specVersion: saved.version, hostingProject }, owner, studio);
  const { error } = await owner.client.rpc("set_client_app", { p_client: client.id, p_enabled: true });
  if (error) throw error;
  return { clientId: client.id, projectId: project.id, specId: saved.id, specVersion: saved.version, publicationId, hostingProject };
}

/** Records a publication the way the studio's publish does, and returns its id. */
export async function publishAsStudio(site: Omit<TestClient, "publicationId">, owner: TestUser, studio: string): Promise<string> {
  const id = randomUUID();
  const { error } = await admin.rpc("record_site_publication", {
    p_publication: {
      id, studio_id: studio, client_id: site.clientId, project_id: site.projectId, spec_id: site.specId, spec_version: site.specVersion, approved_build_id: null,
      hosting_project: site.hostingProject, deployment_id: `dpl_${randomUUID().slice(0, 8)}`, deployment_url: `https://site-${site.hostingProject}.example.test`, domain: "",
      form_key: randomUUID().replace(/-/g, ""), form_recipient: "kontakt@example.test", site_name: "Leipomo Rantala (TEST)", published_by: { kind: "human", name: "Owner", userId: owner.id },
    },
  });
  if (error) throw error;
  return id;
}

let addresses = 0;
export const address = (who: string) => `${who}-${randomUUID().slice(0, 8)}-${++addresses}@client-app.test`;

/** Asks for a code and signs in with it, as the server does. Returns the session token. */
export async function signIn(email: string): Promise<string> {
  const { data: asked, error } = await admin.rpc("request_client_login_code", { p_email: email });
  if (error) throw error;
  const code = (asked as { code?: string }).code;
  if (!code) throw new Error(`No code was made for ${email}.`);
  const { data } = await admin.rpc("client_sign_in", { p_email: email, p_code: code });
  const token = (data as { token?: string } | null)?.token;
  if (!token) throw new Error(`Signing in as ${email} did not work.`);
  return token;
}

/** The studio's owner invites the client's owner, who signs in. */
export async function clientOwner(studioOwner: TestUser, client: TestClient, email = address("owner")): Promise<{ email: string; token: string }> {
  const { error } = await studioOwner.client.rpc("invite_client_owner", { p_client: client.clientId, p_email: email });
  if (error) throw error;
  return { email, token: await signIn(email) };
}

/** The client's owner invites a staff member, who signs in. */
export async function clientStaff(ownerToken: string, email = address("staff")): Promise<{ email: string; token: string }> {
  const { error } = await admin.rpc("client_invite_staff", { p_token: ownerToken, p_email: email });
  if (error) throw error;
  return { email, token: await signIn(email) };
}

/** One row straight from a table, past row-level security. */
export async function rows<T = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<T[]> {
  return asDatabaseOwner(async (db) => (await db.query(sql, values)).rows as T[]);
}

/** The newest e-mail the app wrote for an address, and the six-digit code in it. */
export function lastMail(to: string): { subject: string; text: string; code: string } | null {
  const folder = path.join(testFolder, "mail");
  const mails = (() => {
    try {
      return readdirSync(folder).sort();
    } catch {
      return [];
    }
  })()
    .map((file) => JSON.parse(readFileSync(path.join(folder, file), "utf8")) as { to: string; subject: string; text: string })
    .filter((mail) => mail.to === to);
  const mail = mails[mails.length - 1];
  return mail ? { ...mail, code: mail.text.match(/\b\d{6}\b/)![0] } : null;
}

/** A page of the site as it was last put on the test hosting. */
export function publishedPage(file: string): string {
  const latest = JSON.parse(readFileSync(path.join(testFolder, "sites", "latest.json"), "utf8")) as { id: string };
  return readFileSync(path.join(testFolder, "sites", latest.id, file), "utf8");
}
