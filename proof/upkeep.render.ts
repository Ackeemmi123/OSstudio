import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "@playwright/test";
import { expect, it } from "vitest";
import { attentionHtml, attentionText, attentionToday, type Attention } from "../src/lib/upkeep/attention";
import { findings } from "../src/lib/upkeep/evaluate";
import pagespeedField from "../src/lib/upkeep/fixtures/pagespeed-field.json";
import { monthUpkeep } from "../src/lib/upkeep/month";
import { proofCardHtml } from "../src/lib/upkeep/proof-card";
import type { DailyCheck, Locale, ProofRun, PublishedSite } from "../src/lib/upkeep/types";
import { vitalsFromPageSpeed } from "../src/lib/upkeep/vitals";
import { dailyCheck, type Probe } from "../src/server/upkeep/daily";
import { manifestOf, serveSite, type Faults } from "../src/server/upkeep/fixture-host";
import { proveSite } from "../src/server/upkeep/lab";

/**
 * Upkeep on autopilot, end to end on the proof sites, with no network: each
 * built site in proof/out is served on 127.0.0.1 as if published, proven once
 * in Chrome, then checked every morning of November 2026 with planted faults.
 * Writes the studio's morning lists, each site's proof card and its monthly
 * report to proof/out/upkeep. Run with `npm run upkeep:demo` after `npm run proof:build`.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, "out");
const TO = path.join(OUT, "upkeep");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const MONTH = "2026-11";
const DAYS = 30;
const day = (d: number) => `${MONTH}-${String(d).padStart(2, "0")}`;

/** The planted month: what goes wrong where, and when it is put right. Names are the proof's invented firms. */
interface Scenario {
  folder: string;
  client: string;
  /** Faults on day d of the month. */
  faults: (d: number) => Faults;
  certDays: (d: number) => number | null;
  /** Null: the registry does not say (no free RDAP for the ending). */
  domainDays: (d: number) => number | null;
  field?: boolean;
}
const renewed = (d: number) => 70 - d;
const SCENARIOS: Scenario[] = [
  { folder: "lindqvist", client: "Lindqvist (TEST)", faults: (d) => (d === 5 ? { down: true } : {}), certDays: renewed, domainDays: (d) => 240 - d },
  { folder: "kivela", client: "Kivelä (TEST)", faults: () => ({}), certDays: renewed, domainDays: (d) => 75 - d },
  { folder: "norrsken", client: "Norrsken (TEST)", faults: () => ({}), certDays: (d) => 41 - d, domainDays: (d) => 300 - d },
  { folder: "kuura", client: "Kuura (TEST)", faults: (d) => (d === 12 || d === 13 ? { form: 500 } : {}), certDays: renewed, domainDays: (d) => 180 - d },
  { folder: "wikar-holm", client: "Wikar & Holm (TEST)", faults: (d) => (d === 8 ? { missing: ["/kontakt/"] } : {}), certDays: renewed, domainDays: (d) => 400 - d, field: true },
  {
    folder: "linden",
    client: "Linden (TEST)",
    // Someone edits the live home page outside Studio OS and adds a photo with no text for screen readers.
    faults: (d) => (d >= 20 ? { replace: { "/": (html) => html.replace("</main>", '<img src="/fonts/none.jpg" width="10" height="10"></main>') } } : {}),
    certDays: renewed,
    domainDays: (d) => 500 - d,
  },
  { folder: "koivuranta", client: "Koivuranta (TEST)", faults: () => ({}), certDays: renewed, domainDays: () => null },
];

it("runs a month of upkeep on the proof sites", async () => {
  if (!existsSync(path.join(OUT, "kivela"))) throw new Error("Run npm run proof:build first.");
  mkdirSync(TO, { recursive: true });
  const browser: Browser = await chromium.launch({ executablePath: CHROME });
  const timings: { site: string; proofMs: number[]; dailyMs: number[]; pages: number; links: number }[] = [];
  const attention: Attention[] = [];
  const state = await Promise.all(
    SCENARIOS.map(async (s) => {
      const root = path.join(OUT, s.folder);
      const host = await serveSite(root);
      const html = readFileSync(path.join(root, "index.html"), "utf8");
      const site: PublishedSite = {
        id: s.folder,
        client: s.client,
        locale: (/<html lang="(fi|sv|en)"/.exec(html)?.[1] ?? "sv") as Locale,
        url: host.origin,
        domain: `${s.folder}.test`,
        manifest: manifestOf(root),
        formAction: "/api/contact",
      };
      return { s, site, host, history: [] as { check: DailyCheck; proof: ProofRun | null }[], proof: null as ProofRun | null, proven: "" };
    }),
  );

  try {
    for (let d = 1; d <= DAYS; d++) {
      const perSite = [];
      for (const st of state) {
        const faults = st.s.faults(d);
        for (const key of Object.keys(st.host.faults) as (keyof Faults)[]) delete st.host.faults[key];
        Object.assign(st.host.faults, faults);
        const probe: Probe = { fetch, certDays: async () => st.s.certDays(d), domainDays: async () => st.s.domainDays(d), day: () => day(d) };
        const check = await dailyCheck(st.site, probe);
        let timing = timings.find((t) => t.site === st.s.folder);
        if (!timing) timings.push((timing = { site: st.s.folder, proofMs: [], dailyMs: [], pages: check.pages.length, links: check.linksChecked }));
        timing.dailyMs.push(check.tookMs);
        // The proof is measured on the first day, and again when the live pages are no longer the proven ones.
        const changed = check.changedPages.join(",");
        if (!st.proof || changed !== st.proven) {
          const proof = await proveSite(st.site, st.host.origin, browser, { links: { checked: check.linksChecked, broken: check.brokenLinks.length }, heaviestPageBytes: check.heaviestPageBytes, now: new Date(`${day(d)}T05:00:00Z`) });
          // A changed live page is proven as it is now, so the card never shows a version nobody serves.
          st.proof = proof;
          st.proven = changed;
          timing.proofMs.push(proof.tookMs);
        }
        st.history.push({ check, proof: st.proof });
        perSite.push({ siteId: st.site.id, findings: findings(st.site, st.history) });
      }
      attention.push(attentionToday(day(d), perSite));
    }

    // The studio's morning list for every day; the busiest and the last are kept as pages.
    writeFileSync(path.join(TO, "attention-days.txt"), attention.map(attentionText).join("\n\n---\n\n"));
    const busiest = attention.reduce((a, b) => (b.act.length > a.act.length ? b : a));
    writeFileSync(path.join(TO, `attention-${busiest.day}.html`), attentionHtml(busiest));
    writeFileSync(path.join(TO, `attention-${attention.at(-1)!.day}.html`), attentionHtml(attention.at(-1)!));

    const months = [];
    for (const st of state) {
      const field = st.s.field ? vitalsFromPageSpeed(pagespeedField) : null;
      const outcome = monthUpkeep({ site: { ...st.site, url: `https://${st.site.domain}` }, studio: "Axivo (TEST)", month: `${MONTH}-01`, days: st.history, field, forms: 3, formsBefore: 2, published: [], portalUrl: null });
      writeFileSync(path.join(TO, `${st.s.folder}-report-${MONTH}.txt`), `${outcome.report.subject}\n\n${outcome.report.text}\n`);
      if (outcome.card) writeFileSync(path.join(TO, `${st.s.folder}-proof-card.html`), `<!doctype html><meta charset="utf-8"><title>Proof card</title>${proofCardHtml(outcome.card)}`);
      writeFileSync(path.join(TO, `${st.s.folder}-proof.json`), JSON.stringify({ card: outcome.card, proof: st.proof, hold: outcome.hold, summary: outcome.summary }, null, 2));
      months.push({ site: st.s.folder, locale: st.site.locale, hold: outcome.hold, summary: outcome.summary });
    }

    // Loopback answers in a few ms; a live host does not. One more pass with 120 ms added to every request models it.
    const LATENCY_MS = 120;
    const slow = (async (input: RequestInfo | URL, init?: RequestInit) => {
      await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
      return fetch(input, init);
    }) as typeof fetch;
    const modelled: { site: string; ms: number; requests: number }[] = [];
    for (const st of state) {
      for (const key of Object.keys(st.host.faults) as (keyof Faults)[]) delete st.host.faults[key];
      let requests = 0;
      const counted = ((input: RequestInfo | URL, init?: RequestInit) => ((requests += 1), slow(input, init))) as typeof fetch;
      const check = await dailyCheck(st.site, { fetch: counted, certDays: async () => 60, domainDays: async () => 200, day: () => day(DAYS) });
      modelled.push({ site: st.s.folder, ms: check.tookMs, requests });
    }

    const all = timings.flatMap((t) => t.dailyMs);
    const proofs = timings.flatMap((t) => t.proofMs);
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const result = {
      ranAt: new Date().toISOString(),
      sites: state.length,
      days: DAYS,
      dailyChecks: all.length,
      dailyMs: { median: median(all), max: Math.max(...all), perSite: timings.map((t) => ({ site: t.site, pages: t.pages, links: t.links, median: median(t.dailyMs) })) },
      modelledLive: { latencyMsPerRequest: LATENCY_MS, perSite: modelled },
      proofRuns: proofs.length,
      proofMs: { median: median(proofs), max: Math.max(...proofs), perSite: timings.map((t) => ({ site: t.site, runs: t.proofMs })) },
      daysWithSomethingToDo: attention.filter((a) => a.act.length).length,
      newItemsInMonth: attention.reduce((sum, a) => sum + a.act.filter((f) => f.since === a.day).length, 0),
      reportsHeld: months.filter((m) => m.hold.length).map((m) => ({ site: m.site, why: m.hold })),
      months,
    };
    writeFileSync(path.join(TO, "summary.json"), JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ...result, months: undefined }, null, 2));

    // What the planted month must show.
    expect(result.reportsHeld.map((r) => r.site).sort()).toEqual(["linden", "norrsken"]);
    const caught = (folder: string, code: string) => attention.some((a) => a.act.some((f) => f.siteId === folder && f.code === code));
    expect(caught("lindqvist", "down")).toBe(true);
    expect(caught("kuura", "form")).toBe(true);
    expect(caught("wikar-holm", "broken-link")).toBe(true);
    expect(caught("norrsken", "certificate")).toBe(true);
    expect(caught("linden", "changed")).toBe(true);
    expect(caught("linden", "accessibility")).toBe(true);
    expect(attention[0].act).toEqual([]);
  } finally {
    await browser.close();
    await Promise.all(state.map((st) => st.host.close()));
  }
}, 600_000);
