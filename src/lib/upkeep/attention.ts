import type { Finding } from "./types";

/** The order a person works in: a site that is down before a form, before a certificate, and so on. */
const ORDER: Finding["code"][] = ["down", "form", "form-moved", "page-error", "certificate", "domain", "changed", "accessibility", "broken-link", "speed", "slow", "weight", "domain-unknown"];

export interface Attention {
  day: string;
  /** What needs a person today, most urgent first. */
  act: Finding[];
  /** Worth knowing, not urgent: goes to the month's summary. */
  watch: Finding[];
  sites: number;
  /** Sites with nothing to do. */
  allWell: number;
}

/** Across every client: only what needs a person today. */
export function attentionToday(day: string, perSite: { siteId: string; findings: Finding[] }[]): Attention {
  const all = perSite.flatMap((s) => s.findings);
  const sort = (list: Finding[]) => [...list].sort((a, b) => ORDER.indexOf(a.code) - ORDER.indexOf(b.code) || a.since.localeCompare(b.since) || a.client.localeCompare(b.client));
  const act = sort(all.filter((f) => f.severity === "act"));
  return {
    day,
    act,
    watch: sort(all.filter((f) => f.severity === "watch")),
    sites: perSite.length,
    allWell: perSite.filter((s) => !s.findings.some((f) => f.severity === "act")).length,
  };
}

const days = (since: string, day: string) => Math.round((Date.parse(day) - Date.parse(since)) / 86_400_000) + 1;
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The morning list as plain text, for an e-mail or a terminal. */
export function attentionText(a: Attention): string {
  const head = a.act.length ? `${a.act.length} thing${a.act.length > 1 ? "s" : ""} to do today, ${a.day}. ${a.allWell} of ${a.sites} sites are all well.` : `Nothing to do today, ${a.day}. All ${a.sites} sites are well.`;
  const line = (f: Finding) => `- ${f.client}: ${f.message}${f.since < a.day ? ` (for ${days(f.since, a.day)} days)` : " (new today)"}`;
  return [head, "", ...a.act.map(line), ...(a.watch.length ? ["", "For the month's summary:", ...a.watch.map(line)] : [])].join("\n");
}

/** The same list as a page section, with no scripts. */
export function attentionHtml(a: Attention): string {
  const row = (f: Finding) => `<li><strong>${escape(f.client)}</strong> ${escape(f.message)} <span class="since">${f.since < a.day ? `for ${days(f.since, a.day)} days` : "new today"}</span></li>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Upkeep: today</title>
<style>:root{color-scheme:light dark;--ink:#1d1d1b;--muted:#5c5c57;--line:#d9d6cf;--bg:#faf9f6;--act:#a1260d;--ok:#2d6a3e}@media (prefers-color-scheme:dark){:root{--ink:#eceae4;--muted:#a8a59d;--line:#3a3935;--bg:#171715;--act:#ff8a70;--ok:#7fcf94}}body{font:15px/1.5 system-ui,sans-serif;color:var(--ink);background:var(--bg);margin:0;padding:24px 16px;max-width:46rem}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 16px;color:var(--muted)}ul{list-style:none;padding:0;margin:0 0 24px}li{border-top:1px solid var(--line);padding:10px 0}li strong{display:block}.since{color:var(--muted);font-size:13px}.act li{border-left:3px solid var(--act);padding-left:10px}.ok{color:var(--ok)}h2{font-size:15px;margin:24px 0 8px}</style>
<h1>${a.act.length ? `${a.act.length} thing${a.act.length > 1 ? "s" : ""} to do today` : `<span class="ok">Nothing to do today</span>`}</h1>
<p>${escape(a.day)} · ${a.allWell} of ${a.sites} sites all well. Each was checked this morning: answering, pages, links, form, certificate, domain and whether the live pages are still the proven ones.</p>
${a.act.length ? `<ul class="act">${a.act.map(row).join("")}</ul>` : ""}
${a.watch.length ? `<h2>For the month's summary</h2><ul>${a.watch.map(row).join("")}</ul>` : ""}
</html>`;
}
