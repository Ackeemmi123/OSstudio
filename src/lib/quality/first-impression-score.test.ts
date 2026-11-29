import { describe, expect, it } from "vitest";
import type { FirstImpression } from "@/lib/site-spec/first-impression";
import { siteQuality } from "./site-quality";

const home = `<!doctype html><html lang="sv"><head><title>Mätbageriet i Åbo</title><meta name="description" content="Surdegsbröd och tårtor på beställning, bakade varje morgon vid torget i Åbo."><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><h1>Surdegsbröd från vedugnen vid torget</h1><p>Vi bakar varje morgon från klockan fem. Ring 040 123 4567 eller skriv till hej@matbageriet.fi.</p><p>Torggatan 3, 20100 Åbo. Mån–fre 7–17, lör 8–14.</p><form action="/send"><input name="namn"></form></body></html>`;

const short = { locale: "sv" as const, path: "pages.0.sections.0.heading.sv", words: 5, characters: 35, long: false };
const long = { locale: "fi" as const, path: "pages.0.sections.0.heading.fi", words: 11, characters: 70, long: true };
const score = (firstImpression?: FirstImpression) => siteQuality({ pages: [{ path: "index.html", html: home }], industry: "cafe_restaurant", firstImpression });
const items = (report: ReturnType<typeof score>, key: string) => report.groups.find((group) => group.key === key)?.items ?? [];

describe("the first impression in the quality score", () => {
  it("scores neither when the spec's facts are not given, as for a site read from the web", () => {
    const report = score();
    expect(report.score).toBe(100);
    expect(report.groups.map((group) => group.key)).toEqual(["visitor", "words", "access", "search", "weight"]);
    expect(items(report, "visitor").some((item) => /headline/.test(item.text))).toBe(false);
  });

  it("counts a short headline and enough own photos as passed, each with weight 2", () => {
    const report = score({ headlines: [short], photos: { design: "cafe", used: 5, needed: 5 } });
    expect(report.score).toBe(100);
    expect(items(report, "visitor").at(-1)).toEqual({ ok: true, text: "A home headline that reads at a glance (at most 8 words)", weight: 2 });
    expect(items(report, "photos")).toEqual([{ ok: true, text: "The site uses 5 of the client's own photos; a café site needs at least 5.", weight: 2 }]);
  });

  it("takes points for a long headline, once however many languages are long, and stays ready", () => {
    const one = score({ headlines: [short, long], photos: null });
    const two = score({ headlines: [{ ...long, locale: "sv" }, long], photos: null });
    expect(items(one, "visitor").at(-1)).toEqual({ ok: false, text: "The home headline has 11 words and 70 characters in Finnish; the best sites use at most 8 words and 45 characters.", weight: 2 });
    expect(items(two, "visitor").at(-1)?.text).toMatch(/in Swedish;.* in Finnish;/);
    expect(one.score).toBe(two.score);
    expect(one.score).toBeLessThan(100);
    expect(one.verdict).toBe("ready");
  });

  it("takes points for too few own photos, and stays ready", () => {
    const report = score({ headlines: [short], photos: { design: "atelier", used: 2, needed: 8 } });
    expect(items(report, "photos")).toEqual([{ ok: false, text: "The site uses 2 of the client's own photos; an atelier site needs at least 8.", weight: 2 }]);
    expect(report.score).toBeLessThan(100);
    expect(report.verdict).toBe("ready");
  });

  it("leaves an otherwise clean site ready with both, and not with one more thing to fix", () => {
    const both = { headlines: [long], photos: { design: "formal" as const, used: 0, needed: 3 } };
    const report = score(both);
    expect(report.score).toBeGreaterThanOrEqual(85);
    expect(report.verdict).toBe("ready");
    const worse = siteQuality({ pages: [{ path: "index.html", html: home.replace("Vi bakar", "Vi brinner för bröd och bakar") }], industry: "cafe_restaurant", firstImpression: both });
    expect(worse.verdict).toBe("fix_first");
  });

  it("has no photo item for a design without a minimum", () => {
    expect(items(score({ headlines: [short], photos: null }), "photos")).toEqual([]);
  });
});
