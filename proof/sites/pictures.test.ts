import { describe, expect, it } from "vitest";
import { build as buildAssociation } from "../../design-systems/association";
import { build } from "../../design-systems/services";
import type { SiteDesign } from "../../design-systems/services/content";
import { ASSOCIATION_SITES } from "./association";
import { SITES } from "./index";

/**
 * A site is carried by its pictures, so each proof firm shows at least what its direction
 * needs on the home page (the design study of 29.11.2026): a client's own photos in real
 * work, stock ones here.
 */
const LEAST: Record<SiteDesign["direction"] | "association", number> = { atelier: 8, cafe: 5, clinic: 4, formal: 3, statement: 3, editorial: 3, association: 4 };

/** The different photos a page draws, by the photo's own address (one photo is fetched at several widths). */
const photosOn = (html: string) => new Set([...html.matchAll(/<img\b[^>]*\bsrc="https:\/\/images\.unsplash\.com\/(photo-[\w-]+)/g)].map((found) => found[1]));

describe("the proof sites' pictures", () => {
  for (const [name, { site }] of Object.entries(SITES)) {
    it(`${name}: shows more photos on its home page than its direction's least, each used and described`, () => {
      const files = build(site).filter((file) => file.path.endsWith(".html"));
      const home = photosOn(files.find((file) => file.path === "index.html")!.text);
      expect(home.size, `${site.design.direction} needs ${LEAST[site.design.direction]}`).toBeGreaterThan(LEAST[site.design.direction]);
      // No photo is carried along unused, none is used twice under two names, and each says what it shows.
      const everywhere = new Set(files.flatMap((file) => [...photosOn(file.text)]));
      const own = site.content.assets.map((asset) => asset.src.replace("https://images.unsplash.com/", ""));
      expect([...everywhere].sort()).toEqual([...new Set(own)].sort());
      expect(new Set(own).size).toBe(own.length);
      for (const asset of site.content.assets) expect(asset.alt.length, asset.id).toBeGreaterThan(20);
      // At least one photo of the people.
      expect(site.content.assets.some((asset) => asset.showsPerson)).toBe(true);
    });
  }

  it("the firms written for the café, atelier and clinic directions keep their headline short", () => {
    for (const name of ["kuura", "wikar-holm", "linden"]) {
      const { text } = SITES[name].site.content.promise.headline;
      expect(text.length, text).toBeLessThanOrEqual(45);
      expect(text.split(/\s+/).length, text).toBeLessThanOrEqual(8);
    }
  });

  for (const [name, { spec, options }] of Object.entries(ASSOCIATION_SITES)) {
    it(`${name}: the association's home page shows more photos than the design's least, each with a size and a description`, () => {
      const files = buildAssociation(spec, options).filter((file) => file.path.endsWith(".html"));
      const home = files.find((file) => file.path === "index.html")!.text;
      expect(photosOn(home).size).toBeGreaterThan(LEAST.association);
      for (const tag of files.flatMap((file) => file.text.match(/<img\b[^>]*>/g) ?? [])) {
        expect(tag).toMatch(/\bwidth="\d+" height="\d+"/);
        expect(tag).toMatch(/\balt="[^"]{20,}"/);
      }
      // Every photo in the spec is drawn somewhere, and the pages say that the association is invented.
      const everywhere = new Set(files.flatMap((file) => [...photosOn(file.text)]));
      expect(everywhere.size).toBe(Object.keys(options.files).length);
      expect(home).toContain("Testisivusto. Yhdistys ja kaikki sen tiedot on keksitty.");
      expect(home).toContain('content="noindex,nofollow"');
    });
  }
});
