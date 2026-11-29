import { describe, expect, it } from "vitest";
import { build as buildAssociation } from "../../../design-systems/association";
import { build } from "../../../design-systems/services";
import type { SiteSpec } from "./schema";
import { servicesPreview } from "./services-preview";
import { briefClient, companySpec, companySpecInTwoLanguages, completeSpec } from "./test-helpers";
import { servicesContent, servicesSites } from "./to-services";
import { missingTranslations, missingTranslationsMessage } from "./translations";
import { approvalBlockers } from "./validate";

const mode = { prototype: { madeBy: "Axivo" } };
const sections = (spec: SiteSpec) => spec.pages.flatMap((page) => page.sections);

describe("a company spec in several languages", () => {
  it("gives a spec in one language exactly what it always gave", () => {
    const spec = companySpec();
    const one = servicesContent(spec, {}, mode);
    const all = servicesSites(spec, {}, mode);
    if (!one.ok || !all.ok) throw new Error("The test spec must build.");
    expect(all.sites).toEqual([{ locale: "sv", folder: "", content: one.content, design: one.design, pages: one.pages }]);
    expect("languages" in all.sites[0]).toBe(false);
    // An unfinished spec is told the same things, in the same words.
    const unfinished = companySpec();
    unfinished.pages[0].sections = unfinished.pages[0].sections.filter((section) => section.kind !== "hero");
    const told = servicesContent(unfinished, {}, mode);
    expect(told.ok).toBe(false);
    expect(servicesSites(unfinished, {}, mode)).toEqual(told);
  });

  it("reads each language's own words and addresses, the main language first", () => {
    const spec = companySpecInTwoLanguages();
    const result = servicesSites(spec, {}, mode);
    if (!result.ok) throw new Error(result.missing.join(" "));
    const [sv, fi] = result.sites;
    expect([sv.locale, sv.folder, fi.locale, fi.folder]).toEqual(["sv", "", "fi", "fi/"]);
    expect(sv.content.language).toBe("sv");
    expect(fi.content.language).toBe("fi");
    // The main language is what a site in that language alone is.
    const alone = servicesContent(spec, {}, mode);
    expect(alone.ok && alone.content).toEqual(sv.content);
    expect(fi.content.promise.headline.text).toBe(`FI ${sv.content.promise.headline.text}`);
    expect([fi.content.about.slug, fi.content.contact.slug, fi.content.privacy.slug]).toEqual(["meista", "yhteystiedot", "tietosuoja"]);
    expect([sv.content.about.slug, sv.content.contact.slug, sv.content.privacy.slug]).toEqual(["om-oss", "kontakt", "integritet"]);
    expect(fi.content.services.items[0].page?.slug).toBe("puusepantyot");
    // The design's own words are in the language too.
    expect(fi.content.notFound.heading).toBe("Sivua ei löytynyt");
    expect(fi.content.form.nameLabel).toBe("Nimi");
    expect(fi.design).toEqual(sv.design);
    // Each knows where the other keeps every page.
    expect(sv.languages).toEqual({ main: "sv", others: [{ language: "fi", pages: { home: "", about: "meista/", "service:0": "puusepantyot/", contact: "yhteystiedot/", privacy: "tietosuoja/", sent: "sent/", "not-sent": "not-sent/" } }] });
    expect(fi.languages).toEqual({ main: "sv", others: [{ language: "sv", pages: { home: "", about: "om-oss/", "service:0": "snickeri/", contact: "kontakt/", privacy: "integritet/", sent: "sent/", "not-sent": "not-sent/" } }] });
    expect(fi.pages).toEqual({ home: "index.html", about: "meista/index.html", contact: "yhteystiedot/index.html", privacy: "tietosuoja/index.html" });
  });

  it("tells what each page is from the main language, so another language may name its pages freely", () => {
    const spec = companySpecInTwoLanguages();
    // Finnish addresses that say nothing about what the pages are.
    (spec.pages[1].slug as Record<string, string>).fi = "talo";
    (spec.pages[3].slug as Record<string, string>).fi = "rekisteri";
    // A Finnish heading for the first steps that the Swedish one alone reveals.
    const steps = sections(spec).filter((section) => section.kind === "features")[1];
    steps.variant = "grid_3" as typeof steps.variant;
    steps.heading = { sv: "Så går det till", fi: "Ensimmäinen käynti" };
    const result = servicesSites(spec, {}, mode);
    if (!result.ok) throw new Error(result.missing.join(" "));
    const [sv, fi] = result.sites;
    expect([fi.content.about.slug, fi.content.privacy.slug]).toEqual(["talo", "rekisteri"]);
    expect(sv.content.firstSteps.heading.text).toBe("Så går det till");
    expect(fi.content.firstSteps.heading.text).toBe("Ensimmäinen käynti");
    expect(fi.content.firstSteps.items.map((item) => item.title.text)).toEqual(sv.content.firstSteps.items.map((item) => `FI ${item.title.text}`));
    expect(fi.content.reasons.items.map((item) => item.title.text)).toEqual(sv.content.reasons.items.map((item) => `FI ${item.title.text}`));
  });

  it("refuses while a text of the main language has no version in another, and names where", () => {
    const spec = companySpecInTwoLanguages();
    (spec.pages[1].title as Record<string, string>).fi = "";
    const hero = sections(spec).find((section) => section.kind === "hero")!;
    delete (hero.heading as Record<string, string>).fi;
    expect(missingTranslations(spec, "fi")).toEqual(["pages.0.sections.0.heading", "pages.1.title"]);
    const result = servicesSites(spec, {}, mode);
    expect(result).toEqual({ ok: false, missing: ["The site is in sv and fi, but 2 texts have no fi version yet (pages.0.sections.0.heading, pages.1.title). Write them, or take fi off the site's languages."] });
    expect(missingTranslationsMessage(spec, "fi", ["a"])).toMatch(/1 text has no fi version yet \(a\)/);
    // Approval is held up by the same thing a build would refuse.
    expect(approvalBlockers(spec, briefClient()).map((blocker) => blocker.message).filter((message) => /no fi version yet/.test(message))).toHaveLength(1);
    // A text the main language does not have is not asked for in the other.
    expect(missingTranslations(companySpecInTwoLanguages(), "fi")).toEqual([]);
  });

  it("says which language a text is too long in", () => {
    const spec = companySpecInTwoLanguages();
    const hero = sections(spec).find((section) => section.kind === "hero")!;
    (hero.heading as Record<string, string>).fi = "Pitkä ".repeat(30);
    const result = servicesSites(spec, {}, mode);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.missing).toEqual([expect.stringMatching(/^Finnish version: The hero's heading is too long for the company design \(at most 110 characters, now \d+\)\.$/)]);
  });

  it("is the same check the association design makes", () => {
    const spec = structuredClone(completeSpec(briefClient()));
    spec.brand.designSystem = "association@0.1";
    spec.locales = { available: ["en", "fi"], default: "en" };
    const missing = missingTranslations(spec, "fi");
    expect(missing.length).toBeGreaterThan(3);
    expect(() => buildAssociation(spec, { files: {}, status: "prototype", today: new Date("2026-11-17T10:00:00Z"), missingImages: "box" })).toThrow(missingTranslationsMessage(spec, "fi", missing));
  });
});

describe("previewing a company spec in several languages", () => {
  it("draws a spec in one language exactly as before, whatever language is asked for", () => {
    const spec = companySpec();
    const drawn = servicesPreview(spec, {}, "about");
    expect("html" in drawn && drawn.html).toContain('<html lang="sv">');
    expect(servicesPreview(spec, {}, "about", "Axivo", "sv")).toEqual(drawn);
    expect(servicesPreview(spec, {}, "about", "Axivo", "fi")).toEqual(drawn);
    expect("html" in drawn && /class="languages"|hreflang/.test(drawn.html)).toBe(false);
    // The preview frame holds no script element of any kind, so the pages' speculation rules stay out of it.
    expect("html" in drawn && /<script/i.test(drawn.html)).toBe(false);
  });

  it("draws the language chosen in the preview, and the main one when the site does not have it", () => {
    const spec = companySpecInTwoLanguages();
    const html = (pageId: string, locale?: string) => {
      const drawn = servicesPreview(spec, {}, pageId, "Axivo", locale);
      if (!("html" in drawn)) throw new Error(drawn.missing.join(" "));
      return drawn.html;
    };
    const fi = html("about", "fi");
    expect(fi).toContain('<html lang="fi">');
    expect(fi).toContain("<title>FI Om oss");
    expect(fi).toContain('hreflang="sv" lang="sv">På svenska</a>');
    expect(fi).toContain('<a href="../../om-oss/" hreflang="sv"');
    // The stylesheet is in the page, with the language link's rules and without the font files a preview cannot load.
    expect(fi).toMatch(/<style>[\s\S]*\.languages-narrow\{display:none\}[\s\S]*<\/style>/);
    expect(fi).not.toContain("site.css");
    expect(fi).not.toContain("@font-face{font-family:\"Fraunces\";src:url(");
    const sv = html("about", "sv");
    expect(sv).toContain('<html lang="sv">');
    expect(sv).toContain('<a href="../fi/meista/" hreflang="fi" lang="fi">Suomeksi</a>');
    expect(html("about")).toBe(sv);
    expect(html("about", "de")).toBe(sv);
    expect(html("home", "fi")).toContain("<h1>FI ");
    expect(html("contact", "fi")).toContain('<input type="hidden" name="lang" value="sv"/><input type="hidden" name="back" value="fi"/>');
  });

  it("draws the main language before the translation is written, and says what the other still lacks", () => {
    const spec = companySpecInTwoLanguages();
    (spec.pages[1].title as Record<string, string>).fi = "";
    const sv = servicesPreview(spec, {}, "about", "Axivo", "sv");
    expect("html" in sv && sv.html).toContain('<html lang="sv">');
    // The unfinished language's link leads to its front page: where its pages will be is not known yet.
    expect("html" in sv && sv.html).toContain('<a href="../fi/" hreflang="fi" lang="fi">Suomeksi</a>');
    expect(servicesPreview(spec, {}, "about", "Axivo", "fi")).toEqual({ missing: [expect.stringMatching(/1 text has no fi version yet \(pages\.1\.title\)/)] });
  });

  it("previews every page of each language as the build writes it", () => {
    const spec = companySpecInTwoLanguages();
    const result = servicesSites(spec, {}, mode);
    if (!result.ok) throw new Error(result.missing.join(" "));
    const files = result.sites.flatMap((site) => build({ content: site.content, design: site.design, languages: site.languages }));
    for (const site of result.sites) {
      for (const [pageId, path] of Object.entries(site.pages)) {
        const built = files.find((file) => file.path === `${site.folder}${path}`)!.text;
        const drawn = servicesPreview(spec, {}, pageId, "Axivo", site.locale);
        expect("html" in drawn && drawn.html.slice(drawn.html.indexOf("<body"))).toBe(built.slice(built.indexOf("<body")));
      }
    }
  });
});
