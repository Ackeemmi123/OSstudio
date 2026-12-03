/**
 * Publishing a client site: the checks that must pass, the real build, the
 * upload to the hosting, the client's domain, and the record. Storage and
 * hosting come in as deps so the order and the refusals can be tested.
 */
import { randomBytes, randomUUID } from "node:crypto";
import type { ClientContent } from "@/lib/client-app/hours";
import type { BuiltSite } from "@/server/site-builds/build";
import { cleanDomain, hostingProjectName, HostingError, type DomainSetup, type Vercel } from "./vercel";

export interface PublishContext {
  spec: { id: string; version: number; status: string; spec: unknown; clientId: string; projectId: string; hasForms: boolean };
  client: { name: string; email: string | null };
  /** The newest build the client approved on its review link, made after the spec was approved (so it shows exactly what is published). */
  approvedBuildId: string | null;
  /** Who approved that build on the link, and when (YYYY-MM-DD). */
  approval?: { name: string; on: string } | null;
  /**
   * What the client keeps in the client app, drawn in place of the spec's own; `versionId` is recorded with the publication.
   * Null: the client app is on and the client keeps nothing. Left out: the client app is switched off on this server, and
   * the record does not look at the client's content.
   */
  clientContent?: { versionId: string; content: ClientContent; shopRead?: import("@/lib/client-app/shopify").ShopRead | null } | null;
  /** The form key of the project's earlier publications, so form addresses stay the same. */
  formKey: string | null;
  /** Where the project's latest earlier publication is: its domain, or its lasting address on the hosting. */
  address?: string | null;
  siteName: string;
}

export interface PublishDeps {
  load: (specId: string) => Promise<PublishContext | null>;
  /** `siteUrl`: the site's public address, when it is known before the site is on the hosting. */
  build: (context: PublishContext, formAction: string, siteUrl?: string) => Promise<BuiltSite>;
  hosting: Pick<Vercel, "upload" | "deploy" | "waitReady" | "connectDomain" | "openToPublic" | "productionAddress">;
  /** Records the publication. Throws `ClientContentChanged` when the client changed their content after `load` read it. */
  record: (publication: Record<string, unknown>) => Promise<void>;
  /** Points the hosting back at the publication the database says is live for the project, after a deployment that was not recorded. */
  putBack?: (projectId: string) => Promise<void>;
}

/**
 * The client changed or undid their content in the client app while the studio's site was being built, so the
 * built site shows what the client no longer has. The database refuses to record it (record_site_publication, 55006).
 */
export class ClientContentChanged extends Error {
  constructor() {
    super("The client changed their content while the site was being built.");
  }
}

/** How many times a studio publish is built before it gives up, when a client's changes keep crossing it. */
const BUILDS_PER_PUBLISH = 3;

export type PublishOutcome =
  | { ok: true; publicationId: string; url: string; domain: DomainSetup | null }
  | { ok: false; status: number; error: string; reasons?: string[] };

/** Why a version cannot be published yet; empty when it can. */
export function publishBlockers(context: PublishContext): string[] {
  const reasons: string[] = [];
  if (context.spec.status !== "approved") reasons.push("Approve this version of the spec in Studio OS first.");
  if (!context.approvedBuildId) reasons.push("The client has not approved this version on its review link. Build the site after approving the spec, and have the client approve that link.");
  if (context.spec.hasForms && !context.client.email) reasons.push("The site has a form, but the client has no contact e-mail to send it to.");
  return reasons;
}

async function inBatches<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  return out;
}

/**
 * Puts a built site's files on the hosting as one production deployment and waits until it answers.
 * With `projectId`, in that project and no other. Folder addresses always end in a slash, so the
 * pages' relative links resolve the same however a visitor types them.
 */
export async function putOnHosting(site: Pick<BuiltSite, "files">, projectName: string, hosting: Pick<Vercel, "upload" | "deploy" | "waitReady">, projectId?: string) {
  const hosted = [...site.files.filter((file) => file.path !== "vercel.json"), { path: "vercel.json", body: new TextEncoder().encode(JSON.stringify({ trailingSlash: true })) }];
  const files = await inBatches(hosted, 6, async (file) => ({ path: file.path, ...(await hosting.upload(file.body)) }));
  const deployment = await hosting.deploy(projectName, files, projectId);
  await hosting.waitReady(deployment.id);
  return deployment;
}

export async function publishSite(
  input: { specId: string; domain?: string; origin: string; actor: { kind: "human"; name: string; userId: string }; studioId: string },
  deps: PublishDeps,
): Promise<PublishOutcome> {
  const domain = input.domain?.trim() ? cleanDomain(input.domain) : null;
  if (input.domain?.trim() && !domain) return { ok: false, status: 400, error: "That is not a domain. Write it like forening.fi." };
  // Built again from the start when the client's own content changed under the build, so what is recorded is what the client's site shows.
  for (let builds = 1; builds <= BUILDS_PER_PUBLISH; builds++) {
    const outcome = await buildAndRecord(input, domain, deps);
    if (outcome !== "client_content_changed") return outcome;
  }
  return { ok: false, status: 409, error: "The client kept changing their content in the client app while the site was being built. Nothing was published. Try again in a moment." };
}

/** One build of a studio publish, from reading the spec to the record. */
async function buildAndRecord(input: Parameters<typeof publishSite>[0], domain: string | null, deps: PublishDeps): Promise<PublishOutcome | "client_content_changed"> {
  const context = await deps.load(input.specId);
  if (!context) return { ok: false, status: 404, error: "This spec does not exist, or you do not have access to it." };
  const reasons = publishBlockers(context);
  if (reasons.length) return { ok: false, status: 409, error: "The site cannot be published yet.", reasons };

  const formKey = context.formKey ?? randomBytes(24).toString("base64url");
  // The site's public address: the domain asked for, or where the project was published before. A first publication without a domain has none yet.
  const siteUrl = domain ? `https://${domain}` : context.address || undefined;
  let site: BuiltSite;
  try {
    site = await deps.build(context, `${input.origin.replace(/\/$/, "")}/api/site-forms/${formKey}`, siteUrl);
  } catch (error) {
    const checks = (error as { checks?: { level: string; message: string }[] }).checks ?? [];
    return { ok: false, status: 422, error: error instanceof Error ? error.message : "The site was not built.", reasons: checks.filter((c) => c.level === "error").map((c) => c.message) };
  }

  try {
    const deployment = await putOnHosting(site, hostingProjectName(context.client.name, context.spec.projectId), deps.hosting);
    await deps.hosting.openToPublic(deployment.projectId);
    const address = (await deps.hosting.productionAddress(deployment.projectId)) ?? deployment.url;
    const setup = domain ? await deps.hosting.connectDomain(deployment.projectId, domain) : null;
    const id = randomUUID();
    await deps.record({
      id,
      studio_id: input.studioId,
      client_id: context.spec.clientId,
      project_id: context.spec.projectId,
      spec_id: context.spec.id,
      spec_version: context.spec.version,
      approved_build_id: context.approvedBuildId,
      hosting_project: deployment.projectId,
      deployment_id: deployment.id,
      deployment_url: address,
      domain: domain ?? "",
      form_key: formKey,
      form_recipient: context.client.email ?? "",
      site_name: context.siteName.slice(0, 120),
      published_by: input.actor,
      // With the client app on, always said (null for none), so the database can tell whether it is still what the client's site shows.
      ...(context.clientContent !== undefined ? { content_version_id: context.clientContent?.versionId ?? null } : {}),
    });
    return { ok: true, publicationId: id, url: domain ? `https://${domain}` : address, domain: setup };
  } catch (error) {
    if (error instanceof ClientContentChanged) {
      // The hosting has a site with content the client no longer has: back to what is live, before anything else.
      await deps.putBack?.(context.spec.projectId).catch(() => undefined);
      return "client_content_changed";
    }
    if (error instanceof HostingError) return { ok: false, status: 502, error: error.message };
    throw error;
  }
}
