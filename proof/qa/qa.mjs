/**
 * Automated QA of a built site, in a real browser, at the widths people use.
 * It judges what a visitor would get, not the data behind it. It cannot judge
 * whether a page is beautiful: a person still does that.
 */
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";

export const WIDTHS = [390, 768, 1024, 1280, 1440, 1920];

/** Where motion is checked: a phone and a laptop. */
const MOTION_WIDTHS = [390, 1280];

/** Where the fonts' stand-ins are checked: small and Lighthouse's phone, a tablet, a laptop. */
const FONT_SWAP_WIDTHS = [360, 412, 768, 1280];

/** Stock photos, for this proof only. Anything else from outside the site is a failure. */
const ALLOWED_HOSTS = new Set(["images.unsplash.com"]);
/** Links to a profile on these are allowed; nothing is loaded from them. */
const SOCIAL_HOSTS = new Set(["www.instagram.com", "www.facebook.com", "www.linkedin.com", "www.tiktok.com"]);
/** Traficom's accessibility supervision, in Finnish, Swedish and English: an accessibility statement must link to it. Nothing is loaded from it. */
const SUPERVISOR_HOSTS = new Set(["www.saavutettavuusvaatimukset.fi", "www.tillganglighetskrav.fi", "www.webaccessibility.fi"]);
/**
 * An invented firm's booking button leads to a name under `.example`, which is kept for examples and
 * belongs to nobody. A link to one is allowed and never followed; a real firm's booking service is not `.example`.
 */
const isExampleHost = (hostname) => hostname.endsWith(".example");

/** Where the home headline's lines are counted: a phone. */
const HEADLINE_WIDTH = 390;
/** The most lines a home headline may take there and still be read at a glance (the design study of 29.11.2026). */
export const HEADLINE_LINES = 3;

/** The most a page may weigh without its photos, in bytes. Set from the first built sites. */
const BUDGET_WITHOUT_IMAGES = 500_000;

const LEFTOVERS = [
  { pattern: /\[[^\]\n]*\p{L}{2}[^\]\n]*\]/u, what: "an instruction in square brackets" },
  { pattern: /lorem ipsum/i, what: "lorem ipsum" },
  { pattern: /\b(?:TODO|TBD|FIXME)\b/, what: "a draft marker" },
];

/** Words that claim something a client must confirm. The same idea as Studio OS's approval warnings. */
const CLAIMS = [
  /\b\d+(?:[.,]\d+)?\s?%/,
  /\b(?:award[- ]winning|awards?|prisbelönt\w*|palkittu\w*|palkinto\w*)/i,
  /\b(?:certified|accredited|licensed|certifierad\w*|sertifioitu\w*)/i,
  /\b(?:guarantee[ds]?|money[- ]back|garanti\w*|takuu\w*)/i,
  /(?:#\s?1\b|\bnumber one\b|\bthe best\b|\bbest in\b|\bleading\b|\bbäst\w*|\bledande\b|\bparas\b|\bparhaat\b|\bjohtava\w*)/i,
];

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".woff2": "font/woff2", ".txt": "text/plain", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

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

/** Everything the page can check about itself, run inside the browser. */
function readPage() {
  const visible = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== "hidden";
  };
  const offscreen = [...document.querySelectorAll("body *")]
    .filter((el) => visible(el) && !el.closest(".skip,.trap") && el.getBoundingClientRect().right > innerWidth + 1)
    .slice(0, 5)
    .map((el) => el.tagName.toLowerCase() + (el.className ? `.${String(el.className).split(" ")[0]}` : ""));
  const clipped = [...document.querySelectorAll("h1,h2,h3,p,a,button,li,label,summary")]
    .filter((el) => visible(el) && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && getComputedStyle(el).display !== "inline")
    .slice(0, 5)
    .map((el) => (el.textContent ?? "").trim().slice(0, 40));
  // The main heading's lines as drawn: each run of its words sits on one, and runs at the same height share it.
  const lines = [];
  const h1 = document.querySelector("h1");
  const words = h1 ? document.createTreeWalker(h1, NodeFilter.SHOW_TEXT) : null;
  while (words?.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(words.currentNode);
    for (const box of range.getClientRects()) {
      const middle = (box.top + box.bottom) / 2;
      if (box.width >= 1 && box.height >= 1 && !lines.some((line) => Math.abs(line - middle) < box.height / 2)) lines.push(middle);
    }
  }
  return {
    headlineLines: lines.length,
    otherHomes: [...document.querySelectorAll("a[hreflang]")].map((a) => new URL(a.getAttribute("href"), location.href).pathname),
    overflow: document.documentElement.scrollWidth - innerWidth,
    offscreen,
    clipped,
    text: document.body.innerText,
    lang: document.documentElement.lang,
    title: document.title,
    callBelowFirstScreen: document.body.classList.contains("has-call-bar") && (document.querySelector('.hero a[href^="tel:"]')?.getBoundingClientRect().bottom ?? 0) > innerHeight,
    description: document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
    h1s: document.querySelectorAll("h1").length,
    links: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")),
    ids: [...document.querySelectorAll("[id]")].map((el) => el.id),
    images: [...document.images].map((img) => ({ src: img.currentSrc || img.src, alt: img.getAttribute("alt"), loaded: img.complete && img.naturalWidth > 0, sized: img.hasAttribute("width") && img.hasAttribute("height") })),
    forms: [...document.forms].map((form) => ({
      method: form.getAttribute("method"),
      submit: !!form.querySelector('button[type="submit"]'),
      trap: !!form.querySelector(".trap input"),
      required: [...form.querySelectorAll("[required]")].map((field) => field.getAttribute("name")),
    })),
  };
}

/** Scrolls the whole page with motion on, and returns any words that are still faint or cut off once they reach the middle of the screen. */
async function findHiddenByMotion() {
  document.documentElement.style.scrollBehavior = "auto";
  const moving = [...new Set(document.getAnimations().map((animation) => animation.effect?.target).filter((el) => el && !el.closest("[aria-hidden]")))];
  const hidden = new Set();
  const lastY = document.documentElement.scrollHeight - innerHeight;
  const settle = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  for (let y = 0; y <= lastY + 120; y += 120) {
    scrollTo(0, y);
    await settle();
    for (const el of moving) {
      const box = el.getBoundingClientRect();
      const middle = (box.top + box.bottom) / 2;
      if (middle < innerHeight * 0.35 || middle > innerHeight * 0.6) continue;
      const style = getComputedStyle(el);
      const cut = /^inset\(\S+ ([\d.]+)%/.exec(style.clipPath);
      if (Number(style.opacity) < 0.9 || (cut && Number(cut[1]) > 5)) hidden.add((el.textContent ?? "").trim().slice(0, 40) || el.tagName);
    }
  }
  return [...hidden].slice(0, 5);
}

/** Motion must never keep words from a visitor, and must stop for anyone who asks their device for less. */
async function checkMotion(browser, origin, fail) {
  for (const width of MOTION_WIDTHS) {
    const moving = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await moving.newPage();
    await page.goto(`${origin}/`, { waitUntil: "load" });
    // Let what plays once on arrival finish: this is about words left hidden, not ones still arriving.
    await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().filter((animation) => animation.timeline === document.timeline && Number.isFinite(animation.effect?.getComputedTiming().endTime)).map((animation) => animation.finished)), new Promise((done) => setTimeout(done, 5000))]));
    const hidden = await page.evaluate(findHiddenByMotion);
    if (hidden.length) fail("motion-hides-words", `/ at ${width}px`, hidden.join(" | "));
    await moving.close();
    const still = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const quiet = await still.newPage();
    await quiet.goto(`${origin}/`, { waitUntil: "load" });
    const running = await quiet.evaluate(() => document.getAnimations().length);
    if (running) fail("motion-not-off", `/ at ${width}px`, `${running} animations with reduced motion on`);
    await still.close();
  }
}

/** Where each block of the first screen sits: the header and the main part's sections, in page order. */
function firstScreenBoxes() {
  return [...document.querySelectorAll("body > header, header > *, main > *, main > * > *")].map((el) => {
    const box = el.getBoundingClientRect();
    return { top: box.top + scrollY, height: box.height, width: box.width, text: (el.textContent ?? "").trim().slice(0, 40) || el.tagName.toLowerCase(), view: { width: innerWidth, height: innerHeight } };
  });
}

/**
 * How much the first screen jumps between two drawings, scored like Google's layout
 * shift (CLS): the share of the screen whose blocks moved, times how far they moved.
 * Only blocks that start in the first screen and change place count.
 */
export function swapShift(before, after) {
  const view = after[0]?.view ?? { width: 1, height: 1 };
  let area = 0;
  let distance = 0;
  after.forEach((box, i) => {
    const was = before[i];
    if (!was || was.top >= view.height) return;
    const moved = Math.abs(box.top - was.top);
    if (moved <= 1) return;
    const top = Math.min(box.top, was.top);
    const bottom = Math.min(Math.max(box.top + box.height, was.top + was.height), view.height);
    area += Math.max(0, bottom - top) * Math.min(box.width, view.width);
    distance = Math.max(distance, moved);
  });
  return Math.min(1, area / (view.width * view.height)) * (distance / Math.max(view.width, view.height));
}

/**
 * The most the first screen may jump when the fonts arrive: half Google's 0.1 for "good".
 * No stand-in matches every text at every width (long Finnish words wrap where they will),
 * so the proof sites measure 0–0.04 on a slow line; this catches a missing or mis-sized
 * stand-in, and the report shows each site's figure.
 */
const FONT_SWAP_LIMIT = 0.05;

/**
 * Nothing on the first screen may move when the web fonts arrive. Each font has a
 * stand-in sized to take the same room (styles.ts); this draws the front page once
 * with the web fonts held back, so only the stand-ins show, and once with them.
 */
async function checkFontSwap(browser, origin, fail, measures) {
  for (const width of FONT_SWAP_WIDTHS) {
    const draw = async (withFonts) => {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      const page = await context.newPage();
      if (!withFonts) await page.route(/\.woff2(\?.*)?$/, (route) => route.abort());
      await page.goto(`${origin}/`, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      const boxes = await page.evaluate(firstScreenBoxes);
      await context.close();
      return boxes;
    };
    const standIns = await draw(false);
    const fonts = await draw(true);
    const score = swapShift(standIns, fonts);
    measures.fontSwap = Math.max(measures.fontSwap ?? 0, Number(score.toFixed(3)));
    if (score > FONT_SWAP_LIMIT) {
      const moved = fonts.filter((box, i) => standIns[i] && Math.abs(box.top - standIns[i].top) > 1).slice(0, 2);
      fail("font-swap-shift", `/ at ${width}px`, `jump ${score.toFixed(3)}, e.g. ${moved.map((box) => `"${box.text}"`).join(", ")}`);
    }
  }
}

/**
 * Runs every check on one built site. `confirmedFacts` is what the client has
 * confirmed: a claim word on a page must appear there. Returns the failures,
 * the warnings and the measurements; a site passes when `failures` is empty.
 * A warning is for a person to weigh, and never fails a site.
 */
export async function runQa(root, { widths = WIDTHS, confirmedFacts = [], shotsTo = null, browser: given = null } = {}) {
  const { server, origin } = await serve(path.resolve(root));
  const browser = given ?? (await chromium.launch({ channel: "chrome" }));
  const failures = [];
  const warnings = [];
  const seen = new Set();
  const fail = (check, where, detail) => {
    const key = `${check}|${where}|${detail}`;
    if (!seen.has(key)) failures.push({ check, where, detail });
    seen.add(key);
  };
  // A page sets "15 %" with a no-break space (design-systems/typeset.ts); a confirmed fact is typed with an ordinary one.
  const spaced = (text) => text.toLowerCase().replace(/\s+/g, " ");
  const facts = spaced(confirmedFacts.join(" "));
  const measures = { pages: 0, largestWithoutImages: 0, scripts: 0 };
  const pages = new Set(["/", "/404.html", "/sent/", "/not-sent/"]);
  // The home page in each language of the site: "/" and where its language links lead.
  const homes = new Set(["/"]);
  const done = new Set();
  if (shotsTo) mkdirSync(shotsTo, { recursive: true });

  try {
    while (done.size < pages.size) {
      const url = [...pages].find((candidate) => !done.has(candidate));
      done.add(url);
      measures.pages += 1;
      for (const width of widths) {
        // The finished page, with motion off, so nothing is judged halfway through an animation.
        const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
        const page = await context.newPage();
        let bytes = 0;
        page.on("response", async (response) => {
          const requested = new URL(response.url());
          if (requested.origin === origin && response.status() >= 400 && !(url === "/404.html" && requested.pathname === url)) fail("broken-file", url, requested.pathname);
          if (requested.origin === origin) bytes += Number(response.headers()["content-length"] ?? 0) || (await response.body().catch(() => Buffer.alloc(0))).length;
        });
        page.on("request", (request) => {
          const requested = new URL(request.url());
          if (request.resourceType() === "script") fail("script", url, request.url());
          if (requested.protocol.startsWith("http") && requested.origin !== origin && !ALLOWED_HOSTS.has(requested.hostname)) fail("outside-request", url, requested.hostname);
        });
        await page.goto(origin + url, { waitUntil: "load" });
        await page.evaluate(async () => {
          document.querySelectorAll("img").forEach((img) => (img.loading = "eager"));
          await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((done) => ((img.onload = done), (img.onerror = done), setTimeout(done, 8000))))));
          await document.fonts.ready;
        });
        const read = await page.evaluate(readPage);
        const where = `${url} at ${width}px`;

        if (read.overflow > 0) fail("sideways-scroll", where, `${read.overflow}px too wide: ${read.offscreen.join(", ")}`);
        else if (read.offscreen.length) fail("off-screen", where, read.offscreen.join(", "));
        if (read.clipped.length) fail("clipped-text", where, read.clipped.join(" | "));

        if (url === "/") for (const home of read.otherHomes) homes.add(home);
        if (width === HEADLINE_WIDTH && homes.has(url)) {
          measures.headlineLines = { ...measures.headlineLines, [read.lang || url]: read.headlineLines };
          // A warning for now: several proof sites' headlines run longer, and their words are the owner's to shorten.
          if (read.headlineLines > HEADLINE_LINES) warnings.push({ check: "headline-lines", where, detail: `the main heading takes ${read.headlineLines} lines; the best sites use at most ${HEADLINE_LINES}` });
        }

        if (url === "/" && read.callBelowFirstScreen) fail("call-below-first-screen", where, "the phone number is not on the first screen");

        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        for (const violation of violations) fail(`accessibility:${violation.id}`, where, violation.nodes.slice(0, 2).map((node) => node.target.join(" ")).join(", "));

        if (shotsTo) await page.screenshot({ path: path.join(shotsTo, `${url.replace(/\W+/g, "-").replace(/^-|-$/g, "") || "home"}-${width}.jpg`), fullPage: true, type: "jpeg", quality: 70 });

        if (width === widths[0]) {
          measures.largestWithoutImages = Math.max(measures.largestWithoutImages, bytes);
          if (bytes > BUDGET_WITHOUT_IMAGES) fail("page-weight", url, `${bytes} bytes without images`);
          if (!read.lang) fail("page-language", url, "no language");
          if (!read.title) fail("page-title", url, "no title");
          if (!read.description) fail("page-description", url, "no description");
          if (read.h1s !== 1) fail("headings", url, `${read.h1s} main headings`);
          for (const { pattern, what } of LEFTOVERS) {
            const found = pattern.exec(read.text);
            if (found) fail("leftover-text", url, `${what}: ${found[0].slice(0, 60)}`);
          }
          for (const pattern of CLAIMS) {
            const found = pattern.exec(read.text);
            if (found && !facts.includes(spaced(found[0]))) fail("unconfirmed-claim", url, found[0]);
          }
          for (const image of read.images) {
            if (!image.alt?.trim()) fail("image-alt", url, image.src.slice(0, 80));
            if (!image.loaded) fail("image-broken", url, image.src.slice(0, 80));
            if (!image.sized) fail("image-size", url, image.src.slice(0, 80));
          }
          for (const form of read.forms) {
            if (form.method !== "post" || !form.submit) fail("form", url, "cannot be sent");
            if (!form.trap) fail("form", url, "no spam trap");
            if (!form.required.includes("email")) fail("form", url, "email not required");
          }
          for (const href of read.links) {
            if (/^(tel:\+?\d{5,}|mailto:\S+@\S+)$/.test(href)) continue;
            if (/^(tel|mailto):/.test(href)) {
              fail("broken-link", url, href);
              continue;
            }
            const target = new URL(href, origin + url);
            if (target.origin !== origin) {
              // A client's own social media profile is asked for in the brief; anything else outside the site is not.
              if (target.protocol === "https:" && (SOCIAL_HOSTS.has(target.hostname) || SUPERVISOR_HOSTS.has(target.hostname) || isExampleHost(target.hostname))) continue;
              fail("outside-link", url, href);
              continue;
            }
            const response = await context.request.get(target.origin + target.pathname);
            if (!response.ok()) {
              fail("broken-link", url, href);
              continue;
            }
            if (target.hash) {
              const samePage = target.pathname === new URL(url, origin).pathname;
              const ids = samePage ? read.ids : (await response.text()).match(/\bid="[^"]+"/g)?.map((id) => id.slice(4, -1)) ?? [];
              if (!ids.includes(target.hash.slice(1))) fail("broken-anchor", url, href);
            }
            if (!/\.[a-z0-9]+$/i.test(target.pathname)) pages.add(target.pathname.endsWith("/") ? target.pathname : `${target.pathname}/`);
          }
        }
        await context.close();
      }
    }
    await checkMotion(browser, origin, fail);
    await checkFontSwap(browser, origin, fail, measures);
  } finally {
    server.close();
    if (!given) await browser.close();
  }
  return { failures, warnings, measures };
}
