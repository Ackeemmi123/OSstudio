/**
 * On a phone the main action is always within reach, in exactly one place on every page:
 * the bar at the foot of the screen (a call; the clinic's booking), or the button in the
 * header that stays at the top. Never both, and never a second one from the Signature layer.
 */
import { describe, expect, it } from "vitest";
import { SITES } from "../../proof/sites";
import { STRESS_SITES } from "../../proof/sites/stress";
import { enhanceSite } from "../../signature/layer/enhance.mjs";
import services from "../../signature/layer/maps/services.mjs";
import type { Site } from "./content";
import { build } from "./index";
import { persistentAction } from "./pages";
import { STYLES } from "./styles";

const all: [string, Site][] = [...Object.entries(SITES).map(([name, { site }]) => [name, site] as [string, Site]), ...Object.entries(STRESS_SITES)];
const pagesOf = (site: Site) => build(site).filter((file) => file.path.endsWith(".html"));
const count = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).length;
const link = (text: string, pattern: RegExp) => {
  const tag = text.match(pattern)?.[0] ?? "";
  return { href: tag.match(/href="([^"]*)"/)?.[1], label: tag.replace(/<[^>]*>/g, "") };
};
/** The rules inside the phone block that holds the header's button. */
const phone = STYLES.slice(STYLES.indexOf(".top-action{display:none}"));

describe("the persistent main action on a phone", () => {
  it("is in exactly one place on every page of every site: a bar at the foot, or the header's button", () => {
    for (const [name, site] of all) {
      const where = persistentAction(site.content, site.design);
      for (const file of pagesOf(site)) {
        const places = { "call-bar": count(file.text, /<a class="call-bar"/g), "book-bar": count(file.text, /<a class="book-bar"/g), header: count(file.text, /<a class="[^"]*\btop-action\b[^"]*"/g) };
        expect(places, `${name} ${file.path}`).toEqual({ "call-bar": 0, "book-bar": 0, header: 0, [where]: 1 });
        const body = file.text.match(/<body class="([^"]*)"/)![1].split(" ");
        expect(["has-call-bar", "has-book-bar", "has-top-action"].filter((one) => body.includes(one)), `${name} ${file.path}`).toEqual([{ "call-bar": "has-call-bar", "book-bar": "has-book-bar", header: "has-top-action" }[where]]);
      }
    }
  });

  it("covers every direction, with a firm of each kind among the samples", () => {
    const seen = new Map<string, Set<string>>();
    for (const [, site] of all) seen.set(site.design.direction, (seen.get(site.design.direction) ?? new Set()).add(persistentAction(site.content, site.design)));
    expect([...seen.keys()].sort()).toEqual(["atelier", "cafe", "clinic", "editorial", "formal", "statement"]);
    // A call is a bar in every direction; the clinic's booking is its bar; a clinic without booking gets the header's button.
    expect(persistentAction(SITES.norrsken.site.content, SITES.norrsken.site.design)).toBe("call-bar");
    expect(persistentAction(SITES.linden.site.content, SITES.linden.site.design)).toBe("book-bar");
    const linden = SITES.linden.site;
    const noBooking: Site = { ...linden, content: { ...linden.content, promise: { ...linden.content.promise, action: { label: "Ask for a first visit", by: "form" } } } };
    expect(persistentAction(noBooking.content, noBooking.design)).toBe("header");
    const home = pagesOf(noBooking)[0].text;
    expect(home).not.toContain('class="book-bar"');
    expect(home).toContain("has-top-action");
    // Booking in another direction has no bar of its own, so the header's button leads to the booking.
    const kuura = SITES.kuura.site;
    const booked: Site = { ...kuura, content: { ...kuura.content, business: { ...kuura.content.business, booking: { href: "https://booking.example/kuura" } as Site["content"]["business"]["booking"] }, promise: { ...kuura.content.promise, action: { label: "Varaa pöytä", by: "booking" } } } };
    expect(link(pagesOf(booked)[0].text, /<a class="[^"]*\btop-action\b[^"]*"[^>]*>.*?<\/a>/)).toEqual({ href: "https://booking.example/kuura", label: "Varaa pöytä" });
  });

  it("is the same link as the hero's: the same words and the same place", () => {
    for (const [name, site] of all) {
      const home = pagesOf(site)[0].text;
      const main = home.slice(home.indexOf("<main"));
      const where = persistentAction(site.content, site.design);
      const kept = link(home, where === "header" ? /<a class="[^"]*\btop-action\b[^"]*"[^>]*>.*?<\/a>/ : new RegExp(`<a class="${where}"[^>]*>.*?</a>`));
      const hero = link(main, /<a class="(button|link-action)[^"]*"[^>]*>.*?<\/a>/);
      expect(kept, name).toEqual(hero);
      expect(kept.label, name).toBe(home.match(/<a class="button button--small[^"]*"[^>]*>(.*?)<\/a>/)![1]);
      expect(kept.label.length, name).toBeGreaterThan(0);
    }
  });

  it("shows the header's button on a phone only, in a header that stays, with room kept for anchors and focus", () => {
    expect(phone).toMatch(/^\.top-action\{display:none\}\n@media \(max-width:820px\)\{/);
    expect(phone).toContain(":root:has(>.has-top-action){scroll-padding-top:4.75rem}");
    expect(phone).toMatch(/body\.has-top-action \.site-header\{position:sticky;top:calc\(var\(--mark-row\) \* -1\);z-index:5;[^}]*background:var\(--paper\)\}/);
    expect(phone).toMatch(/\.has-top-action \.site-header \.top-action\{display:flex;[^}]*min-height:44px/);
    // The copy inside the open menu goes, so the open menu never shows a second one.
    expect(phone).toContain(".has-top-action .menu-narrow .button{display:none}");
    // Nothing slides in, and nothing is added to the look: no animation, transition or shadow of its own.
    expect(phone).not.toMatch(/animation|transition|box-shadow|@keyframes/);
    // Every rule is for a page with the header's button: a page with a bar at the foot is untouched.
    for (const rule of phone.split("\n").slice(2).filter((line) => line.includes("{"))) expect(rule, rule).toMatch(/has-top-action/);
  });

  it("keeps one name for the header between pages, whether it stays or not", () => {
    expect(count(STYLES, /view-transition-name:site-header/g)).toBe(1);
    expect(STYLES.indexOf("view-transition-name:site-header")).toBeLessThan(STYLES.indexOf(".top-action{display:none}"));
    for (const [name, site] of all) for (const file of pagesOf(site)) expect(count(file.text, /<header class="site-header/g), `${name} ${file.path}`).toBe(1);
  });

  it("gives the name one line of a known height, so only the line with the button stays", () => {
    for (const [name, site] of all) expect(pagesOf(site)[0].text, name).toContain(`<a class="mark" href="./" style="--n:${site.content.business.name.length}">`);
    expect(phone).toMatch(/\.has-top-action \.site-header \.mark\{flex:0 0 100%;[^}]*height:var\(--mark-row\);line-height:var\(--mark-row\);font-size:min\(var\(--mark-size\),[^}]*white-space:nowrap/);
  });

  it("with Signature: the floating link gives way to whichever the site has, so there is never a second", () => {
    const rule = services.rules.find((one) => one.module === "cta")!;
    // A bar at the foot: no floating link on the page at all. The header's button: none while that button is laid out.
    expect(rule.unless).toBe("body.has-call-bar, body.has-book-bar");
    expect(rule.unlessShown).toBe(".top-action");
    for (const [name, site] of all) {
      const files = build(site);
      const enhanced = enhanceSite(files.filter((file) => file.path.endsWith(".html")), { map: "services", preset: "auto" });
      const config = enhanced.assets.find((asset) => asset.path === "signature/site.js")!.text;
      expect(config, name).toContain('"unlessShown":".top-action"');
      for (const file of enhanced.files) {
        const bars = count(file.text, /<a class="(call|book)-bar"/g);
        const top = count(file.text, /<a class="[^"]*\btop-action\b[^"]*"/g);
        expect(bars + top, `${name} ${file.path}`).toBe(1);
        expect(/<body class="[^"]*has-(call|book)-bar/.test(file.text), `${name} ${file.path}`).toBe(bars === 1);
      }
    }
    const layer = enhanceSite(pagesOf(SITES.lindqvist.site), { map: "services", preset: "auto" }).assets;
    expect(layer.find((asset) => asset.path === "signature/layer.css")!.text).toMatch(/\.sgl-cta\.sgl-yield\.is-floating\s*>\s*a\s*\{\s*display:\s*none/);
    expect(layer.find((asset) => asset.path === "signature/layer.js")!.text).toContain("sgl-yield");
  });
});
