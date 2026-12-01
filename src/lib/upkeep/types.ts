/**
 * Upkeep on autopilot: what a published site's daily check and its dated proof
 * record. Pure data, shared by the checks (src/server/upkeep), the monthly
 * report (src/lib/maintenance/report.ts) and the studio's attention list.
 */

export type Locale = "fi" | "sv" | "en";

/** A site as it was published: what the daily check compares the live site with. */
export interface PublishedSite {
  id: string;
  client: string;
  locale: Locale;
  /** https://… for a live site; http://127.0.0.1:… for a local fixture. */
  url: string;
  domain: string | null;
  /** Each page's path ("/", "/contact/") and the sha256 of the HTML that was published there. */
  manifest: Record<string, string>;
  /** Where the published contact form posts, as written in its HTML; null when the site has none. */
  formAction: string | null;
}

/** One morning's look at a live site. HTTP only, so it runs in a Vercel function. */
export interface DailyCheck {
  siteId: string;
  /** YYYY-MM-DD in Helsinki. */
  day: string;
  home: { status: number | null; ms: number | null };
  pages: { path: string; status: number | null; ms: number | null; bytes: number }[];
  /** Links between the site's own pages and files that lead nowhere. */
  brokenLinks: { from: string; href: string; status: number | null }[];
  /** Internal links followed. */
  linksChecked: number;
  /** Pages whose live HTML is not what was published: the dated proof no longer covers them. */
  changedPages: string[];
  /** The heaviest page with its own CSS, fonts and images, in bytes. */
  heaviestPageBytes: number;
  certDaysLeft: number | null;
  /** Null when the registry does not tell (no free RDAP for the domain's ending). */
  domainDaysLeft: number | null;
  form: { action: string; status: number | null; ok: boolean; moved: boolean } | null;
  /** How long the whole check took, in ms. */
  tookMs: number;
}

/** Google's thresholds for a good and a poor experience (web.dev/vitals). */
export const VITALS_LIMITS = {
  lcpMs: { good: 2500, poor: 4000 },
  inpMs: { good: 200, poor: 500 },
  cls: { good: 0.1, poor: 0.25 },
} as const;

/** Speed as visitors or a lab saw it. Field data is preferred; most small sites have none. */
export interface Vitals {
  source: "field-url" | "field-origin" | "lab";
  /** 75th percentile for field data; the measured value for lab. */
  lcpMs: number | null;
  inpMs: number | null;
  cls: number | null;
  /** Lighthouse performance score 0–100, when a Lighthouse run gave one. */
  performance: number | null;
}

/** A dated measurement of one published version in a real browser: the proof behind the card. */
export interface ProofRun {
  siteId: string;
  /** sha256 over the manifest: which published version this proves. */
  version: string;
  measuredAt: string;
  pages: number;
  widths: number[];
  axe: { version: string; violations: number; rules: Record<string, number> };
  lab: Vitals & { transferBytes: number; profile: string };
  linksChecked: number;
  brokenLinks: number;
  /** The heaviest page with its own files, as the daily check weighs it, when this was proven. */
  heaviestPageBytes: number;
  tookMs: number;
}

/** What needs a person, from one site's check. `act` reaches the studio today; `watch` waits for the month's summary. */
export interface Finding {
  siteId: string;
  client: string;
  code:
    | "down"
    | "slow"
    | "page-error"
    | "broken-link"
    | "certificate"
    | "domain"
    | "domain-unknown"
    | "form"
    | "form-moved"
    | "changed"
    | "accessibility"
    | "weight"
    | "speed";
  severity: "act" | "watch";
  /** One line for the studio, in English like the rest of Studio OS. */
  message: string;
  /** The first day of the current run of days with this finding. */
  since: string;
}
