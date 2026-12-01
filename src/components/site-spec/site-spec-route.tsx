"use client";

import { FileText, SearchX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { LoadError } from "@/components/load-error";
import { useStudio, useStudioStore } from "@/components/providers/studio-provider";
import { useStudioAction } from "@/components/providers/use-studio-action";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Skeleton, Surface } from "@/components/ui/surface";
import { errorMessage } from "@/lib/data/studio-store";
import { changedSinceShown, isWebsiteProject, openSiteSpec } from "@/lib/domain/site-specs";
import type { SiteSpecRecord } from "@/lib/domain/types";
import { SiteSpecEditor } from "./site-spec-editor";
import { StartSpec } from "./start-spec";
import { useAgentStatus } from "@/components/agents/use-agent-status";

export function SiteSpecSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <Skeleton className="h-9 w-72" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

/**
 * The website spec page for one project: loads the project's versions (they
 * are not part of the studio snapshot) and shows the open version, or the
 * latest one. Only signed-in workspaces have website specs.
 */
export function SiteSpecRoute({ clientId, projectId }: { clientId: string; projectId: string }) {
  const state = useStudio();
  const store = useStudioStore();
  const { run, pending, canEdit } = useStudioAction();
  const [versions, setVersions] = useState<SiteSpecRecord[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const server = state.status === "ready" && state.info.kind === "supabase";
  const agent = useAgentStatus(server);
  // Next keeps this page, and the editor's text, while another page is open (cacheComponents), and
  // loads the versions again on return. A version changed meanwhile, for example a style chosen in
  // the preview, starts the editor again from what is stored.
  const [fresh, setFresh] = useState(0);
  const shown = useRef<SiteSpecRecord[] | null>(null);
  useEffect(() => {
    shown.current = versions;
  }, [versions]);

  const show = useCallback((list: SiteSpecRecord[], id?: string) => {
    if (shown.current && changedSinceShown(shown.current, list)) setFresh((n) => n + 1);
    setVersions(list);
    setSelected(id ?? (openSiteSpec(list) ?? list[0])?.id ?? null);
    setLoadError(null);
  }, []);
  const fetchVersions = useCallback(() => store.read((r) => (r.listSiteSpecs ? r.listSiteSpecs(projectId) : Promise.resolve([]))), [store, projectId]);

  async function reload(id?: string) {
    try {
      show(await fetchVersions(), id);
    } catch (error) {
      setLoadError(errorMessage(error));
    }
  }

  useEffect(() => {
    if (!server) return;
    let active = true;
    fetchVersions().then(
      (list) => active && show(list),
      (error: unknown) => active && setLoadError(errorMessage(error)),
    );
    return () => {
      active = false;
    };
  }, [server, fetchVersions, show]);

  if (state.status === "error") return <LoadError message={state.message} />;
  if (state.status === "loading") return <SiteSpecSkeleton />;

  const client = state.snapshot.clients.find((c) => c.id === clientId);
  const project = state.snapshot.projects.find((p) => p.id === projectId && p.clientId === clientId);
  const back = client ? `/clients/${encodeURIComponent(client.id)}` : "/clients";
  if (!client || !project) {
    return (
      <Surface>
        <EmptyState icon={<SearchX />} title="Project not found" action={<ButtonLink href={back}>Back</ButtonLink>} />
      </Surface>
    );
  }
  if (!isWebsiteProject(project)) {
    return (
      <Surface>
        <EmptyState title="This project does not build a website" description="Website specs are for website and e-commerce projects." action={<ButtonLink href={back}>Back to client</ButtonLink>} />
      </Surface>
    );
  }
  if (!server) {
    return (
      <Surface>
        <EmptyState icon={<FileText />} title="Website specs need a signed-in workspace" description="They are stored on the server with the studio's data. The local demo does not keep them." action={<ButtonLink href={back}>Back to client</ButtonLink>} />
      </Surface>
    );
  }
  if (loadError) return <LoadError message={loadError} />;
  if (!versions) return <SiteSpecSkeleton />;

  const record = versions.find((v) => v.id === selected);
  if (!record) {
    return (
      <StartSpec
        client={client}
        project={project}
        backHref={back}
        canEdit={canEdit}
        pending={pending}
        ai={agent.state === "available" && canEdit ? { sources: state.status === "ready" ? state.snapshot.sources.filter((s) => s.clientId === client.id).length : 0 } : undefined}
        onStart={async (from, then) => {
          const started = await run((r) => r.startSiteSpec!(project.id, from), "The website spec could not be started.");
          if (!started) return;
          // The AI draft runs as an agent; the spec page shows it, and its review, when it is done.
          if (then?.aiDraft) await run((r) => r.requestSiteDraft!(client.id, project.id, { aiConsent: true }), "The spec was started, but the AI draft was not. Start it from the spec page.");
          await reload(started.id);
        }}
      />
    );
  }

  return (
    <SiteSpecEditor
      key={`${record.id}:${record.status}:${fresh}`}
      record={record}
      versions={versions}
      client={client}
      project={project}
      onChanged={(next) => void reload(next.id)}
      onSaved={(next) => setVersions((list) => list && list.map((v) => (v.id === next.id ? next : v)))}
      onSelect={setSelected}
    />
  );
}
