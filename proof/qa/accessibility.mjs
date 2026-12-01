#!/usr/bin/env node
/**
 * The accessibility audit of a built association site, as the Act on the Provision of
 * Digital Services (306/2019) asks: WCAG 2.1 levels A and AA (Traficom, saavutettavuusvaatimukset.fi).
 * Every page, in every language, at 320, 390 and 1280 px:
 *
 * - axe-core with the WCAG 2.1 A and AA rules (the law), and the WCAG 2.2 AA rules reported apart;
 * - reflow (1.4.10): nothing wider than the screen at 320 px;
 * - the keyboard (2.1.1, 2.4.1, 2.4.3, 2.4.7, 1.4.11): the page is walked with Tab, from the
 *   skip link on; every stop must show a focus ring with at least 3:1 contrast against what
 *   is around it; on a phone the menu is opened with Enter and walked too;
 * - focus not hidden under the sticky header (2.4.11, WCAG 2.2), reported apart.
 *
 *   npm run proof:build
 *   node proof/qa/accessibility.mjs koivuranta            # prints a summary, writes proof/out/reports/<site>.a11y.json
 *
 * Photos from outside the site are not fetched, so the audit runs offline and the same every time.
 * Exits with 1 when a WCAG 2.1 A/AA check fails.
 */
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";

export const AUDIT_WIDTHS = [320, 390, 1280];
const LAW_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8+P9/PQAJYwPNLbmY7QAAAABJRU5ErkJggg==", "base64");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".txt": "text/plain", ".pdf": "application/pdf" };

function serve(root) {
  const server = createServer((request, response) => {
    let file = path.join(root, decodeURIComponent(new URL(request.url, "http://x").pathname));
    if (!file.startsWith(root)) return response.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    response.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` })));
}

/** Every page of the site as an address: each index.html, and 404.html. */
function pagesOf(root, dir = "") {
  const found = [];
  for (const name of readdirSync(path.join(root, dir))) {
    const full = path.join(root, dir, name);
    if (statSync(full).isDirectory()) found.push(...pagesOf(root, path.join(dir, name)));
    else if (name === "index.html") found.push(`/${dir ? `${dir.split(path.sep).join("/")}/` : ""}`);
    else if (name === "404.html" && !dir) found.push("/404.html");
  }
  return found.sort();
}

/** Run in the page: the focused element, its focus ring and what is around it. */
function focusState() {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const parse = (value) => {
    const rgb = value.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
    if (rgb) return { r: +rgb[1], g: +rgb[2], b: +rgb[3], a: rgb[4] === undefined ? 1 : +rgb[4] };
    const srgb = value.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/);
    if (srgb) return { r: srgb[1] * 255, g: srgb[2] * 255, b: srgb[3] * 255, a: srgb[4] === undefined ? 1 : +srgb[4] };
    return null;
  };
  const luminance = ({ r, g, b }) => {
    const c = [r, g, b].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const contrast = (x, y) => { const [a, b] = [luminance(x), luminance(y)].sort((p, q) => q - p); return (a + 0.05) / (b + 0.05); };
  /** The colour the ring is drawn on: with a gap (offset), the parent's background; the nearest one that is not see-through. */
  const backgroundAround = (start) => {
    for (let node = start; node; node = node.parentElement) {
      const colour = parse(getComputedStyle(node).backgroundColor);
      if (colour && colour.a > 0.5) return colour;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const style = getComputedStyle(el);
  const width = parseFloat(style.outlineWidth) || 0;
  const ring = style.outlineStyle !== "none" && width >= 1 ? parse(style.outlineColor) : null;
  const offset = parseFloat(style.outlineOffset) || 0;
  const around = backgroundAround(offset > 0 ? el.parentElement : el);
  const ratio = ring ? Math.round(contrast(ring, around) * 100) / 100 : 0;
  const box = el.getBoundingClientRect();
  // Hidden: what is drawn at the middle of the focused element is the sticky header, not the element.
  const topmost = document.elementFromPoint(Math.min(Math.max(box.left + box.width / 2, 0), innerWidth - 1), Math.min(Math.max(box.top + box.height / 2, 0), innerHeight - 1));
  const hidden = !el.closest(".top") && !!topmost?.closest(".top") && !el.contains(topmost);
  const visible = box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  const label = `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? `.${el.className.split(" ")[0]}` : ""} "${(el.textContent || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 30)}"`;
  return { label, ratio, ringWidth: width, visible, hidden, inMenu: !!el.closest(".menu nav"), isSkip: el.classList.contains("skip") };
}

async function auditPage(page, url, width) {
  const failures = [];
  const later = [];
  await page.setViewportSize({ width, height: width < 800 ? 780 : 900 });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  const lang = await page.evaluate(() => document.documentElement.lang);
  const where = `${new URL(url).pathname} @${width}`;

  const law = await new AxeBuilder({ page }).withTags(LAW_TAGS).analyze();
  for (const v of law.violations) failures.push({ check: `axe ${v.id}`, where, detail: `${v.nodes.length}× ${v.help}` });
  const wcag22 = await new AxeBuilder({ page }).withTags(["wcag22aa"]).analyze();
  for (const v of wcag22.violations) later.push({ check: `axe ${v.id} (WCAG 2.2)`, where, detail: `${v.nodes.length}× ${v.help}` });

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 1) failures.push({ check: "reflow 1.4.10", where, detail: `the page is ${overflow}px wider than the screen` });
  // A crowded header: an item squeezed narrower than its own words, which then run over the next one.
  const crowded = await page.evaluate(() => [...document.querySelectorAll(".bar > *")]
    .filter((el) => getComputedStyle(el).display !== "none" && el.scrollWidth > el.getBoundingClientRect().width + 1)
    .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} needs ${el.scrollWidth}px, has ${Math.round(el.getBoundingClientRect().width)}px`));
  for (const item of crowded) failures.push({ check: "header overlap 1.4.10", where, detail: item });

  // The keyboard: Tab from the top through the whole page.
  await page.evaluate(() => { window.scrollTo(0, 0); document.activeElement?.blur(); });
  const stops = [];
  for (let i = 0; i < 150; i++) {
    await page.keyboard.press("Tab");
    const state = await page.evaluate(focusState);
    if (!state || (stops.length && state.label === stops[0].label && i > 2)) break;
    stops.push(state);
  }
  if (!stops[0]?.isSkip) failures.push({ check: "skip link 2.4.1", where, detail: `the first Tab stop is ${stops[0]?.label ?? "nothing"}` });
  for (const stop of stops) {
    if (!stop.visible) failures.push({ check: "focus off screen 2.4.7", where, detail: stop.label });
    else if (stop.ratio < 3) failures.push({ check: "focus ring contrast 1.4.11/2.4.7", where, detail: `${stop.label}: ${stop.ringWidth}px ring, ${stop.ratio}:1 against its background` });
    if (stop.hidden) later.push({ check: "focus under the header 2.4.11 (WCAG 2.2)", where, detail: stop.label });
  }
  // On a phone: the menu opens with Enter and its links are reached with Tab.
  let menuStops = 0;
  if (await page.locator(".menu summary").isVisible()) {
    await page.locator(".menu summary").focus();
    await page.keyboard.press("Enter");
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      const state = await page.evaluate(focusState);
      if (!state?.inMenu) break;
      menuStops++;
      if (!state.visible) failures.push({ check: "menu focus off screen 2.4.7", where, detail: state.label });
      else if (state.ratio < 3) failures.push({ check: "focus ring contrast 1.4.11/2.4.7", where, detail: `${state.label}: ${state.ratio}:1` });
    }
    if (!menuStops) failures.push({ check: "menu by keyboard 2.1.1", where, detail: "no link of the open menu is reached with Tab" });
  }
  return { where, lang, failures, later, tabStops: stops.length, menuStops, axeVersion: law.testEngine.version };
}

export async function auditSite(root, { widths = AUDIT_WIDTHS, browser: given = null } = {}) {
  const { server, origin } = await serve(root);
  const browser = given ?? (await chromium.launch({ executablePath: CHROME }));
  const context = await browser.newContext({ reducedMotion: "reduce" });
  // Photos from outside are not fetched: each is answered with a one-pixel stand-in, so the audit runs offline and
  // every picture is laid out at its own size, as a loaded one is (a failed one would be laid out differently).
  await context.route((url) => !url.href.startsWith(origin), (route) => route.fulfill({ status: 200, contentType: "image/png", body: PIXEL }));
  const page = await context.newPage();
  const results = [];
  for (const pathname of pagesOf(root)) for (const width of widths) results.push(await auditPage(page, origin + pathname, width));
  await context.close();
  if (!given) await browser.close();
  server.close();
  return results;
}

/** Counts by check, and by language, for a report. */
export function summarise(results) {
  const failures = results.flatMap((result) => result.failures.map((failure) => ({ ...failure, lang: result.lang })));
  const later = results.flatMap((result) => result.later.map((item) => ({ ...item, lang: result.lang })));
  const byCheck = (list) => Object.fromEntries([...new Set(list.map((item) => item.check))].sort().map((check) => [check, list.filter((item) => item.check === check).length]));
  const languages = [...new Set(results.map((result) => result.lang))];
  return {
    axe: results[0]?.axeVersion,
    pages: new Set(results.map((result) => result.where.split(" @")[0])).size,
    runs: results.length,
    widths: [...new Set(results.map((result) => Number(result.where.split("@")[1])))],
    tabStops: results.reduce((sum, result) => sum + result.tabStops + result.menuStops, 0),
    failures: failures.length,
    failuresByCheck: byCheck(failures),
    failuresByLanguage: Object.fromEntries(languages.map((lang) => [lang, failures.filter((item) => item.lang === lang).length])),
    wcag22: later.length,
    wcag22ByCheck: byCheck(later),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "../out");
  const name = process.argv[2] ?? "koivuranta";
  const root = path.join(out, name);
  if (!existsSync(path.join(root, "404.html"))) {
    console.error(`No built site ${name}. Run npm run proof:build first.`);
    process.exit(1);
  }
  const results = await auditSite(root);
  const summary = summarise(results);
  mkdirSync(path.join(out, "reports"), { recursive: true });
  writeFileSync(path.join(out, "reports", `${name}.a11y.json`), JSON.stringify({ name, summary, results }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  for (const result of results) for (const failure of result.failures.slice(0, 3)) console.log(`  ${failure.check}  ${failure.where}  ${failure.detail}`);
  process.exit(summary.failures ? 1 : 0);
}
