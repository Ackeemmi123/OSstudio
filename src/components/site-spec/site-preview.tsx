"use client";

import Link from "next/link";
import { ArrowLeft, FileText, SearchX } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LoadError } from "@/components/load-error";
import { useStudio, useStudioStore } from "@/components/providers/studio-provider";
import { ButtonLink } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { StatusLabel } from "@/components/ui/status";
import { EmptyState, Surface } from "@/components/ui/surface";
import { errorMessage } from "@/lib/data/studio-store";
import { SITE_SPEC_STATUS_LABELS } from "@/lib/domain/labels";
import { isWebsiteProject, openSiteSpec } from "@/lib/domain/site-specs";
import type { SiteSpecRecord } from "@/lib/domain/types";
import { renderPreviewDocument } from "@/lib/site-render/document";
import { previewPage as associationPreview } from "../../../design-systems/association";
import { buildRenderModel, type RenderImageFile } from "@/lib/site-render/model";
import { parseSiteSpec } from "@/lib/site-spec/validate";
import { PreviewFrame, ViewportButtons, type Viewport } from "./preview-frame";
import { STATUS_TONES } from "./site-spec-editor";
import { StyleComparison } from "./style-comparison";
import { SiteSpecSkeleton } from "./site-spec-route";

/**
 * The internal preview of a saved website spec version. The page is drawn by
 * src/lib/site-render as a static document, shown in a sandboxed frame with
 * no permissions: it cannot run scripts, reach the app or load anything from
 * elsewhere. Version, page and language are in the address, so a preview can
 * be reloaded or linked to inside the studio.
 */
export function SitePreviewRoute({ clientId, projectId }: { clientId: string; projectId: string }) {
  const state = useStudio();
  const store = useStudioStore();
  const search = useSearchParams();
  const router = useRouter();
  const [versions, setVersions] = useState<SiteSpecRecord[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const server = state.status === "ready" && state.info.kind === "supabase";

  const fetchVersions = useCallback(() => store.read((r) => (r.listSiteSpecs ? r.listSiteSpecs(projectId) : Promise.resolve([]))), [store, projectId]);
  useEffect(() => {
    if (!server) return;
    let active = true;
    fetchVersions().then(
      (list) => active && setVersions(list),
      (error: unknown) => active && setLoadError(errorMessage(error)),
    );
    return () => {
      active = false;
    };
  }, [server, fetchVersions]);

  if (state.status === "error") return <LoadError message={state.message} />;
  if (state.status === "loading") return <SiteSpecSkeleton />;
  const client = state.snapshot.clients.find((c) => c.id === clientId);
  const project = state.snapshot.projects.find((p) => p.id === projectId && p.clientId === clientId);
  const specHref = `/clients/${encodeURIComponent(clientId)}/projects/${encodeURIComponent(projectId)}/site`;
  if (!client || !project || !isWebsiteProject(project)) {
    return (
      <Surface>
        <EmptyState icon={<SearchX />} title="Project not found" action={<ButtonLink href="/clients">Back to clients</ButtonLink>} />
      </Surface>
    );
  }
  if (!server) {
    return (
      <Surface>
        <EmptyState icon={<FileText />} title="Website specs need a signed-in workspace" description="They are stored on the server with the studio's data." />
      </Surface>
    );
  }
  if (loadError) return <LoadError message={loadError} />;
  if (!versions) return <SiteSpecSkeleton />;

  const wanted = Number(search.get("v"));
  const record = versions.find((v) => v.version === wanted) ?? openSiteSpec(versions) ?? versions[0];
  if (!record) {
    return (
      <Surface>
        <EmptyState icon={<FileText />} title="No website spec to preview yet" action={<ButtonLink href={specHref}>Go to the website spec</ButtonLink>} />
      </Surface>
    );
  }

  const setParam = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    router.replace(`?${next.toString()}`, { scroll: false });
  };

  return (
    <Preview
      key={record.id}
      record={record}
      versions={versions}
      title={`${client.name} · ${project.name}`}
      specHref={specHref}
      pageId={search.get("page") ?? undefined}
      locale={search.get("lang") ?? undefined}
      design={search.get("design") ?? undefined}
      onChange={setParam}
      onSaved={(saved) => setVersions((list) => list && list.map((v) => (v.id === saved.id ? saved : v)))}
    />
  );
}

type Design = "template" | "association" | "services";

function Preview({
  record,
  versions,
  title,
  specHref,
  pageId,
  locale,
  design: wantedDesign,
  onChange,
  onSaved,
}: {
  onSaved: (saved: SiteSpecRecord) => void;
  design?: string;
  record: SiteSpecRecord;
  versions: SiteSpecRecord[];
  title: string;
  specHref: string;
  pageId?: string;
  locale?: string;
  onChange: (changes: Record<string, string | null>) => void;
}) {
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [showMissing, setShowMissing] = useState(record.status === "draft" || record.status === "in_review");
  const [imageFiles, setImageFiles] = useState<Record<string, RenderImageFile>>({});
  const [linkRound, setLinkRound] = useState(0);
  const store = useStudioStore();

  // Signed links (15 minutes) to the stored images this version uses, renewed every 10 minutes.
  useEffect(() => {
    const used = new Set(record.spec.assets.flatMap((a) => (a.fileId ? [a.fileId] : [])));
    if (!used.size) return;
    let active = true;
    store
      .read(async (r) => {
        const assets = (r.listSiteAssets ? await r.listSiteAssets(record.clientId) : []).filter((a) => used.has(a.id));
        const links = r.imageLinks ? await r.imageLinks(assets) : {};
        return Object.fromEntries(assets.flatMap((a) => (links[a.id] ? [[a.id, { url: links[a.id], width: a.width, height: a.height }]] : [])));
      })
      .then(
        (files) => active && setImageFiles(files),
        () => undefined,
      );
    return () => {
      active = false;
    };
  }, [store, record.spec.assets, record.clientId, linkRound]);
  useEffect(() => {
    const timer = setInterval(() => setLinkRound((n) => n + 1), 10 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  const parsed = useMemo(() => parseSiteSpec(record.spec), [record.spec]);
  // The company design renders on the server; the page is asked for there.
  const [servicesDrawn, setServicesDrawn] = useState<{ key: string; html?: string; problem?: string } | null>(null);
  // The spec says which design draws it; the address can show the other one for comparison.
  const specDesign: Design = record.spec.brand?.designSystem === "association@0.1" ? "association" : record.spec.brand?.designSystem === "services@0.1" ? "services" : "template";
  const design: Design = wantedDesign === "association" || wantedDesign === "template" || wantedDesign === "services" ? wantedDesign : specDesign;
  const chooseDesign = (next: Design) => onChange({ design: next === specDesign ? null : next });

  const rendered = useMemo(() => {
    if (!parsed.ok) return null;
    const model = buildRenderModel(parsed.spec, { pageId, locale, showMissing, imageFiles });
    if (design === "services") {
      const drawn = servicesDrawn?.key === `${record.id}:${model.page.id}:${model.lang}` ? servicesDrawn : null;
      if (drawn?.html) return { model, html: drawn.html, designError: null };
      return { model, html: renderPreviewDocument(parsed.spec, model), designError: drawn?.problem ?? null, drawing: !drawn };
    }
    if (design === "association") {
      try {
        const files = Object.fromEntries(parsed.spec.assets.flatMap((asset) => (asset.fileId && imageFiles[asset.fileId] ? [[asset.id, imageFiles[asset.fileId].url]] : [])));
        return { model, html: associationPreview(parsed.spec, { files, today: new Date() }, model.page.id, model.lang).html, designError: null };
      } catch (error) {
        return { model, html: renderPreviewDocument(parsed.spec, model), designError: error instanceof Error ? error.message : String(error) };
      }
    }
    return { model, html: renderPreviewDocument(parsed.spec, model), designError: null };
  }, [parsed, pageId, locale, showMissing, imageFiles, design, servicesDrawn, record.id]);

  const drawPageId = rendered?.model.page.id;
  // The language chosen in the preview: the company design draws that one, as the association design does.
  const drawLang = rendered?.model.lang;
  useEffect(() => {
    if (design !== "services" || !parsed.ok || !drawPageId) return;
    let active = true;
    const key = `${record.id}:${drawPageId}:${drawLang}`;
    store
      .read((r) => (r.previewServices ? r.previewServices(parsed.spec, imageFiles, drawPageId, drawLang) : Promise.resolve({ missing: ["The company design previews only in a signed-in workspace."] })))
      .then(
        (drawn) => active && setServicesDrawn("html" in drawn ? { key, html: drawn.html } : { key, problem: `It still needs: ${drawn.missing.join(" ")}` }),
        (error: unknown) => active && setServicesDrawn({ key, problem: errorMessage(error) }),
      );
    return () => {
      active = false;
    };
  }, [design, parsed, drawPageId, drawLang, imageFiles, record.id, store]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <ButtonLink href={specHref} variant="ghost" size="sm" className="self-start">
          <ArrowLeft aria-hidden />
          Back to the website spec
        </ButtonLink>
        <h1 className="text-[24px] leading-tight font-medium tracking-[-0.03em] text-ink">Preview · website spec v{record.version}</h1>
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-ink-subtle">
          <span>{title}</span>
          <StatusLabel tone={STATUS_TONES[record.status]}>{record.status === "approved" ? "Approved" : `${SITE_SPEC_STATUS_LABELS[record.status]} · not published`}</StatusLabel>
          <span>Internal preview. Fonts use system fallbacks; images load through links that expire after 15 minutes; links don&apos;t navigate, so choose pages here.</span>
        </div>
        {parsed.ok && parsed.spec.brand.concept?.signatureMotion ? (
          // The preview frame runs no scripts (it shows content from drafts and clients), so Signature's motion can't play here.
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-subtle" data-testid="preview-signature-note">
            <StatusLabel tone="accent">Axivo Signature motion on</StatusLabel>
            <span>The motion shows on a review link, not in this preview.</span>
            {record.status === "approved" ? (
              <Link href={`${specHref}#site-builds`} className="text-ink underline underline-offset-2">
                Build or open a review link
              </Link>
            ) : (
              <span>Approve this version to build a review link.</span>
            )}
          </p>
        ) : null}
      </div>

      {!rendered ? (
        <LoadError message="This version cannot be previewed because it is not a valid website spec. Open it in the editor to see why." />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-4">
            <Field id="preview-version" label="Version" className="w-44">
              <Select id="preview-version" value={record.version} onChange={(e) => onChange({ v: e.target.value })}>
                {versions.map((v) => (
                  <option key={v.id} value={v.version}>
                    v{v.version} · {SITE_SPEC_STATUS_LABELS[v.status]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="preview-page" label="Page" className="w-56">
              <Select id="preview-page" value={rendered.model.page.id} onChange={(e) => onChange({ page: e.target.value })}>
                {rendered.model.pages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.depth ? `– ${p.title}` : p.title}
                  </option>
                ))}
              </Select>
            </Field>
            {rendered.model.locales.length > 1 ? (
              <Field id="preview-lang" label="Language" className="w-40">
                <Select id="preview-lang" value={rendered.model.lang} onChange={(e) => onChange({ lang: e.target.value })}>
                  {rendered.model.locales.map((l) => (
                    <option key={l.locale} value={l.locale}>
                      {l.label}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Field id="preview-design" label="Design" className="w-56">
              <Select id="preview-design" value={design} onChange={(e) => chooseDesign(e.target.value as Design)}>
                <option value="template">Studio OS template{specDesign === "template" ? " (the spec's)" : ""}</option>
                <option value="association">Association{specDesign === "association" ? " (the spec's)" : ""}</option>
                <option value="services">Company{specDesign === "services" ? " (the spec's)" : ""}</option>
              </Select>
            </Field>
            <ViewportButtons viewport={viewport} onChange={setViewport} />
            <label className="flex h-9 items-center gap-2 text-[13px] text-ink">
              <input type="checkbox" checked={showMissing} onChange={(e) => setShowMissing(e.target.checked)} />
              Show what&apos;s missing
              {rendered.model.missingCount ? <span className="text-ink-subtle">({rendered.model.missingCount})</span> : null}
            </label>
          </div>

          <p className="text-[13px] text-ink-subtle">
            Building the site, review links for the client and publishing are under{" "}
            <Link href={`${specHref}#delivery`} className="text-ink-muted underline decoration-line-strong underline-offset-2 hover:text-ink">
              Delivery
            </Link>{" "}
            on the website spec.
          </p>
          {"drawing" in rendered && rendered.drawing ? <p className="text-[13px] text-ink-subtle">Drawing the page with the company design…</p> : null}
          {rendered.designError ? <p className="text-[13px] text-caution">The {design === "services" ? "company" : "association"} design cannot draw this spec, so the template is shown. {rendered.designError}</p> : design === "association" || design === "services" ? <p className="text-[13px] text-ink-subtle">Drawn as the site is built. Document files and the hosted forms are added at build time, so downloads and sending are not shown here.</p> : null}
          <PreviewFrame html={rendered.html} title={`Preview of ${rendered.model.page.title.text || "the page"}`} viewport={viewport} height="75vh" />
          {specDesign === "services" && design === "services" && parsed.ok ? <StyleComparison record={record} spec={parsed.spec} imageFiles={imageFiles} pageId={rendered.model.page.id} onSaved={onSaved} /> : null}
        </>
      )}
    </div>
  );
}
