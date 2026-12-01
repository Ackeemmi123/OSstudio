import { VITALS_LIMITS, type Vitals } from "./types";

type Metric = { percentile?: number; category?: string };
type Experience = { metrics?: Record<string, Metric>; origin_fallback?: boolean; initial_url?: string; id?: string; overall_category?: string } | undefined;

/** The part of a PageSpeed Insights v5 answer this reads: real visitors (CrUX) and the lab run. */
export interface PageSpeedBody {
  loadingExperience?: Experience;
  originLoadingExperience?: Experience;
  lighthouseResult?: { categories?: Record<string, { score?: number | null }>; audits?: Record<string, { numericValue?: number }> };
}

function field(experience: Experience): Pick<Vitals, "lcpMs" | "inpMs" | "cls"> | null {
  const metrics = experience?.metrics;
  const lcp = metrics?.LARGEST_CONTENTFUL_PAINT_MS?.percentile;
  if (typeof lcp !== "number") return null;
  const inp = metrics?.INTERACTION_TO_NEXT_PAINT?.percentile;
  // CrUX gives layout shift times 100 (5 means 0.05).
  const cls = metrics?.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile;
  return { lcpMs: lcp, inpMs: typeof inp === "number" ? inp : null, cls: typeof cls === "number" ? cls / 100 : null };
}

/**
 * Speed from one PageSpeed answer: real visitors of the page when Google has
 * enough of them, else of the whole site, else the lab run. A small local
 * firm's site usually has no field data, and then the lab is all there is.
 */
export function vitalsFromPageSpeed(body: PageSpeedBody): Vitals | null {
  const score = body.lighthouseResult?.categories?.performance?.score;
  const performance = typeof score === "number" ? Math.round(score * 100) : null;
  const page = body.loadingExperience?.origin_fallback ? null : field(body.loadingExperience);
  if (page) return { source: "field-url", ...page, performance };
  const origin = field(body.originLoadingExperience) ?? (body.loadingExperience?.origin_fallback ? field(body.loadingExperience) : null);
  if (origin) return { source: "field-origin", ...origin, performance };
  const audits = body.lighthouseResult?.audits;
  const lcp = audits?.["largest-contentful-paint"]?.numericValue;
  if (typeof lcp !== "number") return null;
  const cls = audits?.["cumulative-layout-shift"]?.numericValue;
  return { source: "lab", lcpMs: Math.round(lcp), inpMs: null, cls: typeof cls === "number" ? Math.round(cls * 1000) / 1000 : null, performance };
}

/** "good", "needs-improvement" or "poor" on Google's scale; null when not measured. */
export function rate(metric: keyof typeof VITALS_LIMITS, value: number | null): "good" | "needs-improvement" | "poor" | null {
  if (value === null) return null;
  const { good, poor } = VITALS_LIMITS[metric];
  return value <= good ? "good" : value <= poor ? "needs-improvement" : "poor";
}

/** Whether every measured vital is good: the claim a proof card may make. */
export function allGood(vitals: Vitals): boolean {
  const rated = [rate("lcpMs", vitals.lcpMs), rate("inpMs", vitals.inpMs), rate("cls", vitals.cls)].filter((r) => r !== null);
  return rated.length > 0 && rated.every((r) => r === "good");
}
