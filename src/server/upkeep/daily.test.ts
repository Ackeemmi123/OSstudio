import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PublishedSite } from "@/lib/upkeep/types";
import { dailyCheck, references, type Probe } from "./daily";
import { manifestOf, serveSite } from "./fixture-host";
import { rdapDomainDaysLeft, rdapServer } from "./rdap";

/** A three-page site, like a design system writes one, served on 127.0.0.1. */
let root: string;
let host: Awaited<ReturnType<typeof serveSite>>;
let site: PublishedSite;
const probe = (over: Partial<Probe> = {}): Probe => ({ fetch, certDays: async () => 60, domainDays: async () => 200, day: () => "2026-11-12", ...over });

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), "upkeep-"));
  const page = (body: string) => `<!doctype html><html lang="fi"><head><link rel="stylesheet" href="/site.css"></head><body>${body}</body></html>`;
  writeFileSync(path.join(root, "index.html"), page('<a href="./palvelut/">Palvelut</a> <a href="./yhteys/#lomake">Yhteys</a> <a href="#alku" id="alku">Alku</a> <img src="/kuva.jpg" alt="Kuva">'));
  mkdirSync(path.join(root, "palvelut"));
  writeFileSync(path.join(root, "palvelut/index.html"), page('<a href="../">Etusivu</a>'));
  mkdirSync(path.join(root, "yhteys"));
  writeFileSync(path.join(root, "yhteys/index.html"), page('<form class="form" method="post" action="/api/contact" id="lomake"></form>'));
  writeFileSync(path.join(root, "site.css"), "@font-face{src:url(/fonts/a.woff2)}body{color:#000}");
  mkdirSync(path.join(root, "fonts"));
  writeFileSync(path.join(root, "fonts/a.woff2"), Buffer.alloc(20_000));
  writeFileSync(path.join(root, "kuva.jpg"), Buffer.alloc(50_000));
  host = await serveSite(root);
  site = { id: "p1", client: "Testi Oy (TEST)", locale: "fi", url: host.origin, domain: "testi.example", manifest: manifestOf(root), formAction: "/api/contact" };
});

afterAll(async () => {
  await host.close();
  rmSync(root, { recursive: true, force: true });
});

describe("references in a page", () => {
  it("finds links, files (with a srcset's) and the form's action", () => {
    const found = references('<a href="/a/?x=1&amp;y=2">a</a><link rel="alternate" hreflang="sv" href="/sv/"><link rel="preload" as="font" href="/f.woff2"><img src="/i.jpg" srcset="/i-400.jpg 400w, /i-800.jpg 800w"><form method="post" action="/api/contact"><svg><path style="filter:url(#n)"/></svg><style>b{background:url(&quot;data:image/svg+xml,%3Crect filter=\'url(%23n)\'/%3E&quot;)}</style>');
    expect(found).toEqual({ links: ["/a/?x=1&y=2", "/sv/"], files: ["/f.woff2", "/i.jpg", "/i-400.jpg", "/i-800.jpg"], form: "/api/contact" });
  });
});

describe("the daily check", () => {
  it("passes a published site as it was published", async () => {
    for (const key of Object.keys(host.faults)) delete host.faults[key as keyof typeof host.faults];
    const check = await dailyCheck(site, probe());
    expect(check.home.status).toBe(200);
    expect(check.pages.map((p) => [p.path, p.status]).sort()).toEqual([["/", 200], ["/palvelut/", 200], ["/yhteys/", 200]]);
    expect(check.brokenLinks).toEqual([]);
    expect(check.changedPages).toEqual([]);
    // Three pages linked to (home, services, contact), three files (CSS, its font, the photo), two places on pages.
    expect(check.linksChecked).toBe(8);
    // The home page: its HTML, the CSS, the font and the photo.
    expect(check.heaviestPageBytes).toBeGreaterThan(70_000);
    expect(check.form).toEqual({ action: "/api/contact", status: 405, ok: true, moved: false });
    expect([check.certDaysLeft, check.domainDaysLeft, check.day]).toEqual([60, 200, "2026-11-12"]);
  });

  it("finds a missing page, a missing font, a lost anchor, a changed page and a failing form", async () => {
    Object.assign(host.faults, { missing: ["/palvelut/", "/fonts/a.woff2"], replace: { "/yhteys/": (html: string) => html.replace(' id="lomake"', "") }, form: 500 });
    const check = await dailyCheck(site, probe());
    // The font every page loads through the CSS is told once.
    expect(check.brokenLinks.map((b) => b.href).sort()).toEqual(["./yhteys/#lomake", "/fonts/a.woff2", "/palvelut/"]);
    expect(check.changedPages).toEqual(["/yhteys/"]);
    expect(check.form).toMatchObject({ status: 500, ok: false });
  });

  it("says a site that does not answer is down", async () => {
    host.faults.down = true;
    const check = await dailyCheck(site, probe());
    host.faults.down = false;
    expect(check.home.status).toBeNull();
  });
});

describe("domain expiry from RDAP", () => {
  const bootstrap = { services: [[["fi"], ["https://rdap.registry.test/"]], [["co.uk"], ["https://rdap.uk.test/"]]] as [string[], string[]][] };
  it("finds the registry's service for the domain's ending, the longest first", () => {
    expect(rdapServer(bootstrap, "Testi.FI")).toBe("https://rdap.registry.test/");
    expect(rdapServer(bootstrap, "shop.co.uk")).toBe("https://rdap.uk.test/");
    expect(rdapServer(bootstrap, "testi.se")).toBeNull();
  });
  it("reads the expiration event, and gives null when the registry does not say", async () => {
    const asked: string[] = [];
    const fakeFetch = (async (url: string) => {
      asked.push(url);
      return Response.json({ events: [{ eventAction: "registration", eventDate: "2020-01-01T00:00:00Z" }, { eventAction: "expiration", eventDate: "2027-01-11T00:00:00Z" }] });
    }) as unknown as typeof fetch;
    const deps = { fetch: fakeFetch, bootstrap: async () => bootstrap, now: new Date("2026-12-01T00:00:00Z") };
    expect(await rdapDomainDaysLeft("testi.fi", deps)).toBe(41);
    expect(asked).toEqual(["https://rdap.registry.test/domain/testi.fi"]);
    expect(await rdapDomainDaysLeft("testi.se", deps)).toBeNull();
    expect(await rdapDomainDaysLeft("testi.fi", { ...deps, fetch: (async () => Response.json({ events: [] })) as unknown as typeof fetch })).toBeNull();
  });
});
