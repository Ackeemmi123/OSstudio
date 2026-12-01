/**
 * The judgement half of the art-director review: what a vision model is shown, asked and
 * must answer for the checks a program cannot measure (checklist.ts, kind "vision", and
 * the fact-finding half of "three-facts"). Only a stub answers here: no model is called.
 *
 * A real reviewer is a function from the request to the model's text. Whatever it
 * returns is parsed against a small schema; anything malformed becomes "unsure", so a
 * broken key or a bad answer can never pass or block a site. Model verdicts only warn.
 */
import path from "node:path";
import { CHECK_BY_ID } from "./checklist";
import type { Finding, SiteMeasures } from "./judge";

export const VISION_CHECK_IDS = ["headline-promise", "reads-fast", "text-over-subject", "photo-tone", "people-photo", "distinct-from-previous", "three-facts"] as const;
export type VisionCheckId = (typeof VISION_CHECK_IDS)[number];

/** The answer's shape, sent to the model as a JSON schema. Kept under 1,000 characters. */
export const VISION_SCHEMA = {
  type: "object",
  required: ["checks", "facts"],
  properties: {
    checks: {
      type: "array",
      items: {
        type: "object",
        required: ["id", "verdict", "why"],
        properties: {
          id: { enum: [...VISION_CHECK_IDS] },
          verdict: { enum: ["pass", "fail", "unsure"] },
          why: { type: "string", maxLength: 200 },
          fix: { type: "string", maxLength: 200 },
        },
      },
    },
    facts: { type: "array", maxItems: 5, items: { type: "string", maxLength: 120 } },
  },
} as const;

export const VISION_SYSTEM = `You are the art director of a two-person web studio in Helsinki. You review a client website before the client sees a draft. You judge only what you can see in the screenshots. The studio's taste: world-class and never generic, fitting the client's trade; no decoration that carries no content; the client's own photos; plain, specific words.

Answer with JSON only, matching the schema. For each check give "pass", "fail" or "unsure", one sentence of why that names what you see, and for a fail one concrete fix a designer can do in ten minutes. Say "unsure" when the screenshots do not show enough; never guess. Never comment on anything outside the listed checks.`;

export interface VisionImage {
  label: string;
  path: string;
  width: number;
}

export interface VisionRequest {
  site: string;
  system: string;
  prompt: string;
  images: VisionImage[];
  schema: typeof VISION_SCHEMA;
}

export interface VisionVerdict {
  checks: { id: VisionCheckId; verdict: "pass" | "fail" | "unsure"; why: string; fix?: string }[];
  facts: string[];
  error?: string;
}

/** The request for one site: five screenshots at most, and what was measured as hints. */
export function buildVisionRequest(m: SiteMeasures, shotsDir: string): VisionRequest {
  const shot = (file: string) => path.join(shotsDir, file);
  const images: VisionImage[] = [
    { label: "A. Phone, first screen (390×844)", path: shot("390-first.jpg"), width: 390 },
    { label: "B. Laptop, first screen (1440×900)", path: shot("1440-first.jpg"), width: 1440 },
    { label: "C. Laptop, whole home page (1440 wide, scaled down)", path: shot("1440-full.jpg"), width: 1440 },
    { label: "D. Phone, whole home page (390 wide, scaled down)", path: shot("390-full.jpg"), width: 390 },
  ];
  if (m.previous) images.push({ label: `E. The studio's previous site in the same direction (${m.previous.site}), laptop first screen`, path: path.join(path.dirname(shotsDir), m.previous.site, "1440-first.jpg"), width: 1440 });
  const p = m.phone;
  const photos = m.wide.photos.filter((photo) => photo.visible);
  const prompt = [
    `Site: ${m.site}. Design direction: ${m.design}.`,
    `Home headline: "${p.headline?.text ?? "(none)"}" (${p.headline?.words ?? 0} words, ${p.headline?.lines ?? 0} lines on a phone).`,
    `Photos on the page (alt texts): ${photos.map((photo) => `"${photo.alt ?? ""}"`).slice(0, 12).join("; ") || "none"}.`,
    `Text drawn over a photo: ${[...p.overlaps, ...m.wide.overlaps].map((o) => `"${o.text}"`).join("; ") || "none"}.`,
    `Fact-like statements in the first two phone screens: ${p.facts.map((fact) => `"${fact.text}"`).join("; ") || "none"}.`,
    "",
    "Checks:",
    `headline-promise: does the headline in A say what the visitor gets, not just the business name?`,
    `reads-fast: can a visitor get what A is about in under 3 seconds?`,
    `text-over-subject: in A and B, does any text sit over a face or the photo's main subject?`,
    `photo-tone: in C, do the photos share one consistent tone (light, colour, contrast)?`,
    `people-photo: in C, is there at least one photo of the business's own people?`,
    m.previous ? `distinct-from-previous: covering the logo and name, could B be mistaken for E?` : `distinct-from-previous: answer "unsure" (no previous site).`,
    `three-facts: are there three specific, checkable facts within the top two screens of D? List up to five, word for word, in "facts". A person will verify them.`,
  ].join("\n");
  return { site: m.site, system: VISION_SYSTEM, prompt, images, schema: VISION_SCHEMA };
}

/** The model's text as a verdict. Throws when it is not the schema's shape. */
export function parseVisionVerdict(text: string): VisionVerdict {
  const json = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")) as unknown;
  if (!json || typeof json !== "object") throw new Error("not an object");
  const { checks, facts } = json as { checks?: unknown; facts?: unknown };
  if (!Array.isArray(checks)) throw new Error("checks is not a list");
  const answered = new Map<VisionCheckId, VisionVerdict["checks"][number]>();
  for (const item of checks) {
    const { id, verdict, why, fix } = (item ?? {}) as Record<string, unknown>;
    if (!VISION_CHECK_IDS.includes(id as VisionCheckId)) continue;
    if (verdict !== "pass" && verdict !== "fail" && verdict !== "unsure") throw new Error(`bad verdict for ${String(id)}`);
    if (typeof why !== "string" || !why.trim()) throw new Error(`no reason for ${String(id)}`);
    answered.set(id as VisionCheckId, { id: id as VisionCheckId, verdict, why: why.slice(0, 200), ...(typeof fix === "string" && fix.trim() ? { fix: fix.slice(0, 200) } : {}) });
  }
  return {
    checks: VISION_CHECK_IDS.map((id) => answered.get(id) ?? { id, verdict: "unsure" as const, why: "The model gave no answer." }),
    facts: Array.isArray(facts) ? facts.filter((fact): fact is string => typeof fact === "string").slice(0, 5).map((fact) => fact.slice(0, 120)) : [],
  };
}

export type VisionReviewer = (request: VisionRequest) => Promise<string>;

/** Stands in for the model until a working key exists: unsure about everything. */
export const stubVisionReviewer: VisionReviewer = async () =>
  JSON.stringify({ checks: VISION_CHECK_IDS.map((id) => ({ id, verdict: "unsure", why: "No vision model is connected yet (stub)." })), facts: [] });

/** Runs the step and never throws: a failure is a verdict of "unsure" with the reason. */
export async function runVisionStep(request: VisionRequest, reviewer: VisionReviewer): Promise<VisionVerdict> {
  try {
    return parseVisionVerdict(await reviewer(request));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { checks: VISION_CHECK_IDS.map((id) => ({ id, verdict: "unsure", why: `The vision step failed: ${reason}` })), facts: [], error: reason };
  }
}

/** The model's verdicts as findings. They warn and never block; "three-facts" always goes to a person. */
export function visionFindings(verdict: VisionVerdict): Finding[] {
  return verdict.checks.map((c) => {
    const rule = CHECK_BY_ID.get(c.id)!.rule;
    const status = c.verdict === "fail" ? "fail" : c.verdict === "pass" && c.id !== "three-facts" ? "pass" : "ask";
    const facts = c.id === "three-facts" && verdict.facts.length ? ` Found: ${verdict.facts.map((fact) => `"${fact}"`).join("; ")}.` : "";
    return { check: c.id, rule, status, gate: "warn" as const, value: `Model: ${c.why}${facts}`, fix: status === "fail" ? (c.fix ?? "") : "", ...(status === "ask" ? { ask: c.id === "three-facts" ? "Are these facts true and checkable?" : CHECK_BY_ID.get(c.id)!.how } : {}) };
  });
}
