import { describe, expect, it } from "vitest";
import { SERVICES_DIRECTIONS } from "./catalog";
import { qualityWarnings } from "./checks";
import { newSection } from "./edit";
import { homeHeadlines, OWN_PHOTOS_NEEDED, ownPhotos } from "./first-impression";
import { photoBriefText, photoNeeds, photosNeeded } from "./photo-brief";
import type { SiteSpec } from "./schema";
import { briefClient, companySpec, companySpecInTwoLanguages, completeSpec } from "./test-helpers";

const messages = (spec: SiteSpec) => qualityWarnings(spec).map((warning) => warning.message);
const about = (spec: SiteSpec, what: RegExp) => messages(spec).filter((message) => what.test(message));
const HEADLINE = /^The home headline has/;
const PHOTOS = /of the client's own photos/;

function setHeadline(spec: SiteSpec, heading: Record<string, string>): SiteSpec {
  const hero = spec.pages[0].sections.find((section) => section.kind === "hero")!;
  Object.assign(hero.heading, heading);
  return spec;
}

/** Adds stored photos to the spec and shows them in a gallery on the home page. */
function withPhotos(spec: SiteSpec, count: number, origin: SiteSpec["assets"][number]["origin"] = "client_supplied"): SiteSpec {
  const gallery = newSection(spec, "gallery");
  if (gallery.kind !== "gallery") throw new Error("not a gallery");
  for (let i = 0; i < count; i += 1) {
    const id = `${origin.replace("_", "-")}-${spec.assets.length + 1}`;
    spec.assets.push({ id, kind: "photo", alt: {}, origin, description: `Photo ${i + 1}`, ...(origin === "placeholder" ? {} : { fileId: `00000000-0000-4000-8000-${String(spec.assets.length).padStart(12, "0")}` }) });
    gallery.assetIds.push(id);
  }
  spec.pages[0].sections.push(gallery);
  return spec;
}

function inDirection(direction: (typeof SERVICES_DIRECTIONS)[number]): SiteSpec {
  const spec = companySpec();
  spec.brand.servicesStyle = { direction, palette: "pine" };
  return spec;
}

function association(): SiteSpec {
  const spec = structuredClone(completeSpec(briefClient()));
  spec.brand.designSystem = "association@0.1";
  return spec;
}

describe("a home headline that reads at a glance", () => {
  it("says nothing about a headline within both limits", () => {
    const spec = setHeadline(companySpec(), { sv: "Snickeri som håller i generationer" });
    expect(homeHeadlines(spec)).toEqual([{ locale: "sv", path: expect.stringMatching(/^pages\.0\.sections\.\d+\.heading\.sv$/), words: 5, characters: 34, long: false }]);
    expect(about(spec, HEADLINE)).toEqual([]);
  });

  it("allows exactly eight words and forty-five characters, and no more", () => {
    const spec = companySpec();
    const eight = "Kök i ek och sten för er vardag";
    expect(homeHeadlines(setHeadline(spec, { sv: eight }))[0]).toMatchObject({ words: 8, long: false });
    expect(homeHeadlines(setHeadline(spec, { sv: `${eight} hemma` }))[0]).toMatchObject({ words: 9, long: true });
    expect(homeHeadlines(setHeadline(spec, { sv: "ö".repeat(45) }))[0]).toMatchObject({ words: 1, characters: 45, long: false });
    expect(homeHeadlines(setHeadline(spec, { sv: "ö".repeat(46) }))[0]).toMatchObject({ words: 1, characters: 46, long: true });
  });

  it("counts the words, and says the count and the limit", () => {
    const spec = setHeadline(companySpec(), { sv: "Vi gör kök i ek som ni får ha i många år" });
    expect(about(spec, HEADLINE)).toEqual(["The home headline has 12 words in Swedish; the best sites use at most 8. Shorten it so it reads at a glance on a phone."]);
  });

  it("counts the characters a visitor sees: long words, no spaces around, a dash is not a word", () => {
    const spec = setHeadline(companySpec(), { sv: "  Omsorgsfullt  köksinredningsarbete – specialsnickerier  " });
    expect(homeHeadlines(spec)[0]).toMatchObject({ words: 3, characters: 53 });
    expect(about(spec, HEADLINE)).toEqual(["The home headline has 53 characters in Swedish; the best sites use at most 45. Shorten it so it reads at a glance on a phone."]);
  });

  it("says both when both are over", () => {
    const spec = setHeadline(companySpec(), { sv: "Vi bygger kök och badrum som håller för hela familjen i många år" });
    expect(about(spec, HEADLINE)).toEqual(["The home headline has 13 words and 64 characters in Swedish; the best sites use at most 8 words and 45 characters. Shorten it so it reads at a glance on a phone."]);
  });

  it("checks each language of the site by itself, and points at that language's heading", () => {
    const spec = setHeadline(companySpecInTwoLanguages(), { sv: "Kök som håller", fi: "Rakennamme keittiöt ja kylpyhuoneet, jotka kestävät koko perheen arkea vuosikymmeniä" });
    const found = qualityWarnings(spec).filter((warning) => HEADLINE.test(warning.message));
    expect(found.map((warning) => warning.message)).toEqual(["The home headline has 10 words and 84 characters in Finnish; the best sites use at most 8 words and 45 characters. Shorten it so it reads at a glance on a phone."]);
    expect(found[0].path).toMatch(/^pages\.0\.sections\.\d+\.heading\.fi$/);
  });

  it("warns once about a very long home headline, not twice", () => {
    const spec = setHeadline(companySpec(), { sv: "Vi bygger kök och badrum som håller för hela familjen i många år, och vi gör det med omsorg varje gång" });
    expect(messages(spec).filter((message) => /headline|hero's heading is long/.test(message))).toHaveLength(1);
  });

  it("leaves a template's instruction alone, and other pages' heroes", () => {
    const spec = setHeadline(companySpec(), { sv: "[Skriv en rubrik som säger vad besökaren får, i högst åtta ord och fyrtiofem tecken]" });
    const hero = newSection(spec, "hero");
    hero.heading = { sv: "En annan sidas rubrik som är ganska lång men inte hemsidans egen" };
    spec.pages[1].sections.unshift(hero);
    expect(about(spec, HEADLINE)).toEqual([]);
  });

  it("holds the association design to the same limits", () => {
    const spec = setHeadline(association(), { en: "A society for everyone who looks after a shared building in our town" });
    expect(about(spec, HEADLINE)).toEqual(["The home headline has 13 words and 68 characters in English; the best sites use at most 8 words and 45 characters. Shorten it so it reads at a glance on a phone."]);
    expect(about(setHeadline(spec, { en: "Neighbours who look after the house" }), HEADLINE)).toEqual([]);
  });
});

describe("enough of the client's own photos", () => {
  it("knows each direction's minimum", () => {
    expect(OWN_PHOTOS_NEEDED).toEqual({ atelier: 8, cafe: 5, clinic: 4, association: 4, formal: 3, statement: 3, editorial: 3 });
  });

  it.each(SERVICES_DIRECTIONS)("warns one short of the minimum and not at it: %s", (direction) => {
    const needed = OWN_PHOTOS_NEEDED[direction];
    expect(about(withPhotos(inDirection(direction), needed - 1), PHOTOS)).toHaveLength(1);
    expect(about(withPhotos(inDirection(direction), needed), PHOTOS)).toEqual([]);
  });

  it("says how many, what the direction needs and which photos help, as the photo brief names them", () => {
    const spec = withPhotos(inDirection("atelier"), 2);
    spec.brand.concept = { hero: "split" };
    expect(about(spec, PHOTOS)).toEqual([
      "The site uses 2 of the client's own photos; an atelier site needs at least 8. Ask for a photo for the first screen, a portrait of each person, finished work and the place or the team at work: the photo brief says how.",
    ]);
  });

  it("says none when there are none, and leaves out the first-screen photo for a hero of words only", () => {
    const spec = inDirection("cafe");
    spec.brand.concept = { hero: "type", signature: "everyday" };
    expect(about(spec, PHOTOS)).toEqual(["The site uses none of the client's own photos; a café site needs at least 5. Ask for an ordinary day, a portrait of each person, finished work and the place or the team at work: the photo brief says how."]);
  });

  it("counts a photo once however often it is shown, and only photos a page shows", () => {
    const spec = withPhotos(inDirection("formal"), 2);
    const again = newSection(spec, "gallery");
    if (again.kind === "gallery") again.assetIds.push(spec.assets[spec.assets.length - 1].id);
    spec.pages[0].sections.push(again);
    spec.assets.push({ id: "unused", kind: "photo", alt: {}, origin: "client_supplied", description: "Not on a page", fileId: "00000000-0000-4000-8000-999999999999" });
    expect(ownPhotos(spec)).toEqual({ design: "formal", used: 2, needed: 3 });
  });

  it("does not count placeholders, stock photos or a logo, and does count the studio's own photos of the client", () => {
    const spec = withPhotos(withPhotos(withPhotos(inDirection("statement"), 3, "placeholder"), 3, "licensed"), 2, "studio_photo");
    spec.assets.push({ id: "logo", kind: "logo", alt: {}, origin: "client_supplied", description: "Logo", fileId: "00000000-0000-4000-8000-888888888888" });
    const hero = spec.pages[0].sections.find((section) => section.kind === "hero")!;
    if (hero.kind === "hero") hero.mediaAssetId = "logo";
    expect(ownPhotos(spec)).toEqual({ design: "statement", used: 2, needed: 3 });
    expect(about(spec, PHOTOS)).toHaveLength(1);
  });

  it("holds the association design to four", () => {
    const spec = withPhotos(association(), 3);
    expect(about(spec, PHOTOS)).toEqual(["The site uses 3 of the client's own photos; an association site needs at least 4. Ask for photos of the people, the place and what they do."]);
    expect(about(withPhotos(association(), 4), PHOTOS)).toEqual([]);
  });

  it("has no minimum for the Studio OS template", () => {
    const spec = completeSpec(briefClient());
    expect(ownPhotos(spec)).toBeNull();
    expect(about(spec, PHOTOS)).toEqual([]);
  });

  it("never stops an approval: both are warnings with a place to go", () => {
    const spec = setHeadline(inDirection("atelier"), { sv: "Vi gör kök i ek som ni får ha i många år" });
    const found = qualityWarnings(spec).filter((warning) => HEADLINE.test(warning.message) || PHOTOS.test(warning.message));
    expect(found.map((warning) => warning.path)).toEqual([expect.stringMatching(/^pages\.0\.sections\.\d+\.heading\.sv$/), "assets"]);
  });
});

describe("the photo brief and the minimum agree", () => {
  /** The fewest photos the needs marked as needed add up to. */
  const asked = (spec: SiteSpec) => photoNeeds(spec).filter((need) => need.required).reduce((sum, need) => sum + Number(need.count.split("–")[0]), 0);

  it.each(SERVICES_DIRECTIONS)("asks for at least the minimum, whatever the first screen: %s", (direction) => {
    for (const hero of ["split", "full", "type"] as const) {
      const spec = inDirection(direction);
      spec.brand.concept = { hero };
      expect(photosNeeded(spec)).toBe(OWN_PHOTOS_NEEDED[direction]);
      expect(asked(spec)).toBeGreaterThanOrEqual(OWN_PHOTOS_NEEDED[direction]);
    }
  });

  it("asks for the photos the direction needs: the work where the work is shown, else the place and the team", () => {
    const need = (direction: (typeof SERVICES_DIRECTIONS)[number], slot: "work" | "place") => {
      const spec = inDirection(direction);
      spec.brand.concept = { hero: "split" };
      for (const page of spec.pages) page.sections = page.sections.filter((section) => section.kind !== "team");
      const found = photoNeeds(spec).find((n) => n.slot === slot)!;
      return [found.count, found.required];
    };
    // A studio, a café and a trade show their finished work.
    expect(need("atelier", "work")).toEqual(["7–9", true]);
    expect(need("cafe", "work")).toEqual(["4–8", true]);
    expect(need("statement", "work")).toEqual(["2–4", true]);
    // A clinic, a law firm and an accountant show their place and their people at work instead.
    expect(need("clinic", "place")).toEqual(["3–5", true]);
    expect(need("formal", "place")).toEqual(["2–4", true]);
    expect(need("editorial", "place")).toEqual(["2–4", true]);
    for (const direction of ["clinic", "formal", "editorial"] as const) expect(need(direction, "work")).toEqual(["2–4", false]);
  });

  it("asks for fewer work photos when the site also needs a portrait of each person", () => {
    const spec = inDirection("atelier");
    spec.brand.concept = { hero: "split" };
    const people = spec.pages.flatMap((page) => page.sections).flatMap((section) => (section.kind === "team" ? section.items : [])).length;
    expect(people).toBeGreaterThan(0);
    expect(photoNeeds(spec).find((n) => n.slot === "work")).toMatchObject({ count: `${7 - people}–${Math.max(8, 9 - people)}`, required: true });
  });

  it("keeps work photos a plus when the concept's own photos already reach the minimum", () => {
    const spec = inDirection("editorial");
    spec.brand.concept = { hero: "full", signature: "everyday" };
    expect(photoNeeds(spec).find((n) => n.slot === "work")).toEqual({ slot: "work", count: "2–4", required: false });
  });

  it("tells the client the total, in the site's language", () => {
    const spec = inDirection("atelier");
    expect(photoBriefText(spec)).toContain("Sammanlagt behöver webbplatsen minst 8 egna bilder.");
    spec.locales.default = "fi";
    expect(photoBriefText(spec)).toContain("Sivusto tarvitsee yhteensä vähintään 8 omaa kuvaa.");
    spec.locales.default = "en";
    spec.brand.servicesStyle = { direction: "cafe", palette: "pine" };
    expect(photoBriefText(spec)).toContain("In all, the site needs at least 5 photos of your own.");
  });
});
