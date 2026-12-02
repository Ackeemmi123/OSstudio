import { describe, expect, it } from "vitest";
import { ASSOCIATION_SITES } from "../../proof/sites/association";
import { build, type AccessibilityFacts } from "./index";
import { SUPERVISOR } from "./statement";

/** The invented allotment society (TEST), in Finnish and Swedish, with its statement's facts. */
const { spec, options } = ASSOCIATION_SITES.koivuranta;
const facts = options.accessibility!;
const files = build(spec, options);
const page = (path: string) => files.find((file) => file.path === path)!.text;
const withFacts = (change: Partial<AccessibilityFacts>) => () => build(spec, { ...options, accessibility: { ...facts, ...change } });

describe("the accessibility statement", () => {
  it("is a page in each language, with the site's facts and one main heading", () => {
    const fi = page("saavutettavuusseloste/index.html");
    const sv = page("sv/tillganglighetsutlatande/index.html");
    expect((fi.match(/<h1[ >]/g) ?? []).length).toBe(1);
    expect((sv.match(/<h1[ >]/g) ?? []).length).toBe(1);
    expect(fi).toContain("<title>Saavutettavuusseloste | Koivurannan puutarhayhdistys</title>");
    expect(fi).toContain("Tämä seloste koskee verkkosivustoa Koivurannan puutarhayhdistys. Sivustosta vastaa Koivurannan puutarhayhdistys ry (TEST).");
    expect(fi).toContain("Sivusto täyttää WCAG 2.1 -ohjeiden A- ja AA-tason saavutettavuusvaatimukset osittain.");
    expect(fi).toContain("<strong>Ruudunlukijalla ei ole vielä tarkistettu (TEST).</strong> Syy:");
    expect(fi).toContain("Seloste on laadittu 1.12.2026. Sivuston saavutettavuus arvioitiin viimeksi 1.12.2026. Arvio on tehty itsearviona.");
    expect(fi).toContain("Automaattinen tarkistus (axe-core 4.10.3) kaikilla 17 sivulla, näytön leveyksillä 320, 390 ja 1280 pikseliä: ei virheitä.");
    expect(fi).toContain("Vastaamme 14 päivän kuluessa.");
    expect(fi).toContain('Palautteen käsittelee yhdistyksen hallitus. Voit käyttää lomaketta tai lähettää sähköpostia osoitteeseen <a href="mailto:hallitus@koivuranta.example">hallitus@koivuranta.example</a>.');
    expect(sv).toContain("Webbplatsen uppfyller delvis tillgänglighetskraven på nivå A och AA i WCAG 2.1.");
    expect(sv).toContain("Utlåtandet utarbetades 1.12.2026. Webbplatsens tillgänglighet bedömdes senast 1.12.2026. Bedömningen är en självbedömning.");
    expect(sv).toContain("i skärmbredderna 320, 390 och 1280 pixlar: inga fel.");
    expect(sv).toContain("Vi svarar inom 14 dagar.");
    expect(sv).toContain("Responsen behandlas av föreningens styrelse.");
  });

  it("names the site by its public address once it has one", () => {
    const published = build(spec, { ...options, siteUrl: "https://koivuranta.example" });
    expect(published.find((file) => file.path === "saavutettavuusseloste/index.html")!.text).toContain("koskee verkkosivustoa koivuranta.example.");
  });

  it("gives Traficom's details exactly as Traficom gives them for a statement, in the page's language", () => {
    for (const [path, locale] of [["saavutettavuusseloste/index.html", "fi"], ["sv/tillganglighetsutlatande/index.html", "sv"]] as const) {
      const s = SUPERVISOR[locale];
      expect(page(path)).toContain(`<p class="supervisor">${s.name}<br>${s.unit}<br><a href="https://${s.web}/">${s.web}</a><br><a href="mailto:${s.email}">${s.email}</a><br>${s.phone}</p>`);
    }
    expect(SUPERVISOR.fi).toEqual({ name: "Liikenne- ja viestintävirasto Traficom", unit: "Saavutettavuusvalvonta", web: "www.saavutettavuusvaatimukset.fi", email: "saavutettavuus@traficom.fi", phone: "puhelinnumero vaihde 029 534 5000" });
    expect(SUPERVISOR.sv).toEqual({ name: "Transport- och kommunikationsverket Traficom", unit: "Tillgänglighetstillsyn", web: "www.tillganglighetskrav.fi", email: "tillganglighet@traficom.fi", phone: "telefonnummer växeln 029 534 5000" });
    expect(page("saavutettavuusseloste/index.html")).toContain("et saa vastausta kahden viikon kuluessa, voit tehdä ilmoituksen Liikenne- ja viestintävirasto Traficomille.");
  });

  it("has a feedback form the server knows by name, switched off in a prototype", () => {
    const fi = page("saavutettavuusseloste/index.html");
    expect(fi).toContain('<input type="hidden" name="form" value="accessibility">');
    expect(fi).toMatch(/<label for="accessibility-email">Sähköpostiosoite<\/label><input id="accessibility-email" name="email" type="email" autocomplete="email" required>/);
    expect(fi).toContain('<button class="btn" type="submit" disabled>Lähetä</button>');
    expect(build(spec, { ...options, status: "approved" }).find((file) => file.path === "saavutettavuusseloste/index.html")!.text).toContain('<button class="btn" type="submit">Lähetä</button>');
  });

  it("is linked from the footer of every page, and each language's statement links to the other's", () => {
    for (const file of files.filter((entry) => entry.path.endsWith(".html"))) {
      const sv = file.path.startsWith("sv/");
      expect(file.text, file.path).toContain(sv ? '<a href="/sv/tillganglighetsutlatande/"' : '<a href="/saavutettavuusseloste/"');
    }
    expect(page("saavutettavuusseloste/index.html")).toContain('<a href="/saavutettavuusseloste/" aria-current="page">Saavutettavuusseloste</a>');
    expect(page("saavutettavuusseloste/index.html")).toContain('<nav class="langs" aria-label="Kieli"><a href="/sv/tillganglighetsutlatande/" hreflang="sv" lang="sv">På svenska</a></nav>');
    expect(page("sv/tillganglighetsutlatande/index.html")).toContain('<a href="/saavutettavuusseloste/" hreflang="fi" lang="fi">Suomeksi</a>');
  });

  it("refuses facts that would make the statement wrong", () => {
    expect(withFacts({ compliance: "full" })).toThrow(/known failures or exceptions/);
    expect(withFacts({ compliance: "full", exceptions: [] })).toThrow(/only after these checks: keyboard, content, screenreader/);
    expect(withFacts({ compliance: "full", exceptions: [], checks: ["automated", "keyboard", "content", "screenreader"], audit: { ...facts.audit!, failures: 2 } })).toThrow(/known failures/);
    expect(withFacts({ compliance: "partial", exceptions: [] })).toThrow(/must say what falls short/);
    expect(withFacts({ organisation: { fi: "Vain suomeksi (TEST)" } })).toThrow(/organisation's name in sv/);
    expect(withFacts({ assessed: "2026-02-30" })).toThrow(/not a day/);
    expect(withFacts({ assessed: "2026-11-01" })).toThrow(/before the statement was first made/);
    expect(withFacts({ feedbackEmail: "not an address" })).toThrow(/address for feedback/);
    expect(withFacts({ audit: undefined })).toThrow(/needs its audit result/);
    // The red team's holes (2.12): "fully" with a result that is not a count, no pages checked, or a day still to come.
    const fully = { compliance: "full" as const, exceptions: [], checks: ["automated" as const, "keyboard" as const, "reflow" as const, "content" as const, "screenreader" as const] };
    expect(withFacts({ ...fully, audit: { ...facts.audit!, failures: Number.NaN } })).toThrow(/whole number, zero or more/);
    expect(withFacts({ ...fully, audit: { ...facts.audit!, failures: -2 } })).toThrow(/whole number, zero or more/);
    expect(withFacts({ ...fully, audit: { ...facts.audit!, failures: 0.5 } })).toThrow(/whole number, zero or more/);
    expect(withFacts({ ...fully, audit: { ...facts.audit!, pages: 0 } })).toThrow(/at least one page/);
    expect(withFacts({ ...fully, audit: { ...facts.audit!, widths: [] } })).toThrow(/screen widths/);
    expect(withFacts({ ...fully, assessed: "2099-01-01" })).toThrow(/not come yet/);
    // A site with every check by a person and no known gap can say "fully".
    const full = build(spec, { ...options, accessibility: { ...facts, compliance: "full", exceptions: [], checks: ["automated", "keyboard", "reflow", "content", "screenreader"] } });
    expect(full.find((file) => file.path === "saavutettavuusseloste/index.html")!.text).toContain("Emme ole löytäneet sivustolta sisältöä, joka ei olisi saavutettavaa.");
  });

  it("keeps a site without the facts as it was: no statement and no link", () => {
    const plain = build(spec, { ...options, accessibility: undefined });
    expect(plain.some((file) => file.path.includes("saavutettavuusseloste") || file.text.includes("saavutettavuusseloste/"))).toBe(false);
  });
});

describe("accessibility fixes of the design (WCAG 2.1 AA)", () => {
  const css = page("site.css");

  it("draws the focus ring white on the dark band and footer", () => {
    expect(css).toContain(".band :focus-visible,.foot :focus-visible{outline-color:#fff}");
  });

  it("moves the language links into the menu on a phone, and the main action too below 361 px, so the header fits 320 px", () => {
    expect(css).toContain("@media (max-width:480px){.bar>.langs{display:none}.menu nav a.menu-lang{display:block;");
    expect(css).toContain("@media (max-width:360px){.btn.top-cta{display:none}.menu nav a.btn{display:block}");
    expect(page("index.html")).toContain('<a class="menu-lang" href="/sv/" hreflang="sv" lang="sv">På svenska</a></nav></details>');
  });
});
