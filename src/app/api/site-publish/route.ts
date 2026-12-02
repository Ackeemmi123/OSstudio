import { logAgentError } from "@/server/agents/agent-request";
import { clientAppEnabled } from "@/server/client-app/config";
import { liveClientContent } from "@/server/client-app/studio";
import { isUuid, publishAccess } from "@/server/publish/access";
import { ClientContentChanged, publishSite, type PublishContext } from "@/server/publish/publish";
import { buildSite } from "@/server/site-builds/build";
import { buildDeps } from "@/server/site-builds/deps";

// Builds, uploads and waits for the hosting: a few minutes at most.
export const maxDuration = 300;

/**
 * Publishes an approved spec version, which the client approved on its review
 * link, to the hosting and (optionally) the client's domain.
 * application/json: studioId, specId, domain?.
 */
export async function POST(request: Request) {
  const access = await publishAccess(request);
  if (!access.ok) return access.response;
  const { body, studioId, asUser, asServer, hosting, actor } = access;
  if (!isUuid(body.specId)) return Response.json({ error: "The request was not understood." }, { status: 400 });
  const domain = typeof body.domain === "string" ? body.domain : undefined;

  const load = async (specId: string): Promise<PublishContext | null> => {
    const { data: record } = await asUser.from("site_specs").select("id, client_id, project_id, version, status, spec, approved_at").eq("id", specId).eq("studio_id", studioId).maybeSingle();
    if (!record) return null;
    // With the client app on: the hours the client keeps there, so a new spec version does not put the old ones back.
    // Left out (not null) while the client app is switched off: the record then does not look at the client's content.
    const clientContent = clientAppEnabled() ? await liveClientContent(asUser, record.client_id) : undefined;
    const [{ data: client }, { data: builds }, { data: earlier }] = await Promise.all([
      asUser.from("clients").select("name, email").eq("id", record.client_id).maybeSingle(),
      asUser.from("site_builds").select("id, created_at, site_approvals(id, approver_name, created_at)").eq("spec_id", record.id).eq("spec_version", record.version).order("created_at", { ascending: false }),
      asUser.from("site_publications").select("form_key, domain, deployment_url").eq("project_id", record.project_id).order("created_at", { ascending: false }).limit(1),
    ]);
    // Only a build made after the spec was approved shows the content that will be published.
    const approvedAt = record.approved_at ? Date.parse(record.approved_at) : Infinity;
    const approved = (builds ?? []).find((b) => Date.parse(b.created_at) >= approvedAt && ([] as unknown[]).concat((b.site_approvals as unknown) ?? []).length > 0);
    const spec = record.spec as { forms?: unknown[]; seo?: { siteName?: Record<string, string> } };
    return {
      spec: { id: record.id, version: record.version, status: record.status, spec: record.spec, clientId: record.client_id, projectId: record.project_id, hasForms: (spec.forms?.length ?? 0) > 0 },
      client: { name: String(client?.name ?? "client"), email: (client?.email as string | null) ?? null },
      approvedBuildId: approved?.id ?? null,
      approval: (() => {
        const row = ([] as { approver_name?: string; created_at?: string }[]).concat((approved?.site_approvals as never) ?? [])[0];
        return row?.approver_name ? { name: String(row.approver_name), on: String(row.created_at ?? "").slice(0, 10) } : null;
      })(),
      clientContent,
      formKey: (earlier?.[0]?.form_key as string | undefined) ?? null,
      address: earlier?.[0]?.domain ? `https://${earlier[0].domain}` : ((earlier?.[0]?.deployment_url as string | undefined) ?? null),
      siteName: Object.values(spec.seo?.siteName ?? {}).find(Boolean) ?? String(client?.name ?? "Website"),
    };
  };

  try {
    const outcome = await publishSite(
      { specId: body.specId, domain, origin: new URL(request.url).origin, actor, studioId },
      {
        load,
        build: (context, formAction, siteUrl) => buildSite({ studioId, specVersion: context.spec.version, spec: context.spec.spec, production: { formAction, siteUrl, approvedBy: context.approval?.name, approvedOn: context.approval?.on }, clientContent: context.clientContent?.content, shopRead: context.clientContent?.shopRead }, buildDeps(asUser, asServer, studioId, context.spec.clientId)),
        hosting,
        record: async (publication) => {
          const { error } = await asServer.rpc("record_site_publication", { p_publication: publication });
          // The client changed or undid something while the site was built: publishSite builds again with what is live now.
          if (error?.code === "55006") throw new ClientContentChanged();
          if (error) throw error;
        },
        putBack: async (projectId) => {
          const { data: live } = await asUser.from("site_publications").select("hosting_project, deployment_id").eq("project_id", projectId).eq("status", "live").maybeSingle();
          if (live) await hosting.promote(String(live.hosting_project), String(live.deployment_id));
        },
      },
    );
    if (!outcome.ok) return Response.json({ error: outcome.error, reasons: outcome.reasons ?? [] }, { status: outcome.status });
    return Response.json(outcome, { status: 201 });
  } catch (failure) {
    logAgentError("Publishing failed", failure);
    return Response.json({ error: "The site could not be published. Try again." }, { status: 500 });
  }
}
