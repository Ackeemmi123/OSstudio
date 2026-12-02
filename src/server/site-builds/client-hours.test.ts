/**
 * The opening hours a client keeps in the client app, drawn by both designs:
 * they win over the spec's own text, are written in each language of the
 * site, and show exceptions now or coming as a short line near the hours.
 * A build without them is exactly the build it always was.
 */
import { describe, expect, it } from "vitest";
import type { ClientHours } from "@/lib/client-app/hours";
import { SERVICES_DIRECTIONS } from "@/lib/site-spec/catalog";
import type { SiteSpec } from "@/lib/site-spec/schema";
import { briefClient, companySpecInTwoLanguages, completeSpec } from "@/lib/site-spec/test-helpers";
import { buildSite } from "./build";

const studioId = "11111111-1111-4111-8111-111111111111";
const production = { formAction: "https://studio.example/api/site-forms/key", approvedBy: "Erik Testlund (TEST)", approvedOn: "2026-11-20" };
const deps = (now: string) => ({ images: async () => [], download: async () => new Uint8Array([1, 2, 3]), now: () => new Date(now), font: (name: string) => new TextEncoder().encode(name) });
const text = (site: { files: { path: string; body: Uint8Array }[] }, path: string) => new TextDecoder().decode(site.files.find((file) => file.path === path)!.body);
const everything = (site: { files: { path: string; body: Uint8Array }[] }) => site.files.filter((file) => /\.(html|css)$/.test(file.path)).map((file) => new TextDecoder().decode(file.body)).join("\n");

const day = { open: "07:00", close: "15:00" };
/** Leipomo Rantala (TEST): Tuesday to Saturday 7–15, closed over Christmas, a short day on New Year's Eve. */
const hours: ClientHours = {
  week: { mon: null, tue: day, wed: day, thu: day, fri: day, sat: day, sun: null },
  exceptions: [
    { from: "2026-12-24", to: "2026-12-26", hours: null, note: "Joulu, vain omaan käyttöön" },
    { from: "2026-12-31", to: "2026-12-31", hours: { open: "08:00", close: "12:00" } },
  ],
};

/** A company site in Swedish and Finnish whose spec gives its hours as text. */
function company(direction: (typeof SERVICES_DIRECTIONS)[number] = "editorial"): SiteSpec {
  const spec = companySpecInTwoLanguages();
  spec.brand.servicesStyle = { direction, palette: "pine" };
  spec.assets = [];
  for (const section of spec.pages.flatMap((page) => page.sections)) {
    if ("mediaAssetId" in section) delete section.mediaAssetId;
    if (section.kind === "contact") section.hours = { sv: "Mån–fre 8–16\nLör–Sön stängt", fi: "Ma–Pe 8–16\nLa–Su suljettu" };
  }
  return spec;
}

/** An association site in Swedish whose contact text has an "Öppettider" line of its own. */
function association(): SiteSpec {
  const value = structuredClone(completeSpec(briefClient()));
  value.brand.designSystem = "association@0.1";
  value.locales = { available: ["sv"], default: "sv" };
  const toSv = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(toSv);
    if (node && typeof node === "object") {
      const entries = Object.entries(node as Record<string, unknown>);
      if (entries.length && entries.every(([key]) => key === "en" || key === "sv" || key === "fi")) return { sv: (node as Record<string, string>).sv ?? (node as Record<string, string>).en };
      return Object.fromEntries(entries.map(([key, child]) => [key, toSv(child)]));
    }
    return node;
  };
  const spec = toSv(value) as SiteSpec;
  for (const section of spec.pages.flatMap((page) => page.sections)) {
    if (section.kind === "contact") section.body = { sv: "Välkommen in.\n\nE-post: info@example.fi\nÖppettider: Mån–fre 8–16" };
  }
  // Without a main button to the contact page, the design repeats the contact details in every page's footer.
  delete spec.strategy.primaryCta;
  return spec;
}

describe("a company site with the client's own hours", () => {
  it("writes the week in each language of the site, in place of the spec's text", async () => {
    const site = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { hours } }, deps("2026-12-02T10:00:00Z"));
    for (const path of ["index.html", "kontakt/index.html", "om-oss/index.html"]) {
      expect(text(site, path), path).toContain("Tis–Lör 7–15 · Sön–Mån stängt");
      expect(text(site, path), path).not.toContain("Mån–fre 8–16");
    }
    for (const path of ["fi/index.html", "fi/yhteystiedot/index.html", "fi/meista/index.html"]) {
      expect(text(site, path), path).toContain("Ti–La 7–15 · Su–Ma suljettu");
      expect(text(site, path), path).not.toContain("Ma–Pe 8–16");
    }
    // The contact page has the week as a timetable.
    expect(text(site, "kontakt/index.html")).toContain("<dt>Tis–Lör</dt><dd>7–15</dd>");
    expect(text(site, "fi/yhteystiedot/index.html")).toContain("<dt>Su–Ma</dt><dd>suljettu</dd>");
    expect(site.checks.filter((check) => check.level === "error")).toEqual([]);
  });

  it("shows exceptions now or coming as short lines near the hours, and never the client's note", async () => {
    const site = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { hours } }, deps("2026-12-02T10:00:00Z"));
    expect(text(site, "kontakt/index.html")).toContain('<p class="hours-notice">Stängt 24–26.12</p><p class="hours-notice">31.12 öppet 8–12</p>');
    expect(text(site, "fi/yhteystiedot/index.html")).toContain('<p class="hours-notice">Suljettu 24.–26.12.</p><p class="hours-notice">31.12. avoinna 8–12</p>');
    // In the footer of every page too.
    expect(text(site, "om-oss/index.html")).toContain("Stängt 24–26.12");
    expect(everything(site)).not.toContain("Joulu");
  });

  it("leaves out an exception once its last day has passed", async () => {
    const site = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { hours } }, deps("2026-12-27T10:00:00Z"));
    expect(everything(site)).not.toContain("24–26.12");
    expect(text(site, "kontakt/index.html")).toContain('<p class="hours-notice">31.12 öppet 8–12</p>');
    const later = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { hours } }, deps("2027-01-01T10:00:00Z"));
    expect(everything(later)).not.toContain("hours-notice");
  });

  it("draws them in every direction of the design", async () => {
    for (const direction of SERVICES_DIRECTIONS) {
      const site = await buildSite({ studioId, specVersion: 2, spec: company(direction), production, clientContent: { hours } }, deps("2026-12-02T10:00:00Z"));
      expect(text(site, "index.html"), direction).toContain("Tis–Lör 7–15");
      expect(text(site, "index.html"), direction).toContain("Stängt 24–26.12");
      expect(text(site, "fi/index.html"), direction).toContain("Suljettu 24.–26.12.");
      expect(site.checks.filter((check) => check.level === "error"), direction).toEqual([]);
    }
  });

  it("is built exactly as before when the client keeps no hours", async () => {
    const plain = await buildSite({ studioId, specVersion: 2, spec: company(), production }, deps("2026-12-02T10:00:00Z"));
    const empty = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: {} }, deps("2026-12-02T10:00:00Z"));
    const none = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: null }, deps("2026-12-02T10:00:00Z"));
    const files = (site: typeof plain) => site.files.map((file) => ({ path: file.path, text: new TextDecoder().decode(file.body) }));
    expect(files(empty)).toEqual(files(plain));
    expect(files(none)).toEqual(files(plain));
    expect(text(plain, "kontakt/index.html")).toContain("<dt>Mån–fre</dt><dd>8–16</dd>");
    expect(everything(plain)).not.toContain("hours-notice");
  });
});

describe("an association site with the client's own hours", () => {
  it("shows them on the contact page and in the footer, in place of the spec's own hours line", async () => {
    const site = await buildSite({ studioId, specVersion: 1, spec: association(), production, clientContent: { hours } }, deps("2026-12-02T10:00:00Z"));
    const wanted = '<dl class="details hours"><div><dt>Öppettider</dt><dd>Tis–Lör 7–15<br>Sön–Mån stängt<br>Stängt 24–26.12<br>31.12 öppet 8–12</dd></div></dl>';
    const contact = site.files.find((file) => file.path.endsWith("index.html") && new TextDecoder().decode(file.body).includes("Välkommen in."))!;
    const page = new TextDecoder().decode(contact.body);
    // Once in the contact section and once in the footer.
    expect(page.split(wanted)).toHaveLength(3);
    expect(page).toContain("info@example.fi");
    expect(text(site, "index.html")).toContain(wanted);
    expect(everything(site)).not.toContain("Mån–fre 8–16");
    expect(everything(site)).not.toContain("Joulu");
    expect(site.checks.filter((check) => check.level === "error")).toEqual([]);
  });

  it("is built exactly as before when the client keeps no hours", async () => {
    const plain = await buildSite({ studioId, specVersion: 1, spec: association(), production }, deps("2026-12-02T10:00:00Z"));
    const empty = await buildSite({ studioId, specVersion: 1, spec: association(), production, clientContent: {} }, deps("2026-12-02T10:00:00Z"));
    const files = (site: typeof plain) => site.files.map((file) => ({ path: file.path, text: new TextDecoder().decode(file.body) }));
    expect(files(empty)).toEqual(files(plain));
    expect(everything(plain)).toContain("<dt>Öppettider</dt><dd>Mån–fre 8–16</dd>");
  });
});
