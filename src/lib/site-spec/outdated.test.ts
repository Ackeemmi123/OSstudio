/** Texts left out of date by a change in another language. The site and its texts are invented. */
import { describe, expect, it } from "vitest";
import { kivikkoSpec } from "./comment-change.fixtures";
import { markOutdated, openOutdated, outdatedSiblings, pruneOutdated, textFingerprint } from "./outdated";
import { parseSiteSpec } from "./validate";

const HEADING = "pages.0.sections.0.heading";
const at = "2026-12-02T10:00:00.000Z";

describe("out-of-date marks", () => {
  it("finds the other languages a change leaves behind, only those with words", () => {
    const spec = kivikkoSpec({ english: true });
    expect(outdatedSiblings(spec, [`${HEADING}.fi`]).map((s) => [s.path, s.changed])).toEqual([[`${HEADING}.en`, "fi"]]);
    expect(outdatedSiblings(spec, [`${HEADING}.fi`, `${HEADING}.en`])).toEqual([]);
    if (spec.pages[0].sections[0].kind === "hero") spec.pages[0].sections[0].heading.en = "";
    expect(outdatedSiblings(spec, [`${HEADING}.fi`])).toEqual([]);
    expect(outdatedSiblings(kivikkoSpec(), [`${HEADING}.fi`])).toEqual([]);
  });

  it("keeps one mark a text, clears itself when the text is updated, and passes the schema", () => {
    const spec = kivikkoSpec({ english: true });
    const siblings = outdatedSiblings(spec, [`${HEADING}.fi`]);
    markOutdated(spec, siblings, at);
    markOutdated(spec, siblings, at);
    expect(spec.outdated).toHaveLength(1);
    expect(parseSiteSpec(spec).ok).toBe(true);
    expect(openOutdated(spec)).toHaveLength(1);
    if (spec.pages[0].sections[0].kind === "hero") spec.pages[0].sections[0].heading.en = "A new heading";
    expect(openOutdated(spec)).toEqual([]);
    pruneOutdated(spec);
    expect(spec.outdated).toBeUndefined();
  });

  it("is refused by the schema with a path that is not one language's text, or a fingerprint that is not one", () => {
    for (const mark of [
      { path: HEADING, was: textFingerprint("x"), changed: "fi", at },
      { path: `${HEADING}.de`, was: textFingerprint("x"), changed: "fi", at },
      { path: `${HEADING}.en`, was: "not-hex!", changed: "fi", at },
      { path: `${HEADING}.en`, was: textFingerprint("x"), changed: "de", at },
    ]) {
      expect(parseSiteSpec({ ...kivikkoSpec({ english: true }), outdated: [mark] }).ok, JSON.stringify(mark)).toBe(false);
    }
  });

  it("fingerprints the wording, not the spaces around it", () => {
    expect(textFingerprint(" Otsikko ")).toBe(textFingerprint("Otsikko"));
    expect(textFingerprint("Otsikko")).not.toBe(textFingerprint("Otsikko!"));
  });
});
