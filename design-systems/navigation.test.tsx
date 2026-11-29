import { describe, expect, it } from "vitest";
import { SITES } from "../proof/sites";
import { LANGUAGE_SITES, STRESS_SITES } from "../proof/sites/stress";
import { enhanceSite } from "../signature/layer/enhance.mjs";
import { SPECULATION_RULES, SPECULATION_TAG, TRANSITION_NAMES, withoutSpeculationRules } from "./navigation";
import { elementsWith, pageTransitions, speculationRulesOf, topLevelRules, transitionNames } from "./navigation-checks";
import { build, stylesheet } from "./services";
import type { Site } from "./services/content";

/** Every invented site of the proof: the three firms, the awkward cases, and the sites in several languages (each as its whole set of files). */
const sites: [string, ReturnType<typeof build>][] = [
  ...Object.entries(SITES).map(([name, { site }]) => [name, build(site)] as [string, ReturnType<typeof build>]),
  ...Object.entries(STRESS_SITES).map(([name, site]) => [name, build(site)] as [string, ReturnType<typeof build>]),
  ...Object.entries(LANGUAGE_SITES).map(([name, versions]) => [name, versions.flatMap((site: Site) => build(site))] as [string, ReturnType<typeof build>]),
];
const pagesOf = (files: ReturnType<typeof build>) => files.filter((file) => file.path.endsWith(".html"));
const cssOf = (files: ReturnType<typeof build>) => files.find((file) => file.path === "site.css")!.text;

describe("the speculation rules both designs write", () => {
  const [rule] = SPECULATION_RULES.prerender;
  const patterns = rule.where.and.map((part) => JSON.stringify(part));

  it("get the site's own pages ready at a moderate pace, and nothing else", () => {
    expect(SPECULATION_RULES.prerender).toHaveLength(1);
    expect(Object.keys(SPECULATION_RULES)).toEqual(["prerender"]);
    expect(rule.eagerness).toBe("moderate");
    // Read against the page's own address: no origin and no folder is written down, so a private link's prefix needs nothing.
    expect(patterns).toContain('{"href_matches":"/*"}');
    expect(JSON.stringify(SPECULATION_RULES)).not.toMatch(/https?:|\/s\//);
  });

  it("leave out nofollow links, files and links within the page", () => {
    expect(patterns).toContain('{"not":{"selector_matches":"[rel~=nofollow]"}}');
    expect(patterns).toContain(`{"not":{"selector_matches":"[href^='#']"}}`);
    expect(patterns.find((part) => part.startsWith('{"not":{"href_matches":"/*.('))).toMatch(/\(pdf\|/);
  });

  // The browser's own reading of the two address patterns, where this Node has it (22 does not).
  const Pattern = (globalThis as { URLPattern?: new (pattern: string, base: string) => { test(url: string): boolean } }).URLPattern;
  it.skipIf(!Pattern)("match the site under a private link's prefix, and tell a file from a page", () => {
    const page = "https://studio.example/s/abcdefghijklmnopqrstuvwxyz0123456789/about/";
    const [own, file] = rule.where.and.flatMap((part) => ("href_matches" in part ? [part.href_matches] : "not" in part && "href_matches" in part.not ? [part.not.href_matches] : [])).map((pattern) => new Pattern!(String(pattern), page));
    for (const href of ["../contact/", "../", "./", "/s/abcdefghijklmnopqrstuvwxyz0123456789/fi/", "../contact/?from=menu"]) expect(own.test(new URL(href, page).href), href).toBe(true);
    for (const href of ["https://booking.example/table", "mailto:hello@example.com", "tel:+358401234567"]) expect(own.test(new URL(href, page).href), href).toBe(false);
    for (const href of ["../files/minutes.pdf", "/files/rules.docx", "../img/hall.jpg", "../files/minutes.pdf?v=2"]) expect(file.test(new URL(href, page).href), href).toBe(true);
    for (const href of ["../contact/", "../pdf/", "../", "../about.html"]) expect(file.test(new URL(href, page).href), href).toBe(false);
  });

  it("are one line of valid JSON that cannot end its own element, and come out again for the preview", () => {
    expect(SPECULATION_TAG).toMatch(/^<script type="speculationrules">\{.*\}<\/script>$/);
    expect(SPECULATION_TAG.replace(/^<script[^>]*>|<\/script>$/g, "")).not.toContain("<");
    // A private link moves root links under its prefix by rewriting href="/…": nothing in the block may look like one.
    expect(SPECULATION_TAG).not.toMatch(/\b(href|src)="\//);
    expect(withoutSpeculationRules(`<head>\n${SPECULATION_TAG}\n</head>`)).toBe("<head>\n</head>");
  });
});

describe("page changes in the company design", () => {
  it("asks for the cross-fade only where a visitor has not asked for less motion", () => {
    for (const site of [SITES.lindqvist.site, LANGUAGE_SITES["languages-clinic-two"][0]]) {
      const { inside, outside } = pageTransitions(stylesheet(site));
      expect(outside).toBe("");
      expect(inside.match(/@view-transition\{navigation:auto\}/g)).toHaveLength(1);
      // A fade and nothing else: no keyframes of its own, no movement, and short.
      expect(inside).not.toMatch(/@keyframes|translate|transform|scale|rotate/);
      const durations = [...inside.matchAll(/animation-duration:([\d.]+)s/g)].map((match) => Number(match[1]));
      expect(durations.length).toBeGreaterThan(0);
      for (const seconds of durations) expect(seconds).toBeLessThanOrEqual(0.3);
      // The calm directions are the quickest.
      expect(inside).toMatch(/:root:has\(>\.d-formal,>\.d-clinic\)::view-transition-group\(\*\)\{animation-duration:\.22s\}/);
    }
  });

  it("names the header, the footer and the bar at a phone's lower edge, each once on every page of every site", () => {
    const names = transitionNames(stylesheet(SITES.lindqvist.site));
    expect(names).toEqual({ "site-header": ["site-header"], "site-footer": ["site-footer"], "site-bar": ["call-bar", "book-bar"] });
    expect(Object.keys(names).sort()).toEqual([...TRANSITION_NAMES].sort());
    const bars = new Set<number>();
    for (const [name, files] of sites) {
      expect(transitionNames(cssOf(files)), name).toEqual(names);
      for (const page of pagesOf(files)) {
        expect(elementsWith(page.text, names["site-header"]), `${name}/${page.path}`).toBe(1);
        expect(elementsWith(page.text, names["site-footer"]), `${name}/${page.path}`).toBe(1);
        const bar = elementsWith(page.text, names["site-bar"]);
        expect(bar, `${name}/${page.path}`).toBeLessThanOrEqual(1);
        bars.add(bar);
      }
    }
    // Both kinds of page are among them: with a bar and without.
    expect([...bars].sort()).toEqual([0, 1]);
  });

  it("writes the speculation rules once in the head of every page, as valid JSON", () => {
    for (const [name, files] of sites) {
      for (const page of pagesOf(files)) expect(speculationRulesOf(page.text), `${name}/${page.path}`).toEqual(SPECULATION_RULES);
    }
  });

  it("with Axivo Signature, changes pages as before: no cross-fade and nothing got ready in advance", () => {
    for (const [name, files] of sites.slice(0, 3)) {
      const enhanced = enhanceSite(pagesOf(files), { map: "services", preset: "auto" });
      expect(enhanced.files, name).toHaveLength(pagesOf(files).length);
      for (const page of enhanced.files) {
        expect(page.text, page.path).not.toContain("speculationrules");
        expect(page.text.match(/<script\b/g), page.path).toHaveLength(1);
        // The layer's stylesheet comes after the site's, so its rule is the last one and decides.
        expect(page.text.indexOf("signature/layer.css"), page.path).toBeGreaterThan(page.text.indexOf("site.css"));
        // Nothing else in the page changed.
        const original = pagesOf(files).find((file) => file.path === page.path)!.text;
        expect(withoutSpeculationRules(original).split("\n").filter((line) => !page.text.split("\n").includes(line)), page.path).toEqual([]);
      }
      const layer = enhanced.assets.find((asset) => asset.path === "signature/layer.css")!.text;
      const rules = topLevelRules(layer).filter((rule) => rule.prelude === "@view-transition");
      expect(rules.map((rule) => rule.body.replace(/\s/g, ""))).toEqual(["navigation:none"]);
      expect(layer.match(/@view-transition/g)).toHaveLength(1);
      // Read as one document, in the order the page links them: the last word on page changes is "none".
      const inOrder = [...`${cssOf(files)}\n${layer}`.matchAll(/@view-transition\s*\{\s*navigation:\s*(\w+)/g)].map((match) => match[1]);
      expect(inOrder).toEqual(["auto", "none"]);
    }
  });
});
