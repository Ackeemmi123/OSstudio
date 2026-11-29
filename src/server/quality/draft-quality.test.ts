import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { QualityReport } from "@/lib/quality/site-quality";
import type { SiteSpec } from "@/lib/site-spec/schema";
import { briefClient, companySpec, completeSpec } from "@/lib/site-spec/test-helpers";
import { draftQuality } from "./draft-quality";

const report = (spec: SiteSpec) => {
  const result = draftQuality(spec, "Studio (TEST)");
  if (!result || "missing" in result) throw new Error(`no report: ${JSON.stringify(result)}`);
  return result;
};
const failed = (quality: QualityReport) => quality.groups.flatMap((group) => group.items.filter((item) => !item.ok).map((item) => `${group.key}: ${item.text}`));

function setHeadline(spec: SiteSpec, heading: Record<string, string>): SiteSpec {
  Object.assign(spec.pages[0].sections.find((section) => section.kind === "hero")!.heading, heading);
  return spec;
}

describe("the draft's quality and its first impression", () => {
  it("scores a company draft's headline and own photos from the spec", () => {
    const short = report(setHeadline(companySpec(), { sv: "Snickeri som håller i generationer" }));
    const long = report(setHeadline(companySpec(), { sv: "Vi gör kök i ek som ni får ha i många år" }));
    expect(failed(short).filter((text) => /headline/.test(text))).toEqual([]);
    expect(failed(long)).toContain("visitor: The home headline has 12 words in Swedish; the best sites use at most 8.");
    expect(failed(long)).toContain("photos: The site uses none of the client's own photos; an editorial site needs at least 3.");
    expect(long.score).toBeLessThan(short.score);
  });

  it("scores an association draft the same way", () => {
    const spec = structuredClone(completeSpec(briefClient()));
    spec.brand.designSystem = "association@0.1";
    setHeadline(spec, { en: "A society for everyone who looks after a shared building in our town" });
    const found = failed(report(spec));
    expect(found).toContain("visitor: The home headline has 13 words and 68 characters in English; the best sites use at most 8 words and 45 characters.");
    expect(found).toContain("photos: The site uses none of the client's own photos; an association site needs at least 4.");
  });
});
