import { describe, expect, it } from "vitest";
import type { PageRead, SiteMeasures } from "./judge";
import { VISION_CHECK_IDS, VISION_SCHEMA, buildVisionRequest, parseVisionVerdict, runVisionStep, stubVisionReviewer, visionFindings } from "./vision";

const box = { x: 0, y: 0, w: 10, h: 10 };
const read = { headline: { text: "Bread from the oven at seven", words: 6, characters: 28, lines: 2, box }, photos: [{ key: "a", host: "127.0.0.1", alt: "A baker at the oven", hiddenFromReaders: false, inHero: true, caption: "", shape: null, visible: true, firstScreenShare: 0.3, box }], overlaps: [{ text: "Fresh daily", box }], facts: [{ text: "Since 1998", box }] } as unknown as PageRead;
const measures = { site: "invented-cafe", design: "cafe", phone: read, wide: read, small: read, moving: read, firstLoad: { localBytes: 0, photoBytesEstimated: 0, photoRequests: 0, cls: 0 }, noScriptTextLength: 0, previous: { site: "older-cafe", similarity: 1 } } as SiteMeasures;

describe("the vision step", () => {
  it("keeps its answer schema under 1,000 characters", () => {
    expect(JSON.stringify(VISION_SCHEMA).length).toBeLessThan(1000);
  });

  it("sends the screenshots, the previous site of the direction, and the measured hints", () => {
    const request = buildVisionRequest(measures, "/tmp/review/invented-cafe");
    expect(request.images.map((image) => image.path)).toEqual(["/tmp/review/invented-cafe/390-first.jpg", "/tmp/review/invented-cafe/1440-first.jpg", "/tmp/review/invented-cafe/1440-full.jpg", "/tmp/review/invented-cafe/390-full.jpg", "/tmp/review/older-cafe/1440-first.jpg"]);
    expect(request.prompt).toContain('Home headline: "Bread from the oven at seven"');
    expect(request.prompt).toContain('"Fresh daily"');
    for (const id of VISION_CHECK_IDS) expect(request.prompt).toContain(`${id}:`);
  });

  it("reads a model's answer, fills what it left out with unsure, and drops unknown checks", () => {
    const verdict = parseVisionVerdict('```json\n{"checks":[{"id":"people-photo","verdict":"fail","why":"Only bread, no people.","fix":"Add a photo of the bakers at work."},{"id":"made-up","verdict":"pass","why":"x"}],"facts":["Since 1998"]}\n```');
    expect(verdict.checks).toHaveLength(VISION_CHECK_IDS.length);
    expect(verdict.checks.find((c) => c.id === "people-photo")).toEqual({ id: "people-photo", verdict: "fail", why: "Only bread, no people.", fix: "Add a photo of the bakers at work." });
    expect(verdict.checks.find((c) => c.id === "photo-tone")?.verdict).toBe("unsure");
    expect(verdict.facts).toEqual(["Since 1998"]);
  });

  it("turns a broken answer or a failing call into unsure, never a pass", async () => {
    const request = buildVisionRequest(measures, "/tmp/x");
    const garbage = await runVisionStep(request, async () => "I think the site looks great!");
    expect(garbage.error).toBeTruthy();
    expect(garbage.checks.every((c) => c.verdict === "unsure")).toBe(true);
    const down = await runVisionStep(request, async () => {
      throw new Error("401 invalid key");
    });
    expect(down.checks[0].why).toContain("401 invalid key");
    expect(visionFindings(down).every((f) => f.status === "ask")).toBe(true);
  });

  it("stubs the model: unsure about everything, so nothing passes or blocks", async () => {
    const verdict = await runVisionStep(buildVisionRequest(measures, "/tmp/x"), stubVisionReviewer);
    expect(verdict.error).toBeUndefined();
    const findings = visionFindings(verdict);
    expect(findings).toHaveLength(VISION_CHECK_IDS.length);
    expect(findings.every((f) => f.status === "ask" && f.gate === "warn")).toBe(true);
  });

  it("lets a model fail a check with a warning, and never pass the facts on its own", () => {
    const findings = visionFindings(parseVisionVerdict(JSON.stringify({ checks: [{ id: "headline-promise", verdict: "fail", why: "It is only the name.", fix: "Say what the visitor gets." }, { id: "three-facts", verdict: "pass", why: "Three found." }], facts: ["Since 1998", "12 bakers", "Member of the bakers' guild"] })));
    expect(findings.find((f) => f.check === "headline-promise")).toMatchObject({ status: "fail", gate: "warn", fix: "Say what the visitor gets." });
    const facts = findings.find((f) => f.check === "three-facts")!;
    expect(facts.status).toBe("ask");
    expect(facts.value).toContain('"12 bakers"');
  });
});
