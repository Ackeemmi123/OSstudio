import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import sharp from "sharp";
import type { ProofRun, PublishedSite } from "@/lib/upkeep/types";
import { sha256 } from "./daily";

/**
 * The proof behind a site's card, measured in a real browser: axe on every
 * page at a phone's and a laptop's width (the same rules as proof/qa), and
 * speed on the home page with a phone profile like Lighthouse's (412 px wide,
 * 4× slower CPU, 150 ms round trips, 1.6 Mbit/s). It needs Chrome, so it runs
 * where Chrome is (the studio's Mac or a CI runner), when a version is
 * published and once a month; never in a Vercel function.
 */

export const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
export const PROOF_WIDTHS = [390, 1280];
export const PHONE = { width: 412, height: 823, deviceScaleFactor: 1.75, latencyMs: 150, downBps: 1_600_000, upBps: 750_000, cpu: 4 };
const PROFILE = "lab: 412×823 phone, 4× CPU, 150 ms RTT, 1.6 Mbit/s (Lighthouse's mobile figures, emulated in Chrome; not a Lighthouse run)";

/** The proof sites load stock photos by address; the proof answers with a photo-sized stand-in, so nothing leaves the machine. */
const STAND_IN_HOSTS = new Set(["images.unsplash.com"]);
const standIns = new Map<string, Promise<Buffer>>();
function standIn(url: URL): Promise<Buffer> {
  const width = Math.min(2400, Number(url.searchParams.get("w")) || 1200);
  const height = Math.min(2400, Number(url.searchParams.get("h")) || Math.round(width * 0.75));
  const key = `${width}x${height}`;
  if (!standIns.has(key)) standIns.set(key, sharp({ create: { width, height, channels: 3, background: { r: 120, g: 110, b: 90 }, noise: { type: "gaussian", mean: 120, sigma: 40 } } }).blur(1.6).jpeg({ quality: 72 }).toBuffer());
  return standIns.get(key)!;
}

async function keepLocal(page: Page, origin: string) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin || url.protocol === "data:") return route.continue();
    if (STAND_IN_HOSTS.has(url.hostname)) return route.fulfill({ status: 200, contentType: "image/jpeg", body: await standIn(url) });
    return route.abort();
  });
}

/** Records the largest paint and the layout shifts, as Chrome reports them to the page. */
function observeVitals() {
  const w = window as unknown as { __lcp: number; __cls: number };
  w.__lcp = 0;
  w.__cls = 0;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) w.__lcp = entry.startTime;
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!entry.hadRecentInput) w.__cls += entry.value;
  }).observe({ type: "layout-shift", buffered: true });
}

async function labSpeed(browser: Browser, origin: string): Promise<{ lcpMs: number; cls: number; transferBytes: number }> {
  const context = await browser.newContext({ viewport: { width: PHONE.width, height: PHONE.height }, deviceScaleFactor: PHONE.deviceScaleFactor, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await keepLocal(page, origin);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: PHONE.latencyMs, downloadThroughput: PHONE.downBps / 8, uploadThroughput: PHONE.upBps / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: PHONE.cpu });
  let transferBytes = 0;
  page.on("response", async (response) => {
    transferBytes += (await response.body().catch(() => Buffer.alloc(0))).length;
  });
  await page.addInitScript(observeVitals);
  await page.goto(`${origin}/`, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const { lcp, cls } = await page.evaluate(() => {
    const w = window as unknown as { __lcp: number; __cls: number };
    return { lcp: w.__lcp, cls: w.__cls };
  });
  await context.close();
  return { lcpMs: Math.round(lcp), cls: Math.round(cls * 1000) / 1000, transferBytes };
}

/** Measures one published version. `origin` serves the site as published (a local copy in the proof). */
export async function proveSite(site: PublishedSite, origin: string, browser: Browser, opts: { links?: { checked: number; broken: number }; heaviestPageBytes?: number; now?: Date } = {}): Promise<ProofRun> {
  const started = performance.now();
  const rules: Record<string, number> = {};
  let violations = 0;
  let version = "unknown";
  const pages = Object.keys(site.manifest);
  for (const width of PROOF_WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    await keepLocal(page, origin);
    for (const path of pages) {
      await page.goto(origin + path, { waitUntil: "load" });
      const result = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      version = result.testEngine.version;
      for (const v of result.violations) {
        // One rule broken on one page counts once, however many widths show it.
        const key = `${v.id}@${path}`;
        if (rules[key] === undefined) {
          rules[key] = v.nodes.length;
          violations += 1;
        }
      }
    }
    await context.close();
  }
  const lab = await labSpeed(browser, origin);
  const byRule: Record<string, number> = {};
  for (const key of Object.keys(rules)) byRule[key.split("@")[0]] = (byRule[key.split("@")[0]] ?? 0) + 1;
  return {
    siteId: site.id,
    version: sha256(JSON.stringify(Object.entries(site.manifest).sort())),
    measuredAt: (opts.now ?? new Date()).toISOString(),
    pages: pages.length,
    widths: PROOF_WIDTHS,
    axe: { version, violations, rules: byRule },
    lab: { source: "lab", lcpMs: lab.lcpMs, inpMs: null, cls: lab.cls, performance: null, transferBytes: lab.transferBytes, profile: PROFILE },
    linksChecked: opts.links?.checked ?? 0,
    brokenLinks: opts.links?.broken ?? 0,
    heaviestPageBytes: opts.heaviestPageBytes ?? 0,
    tookMs: Math.round(performance.now() - started),
  };
}
