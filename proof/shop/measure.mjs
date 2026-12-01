/**
 * Measures the built test shop in the machine's own Chrome: screenshots at 390 and 1440 px,
 * axe at 390 and 1280 px, each page's whole weight as transferred, and that nothing is loaded
 * from outside the site and no script runs. With LIGHTHOUSE=1 it also runs Lighthouse on a
 * simulated phone (it needs signature's node_modules).
 *
 *   npm run proof:build
 *   node proof/shop/serve.mjs proof/out/kajo 3391 &
 *   node proof/shop/measure.mjs            # writes proof/out/reports/kajo
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = createRequire(path.join(here, "../../package.json"));
const { chromium } = root("playwright");
const AxeBuilder = root("@axe-core/playwright").default;

const BASE = process.env.BASE ?? "http://127.0.0.1:3391";
const OUT = path.join(here, "../out/reports/kajo");
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PAGES = { home: "/", shop: "/kauppa/", product: "/aamu/", handoff: "/testikassa-1001-1/", terms: "/toimitusehdot/", "product-made-to-order": "/nimimuki/" };
const SHOWN = ["home", "shop", "product", "handoff"];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME });
const report = { weight: {}, axe: {}, bestPractice: {}, widerThanScreen: [], lighthouse: {} };

for (const width of [390, 1280, 1440]) {
  for (const [name, address] of Object.entries(PAGES)) {
    // A context of its own for each page: nothing is in the cache, so the weight is a first visit's.
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: width === 390 ? 2 : 1 });
    const page = await context.newPage();
    const seen = { bytes: 0, requests: 0, fromOutside: 0, scripts: 0 };
    const sized = [];
    page.on("requestfinished", (request) => {
      seen.requests++;
      if (!request.url().startsWith(BASE)) seen.fromOutside++;
      if (request.resourceType() === "script") seen.scripts++;
      sized.push(request.sizes().then((sizes) => (seen.bytes += sizes.responseBodySize + sizes.responseHeadersSize)).catch(() => {}));
    });
    await page.goto(BASE + address, { waitUntil: "networkidle" });
    // Pictures further down load as they come near: scroll the page through, so the weight is the whole page's.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) {
        window.scrollTo(0, y);
        await new Promise((done) => setTimeout(done, 50));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(300);
    await Promise.all(sized);
    if (width !== 1280 && SHOWN.includes(name)) await page.screenshot({ path: path.join(OUT, `${name}-${width}.png`), fullPage: true });
    if (width === 390) report.weight[name] = seen;
    if (width !== 1440) {
      // The same rules as the proof's QA (WCAG 2.2 A and AA), and apart from them axe's best-practice rules.
      const list = (violations) => violations.map((found) => `${found.id} (${found.impact}), ${found.nodes.length}: ${found.nodes[0].target.join(" ")}`);
      report.axe[`${name} at ${width}`] = list((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations);
      report.bestPractice[`${name} at ${width}`] = list((await new AxeBuilder({ page }).withTags(["best-practice"]).analyze()).violations);
      if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) report.widerThanScreen.push(`${name} at ${width}`);
    }
    await context.close();
  }
}
await browser.close();

if (process.env.LIGHTHOUSE) {
  const from = createRequire(process.env.LIGHTHOUSE_FROM ?? path.join(here, "../../signature/package.json"));
  const { launch } = await import(from.resolve("chrome-launcher"));
  const { default: lighthouse } = await import(from.resolve("lighthouse"));
  const chrome = await launch({ chromePath: CHROME, chromeFlags: ["--headless=new"] });
  for (const name of SHOWN) {
    const runs = [];
    for (let run = 0; run < 3; run++) {
      const { lhr } = await lighthouse(BASE + PAGES[name], { port: chrome.port, logLevel: "error" });
      runs.push({ performance: lhr.categories.performance.score, accessibility: lhr.categories.accessibility.score, bestPractices: lhr.categories["best-practices"].score, lcpMs: Math.round(lhr.audits["largest-contentful-paint"].numericValue), cls: Number(lhr.audits["cumulative-layout-shift"].numericValue.toFixed(3)), tbtMs: Math.round(lhr.audits["total-blocking-time"].numericValue) });
    }
    // The median run by performance, as Lighthouse CI recommends.
    report.lighthouse[name] = runs.sort((a, b) => a.performance - b.performance)[1];
  }
  await chrome.kill();
}

writeFileSync(path.join(OUT, "measure.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
