import { describe, expect, it } from "vitest";
import { build as buildServices, FONT_FILES } from "../../../design-systems/services";
import { SERVICES_DIRECTIONS } from "@/lib/site-spec/catalog";
import type { SiteSpec } from "@/lib/site-spec/schema";
import { companySpec, companySpecInTwoLanguages } from "@/lib/site-spec/test-helpers";
import { servicesContent } from "@/lib/site-spec/to-services";
import { handleForm } from "@/server/publish/forms";
import { BuildRefused, buildSite, type StoredImage } from "./build";
import { serveBuild } from "./serve";

const now = new Date("2026-11-17T10:00:00Z");
const studioId = "11111111-1111-4111-8111-111111111111";
const formAction = "https://studio.example/api/site-forms/key";
const production = { formAction, approvedBy: "Erik Testlund (TEST)", approvedOn: "2026-11-20" };

function withImages(value: SiteSpec) {
  const images: StoredImage[] = [];
  value.assets.forEach((asset, i) => {
    asset.fileId = `00000000-0000-4000-8000-00000000000${i}`;
    images.push({ id: asset.fileId, storagePath: `${studioId}/client/${i}.webp`, mimeType: "image/webp", status: "approved" });
  });
  return images;
}

function deps(images: StoredImage[] = []) {
  return { images: async (ids: string[]) => images.filter((image) => ids.includes(image.id)), download: async () => new Uint8Array([1, 2, 3]), now: () => now, font: (name: string) => new TextEncoder().encode(name) };
}

const text = (site: { files: { path: string; body: Uint8Array }[] }, path: string) => new TextDecoder().decode(site.files.find((file) => file.path === path)!.body);
const header = (html: string) => html.slice(html.indexOf("<header"), html.indexOf("</header>"));

describe("building a company site in one language", () => {
  it("writes exactly the files the design writes for that language alone, in every direction", async () => {
    for (const direction of SERVICES_DIRECTIONS) {
      const spec = companySpec();
      spec.brand.servicesStyle = { direction, palette: "pine" };
      spec.assets = [];
      for (const section of spec.pages.flatMap((page) => page.sections)) if ("mediaAssetId" in section) delete section.mediaAssetId;
      const site = await buildSite({ studioId, specVersion: 2, spec, production }, deps());
      const content = servicesContent(spec, {}, { client: { approvedBy: production.approvedBy, approvedOn: production.approvedOn } });
      if (!content.ok) throw new Error(content.missing.join(" "));
      // No `languages`: the design is asked for what it always was.
      const expected = [...buildServices({ content: content.content, design: content.design, formAction }).map((file) => ({ path: file.path, text: file.text })), ...FONT_FILES.map((name) => ({ path: `fonts/${name}`, text: name }))].sort((a, b) => a.path.localeCompare(b.path));
      expect(site.files.map((file) => ({ path: file.path, text: new TextDecoder().decode(file.body) })), direction).toEqual(expected);
      expect(site.files.some((file) => /^(sv|fi|en)\//.test(file.path))).toBe(false);
      expect(/languages-narrow|menu-tail|hreflang|name="back"/.test(site.files.map((file) => new TextDecoder().decode(file.body)).join(""))).toBe(false);
    }
  });
});

describe("building a company site in two languages", () => {
  const twoLanguages = async (change: (spec: SiteSpec) => void = () => undefined, input: { production?: typeof production & { siteUrl?: string } } = { production }) => {
    const spec = companySpecInTwoLanguages();
    change(spec);
    const images = withImages(spec);
    return buildSite({ studioId, specVersion: 2, spec, madeBy: "Axivo", ...input }, deps(images));
  };

  it("builds Swedish where a Swedish site is and Finnish under /fi/, each page in its own language", async () => {
    const site = await twoLanguages();
    const pages = site.files.filter((file) => file.path.endsWith(".html")).map((file) => file.path);
    expect(pages).toEqual(["404.html", "fi/index.html", "fi/meista/index.html", "fi/not-sent/index.html", "fi/puusepantyot/index.html", "fi/sent/index.html", "fi/tietosuoja/index.html", "fi/yhteystiedot/index.html", "index.html", "integritet/index.html", "kontakt/index.html", "not-sent/index.html", "om-oss/index.html", "sent/index.html", "snickeri/index.html"]);
    for (const path of pages) expect(text(site, path), path).toContain(`<html lang="${path.startsWith("fi/") ? "fi" : "sv"}">`);
    expect(text(site, "index.html")).toMatch(/<h1>Text \d+\.<\/h1>/);
    expect(text(site, "fi/index.html")).toMatch(/<h1>FI Text \d+\.<\/h1>/);
    expect(text(site, "fi/sent/index.html")).toContain("Kiitos! Viestisi on lähetetty.");
    expect(text(site, "fi/meista/index.html")).toContain("<title>FI Om oss");
    expect(site.checks.filter((check) => check.level === "error")).toEqual([]);
    expect(site.quality.level).toBe("quality");
  });

  it("shares the pictures, fonts and stylesheet: one of each, linked from both languages", async () => {
    const site = await twoLanguages();
    const paths = site.files.map((file) => file.path);
    expect(paths.filter((path) => path.endsWith("site.css"))).toEqual(["site.css"]);
    expect(paths.filter((path) => path.startsWith("fonts/")).length).toBe(FONT_FILES.length);
    expect(paths.some((path) => /^fi\/(img|fonts)\//.test(path))).toBe(false);
    expect(paths.filter((path) => path.startsWith("img/"))).toEqual(["img/image-1.webp", "img/image-2.webp"]);
    expect(text(site, "index.html")).toContain('<link rel="stylesheet" href="./site.css">');
    expect(text(site, "fi/index.html")).toContain('<link rel="stylesheet" href="../site.css">');
    expect(text(site, "fi/meista/index.html")).toContain('<link rel="stylesheet" href="../../site.css">');
    // The same picture file, from the site's top, in both.
    expect(text(site, "index.html")).toContain('src="/img/image-1.webp"');
    expect(text(site, "fi/index.html")).toContain('src="/img/image-1.webp"');
    expect(text(site, "fi/index.html")).toContain('alt="FI Text 1."');
  });

  it("links every page to itself in the other language, both ways, named in that language", async () => {
    const site = await twoLanguages();
    const pairs = [["index.html", "fi/index.html"], ["om-oss/index.html", "fi/meista/index.html"], ["snickeri/index.html", "fi/puusepantyot/index.html"], ["kontakt/index.html", "fi/yhteystiedot/index.html"], ["integritet/index.html", "fi/tietosuoja/index.html"], ["sent/index.html", "fi/sent/index.html"], ["not-sent/index.html", "fi/not-sent/index.html"]];
    const target = (from: string) => {
      const [, href, hreflang, lang, label] = header(text(site, from)).match(/<a href="([^"]*)" hreflang="(\w+)" lang="(\w+)">([^<]+)<\/a>/)!;
      const folder = from.slice(0, from.lastIndexOf("/") + 1);
      return { path: `${new URL(href, `http://site.test/${folder}`).pathname.slice(1)}index.html`, hreflang, lang, label };
    };
    for (const [sv, fi] of pairs) {
      expect(target(sv), sv).toEqual({ path: fi, hreflang: "fi", lang: "fi", label: "Suomeksi" });
      expect(target(fi), fi).toEqual({ path: sv, hreflang: "sv", lang: "sv", label: "På svenska" });
    }
    expect(target("404.html").path).toBe("fi/index.html");
    expect(header(text(site, "index.html"))).toContain('aria-label="Språk"');
    expect(header(text(site, "fi/index.html"))).toContain('aria-label="Kielet"');
  });

  it("names each page's two addresses for search engines when the published site's address is known, and not otherwise", async () => {
    const alternates = (html: string) => html.slice(0, html.indexOf("</head>")).match(/<link rel="alternate"[^>]*>/g) ?? [];
    const site = await twoLanguages(undefined, { production: { ...production, siteUrl: "https://example.com" } });
    const about = ['<link rel="alternate" hreflang="sv" href="https://example.com/om-oss/">', '<link rel="alternate" hreflang="fi" href="https://example.com/fi/meista/">', '<link rel="alternate" hreflang="x-default" href="https://example.com/om-oss/">'];
    expect(alternates(text(site, "om-oss/index.html"))).toEqual(about);
    expect(alternates(text(site, "fi/meista/index.html"))).toEqual(about);
    expect(alternates(text(site, "fi/index.html"))).toEqual(['<link rel="alternate" hreflang="sv" href="https://example.com/">', '<link rel="alternate" hreflang="fi" href="https://example.com/fi/">', '<link rel="alternate" hreflang="x-default" href="https://example.com/">']);
    expect(site.checks.filter((check) => check.level === "error")).toEqual([]);
    // Published without a known address, and a review link: nothing.
    for (const input of [{ production }, {}]) {
      const plain = await twoLanguages(undefined, input);
      expect(plain.files.some((file) => new TextDecoder().decode(file.body).includes('rel="alternate"'))).toBe(false);
    }
  });

  it("keeps every other link inside the language it is in, and every link leads to a built page", async () => {
    const site = await twoLanguages();
    const paths = new Set(site.files.map((file) => file.path));
    for (const file of site.files.filter((entry) => entry.path.endsWith(".html"))) {
      const fi = file.path.startsWith("fi/");
      const folder = file.path.slice(0, file.path.lastIndexOf("/") + 1);
      const links = [...new TextDecoder().decode(file.body).matchAll(/<a\b([^>]*)>/g)].map(([, attrs]) => attrs).filter((attrs) => !/hreflang=/.test(attrs)).map((attrs) => attrs.match(/href="([^"]*)"/)![1]);
      expect(links.length, file.path).toBeGreaterThan(3);
      for (const href of links) {
        if (/^(#|mailto:|tel:|https?:)/.test(href)) continue;
        const target = new URL(href, `http://site.test/${folder}`).pathname.slice(1);
        expect(target.startsWith("fi/"), `${file.path} → ${href}`).toBe(fi);
        expect(paths.has(`${target}index.html`), `${file.path} → ${href}`).toBe(true);
      }
    }
    expect(text(site, "fi/index.html")).toContain('<a href="puusepantyot/">');
    expect(text(site, "fi/meista/index.html")).toContain('href="../yhteystiedot/"');
    expect(text(site, "fi/meista/index.html")).not.toMatch(/href="[./]*(om-oss|kontakt|integritet|snickeri)\/"(?! hreflang)/);
  });

  it("puts the hidden back field only on the other language's forms, and the form server returns that visitor to /fi/sent/", async () => {
    const site = await twoLanguages();
    for (const path of ["index.html", "kontakt/index.html"]) {
      expect(text(site, path)).toContain(`action="${formAction}"`);
      expect(text(site, path)).toContain('<input type="hidden" name="lang" value="sv"/>');
      expect(text(site, path)).not.toContain('name="back"');
    }
    for (const path of ["fi/index.html", "fi/yhteystiedot/index.html"]) {
      expect(text(site, path)).toContain(`action="${formAction}"`);
      expect(text(site, path)).toContain('<input type="hidden" name="lang" value="sv"/><input type="hidden" name="back" value="fi"/>');
    }
    const post = async (fields: Record<string, string>) => {
      const form = new FormData();
      for (const [name, value] of Object.entries({ form: "contact", lang: "sv", name: "Test Testsson (TEST)", email: "test@example.fi", message: "Hej", ...fields })) form.set(name, value);
      const mails: { subject: string }[] = [];
      const response = await handleForm("k".repeat(32), form, { find: async () => ({ siteUrl: "https://test.example" }), take: async () => ({ limited: false, recipient: "client@example.fi", siteName: "Test", siteUrl: "https://test.example" }), counted: async () => undefined, send: async (mail) => (mails.push(mail), true) });
      return { location: response.headers.get("location"), subject: mails[0].subject };
    };
    // The Finnish page's fields: the visitor returns to the Finnish sent page, the firm's mail is in Swedish.
    expect(await post({ back: "fi" })).toEqual({ location: "https://test.example/fi/sent/", subject: "Nytt meddelande från Test" });
    expect(await post({})).toEqual({ location: "https://test.example/sent/", subject: "Nytt meddelande från Test" });
    expect(site.files.some((file) => file.path === "fi/sent/index.html")).toBe(true);
  });

  it("refuses while a text has no Finnish version, naming where it is", async () => {
    const refused = await twoLanguages((spec) => {
      (spec.pages[1].title as Record<string, string>).fi = "";
    }).catch((failure: unknown) => failure);
    expect(refused).toBeInstanceOf(BuildRefused);
    expect((refused as BuildRefused).checks).toEqual([{ level: "error", message: "The site is in sv and fi, but 1 text has no fi version yet (pages.1.title). Write them, or take fi off the site's languages." }]);
  });

  it("builds a prototype in both languages, with every form off and both kept from search engines", async () => {
    const site = await twoLanguages(undefined, {});
    for (const path of ["index.html", "fi/index.html", "fi/yhteystiedot/index.html"]) {
      expect(text(site, path)).toContain('content="noindex,nofollow"');
      expect(text(site, path)).toMatch(/type="submit" disabled=""/);
    }
    expect(text(site, "fi/index.html")).toContain("Prototyyppi: Axivo. Ei julkinen.");
    expect(text(site, "index.html")).toContain("Prototyp av Axivo. Inte offentlig.");
    expect(site.files.filter((file) => file.path.endsWith("robots.txt")).map((file) => file.path)).toEqual(["robots.txt"]);
  });

  it("with Axivo Signature motion, gives every page of both languages the layer's head block, from the site's one signature folder", async () => {
    const site = await twoLanguages((spec) => {
      spec.brand.concept = { ...spec.brand.concept, signatureMotion: true };
    });
    expect(site.files.filter((file) => file.path.includes("signature/")).every((file) => file.path.startsWith("signature/"))).toBe(true);
    for (const file of site.files.filter((entry) => entry.path.endsWith(".html"))) {
      const up = "../".repeat(file.path.split("/").length - 1) || "./";
      expect(new TextDecoder().decode(file.body), file.path).toContain(`<script type="module" src="${up}signature/site.js" blocking="render"></script>`);
    }
    expect(site.checks.filter((check) => check.level === "error")).toEqual([]);
  });

  it("serves both languages on a review link, each page's links and stylesheet resolving under the link", async () => {
    const site = await twoLanguages(undefined, {});
    const stored = new Map(site.files.map((file) => [`${site.storagePrefix}/${file.path}`, file.body]));
    const serve = (segments: string[]) => serveBuild(site.shareToken, segments, { find: async () => ({ storagePrefix: site.storagePrefix, expiresAt: site.expiresAt.toISOString(), revokedAt: null }), read: async (path) => stored.get(path) ?? null, now: () => now });
    const prefix = `http://studio.test/s/${site.shareToken}/`;
    const page = await serve(["fi", "meista"]);
    expect(page.status).toBe(200);
    const html = await page.text();
    const base = new URL(html.match(/<base href="([^"]+)">/)![1], "http://studio.test").href;
    expect(base).toBe(`${prefix}fi/meista/`);
    const resolve = (href: string) => new URL(href, base).href.replace(prefix, "");
    expect(resolve(html.match(/<link rel="stylesheet" href="([^"]+)">/)![1])).toBe("site.css");
    expect(resolve(header(html).match(/<a href="([^"]*)" hreflang="sv"/)![1])).toBe("om-oss/");
    expect(resolve(header(html).match(/<a class="mark" href="([^"]*)"/)![1])).toBe("fi/");
    expect((await serve(["fi"])).status).toBe(200);
    expect((await serve(["site.css"])).status).toBe(200);
  });
});
