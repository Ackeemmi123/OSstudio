import { describe, expect, it } from "vitest";
import { DESIGN_CHECKS } from "./checklist";
import { judge, sequenceSimilarity, type PageRead, type SiteMeasures } from "./judge";

const box = { x: 0, y: 0, w: 100, h: 40 };

/** A page that passes every measured check, to break one thing at a time. */
function page(width: number, over: Partial<PageRead> = {}): PageRead {
  return {
    width,
    height: 844,
    pageHeight: 4000,
    headline: { text: "Bread from the oven at seven", words: 6, characters: 28, lines: 2, box },
    italicEndings: [],
    heroButtons: [{ text: "Order", filled: true, box }],
    mainAction: { text: "Order", box },
    reachable: { half: "Order", end: "Order" },
    photos: Array.from({ length: 6 }, (_, i) => ({ key: `site/photo-${i}.jpg`, host: "127.0.0.1", alt: "A baker at the oven", hiddenFromReaders: false, inHero: i === 0, caption: i === 0 ? "" : "Morning bake, Kallio", shape: null, visible: true, firstScreenShare: i === 0 ? 0.3 : 0, box })),
    altMissing: [],
    families: ["serif one", "sans two"],
    smallText: [],
    smallTextCount: 0,
    bodyText: [{ text: "Body", size: 18, lines: 4, perLine: width > 800 ? 62 : 36, box }],
    headingWeights: [{ tag: "h2", text: "Five words in this heading", weight: 500, box }],
    thinGiant: [],
    hueGroups: [{ h: 15, share: 1, rgb: "rgb(160, 67, 42)", where: ["a.button"] }],
    actionColour: { rgb: "rgb(160, 67, 42)", h: 13, saturated: true },
    shapes: [],
    facts: [],
    walkIn: { phone: false, address: true, hours: true },
    footer: { found: true, phone: true, email: true, address: true, businessId: true, membership: false, box },
    popups: [],
    longMotion: [],
    scrollLinked: 0,
    animationsRunning: 0,
    faded: [],
    overlaps: [],
    overflow: 0,
    offscreen: [],
    clipped: [],
    textLength: 3000,
    sections: ["section.hero", "section.menu", "section.visit"],
    ...over,
  };
}

function site(over: Partial<SiteMeasures> = {}, phone: Partial<PageRead> = {}): SiteMeasures {
  return {
    site: "invented-cafe",
    design: "cafe",
    phone: page(390, phone),
    wide: page(1440),
    small: page(320),
    moving: page(390),
    firstLoad: { localBytes: 200_000, photoBytesEstimated: 300_000, photoRequests: 3, cls: 0 },
    noScriptTextLength: 3000,
    previous: null,
    ...over,
  };
}

const status = (review: ReturnType<typeof judge>, check: string) => review.findings.find((f) => f.check === check)?.status;

describe("the art-director review", () => {
  it("lists 28 checks, each measured, vision or human, with how it is judged", () => {
    expect(DESIGN_CHECKS).toHaveLength(28);
    expect(new Set(DESIGN_CHECKS.map((c) => c.id)).size).toBe(28);
    expect(DESIGN_CHECKS.filter((c) => c.kind === "measured")).toHaveLength(21);
    for (const check of DESIGN_CHECKS) expect(check.how.length).toBeGreaterThan(20);
  });

  it("gives a clean site 100 and lets the draft link through", () => {
    const review = judge(site());
    expect(review.findings.filter((f) => f.status === "fail")).toEqual([]);
    expect(review.score).toBe(100);
    expect(review.verdict).toBe("clear");
  });

  it("blocks a long headline, with the measured value and a fix", () => {
    const review = judge(site({}, { headline: { text: "We are the friendliest family bakery in the whole of the old town", words: 13, characters: 65, lines: 5, box } }));
    const finding = review.findings.find((f) => f.check === "headline-length")!;
    expect(finding.status).toBe("fail");
    expect(finding.value).toContain("13 words, 65 characters, 5 lines");
    expect(finding.fix).toMatch(/at most 8 words and 45 characters/);
    expect(finding.evidence).toEqual({ width: 390, box });
    expect(review.verdict).toBe("blocked");
  });

  it("only warns for a warn-level check, such as a third font family", () => {
    const review = judge(site({}, { families: ["a", "b", "c"] }));
    expect(status(review, "font-families")).toBe("fail");
    expect(review.verdict).toBe("warnings");
    expect(review.score).toBeLessThan(100);
  });

  it("checks the first-screen photo and walk-in details only for the directions they apply to", () => {
    const noPhoto = { photos: page(390).photos.map((p) => ({ ...p, firstScreenShare: 0 })), walkIn: { phone: false, address: false, hours: false } };
    expect(status(judge(site({}, noPhoto)), "first-photo")).toBe("fail");
    expect(status(judge(site({}, noPhoto)), "walk-in-info")).toBe("fail");
    const formal = judge(site({ design: "formal" }, noPhoto));
    expect(status(formal, "first-photo")).toBeUndefined();
    expect(status(formal, "walk-in-info")).toBeUndefined();
  });

  it("counts stock photos as a failure, unless the run says stock is expected", () => {
    const stock = page(1440, { photos: page(1440).photos.map((p) => ({ ...p, host: "images.unsplash.com" })) });
    expect(status(judge(site({ wide: stock })), "photo-minimum")).toBe("fail");
    expect(status(judge(site({ wide: stock }), { stockIsExpected: true }), "photo-minimum")).toBe("pass");
  });

  it("fails motion over 0.3 s, words missing without scripts, and sideways scroll at 320 px", () => {
    const long = judge(site({ moving: page(390, { longMotion: [{ what: "transition of scale 1.2s", on: "img", seconds: 1.2, box }] }) }));
    expect(long.findings.find((f) => f.check === "motion")!.value).toContain("transition of scale 1.2s");
    expect(status(judge(site({ noScriptTextLength: 1000 })), "motion")).toBe("fail");
    expect(status(judge(site({ small: page(320, { overflow: 40 }) })), "motion")).toBe("fail");
  });

  it("asks rather than scores what needs judgement, and never counts it in the score", () => {
    const review = judge(site({}, { overlaps: [{ text: "Fresh every morning", box }] }));
    expect(status(review, "text-over-subject")).toBe("ask");
    expect(status(review, "three-facts")).toBe("ask");
    expect(review.score).toBe(100);
  });

  it("weighs the first load against 1.2 MB and asks for no layout shift", () => {
    expect(status(judge(site({ firstLoad: { localBytes: 400_000, photoBytesEstimated: 900_000, photoRequests: 6, cls: 0 } })), "speed")).toBe("fail");
    expect(status(judge(site({ firstLoad: { localBytes: 100_000, photoBytesEstimated: 100_000, photoRequests: 1, cls: 0.02 } })), "speed")).toBe("fail");
  });

  it("measures how alike two sites' section orders are", () => {
    expect(sequenceSimilarity(["hero", "menu", "visit"], ["hero", "menu", "visit"])).toBe(1);
    expect(sequenceSimilarity(["hero", "menu", "visit", "faq"], ["hero", "visit"])).toBe(0.5);
    expect(sequenceSimilarity([], ["hero"])).toBe(0);
  });
});
