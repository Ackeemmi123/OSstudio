import { createHash } from "node:crypto";
import type { DailyCheck, PublishedSite } from "@/lib/upkeep/types";

/**
 * Everything the daily check reaches the outside world through, so a test or
 * the local proof can stand in for it. In production: fetch, a TLS handshake
 * (src/server/maintenance/health.ts) and RDAP (./rdap.ts).
 */
export interface Probe {
  fetch: typeof fetch;
  certDays(host: string): Promise<number | null>;
  domainDays(domain: string): Promise<number | null>;
  /** YYYY-MM-DD in Helsinki. */
  day(): string;
}

/** A static site of this size has 7–13 pages; this keeps a runaway site from running the check long. */
const MAX_PAGES = 40;
const CONCURRENCY = 6;

export const sha256 = (text: string | Buffer) => createHash("sha256").update(text).digest("hex");

const decode = (value: string) => value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Same-site addresses a page points at: pages it links to and files it loads. */
export function references(html: string): { links: string[]; files: string[]; form: string | null } {
  const links: string[] = [];
  const files: string[] = [];
  for (const m of html.matchAll(/<(a|link|img|source|script)\b([^>]*)>/gi)) {
    const [tag, attrs] = [m[1].toLowerCase(), m[2]];
    const attr = (name: string) => new RegExp(`\\s${name}="([^"]*)"`, "i").exec(attrs)?.[1];
    if (tag === "a") {
      const href = attr("href");
      if (href) links.push(decode(href));
      continue;
    }
    if (tag === "link") {
      const rel = (attr("rel") ?? "").toLowerCase();
      const href = attr("href");
      // A page's own files: its styles, fonts, icons. Alternate languages and canonical are pages.
      if (href && /stylesheet|preload|icon/.test(rel)) files.push(decode(href));
      else if (href && /alternate|canonical/.test(rel)) links.push(decode(href));
      continue;
    }
    const src = attr("src");
    if (src) files.push(decode(src));
    const srcset = attr("srcset");
    if (srcset) for (const part of decode(srcset).split(",")) files.push(part.trim().split(/\s+/)[0]);
  }
  // A drawing written into the CSS (data:) is no file, and neither is url(#n) inside it: a shape on the same page.
  const css = html.replace(/url\(\s*(["'])data:[\s\S]*?\1\s*\)/g, "").replace(/url\(\s*data:[^)]*\)/g, "");
  for (const m of css.matchAll(/url\((['"]?)([^'")]+)\1\)/g)) if (!/^(#|%23)/.test(m[2])) files.push(decode(m[2]));
  const form = /<form\b[^>]*\saction="([^"]*)"/i.exec(html)?.[1] ?? null;
  return { links, files, form: form ? decode(form) : null };
}

async function get(probe: Probe, url: string, init: RequestInit = {}): Promise<{ status: number | null; ms: number; body: Buffer | null; type: string }> {
  const started = performance.now();
  try {
    const response = await probe.fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { "user-agent": "Studio OS upkeep check" }, ...init });
    const body = init.method && init.method !== "GET" ? null : Buffer.from(await response.arrayBuffer());
    return { status: response.status, ms: Math.round(performance.now() - started), body, type: response.headers.get("content-type") ?? "" };
  } catch {
    return { status: null, ms: Math.round(performance.now() - started), body: null, type: "" };
  }
}

async function pool<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]);
    }
  }));
  return results;
}

/** A path as the site serves a page: "/about" and "/about/index.html" are "/about/". */
function pagePath(url: URL): string {
  const p = url.pathname.replace(/index\.html$/, "");
  return p.endsWith("/") || /\.[a-z0-9]+$/i.test(p) ? p : `${p}/`;
}

/**
 * One morning's check of a published site, over HTTP only: every page answers,
 * every link between its pages and files leads somewhere, each page is still the
 * one that was published (so the dated proof still holds), the form's endpoint
 * answers, and the certificate and the domain have time left.
 */
export async function dailyCheck(site: PublishedSite, probe: Probe): Promise<DailyCheck> {
  const started = performance.now();
  const origin = new URL(site.url).origin;
  const sameSite = (href: string, from: string) => {
    if (/^(mailto|tel|javascript|data):/i.test(href)) return null;
    const target = new URL(href, origin + from);
    return target.origin === origin ? target : null;
  };
  /** Links to a place on a page ("#form", "/yhteystiedot/#form"): the page must have it. */
  const anchors: { from: string; page: string; id: string; href: string }[] = [];

  const pages: DailyCheck["pages"] = [];
  const html = new Map<string, string>();
  const queue = [...new Set(["/", ...Object.keys(site.manifest)])];
  const seen = new Set(queue);
  const linkFrom = new Map<string, string>();
  while (queue.length && pages.length < MAX_PAGES) {
    const batch = queue.splice(0, Math.min(CONCURRENCY, MAX_PAGES - pages.length));
    const got = await pool(batch, (path) => get(probe, origin + path));
    batch.forEach((path, i) => {
      const { status, ms, body, type } = got[i];
      pages.push({ path, status, ms: status === null ? null : ms, bytes: body?.length ?? 0 });
      if (!body || !type.includes("text/html")) return;
      const text = body.toString("utf8");
      html.set(path, text);
      for (const href of references(text).links) {
        const target = sameSite(href, path);
        if (!target || /\.(pdf|jpe?g|png|webp|svg|txt|xml)$/i.test(target.pathname)) continue;
        const p = pagePath(target);
        if (target.hash.length > 1) anchors.push({ from: path, page: p, id: decodeURIComponent(target.hash.slice(1)), href });
        if (p === path) continue;
        if (!linkFrom.has(p)) linkFrom.set(p, path);
        if (!seen.has(p)) {
          seen.add(p);
          queue.push(p);
        }
      }
    });
  }

  // Each file a page loads, fetched once.
  const filesOf = new Map<string, string[]>();
  for (const [path, text] of html) filesOf.set(path, [...new Set(references(text).files.map((f) => sameSite(f, path)).filter((u): u is URL => !!u).map((u) => u.pathname))]);
  const allFiles = [...new Set([...filesOf.values()].flat())];
  const fileResults = await pool(allFiles, (file) => get(probe, origin + file));
  const file = new Map(allFiles.map((f, i) => [f, fileResults[i]]));
  // What a style sheet loads (its fonts and pictures) belongs to every page that uses it.
  for (const [css, r] of [...file]) {
    if (!r.body || !r.type.includes("text/css")) continue;
    const inner = references(`<style>${r.body.toString("utf8")}</style>`).files.map((f) => sameSite(f, css)).filter((u): u is URL => !!u).map((u) => u.pathname).filter((f) => !file.has(f));
    const got = await pool([...new Set(inner)], (f) => get(probe, origin + f));
    [...new Set(inner)].forEach((f, i) => file.set(f, got[i]));
    for (const files of filesOf.values()) if (files.includes(css)) files.push(...inner.filter((f) => !files.includes(f)));
  }

  const brokenLinks: DailyCheck["brokenLinks"] = [];
  const byPath = new Map(pages.map((p) => [p.path, p]));
  for (const [target, from] of linkFrom) {
    const page = byPath.get(target);
    if (page && (page.status === null || page.status >= 400)) brokenLinks.push({ from, href: target, status: page.status });
  }
  for (const [path, files] of filesOf) for (const f of files) {
    const r = file.get(f)!;
    // A file every page loads is told once.
    if ((r.status === null || r.status >= 400) && !brokenLinks.some((b) => b.href === f)) brokenLinks.push({ from: path, href: f, status: r.status });
  }
  const uniqueAnchors = [...new Map(anchors.map((a) => [`${a.from}|${a.page}#${a.id}`, a])).values()];
  for (const a of uniqueAnchors) {
    const target = html.get(a.page);
    if (target !== undefined && !target.includes(`id="${a.id}"`)) brokenLinks.push({ from: a.from, href: a.href, status: byPath.get(a.page)?.status ?? null });
  }

  // A page that does not answer is a page error; this is about pages that answer with something else.
  const changedPages = Object.entries(site.manifest).filter(([path, hash]) => {
    const text = html.get(path);
    return text !== undefined && sha256(text) !== hash;
  }).map(([path]) => path);

  const heaviestPageBytes = Math.max(0, ...[...html.keys()].map((path) => (byPath.get(path)?.bytes ?? 0) + (filesOf.get(path) ?? []).reduce((sum, f) => sum + (file.get(f)?.body?.length ?? 0), 0)));

  let form: DailyCheck["form"] = null;
  const liveAction = [...html.values()].map((text) => references(text).form).find((a) => a !== null) ?? null;
  const action = liveAction ?? site.formAction;
  if (action) {
    // A GET, never a post: Studio OS counts every post to a form (even a bot's) in the client's monthly figures.
    // A form endpoint that runs answers a GET with 405; one that is gone answers 404.
    const target = new URL(action, origin + "/").href;
    const answer = await get(probe, target);
    form = { action: site.formAction ?? action, status: answer.status, ok: answer.status === 405 || (answer.status !== null && answer.status < 400), moved: site.formAction !== null && liveAction !== null && new URL(liveAction, origin + "/").href !== new URL(site.formAction, origin + "/").href };
  }

  const host = new URL(site.url).hostname;
  const [certDaysLeft, domainDaysLeft] = await Promise.all([probe.certDays(host), site.domain ? probe.domainDays(site.domain) : Promise.resolve(null)]);
  const home = byPath.get("/")!;
  return {
    siteId: site.id,
    day: probe.day(),
    home: { status: home.status, ms: home.ms },
    pages,
    brokenLinks,
    linksChecked: linkFrom.size + file.size + uniqueAnchors.length,
    changedPages,
    heaviestPageBytes,
    certDaysLeft,
    domainDaysLeft,
    form,
    tookMs: Math.round(performance.now() - started),
  };
}
