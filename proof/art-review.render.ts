import { createServer, type Server } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import sharp from "sharp";
import { expect, it } from "vitest";
import { judge, sequenceSimilarity, type PageRead, type Review, type SiteMeasures } from "@/lib/design-review/judge";
import { buildVisionRequest, runVisionStep, stubVisionReviewer, visionFindings } from "@/lib/design-review/vision";
import type { PhotoDesign } from "@/lib/site-spec/first-impression";
import { reportPage, summaryTable } from "./art-review/report";

/**
 * The art director that never sleeps: scores every built proof site against the design
 * study's taste checklist (src/lib/design-review/checklist.ts) in a real Chrome, before a
 * draft link would be sent.
 *
 *   npm run proof:build && npm run proof:review          # every site
 *   ART_REVIEW_SITES=kuura,linden npm run proof:review   # some
 *
 * Writes proof/out/art-review: one JSON per site with every finding and its evidence, crops
 * of what failed, and index.html, the panel as Studio OS would show it before "Make a draft
 * link". It first reviews a page with planted defects and fails if any goes unnoticed.
 *
 * Nothing leaves the machine: each site is served from disk, stock photos (loaded by address
 * in the proof) are answered with local stand-ins of the same size, and anything else from
 * outside is refused. The vision step is a stub; no model is called.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "out");
const reviewDir = path.join(out, "art-review");
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const IN_PAGE = readFileSync(path.join(here, "art-review/in-page.js"), "utf8");
/** Bytes a stock photo would weigh, per drawn pixel: a q72 JPEG of a photo is ~1.2 bits a pixel. An assumption, labelled in the report. */
const PHOTO_BYTES_PER_PIXEL = 0.15;
/** Late fonts and photos, so a missing size shows as a layout shift. */
const LATE_MS = 250;
/** The hand-written firm of each direction: the "previous site" a new one must not resemble. */
const PREVIOUS: Partial<Record<PhotoDesign, string>> = { editorial: "lindqvist", formal: "kivela", statement: "norrsken", cafe: "kuura", atelier: "wikar-holm", clinic: "linden" };

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".woff2": "font/woff2", ".txt": "text/plain", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" };

function serve(root: string): Promise<{ server: Server; origin: string }> {
  const server = createServer((request, response) => {
    let file = path.join(root, decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname));
    if (!file.startsWith(root)) return void response.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!existsSync(file)) return void response.writeHead(404).end();
    const body = readFileSync(file);
    response.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "content-length": body.length });
    response.end(body);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, origin: `http://127.0.0.1:${(server.address() as { port: number }).port}` })));
}

/** A grey stand-in for a stock photo, at the size the page asked for, labelled so a screenshot says what it is. */
const standIns = new Map<string, Promise<Buffer>>();
function standIn(url: URL): Promise<Buffer> {
  const w = Math.min(2400, Number(url.searchParams.get("w")) || 800);
  const h = Math.min(2400, Number(url.searchParams.get("h")) || Math.round(w * 0.75));
  const id = url.pathname.replace(/^\/photo-/, "").slice(0, 10);
  const key = `${w}x${h}:${id}`;
  if (!standIns.has(key)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9a958c"/><stop offset="1" stop-color="#6f6a62"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><text x="50%" y="50%" fill="#f4f1ea" font-family="sans-serif" font-size="${Math.max(12, Math.round(w / 18))}" text-anchor="middle">photo ${id}</text></svg>`;
    standIns.set(key, sharp(Buffer.from(svg)).jpeg({ quality: 60 }).toBuffer());
  }
  return standIns.get(key)!;
}

interface Load {
  localBytes: number;
  photoPixels: number;
  photoRequests: number;
  outside: string[];
}

async function open(browser: Browser, origin: string, options: BrowserContextOptions, late = false) {
  const context = await browser.newContext(options);
  const load: Load = { localBytes: 0, photoPixels: 0, photoRequests: 0, outside: [] };
  await context.route(/.*/, async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) {
      if (late && /\.(woff2|jpg|png|webp)$/.test(url.pathname)) await new Promise((done) => setTimeout(done, LATE_MS));
      return route.continue();
    }
    if (url.protocol === "data:") return route.continue();
    if (url.host === "images.unsplash.com") {
      if (late) await new Promise((done) => setTimeout(done, LATE_MS));
      const w = Number(url.searchParams.get("w")) || 800;
      const h = Number(url.searchParams.get("h")) || Math.round(w * 0.75);
      load.photoPixels += w * h;
      load.photoRequests += 1;
      return route.fulfill({ status: 200, contentType: "image/jpeg", body: await standIn(url) });
    }
    load.outside.push(url.host);
    return route.abort();
  });
  const page = await context.newPage();
  page.on("response", async (response) => {
    if (new URL(response.url()).origin === origin) load.localBytes += Number(response.headers()["content-length"] ?? 0);
  });
  return { context, page, load };
}

async function settle(page: Page) {
  await page.evaluate(async () => {
    document.querySelectorAll("img").forEach((img) => (img.loading = "eager"));
    await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((done) => ((img.onload = done), (img.onerror = done), setTimeout(done, 5000))))));
    await document.fonts.ready;
  });
}

const measure = (page: Page, design: PhotoDesign) => page.evaluate(`${IN_PAGE}\nmeasurePage(${JSON.stringify({ direction: design })})`) as Promise<PageRead>;

async function designOf(dir: string): Promise<PhotoDesign> {
  const body = /<body class="([^"]*)"/.exec(readFileSync(path.join(dir, "index.html"), "utf8"))?.[1] ?? "";
  return (/\bd-(\w+)/.exec(body)?.[1] as PhotoDesign | undefined) ?? "association";
}

/** Measures one built site at 320, 390 and 1440 px, with motion on and off, and without scripts. */
export async function measureSite(browser: Browser, name: string, dir: string, shotsTo: string, sections: Map<string, string[]>): Promise<SiteMeasures> {
  const design = await designOf(dir);
  const { server, origin } = await serve(path.resolve(dir));
  mkdirSync(shotsTo, { recursive: true });
  try {
    const still = { reducedMotion: "reduce" as const };
    const read = async (width: number, height: number, shot: string) => {
      const { context, page } = await open(browser, origin, { viewport: { width, height }, ...still });
      await page.goto(`${origin}/`, { waitUntil: "load" });
      await settle(page);
      const result = await measure(page, design);
      await page.screenshot({ path: path.join(shotsTo, `${shot}-first.jpg`), type: "jpeg", quality: 70 });
      await page.screenshot({ path: path.join(shotsTo, `${shot}-full.jpg`), type: "jpeg", quality: 60, fullPage: true });
      await context.close();
      return result;
    };
    const phone = await read(390, 844, "390");
    const wide = await read(1440, 900, "1440");
    const small = await read(320, 640, "320");

    // Motion on, fonts and photos late: what a visitor on a phone gets on the first load.
    const moving = await open(browser, origin, { viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" }, true);
    await moving.page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!entry.hadRecentInput) w.__cls += entry.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await moving.page.goto(`${origin}/`, { waitUntil: "load" });
    await moving.page.evaluate(() => document.fonts.ready);
    await moving.page.waitForTimeout(LATE_MS + 100);
    const firstLoad = { localBytes: moving.load.localBytes, photoBytesEstimated: Math.round(moving.load.photoPixels * PHOTO_BYTES_PER_PIXEL), photoRequests: moving.load.photoRequests, cls: 0 };
    // Scroll through, so late photos arrive where the visitor is.
    await moving.page.evaluate(async () => {
      document.documentElement.style.scrollBehavior = "auto";
      for (let y = 0; y < document.documentElement.scrollHeight; y += 400) {
        scrollTo(0, y);
        await new Promise((done) => setTimeout(done, 60));
      }
    });
    await moving.page.waitForTimeout(LATE_MS + 200);
    firstLoad.cls = Number(((await moving.page.evaluate(() => (window as unknown as { __cls: number }).__cls)) ?? 0).toFixed(4));
    const motionRead = await measure(moving.page, design);
    await moving.context.close();

    const noScript = await open(browser, origin, { viewport: { width: 390, height: 844 }, javaScriptEnabled: false, ...still });
    await noScript.page.goto(`${origin}/`, { waitUntil: "load" });
    const noScriptTextLength = (await noScript.page.locator("body").innerText()).replace(/\s+/g, " ").trim().length;
    await noScript.context.close();

    sections.set(name, wide.sections);
    const previousName = PREVIOUS[design];
    const previous = previousName && previousName !== name && sections.has(previousName) ? { site: previousName, similarity: sequenceSimilarity(wide.sections, sections.get(previousName)!) } : null;
    return { site: name, design, phone, wide, small, moving: motionRead, firstLoad, noScriptTextLength, previous };
  } finally {
    server.close();
  }
}

/** Crops each finding's evidence out of the full-page screenshot at its width. */
export async function cropEvidence(review: Review, shotsTo: string) {
  let n = 0;
  for (const finding of review.findings) {
    const evidence = finding.evidence;
    if (!evidence || finding.status === "pass") continue;
    const shot = path.join(shotsTo, `${evidence.width}-full.jpg`);
    if (!existsSync(shot)) continue;
    const meta = await sharp(shot).metadata();
    const pad = 24;
    const left = Math.max(0, evidence.box.x - pad);
    const top = Math.max(0, evidence.box.y - pad);
    const width = Math.min((meta.width ?? 0) - left, evidence.box.w + 2 * pad);
    const height = Math.min((meta.height ?? 0) - top, Math.min(900, evidence.box.h + 2 * pad));
    if (width < 8 || height < 8) continue;
    const file = `crop-${++n}-${finding.check}.jpg`;
    await sharp(shot).extract({ left, top, width, height }).jpeg({ quality: 75 }).toFile(path.join(shotsTo, file));
    evidence.crop = path.relative(reviewDir, path.join(shotsTo, file));
  }
}

const PLANTED = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Planted</title><style>
body{margin:0;font:16px/1.5 Georgia} h1{font:300 64px/1.1 "Courier New";margin:0} h1 em{font-style:italic} .hero a{display:inline-block;padding:12px 20px;background:#c03;color:#fff;margin:4px}
.hero a.line{background:transparent;border:2px solid #c03;color:#c03} .tiny{font:11px Verdana} .blob{width:200px;height:200px;border-radius:50%;background:#3a6} img{border-radius:24px;transition:opacity .8s}
p{max-width:none} footer{font-size:16px} .card{transform:rotate(-3deg);background:#eee;padding:20px}</style></head><body class="d-clinic">
<main><section class="hero"><h1>We are a very small and friendly clinic in the middle of the city, <em>truly</em></h1><a href="#a">Book</a><a href="#b">Call</a><a class="line" href="#c">Read</a>
<video autoplay muted src="data:,"></video><p class="tiny">Small print</p></section>
<section><div class="blob"></div><div class="card">A tilted card</div><img src="https://images.unsplash.com/photo-planted?w=800&h=600" width="800" height="600"><p>${"Long body text that runs across the whole width of a wide screen without any limit on the measure at all. ".repeat(6)}</p></section></main>
<footer>Planted Clinic, info only</footer></body></html>`;

it("reviews every built proof site", { timeout: 1_800_000 }, async () => {
  expect(existsSync(out), "Run npm run proof:build first").toBe(true);
  const only = process.env.ART_REVIEW_SITES?.split(",").filter(Boolean);
  // A full run starts clean; a run of some sites keeps the others' results.
  if (!only) rmSync(reviewDir, { recursive: true, force: true });
  mkdirSync(reviewDir, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME });
  const sections = new Map<string, string[]>();
  try {
    // First the planted page: every defect it plants must be caught, or the review is not to be trusted.
    const plantedDir = path.join(reviewDir, "planted-site");
    mkdirSync(plantedDir, { recursive: true });
    writeFileSync(path.join(plantedDir, "index.html"), PLANTED);
    const planted = judge(await measureSite(browser, "planted", plantedDir, path.join(reviewDir, "planted"), sections));
    const failed = new Set(planted.findings.filter((f) => f.status === "fail").map((f) => f.check));
    const mustCatch = ["headline-length", "italic-ending", "hero-buttons", "font-families", "small-text", "headline-weight", "thin-giant", "photo-minimum", "alt-text", "straight-images", "empty-shapes", "footer-details", "no-popups", "motion", "body-text", "walk-in-info"];
    expect(mustCatch.filter((check) => !failed.has(check)), "planted defects the review missed").toEqual([]);
    writeFileSync(path.join(reviewDir, "planted.json"), JSON.stringify(planted, null, 2));

    const names = readdirSync(out)
      .filter((name) => existsSync(path.join(out, name, "index.html")) && name !== "art-review" && name !== "reports" && (!only || only.includes(name)))
      // The hand-written firm of each direction first: it is the "previous site" the others are compared with.
      .sort((a, b) => Number(Object.values(PREVIOUS).includes(b)) - Number(Object.values(PREVIOUS).includes(a)) || a.localeCompare(b));
    const reviews: Review[] = [];
    for (const name of names) {
      const shotsTo = path.join(reviewDir, name);
      const measures = await measureSite(browser, name, path.join(out, name), shotsTo, sections);
      const review = judge(measures, { stockIsExpected: true });
      // The vision step, stubbed: what it would be sent, and its answers merged as questions.
      const request = buildVisionRequest(measures, shotsTo);
      const verdict = await runVisionStep(request, stubVisionReviewer);
      review.findings = [...review.findings.filter((f) => !verdict.checks.some((c) => c.id === f.check && c.verdict !== "unsure")), ...visionFindings(verdict).filter((f) => f.status !== "ask")];
      await cropEvidence(review, shotsTo);
      writeFileSync(path.join(reviewDir, `${name}.json`), JSON.stringify({ review, measures, visionRequest: { ...request, images: request.images.map((image) => ({ ...image, path: path.relative(reviewDir, image.path) })) } }, null, 2));
      reviews.push(review);
      const fails = review.findings.filter((f) => f.status === "fail");
      console.log(`${review.verdict.padEnd(8)} ${String(review.score).padStart(3)}  ${name.padEnd(36)} ${fails.map((f) => f.check).join(", ")}`);
    }
    writeFileSync(path.join(reviewDir, "index.html"), reportPage(reviews));
    writeFileSync(path.join(reviewDir, "summary.md"), summaryTable(reviews));
    expect(reviews.length).toBeGreaterThan(0);
  } finally {
    await browser.close();
  }
});
