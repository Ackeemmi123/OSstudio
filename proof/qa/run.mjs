#!/usr/bin/env node
/**
 * QA of the built sites, with a report per site in proof/out/reports.
 *
 *   npm run proof:build
 *   npm run proof:qa            # every site
 *   npm run proof:qa lindqvist  # one site
 *
 * Exits with 1 if any site fails. A warning (a home headline of more than three
 * lines on a phone) is shown and reported, and fails nothing.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { runQa, WIDTHS } from "./qa.mjs";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "../out");
if (!existsSync(out)) {
  console.error("Nothing built yet. Run npm run proof:build first.");
  process.exit(1);
}
const reports = path.join(out, "reports");
const names = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(out).filter((name) => existsSync(path.join(out, name, "404.html")));
/** "4" for a site in one language, "4 (fi 4, sv 3)" for one in several. */
const headline = (lines = {}) => {
  const each = Object.entries(lines);
  if (!each.length) return "none";
  const most = Math.max(...each.map(([, count]) => count));
  return each.length > 1 ? `${most} (${each.map(([lang, count]) => `${lang} ${count}`).join(", ")})` : String(most);
};
const escape = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;");

const browser = await chromium.launch({ channel: "chrome" });
let failed = false;
for (const name of names) {
  const factsFile = path.join(out, `${name}.facts.json`);
  const confirmedFacts = existsSync(factsFile) ? JSON.parse(readFileSync(factsFile, "utf8")) : [];
  const shotsTo = path.join(reports, name);
  mkdirSync(shotsTo, { recursive: true });
  const { failures, warnings, measures } = await runQa(path.join(out, name), { confirmedFacts, shotsTo, browser });
  failed ||= failures.length > 0;
  writeFileSync(path.join(reports, `${name}.json`), JSON.stringify({ name, widths: WIDTHS, measures, failures, warnings }, null, 2));
  const shots = readdirSync(shotsTo).filter((file) => file.endsWith(".jpg")).sort();
  writeFileSync(
    path.join(reports, `${name}.html`),
    `<!doctype html><meta charset="utf-8"><title>QA: ${escape(name)}</title><style>body{font:15px/1.5 system-ui;margin:2rem;max-width:80rem}td,th{border-bottom:1px solid #ccc;padding:.3rem .6rem;text-align:left}img{width:220px;border:1px solid #ccc;margin:.25rem;vertical-align:top}</style><h1>${escape(name)}: ${failures.length ? `${failures.length} failed` : "passed"}</h1><p>${measures.pages} pages at ${WIDTHS.join(", ")} px. Largest page without photos: ${Math.round(measures.largestWithoutImages / 1000)} KB. Jump when the fonts arrive: ${measures.fontSwap ?? 0}. Lines of the home headline at 390 px: ${escape(headline(measures.headlineLines))}.</p>${[["failed", failures], ["worth a look", warnings]].map(([what, found]) => (found.length ? `<table><caption>${found.length} ${what}</caption><tr><th>Check</th><th>Where</th><th>Detail</th></tr>${found.map((f) => `<tr><td>${escape(f.check)}</td><td>${escape(f.where)}</td><td>${escape(f.detail)}</td></tr>`).join("")}</table>` : "")).join("")}<p>${shots.map((shot) => `<a href="${name}/${shot}"><img src="${name}/${shot}" alt="${shot}" loading="lazy"></a>`).join("")}</p>`,
  );
  console.log(`${failures.length ? "FAIL" : "pass"}  ${name}  (${measures.pages} pages, ${Math.round(measures.largestWithoutImages / 1000)} KB without photos, font jump ${measures.fontSwap ?? 0}, headline lines ${headline(measures.headlineLines)})`);
  for (const warning of warnings) console.log(`      warn  ${warning.check}  ${warning.where}  ${warning.detail}`);
  for (const failure of failures.slice(0, 12)) console.log(`      ${failure.check}  ${failure.where}  ${failure.detail}`);
  if (failures.length > 12) console.log(`      and ${failures.length - 12} more`);
}
await browser.close();
process.exit(failed ? 1 : 0);
