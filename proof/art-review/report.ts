import type { Finding, Review } from "@/lib/design-review/judge";

/**
 * The art-director review as the studio would read it: a summary table, and per site the
 * panel Studio OS would show above "Make a draft link" (a design, drawn in the proof's
 * report, not wired into Studio OS).
 */
const escape = (value: unknown) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const VERDICT = { blocked: "Fix before the draft link", warnings: "Draft link ready, with warnings", clear: "Draft link ready" } as const;

function finding(f: Finding) {
  const crop = f.evidence?.crop ? `<a href="${escape(f.evidence.crop)}"><img src="${escape(f.evidence.crop)}" alt="Evidence for ${escape(f.check)} at ${f.evidence.width} px" loading="lazy"></a>` : "";
  return `<li class="f ${f.status} ${f.gate}"><div><b>${escape(f.rule)}</b> <span class="tag">${f.status === "fail" ? (f.gate === "block" ? "blocks" : "warns") : f.status === "ask" ? "ask" : "ok"}</span><p class="v">${escape(f.value)}</p>${f.fix ? `<p class="fix">Change: ${escape(f.fix)}</p>` : ""}${f.ask ? `<p class="ask">To confirm: ${escape(f.ask)}</p>` : ""}</div>${crop}</li>`;
}

function panel(review: Review) {
  const fails = review.findings.filter((f) => f.status === "fail");
  const blocks = fails.filter((f) => f.gate === "block");
  const asks = review.findings.filter((f) => f.status === "ask");
  const passes = review.findings.filter((f) => f.status === "pass");
  return `<section class="panel" id="${escape(review.site)}">
<header><div><h2>${escape(review.site)} <small>${escape(review.design)}</small></h2><p>Art director review: <b>${review.score}/100</b> on ${review.measured.applicable} measured checks · ${escape(VERDICT[review.verdict])}${blocks.length ? ` (${blocks.length} blocking)` : ""}</p></div>
<div class="act"><button ${review.verdict === "blocked" ? "disabled" : ""}>Make a draft link</button>${review.verdict === "blocked" ? `<a href="#${escape(review.site)}">Send anyway, with a reason</a>` : ""}</div></header>
${fails.length ? `<h3>${fails.length} to change</h3><ul>${fails.map(finding).join("")}</ul>` : ""}
${asks.length ? `<details><summary>${asks.length} for the vision model or a person</summary><ul>${asks.map(finding).join("")}</ul></details>` : ""}
<details><summary>${passes.length} passed</summary><ul>${passes.map(finding).join("")}</ul></details>
</section>`;
}

export function reportPage(reviews: Review[]) {
  const rows = reviews
    .map((r) => `<tr><td><a href="#${escape(r.site)}">${escape(r.site)}</a></td><td>${escape(r.design)}</td><td>${r.score}</td><td>${escape(VERDICT[r.verdict])}</td><td>${r.findings.filter((f) => f.status === "fail").map((f) => `<span class="${f.gate}">${escape(f.check)}</span>`).join(" ")}</td></tr>`)
    .join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Art director review</title><style>
:root{--ink:#1d1d1b;--sub:#66645e;--line:#dedbd3;--bg:#f7f6f2;--card:#fff;--block:#9b1c1c;--warn:#8a5a00;--ok:#2f6b3a}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,sans-serif}main{max-width:72rem;margin:0 auto;padding:24px 16px}
h1{font-size:20px;font-weight:600;margin:0 0 4px}table{border-collapse:collapse;width:100%;background:var(--card);margin:16px 0 32px}td,th{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top;font-size:13px}
td span{display:inline-block;margin:0 4px 2px 0;padding:0 6px;border:1px solid var(--line)}td span.block{color:var(--block);border-color:var(--block)}
.panel{background:var(--card);border:1px solid var(--line);padding:16px;margin:0 0 20px}.panel header{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}
.panel h2{font-size:16px;font-weight:600;margin:0}.panel h2 small{font-weight:400;color:var(--sub)}.panel h3{font-size:14px;font-weight:600;margin:16px 0 4px}
.act{display:flex;flex-direction:column;gap:4px;align-items:flex-end}button{font:inherit;padding:6px 14px;border:0;background:var(--ink);color:#fff}button:disabled{background:#bbb7ad}
ul{list-style:none;padding:0;margin:0}.f{display:flex;justify-content:space-between;gap:16px;border-top:1px solid var(--line);padding:10px 0}.f p{margin:2px 0}.v{color:var(--sub)}.fix{color:var(--ink)}.ask{color:var(--warn)}
.f img{max-width:240px;max-height:160px;border:1px solid var(--line);object-fit:contain;flex:none}.tag{font-size:12px;padding:0 6px;border:1px solid currentColor}
.fail.block .tag{color:var(--block)}.fail.warn .tag{color:var(--warn)}.ask .tag{color:var(--warn)}.pass .tag{color:var(--ok)}summary{cursor:pointer;margin-top:10px;color:var(--sub)}
@media (max-width:640px){.f{flex-direction:column}.act{align-items:flex-start}}</style>
<main><h1>Art director review of ${reviews.length} proof sites</h1><p>Measured in Chrome at 320, 390 and 1440 px against the design study's checklist (29.11.2026). The score counts measured checks only. The vision step is a stub; its questions are listed, never scored. Photos are stock in the proof and are reported, not failed; their weight is estimated.</p>
<table><tr><th>Site</th><th>Direction</th><th>Score</th><th>Verdict</th><th>Failed checks (red blocks)</th></tr>${rows}</table>
${reviews.map(panel).join("\n")}</main></html>`;
}

export function summaryTable(reviews: Review[]) {
  const lines = ["| Site | Direction | Score | Verdict | Failed (blocking in bold) |", "|---|---|---|---|---|"];
  for (const r of reviews) lines.push(`| ${r.site} | ${r.design} | ${r.score} | ${r.verdict} | ${r.findings.filter((f) => f.status === "fail").map((f) => (f.gate === "block" ? `**${f.check}**` : f.check)).join(", ")} |`);
  const count = (check: string) => reviews.filter((r) => r.findings.some((f) => f.check === check && f.status === "fail")).length;
  const checks = [...new Set(reviews.flatMap((r) => r.findings.filter((f) => f.status === "fail").map((f) => f.check)))].sort((a, b) => count(b) - count(a));
  lines.push("", "| Check | Sites failing |", "|---|---|", ...checks.map((check) => `| ${check} | ${count(check)} of ${reviews.length} |`));
  return lines.join("\n") + "\n";
}
