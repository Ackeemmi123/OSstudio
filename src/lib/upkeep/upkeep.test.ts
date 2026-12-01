import { describe, expect, it } from "vitest";
import { attentionText, attentionToday } from "./attention";
import { findings, judge } from "./evaluate";
import field from "./fixtures/pagespeed-field.json";
import labOnly from "./fixtures/pagespeed-lab-only.json";
import originFallback from "./fixtures/pagespeed-origin-fallback.json";
import { monthUpkeep } from "./month";
import { proofCard, proofLines } from "./proof-card";
import type { DailyCheck, ProofRun, PublishedSite } from "./types";
import { allGood, rate, vitalsFromPageSpeed } from "./vitals";

const site: PublishedSite = { id: "p1", client: "Leipomo Testi (TEST)", locale: "fi", url: "https://leipomo-testi.example", domain: "leipomo-testi.example", manifest: { "/": "a" }, formAction: "/api/contact" };

const check = (day: string, over: Partial<DailyCheck> = {}): DailyCheck => ({
  siteId: "p1",
  day,
  home: { status: 200, ms: 120 },
  pages: [{ path: "/", status: 200, ms: 120, bytes: 30_000 }],
  brokenLinks: [],
  linksChecked: 40,
  changedPages: [],
  heaviestPageBytes: 200_000,
  certDaysLeft: 60,
  domainDaysLeft: 200,
  form: { action: "/api/contact", status: 405, ok: true, moved: false },
  tookMs: 300,
  ...over,
});

const proof: ProofRun = {
  siteId: "p1",
  version: "v1",
  measuredAt: "2026-11-01T05:00:00.000Z",
  pages: 8,
  widths: [390, 1280],
  axe: { version: "4.14.0", violations: 0, rules: {} },
  lab: { source: "lab", lcpMs: 1240, inpMs: null, cls: 0.002, performance: null, transferBytes: 410_000, profile: "lab" },
  linksChecked: 40,
  brokenLinks: 0,
  heaviestPageBytes: 200_000,
  tookMs: 15_000,
};

describe("speed from PageSpeed", () => {
  it("prefers real visitors of the page, and reads layout shift as CrUX gives it (times 100)", () => {
    expect(vitalsFromPageSpeed(field)).toEqual({ source: "field-url", lcpMs: 1900, inpMs: 120, cls: 0.02, performance: 98 });
  });
  it("falls back to the whole site's visitors, then to the lab", () => {
    expect(vitalsFromPageSpeed(originFallback)).toMatchObject({ source: "field-origin", lcpMs: 2300, cls: 0.12 });
    expect(vitalsFromPageSpeed(labOnly)).toEqual({ source: "lab", lcpMs: 2105, inpMs: null, cls: 0.012, performance: 96 });
  });
  it("rates on Google's scale", () => {
    expect([rate("lcpMs", 2500), rate("lcpMs", 2501), rate("lcpMs", 4001), rate("cls", null)]).toEqual(["good", "needs-improvement", "poor", null]);
    expect(allGood(vitalsFromPageSpeed(originFallback)!)).toBe(false);
  });
});

describe("the daily judgement", () => {
  it("finds nothing on a healthy day", () => {
    expect(judge(check("2026-11-01"), proof)).toEqual([]);
  });
  it("tells a site that is down as that alone", () => {
    const found = judge(check("2026-11-02", { home: { status: null, ms: null }, certDaysLeft: null, form: { action: "/api/contact", status: null, ok: false, moved: false } }), proof);
    expect(found.map((f) => f.code)).toEqual(["down"]);
  });
  it("asks a person to act on a failed certificate renewal, a dying domain, a failing form and a changed page", () => {
    const found = judge(check("2026-11-03", { certDaysLeft: 12, domainDaysLeft: 20, form: { action: "/api/contact", status: 500, ok: false, moved: false }, changedPages: ["/"] }), proof);
    expect(found.filter((f) => f.severity === "act").map((f) => f.code)).toEqual(["certificate", "domain", "form", "changed"]);
  });
  it("keeps what can wait for the month: a domain two months out, a heavier page", () => {
    const found = judge(check("2026-11-03", { domainDaysLeft: 45, heaviestPageBytes: 260_000 }), proof);
    expect(found.map((f) => [f.code, f.severity])).toEqual([["domain", "watch"], ["weight", "watch"]]);
  });
  it("counts an accessibility error from the proof as something to act on", () => {
    const found = judge(check("2026-11-03"), { ...proof, axe: { version: "4.14.0", violations: 1, rules: { "image-alt": 1 } } });
    expect(found).toEqual([{ code: "accessibility", severity: "act", message: "1 automated accessibility error (image-alt)." }]);
  });
  it("says since when a finding has lasted", () => {
    const history = ["2026-11-10", "2026-11-11", "2026-11-12"].map((day, i) => ({ check: check(day, i ? { form: { action: "/api/contact", status: 500, ok: false, moved: false } } : {}), proof }));
    expect(findings(site, history)).toMatchObject([{ code: "form", since: "2026-11-11", client: "Leipomo Testi (TEST)" }]);
  });
});

describe("the studio's morning list", () => {
  it("shows only what needs a person, most urgent first, and counts the rest as well", () => {
    const a = attentionToday("2026-11-12", [
      { siteId: "p1", findings: [{ siteId: "p1", client: "B (TEST)", code: "certificate", severity: "act", message: "Cert.", since: "2026-11-10" }] },
      { siteId: "p2", findings: [{ siteId: "p2", client: "A (TEST)", code: "form", severity: "act", message: "Form.", since: "2026-11-12" }] },
      { siteId: "p3", findings: [{ siteId: "p3", client: "C (TEST)", code: "domain", severity: "watch", message: "Domain.", since: "2026-11-01" }] },
      { siteId: "p4", findings: [] },
    ]);
    expect(a.act.map((f) => f.code)).toEqual(["form", "certificate"]);
    expect(a.allWell).toBe(2);
    expect(attentionText(a)).toBe("2 things to do today, 2026-11-12. 2 of 4 sites are all well.\n\n- A (TEST): Form. (new today)\n- B (TEST): Cert. (for 3 days)\n\nFor the month's summary:\n- C (TEST): Domain. (for 12 days)");
  });
});

describe("the proof card and the month", () => {
  it("writes the card in Finnish, Swedish and English, claiming only what was measured", () => {
    expect(proofLines(proofCard(proof, site.url, "fi"))).toEqual([
      "Saavutettavuus: 0 automaattisesti löydettyä virhettä 8 sivulla",
      "pääsisältö näkyy puhelimella 1,2 sekunnissa, sivu ei hypi latautuessaan (CLS 0,00) (mittaus puhelinprofiililla, hidas 4G)",
      "Kaikki Googlen hyvän rajoissa",
      "Etusivun koko 410 kt",
      "Mitattu 1.11.2026 (axe 4.14.0)",
    ]);
    expect(proofLines(proofCard(proof, site.url, "sv"))[0]).toBe("Tillgänglighet: 0 automatiskt upptäckta fel på 8 sidor");
    expect(proofLines(proofCard(proof, site.url, "en", { field: vitalsFromPageSpeed(field) }))[1]).toBe("main content visible on a phone in 1.9 seconds, the page does not jump while loading (CLS 0.02) (real visitors, Google's Chrome data, 28 days)");
  });

  it("sends a quiet month by itself, with the card in the report", () => {
    const days = Array.from({ length: 30 }, (_, i) => ({ check: check(`2026-11-${String(i + 1).padStart(2, "0")}`), proof }));
    const out = monthUpkeep({ site, studio: "Axivo (TEST)", month: "2026-11-01", days, field: null, forms: 2, formsBefore: 1, published: [], portalUrl: null });
    expect(out.hold).toEqual([]);
    expect(out.report.subject).toBe("Leipomo Testi (TEST): verkkosivuston kuukausiraportti, marraskuu 2026");
    expect(out.report.text).toContain("Sivusto: toiminnassa koko kuukauden (30 päivittäistä tarkistusta).");
    expect(out.report.text).toContain("Mitattu laatu:\n- Saavutettavuus: 0 automaattisesti löydettyä virhettä 8 sivulla");
    expect(out.report.text).toContain("- Toiminnassa 30/30 päivittäisessä tarkistuksessa");
  });

  it("holds the report for a person while something is still open on the last day", () => {
    const days = Array.from({ length: 30 }, (_, i) => ({ check: check(`2026-11-${String(i + 1).padStart(2, "0")}`, { certDaysLeft: 41 - (i + 1) }), proof }));
    const out = monthUpkeep({ site, studio: "Axivo (TEST)", month: "2026-11-01", days, field: null, forms: 0, formsBefore: 0, published: [], portalUrl: null });
    expect(out.hold).toEqual(["The certificate runs out in 11 days and has not renewed."]);
    expect(out.summary).toEqual([{ code: "certificate", days: 10, open: true }]);
  });
});
