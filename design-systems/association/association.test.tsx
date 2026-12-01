import { describe, expect, it } from "vitest";
import { build, eventsOf, parseWhen, previewPage, richText } from "./index";
import { siteSpecSchema } from "@/lib/site-spec/schema";
import { enhanceSite } from "../../signature/layer/enhance.mjs";
import association from "../../signature/layer/maps/association.mjs";
import { SPECULATION_RULES, SPECULATION_TAG, withoutSpeculationRules } from "../navigation";
import { elementsWith, pageTransitions, speculationRulesOf, topLevelRules, transitionNames } from "../navigation-checks";

/** An invented association, so the tests carry no real person or client. */
function spec() {
  const sv = (text: string) => ({ sv: text });
  const seo = (title: string) => ({ title: sv(title), description: sv(`${title}.`), noindex: false });
  return {
    specVersion: 1,
    locales: { available: ["sv"], default: "sv" },
    strategy: { goal: { text: "Testa." }, audiences: [], primaryCta: { label: sv("Bli medlem"), targetPageId: "join" }, tone: "" },
    brand: { colors: { primary: "#84091D", secondary: "#69726D", accent: "#682C14", background: "#F3F3F0", text: "#2A1A10", neutral: ["#5D625F"] }, typography: { heading: { family: "Courier New", weight: 700 }, body: { family: "system-ui", weight: 400 }, scale: "1.25" }, radius: "none", density: "regular" },
    assets: [{ id: "logo", kind: "logo", alt: sv("Påhittade föreningens logotyp"), origin: "client_supplied", description: "" }],
    pages: [
      { id: "home", slug: { sv: "" }, title: sv("Hem"), nav: "main", seo: seo("Påhittade föreningen"), sections: [
        { id: "hero-1", kind: "hero", variant: "split_image_right", heading: sv("Påhittade föreningen"), subheading: sv("En testförening."), mediaAssetId: "logo", buttons: [{ label: sv("Bli medlem"), targetPageId: "join" }] },
        { id: "cta-1", kind: "cta", variant: "banner", heading: sv("Gå med"), body: sv("Det kostar 5 €."), button: { label: sv("Bli medlem"), targetPageId: "join" } },
      ] },
      { id: "events", slug: { sv: "evenemang" }, title: sv("Evenemang"), nav: "main", seo: seo("Evenemang"), sections: [
        { id: "text-1", kind: "text", variant: "single_column", heading: sv("Evenemang"), body: sv("Allt vi gör.") },
        { id: "list-1", kind: "features", variant: "list", heading: sv("Kalender"), items: [
          { id: "e1", title: sv("Vecka 51, december 2026 · Höstmöte"), body: sv("Datum kommer.") },
          { id: "e2", title: sv("15.10.2026 · Spelkväll"), body: sv("Spel.") },
        ] },
      ] },
      { id: "docs", slug: { sv: "dokument" }, title: sv("Dokument"), nav: "main", seo: seo("Dokument"), sections: [
        { id: "text-2", kind: "text", variant: "single_column", heading: sv("Dokument"), body: sv("Läs.") },
        { id: "list-2", kind: "features", variant: "list", heading: sv("Protokoll"), items: [{ id: "d1", title: sv("Möte 1/26"), body: sv("PDF.") }] },
      ] },
      { id: "join", slug: { sv: "bli-medlem" }, title: sv("Bli medlem"), nav: "main", seo: seo("Bli medlem"), sections: [
        { id: "contact-1", kind: "contact", variant: "form_and_details", heading: sv("Bli medlem"), body: sv("Fyll i.\n\nAvgift: 5 €"), formId: "member" },
      ] },
      { id: "contact", slug: { sv: "kontakt" }, title: sv("Kontakt"), nav: "main", seo: seo("Kontakt"), sections: [
        { id: "contact-2", kind: "contact", variant: "form_and_details", heading: sv("Kontakta oss"), body: sv("Skriv till oss.\n\nE-post: info@example.org\nInstagram: @paahittad"), formId: "msg" },
      ] },
    ],
    forms: [
      { id: "member", purpose: "contact", fields: ["name", "email", "phone"], consentText: sv("Jag betalar avgiften."), recipient: "client_contact" },
      { id: "msg", purpose: "contact", fields: ["name", "email", "message"], consentText: sv(""), recipient: "client_contact" },
    ],
    integrations: { analytics: { enabled: false }, maps: { enabled: false }, booking: { enabled: false }, newsletter: { enabled: false }, store: { enabled: false } },
    seo: { siteName: sv("Påhittade föreningen"), defaultDescription: sv("En påhittad förening för tester."), structuredData: "Organization" },
    accessibility: { target: "WCAG 2.2 AA" },
  };
}

const options = { files: { logo: "img/logo.png" }, documents: { d1: "dokument/mote-1.pdf" }, smallLogo: "logo", status: "prototype" as const, today: new Date(Date.UTC(2026, 10, 16)) };
const page = (files: ReturnType<typeof build>, path: string) => files.find((file) => file.path === path)!.text;

describe("association design system", () => {
  it("reads a spec exactly as Studio OS stores it", () => {
    expect(siteSpecSchema.safeParse(spec()).success).toBe(true);
  });

  it("writes one page per spec page, each with one main heading and no scripts", () => {
    const files = build(spec(), options);
    expect(files.map((file) => file.path).sort()).toEqual(["404.html", "bli-medlem/index.html", "dokument/index.html", "evenemang/index.html", "index.html", "kontakt/index.html", "not-sent/index.html", "robots.txt", "sent/index.html", "site.css"]);
    for (const file of files.filter((entry) => entry.path.endsWith(".html"))) {
      expect(file.text.match(/<h1[ >]/g)).toHaveLength(1);
      // The head's speculation rules are data the browser reads, not a script it runs.
      expect(file.text.replace(SPECULATION_TAG, "")).not.toMatch(/<script/i);
    }
  });

  it("keeps a prototype out of search engines and switches its forms off", () => {
    const files = build(spec(), options);
    expect(page(files, "index.html")).toContain('content="noindex,nofollow"');
    expect(page(files, "kontakt/index.html")).toMatch(/<button class="btn" type="submit" disabled>/);
    expect(page(files, "kontakt/index.html")).toContain("avstängt i prototypen");
    const approved = build(spec(), { ...options, status: "approved" });
    expect(page(approved, "index.html")).not.toContain("noindex");
    expect(approved.some((file) => file.path === "robots.txt")).toBe(false);
  });

  it("says what happens after sending on a working form, and not on a prototype's", () => {
    const withNote = spec();
    Object.assign(withNote.forms[0], { replyNote: { sv: "Ditt meddelande skickas till direktionen (test)." } });
    const contactPage = (files: ReturnType<typeof build>) => files.filter((f) => f.path.endsWith(".html")).map((f) => f.text).join("");
    expect(contactPage(build(withNote, options))).not.toContain("skickas till direktionen (test)");
    expect(contactPage(build(withNote, { ...options, status: "approved" }))).toContain("Ditt meddelande skickas till direktionen (test).");
  });

  it("tells the form server the site's language, so the mail to the association is in it", () => {
    expect(page(build(spec(), options), "kontakt/index.html")).toContain('<input type="hidden" name="lang" value="sv">');
  });

  it("sends a published site's forms to the given server, and nowhere else", () => {
    const live = page(build(spec(), { ...options, status: "approved", formAction: "https://studio.example/api/site-forms/abc" }), "kontakt/index.html");
    expect(live).toContain('action="https://studio.example/api/site-forms/abc"');
    expect(live).toMatch(/<input type="hidden" name="form" value="[^"]+">/);
    expect(live).not.toContain("disabled>");
    const odd = page(build(spec(), { ...options, status: "approved", formAction: 'javascript:alert(1)"' }), "kontakt/index.html");
    expect(odd).toContain('action="/api/contact"');
  });

  it("names the agency that made the prototype, never Studio OS", () => {
    expect(page(build(spec(), options), "index.html")).toContain("Prototyp av Axivo. Inte offentlig.");
    const other = page(build(spec(), { ...options, madeBy: "Byrå & Co" }), "index.html");
    expect(other).toContain("Prototyp av Byrå &amp; Co. Inte offentlig.");
    expect(other).not.toContain("Axivo");
    expect(other).not.toContain("Studio OS");
  });

  it("reads dated list items as events and sorts them by the build date", () => {
    expect(parseWhen("15.10.2026")).toMatchObject({ day: "15", month: "okt 2026" });
    expect(parseWhen("Vecka 51, december 2026")).toMatchObject({ day: "v. 51", month: "dec 2026" });
    expect(parseWhen("Vecka 51, december 2026").latest!.toISOString().slice(0, 10)).toBe("2026-12-20");
    expect(eventsOf(siteSpecSchema.parse(spec()), "sv")!.events.map((event) => event.title)).toEqual(["Höstmöte", "Spelkväll"]);
    const files = build(spec(), options);
    const events = page(files, "evenemang/index.html");
    expect(events).toMatch(/class="event"><div class="date"[^>]*><b>v. 51/);
    expect(events).toMatch(/class="event is-past"><div class="date"[^>]*><b>15/);
    const home = page(files, "index.html");
    expect(home).toContain("Kommande evenemang");
    expect(home).toContain("Höstmöte");
    expect(home).not.toContain("Spelkväll");
  });

  it.each([
    {
      lang: "fi" as const,
      events: ["Viikko 51, joulukuu 2026 · Syyskokous", "15.10.2026 · Pelti-ilta"],
      words: ["Siirry sisältöön", "Päävalikko", "Tulevat tapahtumat", "Kaikki tapahtumat", "Lataa", "Lähetä", "Lomake ei ole käytössä prototyypissä.", "Prototyyppi: Axivo. Ei julkinen."],
      week: "vk 51", month: "joulukuu 2026", notFound: "Sivua ei löytynyt", sent: "Kiitos! Viestisi on lähetetty.",
    },
    {
      lang: "en" as const,
      events: ["Week 51, december 2026 · Autumn meeting", "15.10.2026 · Games night"],
      words: ["Skip to content", "Coming up", "All events", "Download", "Send", "The form is switched off in the prototype.", "Prototype by Axivo. Not public."],
      week: "Wk 51", month: "Dec 2026", notFound: "Page not found", sent: "Thank you. Your message was sent.",
    },
  ])("builds a whole site in $lang, with its own words and dates and none of the Swedish ones", ({ lang, events, words, week, month, notFound, sent }) => {
    // The same invented association, written in another language.
    const relabel = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(relabel);
      if (value && typeof value === "object") {
        const entries = Object.entries(value);
        if (entries.length === 1 && entries[0][0] === "sv" && typeof entries[0][1] === "string") return { [lang]: entries[0][1] };
        return Object.fromEntries(entries.map(([key, inner]) => [key, relabel(inner)]));
      }
      return value;
    };
    const source = relabel(spec()) as ReturnType<typeof spec>;
    source.locales = { available: [lang], default: lang } as unknown as typeof source.locales;
    const list = (source.pages[1].sections[1] as { items: { title: Record<string, string> }[] }).items;
    list[0].title = { [lang]: events[0] };
    list[1].title = { [lang]: events[1] };

    const files = build(source, options);
    const all = files.filter((file) => file.path.endsWith(".html")).map((file) => file.text).join("\n");
    expect(all).toContain(`<html lang="${lang}">`);
    expect(all).not.toContain('<html lang="sv">');
    for (const word of words) expect(all).toContain(word);
    for (const swedish of ["Hoppa till innehållet", "Kommande evenemang", "Alla evenemang", "Ladda ner", ">Skicka<", "Prototyp av", "Sidan hittades inte", "Till startsidan"]) expect(all).not.toContain(swedish);

    const eventsPage = page(files, "evenemang/index.html");
    expect(eventsPage).toMatch(new RegExp(`class="event"><div class="date"[^>]*><b>${week}</b><span>${month}</span>`));
    expect(eventsPage).toMatch(/class="event is-past"><div class="date"[^>]*><b>15/);
    expect(page(files, "index.html")).toContain(events[0].split(" · ")[1]);
    expect(page(files, "404.html")).toContain(notFound);
    expect(page(files, "sent/index.html")).toContain(sent);
  });

  describe("a site in two languages", () => {
    // The invented association in Swedish (its main language) and Finnish.
    const FI: Record<string, string> = {
      "": "", evenemang: "tapahtumat", dokument: "asiakirjat", "bli-medlem": "liity", kontakt: "yhteystiedot",
      "Vecka 51, december 2026 · Höstmöte": "Viikko 51, joulukuu 2026 · Syyskokous", "15.10.2026 · Spelkväll": "15.10.2026 · Peli-ilta",
    };
    const both = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(both);
      if (value && typeof value === "object") {
        const entries = Object.entries(value);
        if (entries.length === 1 && entries[0][0] === "sv" && typeof entries[0][1] === "string") {
          const sv = entries[0][1];
          return { sv, fi: sv in FI ? FI[sv] : sv ? `FI ${sv}` : "" };
        }
        return Object.fromEntries(entries.map(([key, inner]) => [key, both(inner)]));
      }
      return value;
    };
    const twoLanguages = () => {
      const source = both(spec()) as ReturnType<typeof spec>;
      source.locales = { available: ["sv", "fi"], default: "sv" } as unknown as typeof source.locales;
      return source;
    };

    it("builds every page in both, the main language at / and Finnish under /fi/, with its own words", () => {
      const files = build(twoLanguages(), options);
      const paths = files.map((file) => file.path);
      for (const path of ["index.html", "evenemang/index.html", "kontakt/index.html", "sent/index.html", "fi/index.html", "fi/tapahtumat/index.html", "fi/yhteystiedot/index.html", "fi/sent/index.html", "fi/not-sent/index.html"]) expect(paths).toContain(path);
      expect(paths.filter((path) => path.endsWith("404.html"))).toEqual(["404.html"]);

      const fiHome = page(files, "fi/index.html");
      expect(fiHome).toContain('<html lang="fi">');
      expect(fiHome).toContain('<a class="brand" href="/fi/">');
      expect(fiHome).toContain("Tulevat tapahtumat");
      expect(fiHome).toContain('href="/fi/tapahtumat/"');
      expect(fiHome).not.toMatch(/href="\/(evenemang|kontakt|dokument|bli-medlem)\/"/);
      expect(page(files, "index.html")).toContain('<html lang="sv">');
      expect(page(files, "fi/tapahtumat/index.html")).toMatch(/class="event"><div class="date"[^>]*><b>vk 51/);
      expect(page(files, "fi/sent/index.html")).toContain('Kiitos! Viestisi on lähetetty.</h1><p><a href="/fi/">Etusivulle</a>');
    });

    it("links each page to the same page in the other language, named in that language", () => {
      const files = build(twoLanguages(), options);
      expect(page(files, "evenemang/index.html")).toContain('<nav class="langs" aria-label="Språk"><a href="/fi/tapahtumat/" hreflang="fi" lang="fi">Suomeksi</a></nav>');
      expect(page(files, "fi/tapahtumat/index.html")).toContain('<nav class="langs" aria-label="Kieli"><a href="/evenemang/" hreflang="sv" lang="sv">På svenska</a></nav>');
      expect(page(files, "fi/index.html")).toContain('<a href="/" hreflang="sv" lang="sv">På svenska</a>');
      // A site in one language has no such links.
      expect(build(spec(), options).some((file) => file.text.includes('class="langs"'))).toBe(false);
    });

    it("sends a Finnish visitor back to the Finnish sent page, and the mail to the association in its main language", () => {
      const published = { ...options, status: "approved" as const, formAction: "https://studio.example/api/site-forms/abc" };
      const files = build(twoLanguages(), published);
      const fiForm = page(files, "fi/yhteystiedot/index.html");
      expect(fiForm).toContain('<input type="hidden" name="lang" value="sv"><input type="hidden" name="back" value="fi">');
      expect(page(files, "kontakt/index.html")).not.toContain('name="back"');
    });

    it("previews one language at a time: the main one even before the translation is done", () => {
      const fi = previewPage(twoLanguages(), { files: {}, today: options.today }, "events", "fi");
      expect(fi.html).toContain('<html lang="fi">');
      expect(fi.html).toContain("Syyskokous");
      const source = twoLanguages();
      (source.pages[1].title as Record<string, string>).fi = "";
      expect(previewPage(source, { files: {}, today: options.today }, "events", "sv").html).toContain('<html lang="sv">');
      expect(() => previewPage(source, { files: {}, today: options.today }, "events", "fi")).toThrow(/no fi version yet \(pages\.1\.title\)/);
      // A language the site does not have: its main one.
      expect(previewPage(twoLanguages(), { files: {}, today: options.today }, "events", "de").html).toContain('<html lang="sv">');
    });

    describe("for search engines, when the site's public address is known", () => {
      const published = { ...options, status: "approved" as const, siteUrl: "https://example.com" };
      const alternates = (html: string) => html.slice(0, html.indexOf("</head>")).match(/<link rel="alternate"[^>]*>/g) ?? [];
      // The same association in English too.
      const EN: Record<string, string> = {
        "": "", evenemang: "events", dokument: "documents", "bli-medlem": "join", kontakt: "contact",
        "Vecka 51, december 2026 · Höstmöte": "Week 51, December 2026 · Autumn meeting", "15.10.2026 · Spelkväll": "15.10.2026 · Game night",
      };
      const third = (value: unknown): unknown => {
        if (Array.isArray(value)) return value.map(third);
        if (!value || typeof value !== "object") return value;
        const entry = value as Record<string, unknown>;
        if (Object.keys(entry).join() === "sv,fi" && typeof entry.sv === "string") return { ...entry, en: entry.sv in EN ? EN[entry.sv] : entry.sv ? `EN ${entry.sv}` : "" };
        return Object.fromEntries(Object.entries(entry).map(([key, inner]) => [key, third(inner)]));
      };
      const threeLanguages = () => {
        const source = third(twoLanguages()) as ReturnType<typeof spec>;
        source.locales = { available: ["sv", "fi", "en"], default: "sv" } as unknown as typeof source.locales;
        return source;
      };

      it("names each page's address in both languages, and the main language's for everyone else", () => {
        const files = build(twoLanguages(), published);
        const home = ['<link rel="alternate" hreflang="sv" href="https://example.com/">', '<link rel="alternate" hreflang="fi" href="https://example.com/fi/">', '<link rel="alternate" hreflang="x-default" href="https://example.com/">'];
        const events = ['<link rel="alternate" hreflang="sv" href="https://example.com/evenemang/">', '<link rel="alternate" hreflang="fi" href="https://example.com/fi/tapahtumat/">', '<link rel="alternate" hreflang="x-default" href="https://example.com/evenemang/">'];
        // Both versions of a page say the same, so each confirms the other.
        expect(alternates(page(files, "index.html"))).toEqual(home);
        expect(alternates(page(files, "fi/index.html"))).toEqual(home);
        expect(alternates(page(files, "evenemang/index.html"))).toEqual(events);
        expect(alternates(page(files, "fi/tapahtumat/index.html"))).toEqual(events);
        // Every address named is a page of the build, and the one the language link leads to.
        const paths = new Set(files.map((file) => file.path));
        for (const file of files.filter((entry) => entry.path.endsWith("index.html") && !/sent\//.test(entry.path))) {
          const found = alternates(file.text);
          expect(found, file.path).toHaveLength(3);
          for (const link of found) expect(paths.has(`${link.match(/href="https:\/\/example\.com\/([^"]*)"/)![1]}index.html`), link).toBe(true);
          const other = file.path.startsWith("fi/") ? "sv" : "fi";
          const linked = file.text.match(new RegExp(`<a href="([^"]*)" hreflang="${other}" lang="${other}">`))![1];
          expect(found).toContain(`<link rel="alternate" hreflang="${other}" href="https://example.com${linked}">`);
        }
        // The pages after a form and the 404 page are not pages to find.
        for (const path of ["sent/index.html", "fi/not-sent/index.html", "404.html"]) expect(alternates(page(files, path)), path).toEqual([]);
      });

      it("names all three languages of a site in three, on the front page and the pages under it", () => {
        const files = build(threeLanguages(), { ...published, siteUrl: "https://www.example.com/" });
        const contact = ['<link rel="alternate" hreflang="sv" href="https://www.example.com/kontakt/">', '<link rel="alternate" hreflang="fi" href="https://www.example.com/fi/yhteystiedot/">', '<link rel="alternate" hreflang="en" href="https://www.example.com/en/contact/">', '<link rel="alternate" hreflang="x-default" href="https://www.example.com/kontakt/">'];
        for (const path of ["kontakt/index.html", "fi/yhteystiedot/index.html", "en/contact/index.html"]) expect(alternates(page(files, path)), path).toEqual(contact);
        expect(alternates(page(files, "en/index.html"))).toEqual(['<link rel="alternate" hreflang="sv" href="https://www.example.com/">', '<link rel="alternate" hreflang="fi" href="https://www.example.com/fi/">', '<link rel="alternate" hreflang="en" href="https://www.example.com/en/">', '<link rel="alternate" hreflang="x-default" href="https://www.example.com/">']);
      });

      it("adds nothing without the address, or with one that is not a plain https address", () => {
        const without = build(twoLanguages(), { ...options, status: "approved" });
        expect(without.some((file) => file.text.includes('rel="alternate"'))).toBe(false);
        for (const siteUrl of ["", "example.com", "http://example.com", "https://example.com/path", 'https://example.com"><script>']) expect(build(twoLanguages(), { ...published, siteUrl }), siteUrl).toEqual(without);
        // The preview draws one language alone.
        expect(previewPage(twoLanguages(), { files: {}, today: options.today, siteUrl: "https://example.com" }, "events", "fi").html).not.toContain('rel="alternate"');
      });

      it("leaves a site in one language exactly as it was", () => {
        expect(build(spec(), published)).toEqual(build(spec(), { ...options, status: "approved" }));
      });
    });

    it("refuses to build while a text is missing in the second language, and says which", () => {
      const source = twoLanguages();
      (source.pages[1].title as Record<string, string>).fi = "";
      expect(() => build(source, options)).toThrow(/1 text has no fi version yet \(pages\.1\.title\)/);
    });
  });

  it("offers attached documents for download and refuses a document for an unknown item", () => {
    expect(page(build(spec(), options), "dokument/index.html")).toContain('<a class="dl" href="/dokument/mote-1.pdf">');
    expect(() => build(spec(), { ...options, documents: { nope: "x.pdf" } })).toThrow(/not a list item/);
  });

  it("makes the main call to action the menu's button and links details", () => {
    const home = page(build(spec(), options), "index.html");
    expect(home).toMatch(/<nav class="nav"[^>]*>.*<a class="btn" href="\/bli-medlem\/">Bli medlem<\/a><\/nav>/);
    expect(richText("E-post: info@example.org\nInstagram: @paahittad")).toContain('<a href="https://www.instagram.com/paahittad/">@paahittad</a>');
    expect(richText("1. ett\n2. två")).toBe("<ol><li>ett</li><li>två</li></ol>");
  });

  it("keeps the main action beside the menu's button on a phone: one, the same link, in the header that stays", () => {
    const built = build(spec(), options);
    const css = page(built, "site.css");
    for (const file of built.filter((one) => one.path.endsWith(".html"))) {
      // The same link as the wide menu's button, once, between the languages and the menu's button.
      expect(file.text.match(/<a class="btn top-cta" href="\/bli-medlem\/"[^>]*>Bli medlem<\/a><details class="menu">/g), file.path).toHaveLength(1);
      expect(file.text.match(/<header class="top">/g), file.path).toHaveLength(1);
    }
    expect(css).toContain(".top{background:var(--bg);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}");
    expect(css).toContain(".top-cta{display:none}");
    expect(css).toContain("html{scroll-padding-top:88px}");
    const phone = css.slice(css.indexOf("@media (max-width:920px){.nav{display:none}"));
    expect(phone).toMatch(/\.btn\.top-cta\{display:flex;[^}]*min-height:44px/);
    // The copy inside the open menu goes, so there is never a second one on screen.
    expect(phone).toContain(".menu nav a.btn{display:none}");
    // The Signature layer adds no floating copy to this design.
    expect(JSON.stringify(association.rules)).not.toContain('"cta"');
  });

  it("refuses an image without a file", () => {
    expect(() => build(spec(), { ...options, files: {} })).toThrow(/No file for the image logo/);
  });

  it("draws one page for the Studio OS preview, with inline styles, linked images and boxes for missing ones", () => {
    const linked = previewPage(spec(), { files: { logo: "https://storage.example/signed/logo.png?token=x" }, today: options.today }, "events");
    expect(linked.pageId).toBe("events");
    expect(linked.html).toContain("<style>");
    expect(linked.html).not.toContain('href="/site.css"');
    expect(linked.html).toContain("<h1>Evenemang</h1>");
    const home = previewPage(spec(), { files: { logo: "https://storage.example/signed/logo.png?token=x" }, today: options.today });
    expect(home.html).toContain('src="https://storage.example/signed/logo.png?token=x"');
    const missing = previewPage(spec(), { files: {}, today: options.today });
    expect(missing.html).toContain('class="nofile"');
    expect(previewPage(spec(), { files: {}, today: options.today }, "nope").pageId).toBe("home");
  });

  it("offers a picture at the widths a build made, sized for its place, and keeps everything else about it", () => {
    const pictures = { logo: { width: 1100, height: 653, variants: [{ path: "img/logo-320.webp", width: 320 }, { path: "img/logo-640.webp", width: 640 }, { path: "img/logo-1100.webp", width: 1100 }] } };
    const made = page(build(spec(), { ...options, files: { logo: "img/logo-1100.webp" }, pictures, icon: "img/logo-icon.png" }), "index.html");
    const set = 'srcset="/img/logo-320.webp 320w, /img/logo-640.webp 640w, /img/logo-1100.webp 1100w"';
    expect(made).toContain(`<img src="/img/logo-1100.webp" ${set} sizes="(max-width: 820px) min(340px, calc(100vw - 48px)), min(487px, calc(47.5vw - 46px))" alt="Påhittade föreningens logotyp" class="hero-media" width="1100" height="653" fetchpriority="high" style="aspect-ratio:1100/653">`);
    expect(made).toContain(`<img src="/img/logo-1100.webp" ${set} sizes="64px" alt="Påhittade föreningen" width="64" height="39" style="aspect-ratio:1100/653">`);
    expect(made).toContain(`<img src="/img/logo-1100.webp" ${set} sizes="150px" alt="Påhittade föreningens logotyp" width="150" height="91" style="aspect-ratio:1100/653">`);
    expect(made).toContain('<link rel="icon" href="/img/logo-icon.png">');
    // Without them: exactly the page as before.
    const plain = page(build(spec(), options), "index.html");
    expect(plain).not.toContain("srcset");
    expect(plain).toContain('<img src="/img/logo.png" alt="Påhittade föreningens logotyp" class="hero-media" width="1100" height="653" fetchpriority="high">');
    expect(plain).toContain('<link rel="icon" href="/img/logo.png">');
    const strip = (html: string) => html.replace(/<img\b[^>]*>/g, "<img>").replace(/<link rel="icon"[^>]*>/, "");
    expect(strip(made)).toBe(strip(plain));
  });

  it("shows a picture's own colour in its box until it has loaded, and never behind a logo", () => {
    const variants = [{ path: "img/logo-640.webp", width: 640 }, { path: "img/logo-1100.webp", width: 1100 }];
    const withBoard = spec();
    withBoard.assets.push({ id: "anna", kind: "photo", alt: { sv: "Anna" }, origin: "client_supplied", description: "" } as never);
    withBoard.pages[0].sections.push({ id: "team-1", kind: "team", variant: "grid", heading: { sv: "Styrelsen" }, items: [{ id: "p1", name: "Anna", role: { sv: "Ordförande" }, assetId: "anna" }] } as never);
    const home = (logoColour?: string, annaColour?: string) =>
      page(
        build(withBoard, {
          ...options,
          files: { logo: "img/logo-1100.webp", anna: "img/anna-640.webp" },
          pictures: { logo: { width: 1100, height: 653, variants, ...(logoColour ? { color: logoColour } : {}) }, anna: { width: 600, height: 800, variants: [{ path: "img/anna-640.webp", width: 640 }], ...(annaColour ? { color: annaColour } : {}) } },
        }),
        "index.html",
      );
    const made = home("#3a4b5c", "#A0B0C0");
    // The hero's picture: after the shape it keeps. A board portrait is cropped by the stylesheet, so the colour stands alone.
    expect(made).toContain('class="hero-media" width="1100" height="653" fetchpriority="high" style="aspect-ratio:1100/653;background-color:#3a4b5c">');
    expect(made).toMatch(/<img src="\/img\/anna-640\.webp"[^>]* alt="Anna" width="240" height="320" loading="lazy" style="background-color:#A0B0C0">/);
    // The header's and the footer's logo: never, whatever the build says.
    expect(made).toContain('sizes="64px" alt="Påhittade föreningen" width="64" height="39" style="aspect-ratio:1100/653">');
    expect(made).toContain('width="150" height="91" style="aspect-ratio:1100/653">');
    expect(made.split("background-color:#").length - 1).toBe(2);
    // Without a colour, and with one that is not six hex digits: the page as it was.
    const plain = home();
    expect(plain).not.toContain("background-color:#");
    expect(plain).toContain('fetchpriority="high" style="aspect-ratio:1100/653">');
    expect(plain).toMatch(/<img src="\/img\/anna-640\.webp"[^>]* loading="lazy">/);
    for (const bad of ["red", "#fff", "#12345g", '#3a4b5c"><script>alert(1)</script>', "#3a4b5c;background:url(https://example.com/x)"]) expect(home(bad, bad), bad).toBe(plain);
    const strip = (html: string) => html.replace(/<img\b[^>]*>/g, "<img>");
    expect(strip(made)).toBe(strip(plain));
    // A loaded picture covers its colour: nothing in the stylesheet lets one sit inside its box.
    expect(page(build(spec(), options), "site.css")).not.toMatch(/object-fit:(contain|none|scale-down)/);
  });

  it("asks for a wider file when a board portrait is wider in shape than its 3:4 frame", () => {
    const withBoard = spec();
    withBoard.assets.push({ id: "anna", kind: "photo", alt: { sv: "Anna" }, origin: "client_supplied", description: "" } as never);
    withBoard.pages[0].sections.push({ id: "team-1", kind: "team", variant: "grid", heading: { sv: "Styrelsen" }, items: [{ id: "p1", name: "Anna", role: { sv: "Ordförande" }, assetId: "anna" }] } as never);
    const board = (width: number, height: number) => page(build(withBoard, { ...options, files: { ...options.files, anna: "img/anna-640.webp" }, pictures: { anna: { width, height, variants: [{ path: "img/anna-640.webp", width: 640 }] } } }), "index.html").match(/<img src="\/img\/anna[^>]*>/)![0];
    expect(board(600, 800)).toContain('sizes="(max-width: 900px) calc(50vw - 34px), min(247px, calc(25vw - 33px))" alt="Anna" width="240" height="320" loading="lazy">');
    expect(board(1200, 800)).toContain('sizes="(max-width: 900px) calc((50vw - 34px) * 2), calc(min(247px, 25vw - 33px) * 2)"');
  });

  it("uses the brand's logo in the header when no small logo is given", () => {
    const withLogo = { ...spec(), brand: { ...spec().brand, logoAssetId: "logo" } };
    const html = page(build(withLogo, { ...options, smallLogo: undefined }), "index.html");
    expect(html).toMatch(/<a class="brand" href="\/"><img src="\/img\/logo.png"/);
  });

  it("keeps the name in the header on a phone when there is no logo, so the link home is never empty", () => {
    const files = build(spec(), { ...options, smallLogo: undefined });
    expect(page(files, "index.html")).toContain('<a class="brand" href="/"><span>Påhittade föreningen</span></a>');
    const css = page(files, "site.css");
    expect(css).toContain(".brand>*+span{display:none}");
    expect(css).not.toContain(".brand span{display:none}");
  });
});

describe("page changes in the association design", () => {
  const files = build(spec(), options);
  const pages = files.filter((file) => file.path.endsWith(".html"));
  const css = files.find((file) => file.path === "site.css")!.text;

  it("asks for a short cross-fade only where a visitor has not asked for less motion", () => {
    const { inside, outside } = pageTransitions(css);
    expect(outside).toBe("");
    expect(inside.match(/@view-transition\{navigation:auto\}/g)).toHaveLength(1);
    expect(inside).toContain("::view-transition-group(*){animation-duration:.22s}");
    expect(inside).not.toMatch(/@keyframes|translate|transform|scale|rotate/);
  });

  it("names the header and the footer, each once on every page", () => {
    const names = transitionNames(css);
    expect(names).toEqual({ "site-header": ["top"], "site-footer": ["foot"] });
    expect(pages.length).toBeGreaterThan(5);
    for (const file of pages) {
      for (const classes of Object.values(names)) expect(elementsWith(file.text, classes), file.path).toBe(1);
    }
  });

  it("writes the speculation rules once in the head of every page, and none in a preview", () => {
    for (const file of pages) expect(speculationRulesOf(file.text), file.path).toEqual(SPECULATION_RULES);
    // A document to download is a file: the rules leave it alone, by its address.
    expect(page(files, "dokument/index.html")).toContain('href="/dokument/mote-1.pdf"');
    expect(previewPage(spec(), { files: {}, today: options.today }).html).not.toMatch(/<script/i);
  });

  it("with Axivo Signature, changes pages as before: no cross-fade and nothing got ready in advance", () => {
    const enhanced = enhanceSite(pages, { map: "association", preset: "calm" });
    expect(enhanced.files).toHaveLength(pages.length);
    for (const file of enhanced.files) {
      expect(file.text, file.path).not.toContain("speculationrules");
      expect(file.text.indexOf("signature/layer.css"), file.path).toBeGreaterThan(file.text.indexOf("/site.css"));
      const original = withoutSpeculationRules(page(files, file.path));
      expect(original.split("\n").filter((line) => !file.text.split("\n").includes(line)), file.path).toEqual([]);
    }
    const layer = enhanced.assets.find((asset) => asset.path === "signature/layer.css")!.text;
    expect(topLevelRules(layer).filter((rule) => rule.prelude === "@view-transition").map((rule) => rule.body.replace(/\s/g, ""))).toEqual(["navigation:none"]);
    const inOrder = [...`${css}\n${layer}`.matchAll(/@view-transition\s*\{\s*navigation:\s*(\w+)/g)].map((match) => match[1]);
    expect(inOrder).toEqual(["auto", "none"]);
  });
});
