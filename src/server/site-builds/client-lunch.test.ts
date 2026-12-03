/**
 * The lunch menu a client keeps in the client app, drawn by both designs: on
 * the menu page when the site has one, otherwise on the home page. Each day
 * is gone after its day (a fixed clock), and a build without a lunch is
 * exactly the build it always was.
 */
import { describe, expect, it } from "vitest";
import type { ClientLunch } from "@/lib/client-app/lunch";
import type { SiteSpec } from "@/lib/site-spec/schema";
import { briefClient, companySpecInTwoLanguages, completeSpec } from "@/lib/site-spec/test-helpers";
import { buildSite, type BuildDeps } from "./build";

const studioId = "11111111-1111-4111-8111-111111111111";
const production = { formAction: "https://studio.example/api/site-forms/key", approvedBy: "Erik Testlund (TEST)", approvedOn: "2026-11-20" };
const deps = (now: string): BuildDeps => ({
  images: async () => [],
  download: async () => new Uint8Array([1, 2, 3]),
  now: () => new Date(now),
  font: (name: string) => new TextEncoder().encode(name),
});
type Site = { files: { path: string; body: Uint8Array }[] };
const text = (site: Site, path: string) => new TextDecoder().decode(site.files.find((file) => file.path === path)!.body);
const everything = (site: Site) => site.files.filter((file) => /\.(html|css)$/.test(file.path)).map((file) => new TextDecoder().decode(file.body)).join("\n");
const files = (site: Site) => site.files.map((file) => ({ path: file.path, text: new TextDecoder().decode(file.body) }));

/** Kahvila Rantala (TEST), written in Swedish: Monday 7.12 and Tuesday 8.12. One dish has no safe Finnish name. */
const lunch: ClientLunch = {
  language: "sv",
  days: [
    { date: "2026-12-07", dishes: [{ words: { sv: "Laxsoppa", fi: "Lohikeitto" }, diets: ["L", "G"], price: 1290 }, { words: { sv: "Rotfruktsgratäng" }, diets: ["VEG"] }] },
    { date: "2026-12-08", dishes: [{ words: { sv: "Köttbullar och potatismos", fi: "Lihapullat ja perunamuusi" }, price: 1190 }] },
  ],
};

function company(): SiteSpec {
  const spec = companySpecInTwoLanguages();
  spec.assets = [];
  for (const section of spec.pages.flatMap((page) => page.sections)) if ("mediaAssetId" in section) delete section.mediaAssetId;
  return spec;
}

/** The same site with a menu page ("meny" / "ruokalista"). */
function restaurant(): SiteSpec {
  const spec = company();
  spec.pages.push({
    id: "menu",
    slug: { sv: "meny", fi: "ruokalista" },
    title: { sv: "Meny", fi: "Ruokalista" },
    nav: "main",
    seo: { title: {}, description: {}, noindex: false },
    sections: [{ id: "drinks", kind: "services", variant: "list", heading: { sv: "Drycker", fi: "Juomat" }, items: [{ id: "kaffe", title: { sv: "Kaffe", fi: "Kahvi" }, body: {}, price: { sv: "3 €", fi: "3 €" } }] }],
  } as never);
  return spec;
}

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
  return toSv(value) as SiteSpec;
}

describe("a company site with the client's lunch menu", () => {
  it("shows it on the home page when the site has no menu page, in each language", async () => {
    const site = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { lunch } }, deps("2026-12-07T08:00:00Z"));
    const sv = text(site, "index.html");
    const fi = text(site, "fi/index.html");
    expect(sv).toContain("Lunchmeny");
    expect(sv).toContain("Måndag 7.12");
    expect(sv).toContain("Laxsoppa");
    expect(sv).toContain('<span class="menu-diets">L, G</span>');
    // The site's typesetting keeps a price and its euro sign on one line (a no-break space).
    expect(sv).toMatch(/<span class="menu-price">12,90\s€<\/span>/);
    expect(sv).toContain("L = laktosfri, G = glutenfri, VEG = vegetarisk");
    expect(fi).toContain("Lounaslista");
    expect(fi).toContain("Maanantai 7.12.");
    expect(fi).toContain("Lohikeitto");
    expect(fi).toContain("Lihapullat ja perunamuusi");
    // No safe Finnish name: the dish is still on the Finnish list, in the client's own words.
    expect(fi).toContain("Rotfruktsgratäng");
    expect(fi).toContain("L = laktoositon, G = gluteeniton, VEG = kasvisruoka");
    // Only on the home page, and the stylesheet has the lunch's rules.
    expect(text(site, "kontakt/index.html")).not.toContain("Laxsoppa");
    expect(text(site, "site.css")).toContain(".lunch-day");
    expect(site.checks.filter((check) => check.level === "error")).toEqual([]);
  });

  it("shows it on the menu page when the site has one, and then not on the home page", async () => {
    const site = await buildSite({ studioId, specVersion: 2, spec: restaurant(), production, clientContent: { lunch } }, deps("2026-12-07T08:00:00Z"));
    const menu = text(site, "meny/index.html");
    expect(menu).toContain("Lunchmeny");
    expect(menu).toContain("Laxsoppa");
    // Before the menu's own groups.
    expect(menu.indexOf("Laxsoppa")).toBeLessThan(menu.indexOf("Drycker</h2>"));
    expect(text(site, "fi/ruokalista/index.html")).toContain("Lohikeitto");
    expect(text(site, "index.html")).not.toContain("Laxsoppa");
    expect(text(site, "index.html")).not.toContain("Lunchmeny");
    expect(site.checks.filter((check) => check.level === "error")).toEqual([]);
  });

  it("drops each day after its day, and everything about lunch after the last one", async () => {
    // 21:30 UTC on Monday the 7th is still Monday in Finland.
    const monday = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { lunch } }, deps("2026-12-07T21:30:00Z"));
    expect(text(monday, "index.html")).toContain("Laxsoppa");
    // 22:30 UTC is Tuesday the 8th in Finland: Monday's lunch is gone, and with it the marks only Monday had.
    const tuesday = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { lunch } }, deps("2026-12-07T22:30:00Z"));
    expect(everything(tuesday)).not.toContain("Laxsoppa");
    expect(text(tuesday, "index.html")).not.toContain("Måndag 7.12");
    expect(text(tuesday, "index.html")).toContain("Köttbullar och potatismos");
    expect(text(tuesday, "index.html")).not.toContain("laktosfri");
    const plain = await buildSite({ studioId, specVersion: 2, spec: company(), production }, deps("2026-12-09T08:00:00Z"));
    const over = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { lunch } }, deps("2026-12-09T08:00:00Z"));
    expect(files(over)).toEqual(files(plain));
  });

  it("is built exactly as before without a lunch", async () => {
    for (const spec of [company, restaurant]) {
      const plain = await buildSite({ studioId, specVersion: 2, spec: spec(), production }, deps("2026-12-07T08:00:00Z"));
      for (const clientContent of [null, {}, { lunch: { language: "sv" as const, days: [] } }]) {
        const built = await buildSite({ studioId, specVersion: 2, spec: spec(), production, clientContent }, deps("2026-12-07T08:00:00Z"));
        expect(files(built), JSON.stringify(clientContent)).toEqual(files(plain));
      }
      expect(everything(plain)).not.toContain("lunch-day");
    }
  });

  it("writes a dish with markup as text, never as markup", async () => {
    const rude: ClientLunch = { language: "sv", days: [{ date: "2026-12-07", dishes: [{ words: { sv: '<script>alert(1)</script> & "soppa"' } }] }] };
    const site = await buildSite({ studioId, specVersion: 2, spec: company(), production, clientContent: { lunch: rude } }, deps("2026-12-07T08:00:00Z"));
    expect(text(site, "index.html")).not.toContain("<script>alert");
    expect(text(site, "index.html")).toContain("&lt;script&gt;");
  });
});

describe("an association site with the client's lunch menu", () => {
  it("shows it on the home page, and is built exactly as before without it", async () => {
    const site = await buildSite({ studioId, specVersion: 1, spec: association(), production, clientContent: { lunch } }, deps("2026-12-07T08:00:00Z"));
    const home = text(site, "index.html");
    expect(home).toContain("<h2>Lunchmeny</h2>");
    expect(home).toContain('<h3>Måndag 7.12</h3><ul><li><span>Laxsoppa</span><span class="lunch-diets">L, G</span><span class="lunch-price">12,90 €</span></li>');
    expect(home).toContain("L = laktosfri, G = glutenfri, VEG = vegetarisk");
    expect(text(site, "site.css")).toContain(".lunch-day");
    expect(site.checks.filter((check) => check.level === "error")).toEqual([]);
    const plain = await buildSite({ studioId, specVersion: 1, spec: association(), production }, deps("2026-12-09T08:00:00Z"));
    const over = await buildSite({ studioId, specVersion: 1, spec: association(), production, clientContent: { lunch } }, deps("2026-12-09T08:00:00Z"));
    expect(files(over)).toEqual(files(plain));
  });
});
