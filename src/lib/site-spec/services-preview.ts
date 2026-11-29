/**
 * One page of a spec drawn with the company design, for Studio OS's
 * sandboxed preview frame: stylesheet inline, images through the given links.
 * Fonts fall back to the system's, as in every preview.
 */
import { withoutSpeculationRules } from "../../../design-systems/navigation";
import { build, stylesheet } from "../../../design-systems/services";
import type { RenderImageFile } from "@/lib/site-render/model";
import type { SiteSpec } from "./schema";
import { servicesSites } from "./to-services";

/** `locale`: the language chosen in the preview, if the site has it; otherwise its main one. Only that language is drawn, so the main one previews before a translation is finished. */
export function servicesPreview(spec: SiteSpec, imageFiles: Record<string, RenderImageFile>, pageId: string, madeBy = "Axivo", locale?: string): { html: string } | { missing: string[] } {
  const images = Object.fromEntries(
    Object.entries(imageFiles).map(([fileId, file]) => [fileId, { src: file.url, width: file.width, height: file.height, source: "Preview", licence: "Preview", showsPerson: false }]),
  );
  const language = spec.locales.available.find((entry) => entry === locale) ?? spec.locales.default;
  const result = servicesSites(spec, images, { prototype: { madeBy } }, language);
  if (!result.ok) return { missing: result.missing };
  const [site] = result.sites;
  const files = build({ content: site.content, design: site.design, ...(site.languages ? { languages: site.languages } : {}) });
  const path = `${site.folder}${site.pages[pageId] ?? "index.html"}`;
  const html = files.find((file) => file.path === path)?.text ?? files.find((file) => file.path === `${site.folder}index.html`)!.text;
  const css = stylesheet(site).replace(/@font-face\{[^}]*\}/g, "");
  return { html: withoutSpeculationRules(html).replace(/<link rel="stylesheet" href="[^"]*site\.css">/, `<style>${css}</style>`) };
}
