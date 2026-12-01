import type { DailyCheck, Finding, ProofRun, PublishedSite } from "./types";
import { rate } from "./vitals";

/**
 * When a check needs a person. Vercel renews a certificate about 30 days before
 * it runs out, so fewer than 21 days left means the renewal has failed.
 */
export const LIMITS = {
  slowMs: 3000,
  certActDays: 21,
  domainActDays: 30,
  domainWatchDays: 60,
  /** A page may grow this much over its proven weight before someone looks. */
  weightGrowth: 0.2,
};

type Draft = Omit<Finding, "since" | "siteId" | "client">;

/** What one morning's check says, before history: each finding with its severity. */
export function judge(check: DailyCheck, proof: ProofRun | null): Draft[] {
  const found: Draft[] = [];
  const { home } = check;
  // A site that is down is told as that alone: its pages, links and form fail with it.
  if (home.status === null || home.status >= 400) return [{ code: "down", severity: "act", message: home.status === null ? "The site does not answer." : `The home page answers with error ${home.status}.` }];
  if (home.ms !== null && home.ms > LIMITS.slowMs) found.push({ code: "slow", severity: "watch", message: `The home page took ${(home.ms / 1000).toFixed(1)} s to answer.` });
  // A page that fails and is linked to is told once, as a broken link.
  const failing = check.pages.filter((p) => p.path !== "/" && (p.status === null || p.status >= 400) && !check.brokenLinks.some((b) => b.href === p.path));
  if (failing.length) found.push({ code: "page-error", severity: "act", message: `${failing.length} page${failing.length > 1 ? "s" : ""} fail: ${failing.map((p) => `${p.path} (${p.status ?? "no answer"})`).join(", ")}.` });
  if (check.brokenLinks.length) {
    const first = check.brokenLinks[0];
    found.push({ code: "broken-link", severity: "act", message: `${check.brokenLinks.length} broken internal link${check.brokenLinks.length > 1 ? "s" : ""}, e.g. ${first.href} on ${first.from}.` });
  }
  if (check.certDaysLeft === null) found.push({ code: "certificate", severity: "act", message: "The certificate is missing or not valid." });
  else if (check.certDaysLeft < LIMITS.certActDays) found.push({ code: "certificate", severity: "act", message: `The certificate runs out in ${check.certDaysLeft} days and has not renewed.` });
  if (check.domainDaysLeft !== null) {
    if (check.domainDaysLeft < LIMITS.domainActDays) found.push({ code: "domain", severity: "act", message: `The domain runs out in ${check.domainDaysLeft} days. Make sure the client renews it.` });
    else if (check.domainDaysLeft < LIMITS.domainWatchDays) found.push({ code: "domain", severity: "watch", message: `The domain runs out in ${check.domainDaysLeft} days.` });
  }
  if (check.form) {
    if (!check.form.ok) found.push({ code: "form", severity: "act", message: `The contact form's endpoint ${check.form.action} ${check.form.status === null ? "does not answer" : `answers ${check.form.status}`}.` });
    if (check.form.moved) found.push({ code: "form-moved", severity: "act", message: `The contact form no longer posts to ${check.form.action}.` });
  }
  if (check.changedPages.length) found.push({ code: "changed", severity: "act", message: `${check.changedPages.length} live page${check.changedPages.length > 1 ? "s differ" : " differs"} from what was published (${check.changedPages.slice(0, 3).join(", ")}). The proof must be measured again.` });
  if (proof) {
    if (proof.axe.violations > 0) found.push({ code: "accessibility", severity: "act", message: `${proof.axe.violations} automated accessibility error${proof.axe.violations > 1 ? "s" : ""} (${Object.keys(proof.axe.rules).join(", ")}).` });
    if (proof.heaviestPageBytes > 0 && check.heaviestPageBytes > proof.heaviestPageBytes * (1 + LIMITS.weightGrowth)) found.push({ code: "weight", severity: "watch", message: `The heaviest page weighs ${Math.round(check.heaviestPageBytes / 1000)} KB, over ${Math.round(LIMITS.weightGrowth * 100)} % above its proven ${Math.round(proof.heaviestPageBytes / 1000)} KB.` });
    if (rate("lcpMs", proof.lab.lcpMs) === "poor" || rate("cls", proof.lab.cls) === "poor") found.push({ code: "speed", severity: "act", message: "The measured speed is poor on Google's scale." });
  }
  return found;
}

/** Each of today's findings with the first day of its current run, from the site's earlier checks (oldest first). */
export function findings(site: Pick<PublishedSite, "id" | "client">, history: { check: DailyCheck; proof: ProofRun | null }[]): Finding[] {
  if (!history.length) return [];
  const days = history.map(({ check, proof }) => ({ day: check.day, codes: new Set(judge(check, proof).map((d) => d.code)) }));
  const today = history[history.length - 1];
  return judge(today.check, today.proof).map((draft) => {
    let since = today.check.day;
    for (let i = days.length - 2; i >= 0 && days[i].codes.has(draft.code); i--) since = days[i].day;
    return { ...draft, siteId: site.id, client: site.client, since };
  });
}

/** Whether a day counts as "up" for the monthly report: the home page answered. */
export const wasUp = (check: DailyCheck) => check.home.status !== null && check.home.status < 400;
