import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SITES } from "../../proof/sites";
import type { Site, SiteContent } from "./content";
import { build, pageFolders, stylesheet } from "./index";
import { LANGUAGE_STYLES, STYLES } from "./styles";

type Language = SiteContent["language"];
const DIRECTIONS = ["editorial", "formal", "statement", "cafe", "atelier", "clinic"] as const;

/** The invented English firm, as a prototype with one service that has a page of its own. */
function english(): Site {
  const { invented: _invented, ...content } = structuredClone(SITES.lindqvist.site.content);
  void _invented;
  content.services.items[0].page = { slug: "bookkeeping", matters: [], seo: { title: "Bookkeeping", description: "Bookkeeping" } };
  return { ...SITES.lindqvist.site, content: { ...content, prototype: { madeBy: "Axivo" } } };
}

/** The same firm in another language: its own addresses, and a mark on its headline so a test can tell the languages apart. */
function inLanguage(language: Language, slugs: { about: string; contact: string; privacy: string; service: string }): Site {
  const site = english();
  const { content } = site;
  content.language = language;
  content.about.slug = slugs.about;
  content.contact.slug = slugs.contact;
  content.privacy.slug = slugs.privacy;
  content.services.items[0].page!.slug = slugs.service;
  delete content.promise.turn;
  content.promise.headline.text = `${language.toUpperCase()} ${content.promise.headline.text}`.slice(0, 110);
  return site;
}

const finnish = () => inLanguage("fi", { about: "meista", contact: "yhteystiedot", privacy: "tietosuoja", service: "kirjanpito" });
const swedish = () => inLanguage("sv", { about: "om-oss", contact: "kontakt", privacy: "integritet", service: "bokforing" });

/** Every language of a site, built as Studio OS builds them: the main one first, each with where the others keep their pages. */
function buildAll(sites: Site[], main: Language = sites[0].content.language) {
  return sites.flatMap((site) => build({ ...site, languages: { main, others: sites.filter((other) => other !== site).map((other) => ({ language: other.content.language, pages: pageFolders(other.content) })) } }));
}

const page = (files: { path: string; text: string }[], path: string) => files.find((file) => file.path === path)!.text;
const header = (html: string) => html.slice(html.indexOf("<header"), html.indexOf("</header>"));

describe("a company site in several languages", () => {
  it("leaves a site in one language exactly as it was: no language link, and not one rule about it in its stylesheet", () => {
    const files = build(english());
    expect(page(files, "site.css")).toBe(STYLES);
    expect(stylesheet(english())).toBe(STYLES);
    expect(/\.languages|menu-tail|menu-languages|language-line/.test(STYLES)).toBe(false);
    for (const file of files) expect(/class="languages|menu-tail|menu-languages|site-header--|hreflang|name="back"/.test(file.text), file.path).toBe(false);
    expect(header(page(files, "index.html"))).toContain('<header class="site-header">');
  });

  it("keeps the main language where a site in one language is, and each other language whole under its code", () => {
    const files = buildAll([english(), finnish()]);
    const paths = files.map((file) => file.path);
    expect(paths).toEqual([
      "site.css", "index.html", "about/index.html", "bookkeeping/index.html", "contact/index.html", "privacy/index.html", "sent/index.html", "not-sent/index.html", "404.html", "robots.txt",
      "fi/index.html", "fi/meista/index.html", "fi/kirjanpito/index.html", "fi/yhteystiedot/index.html", "fi/tietosuoja/index.html", "fi/sent/index.html", "fi/not-sent/index.html",
    ]);
    // The main language's pages are a one-language site's, at the same addresses.
    expect(paths.slice(0, 10)).toEqual(build(english()).map((file) => file.path));
    expect(page(files, "site.css")).toBe(STYLES + LANGUAGE_STYLES);
    for (const file of files.filter((entry) => entry.path.endsWith(".html"))) {
      const fi = file.path.startsWith("fi/");
      expect(file.text, file.path).toContain(`<html lang="${fi ? "fi" : "en"}">`);
    }
    expect(page(files, "fi/index.html")).toContain("<h1>FI ");
    expect(page(files, "index.html")).not.toContain("<h1>FI ");
  });

  it("shares one stylesheet: every page links the site's, from however deep its language puts it", () => {
    const files = buildAll([english(), finnish()]);
    const css = (path: string) => page(files, path).match(/<link rel="stylesheet" href="([^"]+)">/)![1];
    expect(css("index.html")).toBe("./site.css");
    expect(css("about/index.html")).toBe("../site.css");
    expect(css("404.html")).toBe("./site.css");
    expect(css("fi/index.html")).toBe("../site.css");
    expect(css("fi/meista/index.html")).toBe("../../site.css");
    expect(css("fi/sent/index.html")).toBe("../../site.css");
  });

  it("links each page to the same page in the other language, named in that language", () => {
    const files = buildAll([english(), finnish()]);
    const link = (path: string) => [...header(page(files, path)).matchAll(/<a href="([^"]*)" hreflang="(\w+)" lang="(\w+)">([^<]+)<\/a>/g)].map(([, href, hreflang, lang, text]) => `${href} ${hreflang} ${lang} ${text}`);
    // Twice in each header: in the wide menu, and beside the menu's button on a phone.
    expect(link("index.html")).toEqual(["./fi/ fi fi Suomeksi", "./fi/ fi fi Suomeksi"]);
    expect(link("about/index.html")).toEqual(["../fi/meista/ fi fi Suomeksi", "../fi/meista/ fi fi Suomeksi"]);
    expect(link("bookkeeping/index.html")[0]).toBe("../fi/kirjanpito/ fi fi Suomeksi");
    expect(link("contact/index.html")[0]).toBe("../fi/yhteystiedot/ fi fi Suomeksi");
    expect(link("sent/index.html")[0]).toBe("../fi/sent/ fi fi Suomeksi");
    // A page only the main language has (404) leads to the other language's front page.
    expect(link("404.html")[0]).toBe("./fi/ fi fi Suomeksi");
    expect(link("fi/index.html")).toEqual(["../ en en In English", "../ en en In English"]);
    expect(link("fi/meista/index.html")[0]).toBe("../../about/ en en In English");
    expect(link("fi/kirjanpito/index.html")[0]).toBe("../../bookkeeping/ en en In English");
    expect(link("fi/tietosuoja/index.html")[0]).toBe("../../privacy/ en en In English");
    expect(link("fi/not-sent/index.html")[0]).toBe("../../not-sent/ en en In English");
    // Every such link leads to a page that was built.
    const paths = new Set(files.map((file) => file.path));
    for (const file of files.filter((entry) => entry.path.endsWith(".html"))) {
      for (const [href] of link(file.path).map((entry) => entry.split(" "))) {
        const folder = file.path.slice(0, file.path.lastIndexOf("/") + 1);
        const target = new URL(href, `http://site.test/${folder}`).pathname.slice(1);
        expect(paths.has(`${target}index.html`), `${file.path} → ${href}`).toBe(true);
      }
    }
  });

  it("keeps a visitor inside the language: every other link on a page leads to that language's pages", () => {
    const files = buildAll([english(), finnish()]);
    const paths = new Set(files.map((file) => file.path));
    for (const file of files.filter((entry) => entry.path.endsWith(".html"))) {
      const fi = file.path.startsWith("fi/");
      const folder = file.path.slice(0, file.path.lastIndexOf("/") + 1);
      const links = [...file.text.matchAll(/<a\b([^>]*)>/g)].map(([, attrs]) => attrs).filter((attrs) => !/hreflang=/.test(attrs)).map((attrs) => attrs.match(/href="([^"]*)"/)![1]);
      expect(links.length, file.path).toBeGreaterThan(3);
      for (const href of links) {
        if (/^(#|mailto:|tel:|https?:)/.test(href)) continue;
        const target = new URL(href, `http://site.test/${folder}`).pathname.slice(1);
        expect(target.startsWith("fi/"), `${file.path} → ${href}`).toBe(fi);
        expect(paths.has(`${target}index.html`), `${file.path} → ${href}`).toBe(true);
      }
    }
    // The name in the header leads to the language's own front page.
    expect(header(page(files, "fi/meista/index.html"))).toContain('<a class="mark" href="../" style="--n:20">');
    expect(header(page(files, "fi/index.html"))).toContain('<a class="mark" href="./" style="--n:20">');
  });

  it("sets the link at the end of the menu before the button, and beside the menu's button on a phone, in all six directions", () => {
    for (const direction of DIRECTIONS) {
      const sites = [english(), finnish()].map((site) => ({ ...site, design: { system: "services@0.1" as const, direction, palette: "pine" as const } }));
      const files = buildAll(sites);
      for (const path of ["index.html", "fi/meista/index.html"]) {
        const top = header(page(files, path));
        const label = path.startsWith("fi/") ? "Kielet" : "Languages";
        expect(top, `${direction} ${path}`).toMatch(new RegExp(`<nav class="menu-wide" aria-label="[^"]+"><ul>.*?</ul><div class="menu-tail"><div class="menu-languages" role="group" aria-label="${label}"><ul class="languages" data-count="1"><li><a href="[^"]+" hreflang="\\w+" lang="\\w+">[^<]+</a></li></ul></div><a class="button button--small"[^>]*>[^<]+</a></div></nav><nav class="languages-narrow" aria-label="${label}"><ul class="languages" data-count="1">.*?</ul></nav><a class="button button--small top-action"[^>]*>[^<]+</a><details class="menu-narrow">`));
        expect(page(files, path)).toContain(`<body class="d-${direction} `);
      }
    }
    // Each direction sets it in its own label type, and the stylesheet says so for all six.
    for (const direction of DIRECTIONS) expect(LANGUAGE_STYLES).toMatch(new RegExp(`\\.d-${direction} \\.languages[,{][^}]*(letter-spacing|font:)`));
    // Never a reason for sideways scroll: the link does not break, and the menu folds earlier to make room.
    expect(LANGUAGE_STYLES).toContain("@media (max-width:1120px)");
    expect(LANGUAGE_STYLES).toContain(".site-header--languages .mark{min-width:0}");
  });

  it("gives the link a line of its own on every phone, whatever the name", () => {
    const fi = finnish();
    for (const name of ["Lindqvist", "Lindqvist Accounting & Advisory"]) {
      const site = english();
      site.content.business.name = name;
      expect(header(page(buildAll([site, fi]), "index.html"))).toContain('<header class="site-header site-header--languages">');
    }
    expect(LANGUAGE_STYLES).toMatch(/@media \(max-width:560px\)\{\s*\.site-header\.site-header--languages\{flex-wrap:wrap/);
    expect(LANGUAGE_STYLES).not.toContain("language-line");
  });

  it("builds three languages, each page linking to the two others in the order given", () => {
    const files = buildAll([swedish(), finnish(), english()]);
    const paths = files.map((file) => file.path);
    for (const path of ["index.html", "om-oss/index.html", "fi/meista/index.html", "en/about/index.html", "en/sent/index.html"]) expect(paths).toContain(path);
    expect(paths.filter((path) => /(404\.html|site\.css|robots\.txt)$/.test(path))).toEqual(["site.css", "404.html", "robots.txt"]);
    expect(header(page(files, "om-oss/index.html"))).toContain('<ul class="languages" data-count="2"><li><a href="../fi/meista/" hreflang="fi" lang="fi">Suomeksi</a></li><li><a href="../en/about/" hreflang="en" lang="en">In English</a></li></ul>');
    expect(header(page(files, "en/about/index.html"))).toContain('<ul class="languages" data-count="2"><li><a href="../../om-oss/" hreflang="sv" lang="sv">På svenska</a></li><li><a href="../../fi/meista/" hreflang="fi" lang="fi">Suomeksi</a></li></ul>');
  });

  it("writes the form's mail in the main language, and brings a visitor of another language back to that language's sent page", () => {
    const files = buildAll([english(), finnish()].map((site) => ({ ...site, formAction: "https://studio.example/api/site-forms/abc" })));
    for (const path of ["index.html", "contact/index.html"]) {
      expect(page(files, path)).toContain('<input type="hidden" name="lang" value="en"/>');
      expect(page(files, path)).not.toContain('name="back"');
    }
    for (const path of ["fi/index.html", "fi/yhteystiedot/index.html"]) {
      expect(page(files, path)).toContain('<input type="hidden" name="lang" value="en"/><input type="hidden" name="back" value="fi"/>');
    }
    expect(page(files, "fi/sent/index.html")).toContain('<a class="button" href="../">');
  });

  it("leads to the other language's front page for a page that language does not have, or when its pages are not known", () => {
    const fi = finnish();
    delete fi.content.services.items[0].page;
    const files = buildAll([english(), fi]);
    expect(header(page(files, "bookkeeping/index.html"))).toContain('<a href="../fi/" hreflang="fi" lang="fi">Suomeksi</a>');
    // Studio OS's preview draws one language while the other is still being written.
    const alone = build({ ...english(), languages: { main: "en", others: [{ language: "fi" }] } });
    expect(header(page(alone, "about/index.html"))).toContain('<a href="../fi/" hreflang="fi" lang="fi">Suomeksi</a>');
  });

  describe("for search engines, when the site's public address is known", () => {
    const at = (sites: Site[], siteUrl = "https://example.com") => sites.map((site) => ({ ...site, siteUrl }));
    const alternates = (html: string) => html.slice(0, html.indexOf("</head>")).match(/<link rel="alternate"[^>]*>/g) ?? [];

    it("names each page's address in both languages, and the main language's for everyone else", () => {
      const files = buildAll(at([english(), finnish()]));
      const home = ['<link rel="alternate" hreflang="en" href="https://example.com/">', '<link rel="alternate" hreflang="fi" href="https://example.com/fi/">', '<link rel="alternate" hreflang="x-default" href="https://example.com/">'];
      const about = ['<link rel="alternate" hreflang="en" href="https://example.com/about/">', '<link rel="alternate" hreflang="fi" href="https://example.com/fi/meista/">', '<link rel="alternate" hreflang="x-default" href="https://example.com/about/">'];
      // Both versions of a page say the same, so each confirms the other.
      expect(alternates(page(files, "index.html"))).toEqual(home);
      expect(alternates(page(files, "fi/index.html"))).toEqual(home);
      expect(alternates(page(files, "about/index.html"))).toEqual(about);
      expect(alternates(page(files, "fi/meista/index.html"))).toEqual(about);
      expect(page(files, "fi/kirjanpito/index.html")).toContain('<link rel="stylesheet" href="../../site.css">\n<link rel="alternate" hreflang="en" href="https://example.com/bookkeeping/">\n<link rel="alternate" hreflang="fi" href="https://example.com/fi/kirjanpito/">\n<link rel="alternate" hreflang="x-default" href="https://example.com/bookkeeping/">\n<meta name="generator"');
      // Every address named is a page of the build, and the one the language link leads to.
      const paths = new Set(files.map((file) => file.path));
      for (const file of files.filter((entry) => entry.path.endsWith("index.html") && !/sent\//.test(entry.path))) {
        const found = alternates(file.text);
        expect(found, file.path).toHaveLength(3);
        for (const link of found) expect(paths.has(`${link.match(/href="https:\/\/example\.com\/([^"]*)"/)![1]}index.html`), link).toBe(true);
        const other = file.path.startsWith("fi/") ? "en" : "fi";
        const linked = header(file.text).match(new RegExp(`<a href="([^"]*)" hreflang="${other}" lang="${other}">`))![1];
        const folder = file.path.slice(0, file.path.lastIndexOf("/") + 1);
        expect(found).toContain(`<link rel="alternate" hreflang="${other}" href="${new URL(linked, `https://example.com/${folder}`).href}">`);
      }
      // The pages after a form and the 404 page are not pages to find.
      for (const path of ["sent/index.html", "fi/not-sent/index.html", "404.html"]) expect(alternates(page(files, path)), path).toEqual([]);
    });

    it("names all three languages of a site in three, the main one first", () => {
      const files = buildAll(at([swedish(), finnish(), english()], "https://www.example.com/"));
      const about = ['<link rel="alternate" hreflang="sv" href="https://www.example.com/om-oss/">', '<link rel="alternate" hreflang="fi" href="https://www.example.com/fi/meista/">', '<link rel="alternate" hreflang="en" href="https://www.example.com/en/about/">', '<link rel="alternate" hreflang="x-default" href="https://www.example.com/om-oss/">'];
      for (const path of ["om-oss/index.html", "fi/meista/index.html", "en/about/index.html"]) expect([...alternates(page(files, path))].sort(), path).toEqual([...about].sort());
      expect(alternates(page(files, "om-oss/index.html"))).toEqual(about);
      expect(alternates(page(files, "en/index.html"))[0]).toBe('<link rel="alternate" hreflang="sv" href="https://www.example.com/">');
      expect(alternates(page(files, "en/index.html")).at(-1)).toBe('<link rel="alternate" hreflang="x-default" href="https://www.example.com/">');
    });

    it("names only the languages that have the page, and nothing on a page only one language has", () => {
      const fi = finnish();
      delete fi.content.services.items[0].page;
      const files = buildAll(at([english(), fi]));
      expect(alternates(page(files, "bookkeeping/index.html"))).toEqual([]);
      expect(alternates(page(files, "about/index.html"))).toHaveLength(3);
      // Where the other language keeps its pages is not known: nothing to name.
      const alone = build({ ...english(), siteUrl: "https://example.com", languages: { main: "en", others: [{ language: "fi" }] } });
      expect(alone.some((file) => file.text.includes('rel="alternate"'))).toBe(false);
    });

    it("adds nothing without the address, or with one that is not a plain https address", () => {
      const without = buildAll([english(), finnish()]);
      expect(without.some((file) => file.text.includes('rel="alternate"'))).toBe(false);
      for (const siteUrl of ["", "example.com", "http://example.com", "https://example.com/path", 'https://example.com"><script>']) expect(buildAll(at([english(), finnish()], siteUrl)), siteUrl).toEqual(without);
    });

    it("leaves a site in one language exactly as it was", () => {
      expect(build({ ...english(), siteUrl: "https://example.com" })).toEqual(build(english()));
    });
  });

  it("refuses a page whose address is another language's folder, and a language listed twice", () => {
    const en = english();
    en.content.about.slug = "fi";
    expect(() => buildAll([en, finnish()])).toThrow(/page address fi is where the site's fi version lives/);
    expect(() => build({ ...english(), languages: { main: "en", others: [{ language: "en" }] } })).toThrow(/each listed once/);
    expect(() => build({ ...english(), languages: { main: "en", others: [{ language: "fi" }, { language: "fi" }] } })).toThrow(/each listed once/);
  });

  it("writes what React's server renderer writes for a site in two languages", () => {
    const normal = (html: string) =>
      html.replace(/<([a-z][a-z0-9]*)((?:\s+[^\s=/>]+(?:="[^"]*")?)*)\s*(\/?)>/g, (_, tag: string, attrs: string, slash: string) => {
        const list = [...attrs.matchAll(/\s+([^\s=/>]+)(?:="([^"]*)")?/g)].map(([, name, value]) => `${name.toLowerCase()}="${value ?? ""}"`).sort();
        return `<${tag}${list.map((a) => ` ${a}`).join("")}${slash}>`;
      });
    const react = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node).replace(/<link rel="preload" as="image"[^>]*\/>/g, "");
    const languages = { main: "en" as const, others: [{ language: "en" as const, pages: pageFolders(english().content) }] };
    const site = { ...finnish(), languages };
    expect(build(site).map((file) => normal(file.text))).toEqual(build(site, react).map((file) => normal(file.text)));
  });
});
