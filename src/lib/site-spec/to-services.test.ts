import { describe, expect, it } from "vitest";
import { build } from "../../../design-systems/services";
import { siteContent } from "../../../design-systems/services/content";
import { briefClient, companySpec } from "./test-helpers";
import { hoursLine, publicationLine, servicesContent, signatureFor, slugFrom } from "./to-services";
import { approvalBlockers } from "./validate";

describe("drawing a spec with the company design", () => {
  it("maps the services template, once written, into the design's content", () => {
    const result = servicesContent(companySpec(), {}, { prototype: { madeBy: "Axivo" } });
    expect(result.ok ? [] : result.missing).toEqual([]);
    if (!result.ok) return;
    expect(siteContent.safeParse(result.content).success).toBe(true);
    expect(result.content.prototype).toEqual({ madeBy: "Axivo" });
    expect(result.content.business).toMatchObject({ email: "info@example.fi", phone: "040 123 4567" });
    expect(result.design.direction).toBe("editorial");
    const paths = build({ content: result.content, design: result.design }).map((file) => file.path);
    for (const path of Object.values(result.pages)) expect(paths).toContain(path);
  });

  it("shows the hero's second button where the direction links to what the button names", () => {
    const withSecond = (direction: "formal" | "editorial" | "statement", target: "services" | "top") => {
      const spec = companySpec();
      spec.brand.servicesStyle = { direction, palette: "pine" };
      const home = spec.pages[0];
      const hero = home.sections.find((s) => s.kind === "hero");
      const services = home.sections.find((s) => s.kind === "services");
      if (hero?.kind !== "hero" || !services) throw new Error("The services template has a hero and services on its home page.");
      hero.buttons = [hero.buttons[0], { label: { sv: "Våra tjänster" }, targetPageId: home.id, ...(target === "services" ? { targetSectionId: services.id } : {}) }];
      const result = servicesContent(spec, {}, { prototype: { madeBy: "Axivo" } });
      if (!result.ok) throw new Error(result.missing.join(" "));
      expect(siteContent.safeParse(result.content).success).toBe(true);
      return { secondAction: result.content.promise.secondAction, home: build({ content: result.content, design: result.design }).find((file) => file.path === "index.html")?.text ?? "" };
    };
    for (const direction of ["formal", "editorial"] as const) {
      const shown = withSecond(direction, "services");
      expect(shown.secondAction, direction).toBe("Våra tjänster");
      expect(shown.home, direction).toContain('<a class="link-action" href="#services">Våra tjänster</a>');
      expect(withSecond(direction, "top").secondAction, `${direction}, a button to the top of the page`).toBeUndefined();
    }
    // Statement draws its second link to the form, so a button to the services is not passed on there.
    expect(withSecond("statement", "services").secondAction).toBeUndefined();
  });

  it("draws a simple list of services when the spec asks for one, and leaves other variants as they were", () => {
    const draw = (variant: "simple" | "list", withoutText: boolean) => {
      const spec = companySpec();
      spec.brand.servicesStyle = { direction: "formal", palette: "moss" };
      const services = spec.pages[0].sections.find((s) => s.kind === "services");
      if (services?.kind !== "services") throw new Error("The services template has services on its home page.");
      services.variant = variant;
      if (withoutText) services.items[0].body = {};
      const result = servicesContent(spec, {}, { prototype: { madeBy: "Axivo" } });
      return { result, name: services.items[1].title.sv ?? "" };
    };
    const simple = draw("simple", true);
    if (!simple.result.ok) throw new Error(simple.result.missing.join(" "));
    expect(siteContent.safeParse(simple.result.content).success).toBe(true);
    expect(simple.result.content.services.layout).toBe("simple");
    const home = build({ content: simple.result.content, design: simple.result.design }).find((file) => file.path === "index.html")?.text ?? "";
    expect(home).toContain('class="service-list"');
    expect(home).toContain(`<span class="service-name">${simple.name}</span>`);
    expect(home).not.toContain('class="ledger"');
    expect(home).toContain("p-moss");
    // Without its text, a service in any other variant is still something to write.
    const list = draw("list", true);
    expect(list.result.ok).toBe(false);
    const listed = draw("list", false);
    if (!listed.result.ok) throw new Error(listed.result.missing.join(" "));
    expect(listed.result.content.services.layout).toBeUndefined();
  });

  it("uses the style the spec chose", () => {
    const spec = companySpec();
    spec.brand.servicesStyle = { direction: "statement", palette: "ember", motif: "pipe" };
    const result = servicesContent(spec, {}, { prototype: { madeBy: "Axivo" } });
    expect(result.ok && result.design).toMatchObject({ direction: "statement", palette: "ember", motif: "pipe" });
  });

  it("shows people and quotes only with their consent", () => {
    const spec = companySpec();
    const team = spec.pages.flatMap((p) => p.sections).find((s) => s.kind === "team");
    const quotes = spec.pages.flatMap((p) => p.sections).find((s) => s.kind === "testimonials");
    const without = servicesContent(spec, {}, { prototype: { madeBy: "Axivo" } });
    expect(without.ok && without.content.about.people).toEqual([]);
    expect(without.ok && without.content.proof.quotes).toEqual([]);
    if (team?.kind === "team") team.items.forEach((item) => (item.consent = true));
    if (quotes?.kind === "testimonials") quotes.items.forEach((item) => (item.consent = true));
    const withConsent = servicesContent(spec, {}, { prototype: { madeBy: "Axivo" } });
    if (team?.kind === "team") expect(withConsent.ok && withConsent.content.about.people.length).toBe(team.items.length);
    if (quotes?.kind === "testimonials") expect(withConsent.ok && withConsent.content.proof.quotes.length).toBeGreaterThan(0);
  });

  it("says what is missing instead of drawing a gap", () => {
    const spec = companySpec();
    spec.pages = spec.pages.filter((page) => !page.sections.some((s) => s.kind === "contact"));
    const result = servicesContent(spec, {}, { prototype: { madeBy: "Axivo" } });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.missing.join(" ")).toMatch(/Contact page/);
  });

  it("blocks approval while the company design cannot draw the spec", () => {
    const spec = companySpec();
    const hero = spec.pages[0].sections.find((s) => s.kind === "hero");
    if (hero?.kind === "hero") hero.eyebrow = { sv: "" };
    expect(approvalBlockers(spec, briefClient()).map((b) => b.message)).toContain("Company design: The hero's eyebrow (who the site is for) is empty.");
  });
});

describe("the café and atelier directions from a spec", () => {
  const image = (src: string) => ({ src, width: 1600, height: 1200, source: "Client", licence: "Client's own", showsPerson: false });

  function withContactDetails() {
    const spec = companySpec();
    for (const section of spec.pages.flatMap((page) => page.sections)) {
      if (section.kind === "contact") {
        section.address = { sv: "Torggatan 4, Ekenäs" };
        section.hours = { sv: "Ti–lö 9–17, sö 10–16" };
      }
    }
    return spec;
  }

  it("takes the address and opening hours from the contact section", () => {
    const result = servicesContent(withContactDetails(), {}, { prototype: { madeBy: "Axivo" } });
    expect(result.ok && result.content.business).toMatchObject({ address: "Torggatan 4, Ekenäs", hours: "Ti–lö 9–17, sö 10–16" });
  });

  it("brings a gallery of the client's pictures to the atelier direction only", () => {
    const spec = withContactDetails();
    spec.assets.push(
      { id: "room-1", kind: "photo", alt: { sv: "Köket i villan vid havet" }, origin: "client_supplied", description: "", fileId: "11111111-1111-4111-8111-111111111111" },
      { id: "room-2", kind: "photo", alt: { sv: "Vardagsrummet i kalksten och linne" }, origin: "client_supplied", description: "", fileId: "22222222-2222-4222-8222-222222222222" },
    );
    spec.pages[0].sections.push({ id: "work", kind: "gallery", variant: "grid", heading: { sv: "Rum vi har gjort klara" }, assetIds: ["room-1", "room-2"] } as never);
    const images = { "11111111-1111-4111-8111-111111111111": image("img/1.webp"), "22222222-2222-4222-8222-222222222222": image("img/2.webp") };

    spec.brand.servicesStyle = { direction: "atelier", palette: "slate" };
    const atelier = servicesContent(spec, images, { prototype: { madeBy: "Axivo" } });
    expect(atelier.ok ? [] : atelier.missing).toEqual([]);
    if (!atelier.ok) return;
    expect(atelier.content.gallery?.items.map((item) => item.caption.text)).toEqual(["Köket i villan vid havet", "Vardagsrummet i kalksten och linne"]);
    const home = build({ content: atelier.content, design: atelier.design }).find((file) => file.path === "index.html")!.text;
    expect(home).toContain('class="work-grid"');

    spec.brand.servicesStyle = { direction: "formal", palette: "slate" };
    const formal = servicesContent(spec, images, { prototype: { madeBy: "Axivo" } });
    expect(formal.ok && formal.content.gallery).toBeUndefined();
  });

  it("carries a picture's own colour to the design when a build read it, and leaves out one that is not a colour", () => {
    const spec = withContactDetails();
    const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];
    spec.assets.push(...ids.map((fileId, i) => ({ id: `room-${i + 1}`, kind: "photo" as const, alt: { sv: `Rum ${i + 1}` }, origin: "client_supplied" as const, description: "", fileId })));
    const images = { [ids[0]]: { ...image("img/1.webp"), color: "#3a5f7d" }, [ids[1]]: image("img/2.webp"), [ids[2]]: { ...image("img/3.webp"), color: "red;background:url(https://example.com/x)" } };
    const result = servicesContent(spec, images, { prototype: { madeBy: "Axivo" } });
    expect(result.ok ? [] : result.missing).toEqual([]);
    if (!result.ok) return;
    const colours = Object.fromEntries(result.content.assets.map((asset) => [asset.id, asset.color]));
    expect(colours).toMatchObject({ "room-1": "#3a5f7d" });
    expect(colours["room-2"]).toBeUndefined();
    expect(colours["room-3"]).toBeUndefined();
    expect(result.content.assets.find((asset) => asset.id === "room-2")).not.toHaveProperty("color");
  });
});

describe("the concept", () => {
  const P = { prototype: { madeBy: "Axivo" } } as const;

  it("carries the hero, feel and motion into the design, and draws the chosen signature", () => {
    const spec = companySpec();
    spec.brand.concept = { idea: "Händerna och årtalet.", hero: "type", signature: "year", feel: "warm", motion: "lively" };
    spec.signature = { year: { year: "1987", heading: { sv: "Sedan 1987 i samma verkstad." }, events: [{ when: "1987", text: { sv: "Verkstaden öppnar." } }, { when: "", text: { sv: "Utan år, utelämnas." } }] } };
    const result = servicesContent(spec, {}, P);
    expect(result.ok && result.design).toMatchObject({ hero: "type", signature: "year", feel: "warm", motion: "lively" });
    expect(result.ok && result.content.signature?.year).toEqual({ year: "1987", heading: { text: "Sedan 1987 i samma verkstad.", origin: "person" }, events: [{ when: "1987", text: { text: "Verkstaden öppnar.", origin: "person" } }] });
    if (result.ok) expect(build({ content: result.content, design: result.design }).find((f) => f.path === "index.html")?.text).toContain("sig--year");
  });

  it("leaves a signature out, and says why, until it is whole", () => {
    const spec = companySpec();
    const none = (id: string | undefined) => id;
    spec.brand.concept = { signature: "ownerLine" };
    spec.signature = { ownerLine: { text: { sv: "Vi svarar samma dag." }, who: "Anna (TEST)", consent: false } };
    expect(signatureFor(spec, "sv", none)).toEqual({ kind: null, reason: expect.stringContaining("agreed to be quoted") });
    const built = servicesContent(spec, {}, P);
    expect(built.ok && built.design.signature).toBeUndefined();
    spec.signature.ownerLine!.consent = true;
    expect(signatureFor(spec, "sv", none).kind).toBe("ownerLine");

    spec.brand.concept = { signature: "numbers" };
    spec.signature = { numbers: { label: { sv: "I siffror" }, items: [{ value: "214", text: { sv: "kök" }, confirmed: true }, { value: "3", text: { sv: "snickare" }, confirmed: false }] } };
    expect(signatureFor(spec, "sv", none)).toEqual({ kind: null, reason: expect.stringContaining("confirmed by the client") });
    spec.signature.numbers!.items[1].confirmed = true;
    const numbers = signatureFor(spec, "sv", none);
    expect(numbers.kind === "numbers" && numbers.content.numbers?.items.every((i) => i.text.origin === "client_confirmed")).toBe(true);

    spec.brand.concept = { signature: "everyday" };
    spec.signature = { everyday: { label: {}, heading: { sv: "En tisdag" }, items: [{ assetId: "missing", text: { sv: "Utan bild" } }] } };
    expect(signatureFor(spec, "sv", () => undefined)).toEqual({ kind: null, reason: expect.stringContaining("three") });
  });
});


describe("law and expertise: area pages, profiles and publications", () => {
  const mode = { prototype: { madeBy: "Axivo" } } as const;
  const sectionsOf = (spec: ReturnType<typeof companySpec>) => spec.pages.flatMap((p) => p.sections);

  it("gives a service with an address its own page, with who it is for and its typical matters", () => {
    const spec = companySpec();
    const services = sectionsOf(spec).find((s) => s.kind === "services");
    if (services?.kind !== "services") throw new Error("no services");
    services.items[0].slug = { sv: "patent" };
    services.items[0].whoFor = { sv: "Uppfinnare och företag som vill skydda en teknisk lösning." };
    services.items[0].matters = { sv: "Patenterbarhet\n\nIntrångsfrågor\nLicensavtal" };
    const result = servicesContent(spec, {}, mode);
    expect(result.ok ? [] : result.missing).toEqual([]);
    if (!result.ok) return;
    const page = result.content.services.items[0].page!;
    expect(page.slug).toBe("patent");
    expect(page.matters.map((m) => m.text)).toEqual(["Patenterbarhet", "Intrångsfrågor", "Licensavtal"]);
    const files = build({ content: result.content, design: result.design });
    const area = files.find((f) => f.path === "patent/index.html")!.text;
    expect(area).toContain("<h1>");
    expect(area).toContain("Typiska ärenden");
    expect(area).toContain("Uppfinnare och företag");
    expect(files.find((f) => f.path === "index.html")!.text).toContain('href="patent/"');
  });

  it("refuses a page address that is malformed or already taken", () => {
    const spec = companySpec();
    const services = sectionsOf(spec).find((s) => s.kind === "services");
    if (services?.kind !== "services") throw new Error("no services");
    services.items[0].slug = { sv: "Patent rätt" };
    const bad = servicesContent(spec, {}, mode);
    expect(bad.ok ? [] : bad.missing.join(" ")).toMatch(/page address may use only/);
    const result = servicesContent(companySpec(), {}, mode);
    if (!result.ok) throw new Error("not ok");
    services.items[0].slug = { sv: result.content.contact.slug };
    const taken = servicesContent(spec, {}, mode);
    expect(taken.ok ? [] : taken.missing.join(" ")).toMatch(/another page already uses/);
  });

  it("shows a consenting person's profile on the About page, line by line as written", () => {
    const spec = companySpec();
    const team = sectionsOf(spec).find((s) => s.kind === "team");
    if (team?.kind !== "team") throw new Error("no team");
    team.items[0].consent = true;
    team.items[0].bio = { sv: "Första stycket.\n\nAndra stycket." };
    team.items[0].education = { sv: "JD, Helsingfors universitet 1990\nJur.kand. 1982" };
    team.items[0].positions = { sv: "Ordförande, Exempelnämnden 2010–2018" };
    team.items[0].languages = { sv: "Svenska, finska, engelska, tyska" };
    const result = servicesContent(spec, {}, mode);
    expect(result.ok ? [] : result.missing).toEqual([]);
    if (!result.ok) return;
    const profile = result.content.about.people[0].profile!;
    expect(profile.bio.map((p) => p.text)).toEqual(["Första stycket.", "Andra stycket."]);
    expect(profile.education.map((p) => p.text)).toEqual(["JD, Helsingfors universitet 1990", "Jur.kand. 1982"]);
    const about = build({ content: result.content, design: result.design }).find((f) => f.path === `${result.content.about.slug}/index.html`)!.text;
    expect(about).toContain('class="profile');
    expect(about).toContain("Förtroendeuppdrag");
    expect(about).toContain("Ordförande, Exempelnämnden 2010–2018");
  });

  it("builds a publications page from a page whose address says so, keeping the order and years", () => {
    const spec = companySpec();
    spec.pages.push({
      id: "publications",
      slug: { sv: "publikationer" },
      title: { sv: "Publikationer" },
      nav: "main",
      seo: { title: {}, description: {}, noindex: false },
      sections: [
        { id: "books", kind: "text", variant: "single_column", heading: { sv: "Böcker" }, body: { sv: "2023 Licensavtalsrättens grunder. Förlag.\n2014: Patenträtt, 3 uppl.\nUtan årtal https://example.fi/a" } },
      ] as never,
    });
    const result = servicesContent(spec, {}, mode);
    expect(result.ok ? [] : result.missing).toEqual([]);
    if (!result.ok) return;
    expect(result.content.publications?.groups[0].items).toEqual([
      { text: { text: "Licensavtalsrättens grunder. Förlag.", origin: "person" }, year: "2023" },
      { text: { text: "Patenträtt, 3 uppl.", origin: "person" }, year: "2014" },
      { text: { text: "Utan årtal", origin: "person" }, href: "https://example.fi/a" },
    ]);
    expect(result.pages.publications).toBe("publikationer/index.html");
    expect(build({ content: result.content, design: result.design }).map((f) => f.path)).toContain("publikationer/index.html");
  });

  it("reads a year range and leaves a line without a year whole", () => {
    expect(publicationLine("2014–2016 Ett uppdrag")).toEqual({ text: "Ett uppdrag", year: "2014–2016" });
    expect(publicationLine("Artikel om 2020-talet")).toEqual({ text: "Artikel om 2020-talet" });
  });
});

describe("a restaurant: the whole menu, opening hours and booking", () => {
  const mode = { prototype: { madeBy: "Axivo" } } as const;
  const contactOf = (spec: ReturnType<typeof companySpec>) => {
    const section = spec.pages.flatMap((p) => p.sections).find((s) => s.kind === "contact");
    if (section?.kind !== "contact") throw new Error("no contact");
    return section;
  };
  const menuPage = () => ({
    id: "menu",
    slug: { sv: "meny" },
    title: { sv: "Meny" },
    nav: "main" as const,
    seo: { title: {}, description: {}, noindex: false },
    sections: [
      { id: "lunch", kind: "services", variant: "list", eyebrow: { sv: "Vardagar 11–14" }, heading: { sv: "Lunch" }, items: [{ id: "soppa", title: { sv: "Laxsoppa" }, body: { sv: "Med dill och rågbröd." }, price: { sv: "13,50 €" }, diets: { sv: "L, G" } }, { id: "bowl", title: { sv: "Rotfruktsbowl" }, price: { sv: "12 €" }, diets: { sv: "VEG" } }] },
      { id: "drinks", kind: "services", variant: "list", heading: { sv: "Drycker" }, items: [{ id: "kaffe", title: { sv: "Kaffe" }, price: { sv: "3 €" } }] },
      { id: "note", kind: "text", variant: "single_column", heading: { sv: "Allergier" }, body: { sv: "L = laktosfri, G = glutenfri, VEG = vegansk. Fråga oss om allergener." } },
    ],
  });

  it("builds the menu page from a page whose address says so: groups, dishes, prices, markings and the note", () => {
    const spec = companySpec();
    spec.pages.push(menuPage() as never);
    const result = servicesContent(spec, {}, mode);
    expect(result.ok ? [] : result.missing).toEqual([]);
    if (!result.ok) return;
    const menu = result.content.menuPage!;
    expect(menu.groups.map((g) => g.heading)).toEqual(["Lunch", "Drycker"]);
    expect(menu.groups[0].text?.text).toBe("Vardagar 11–14");
    expect(menu.groups[0].items[0]).toMatchObject({ name: { text: "Laxsoppa" }, price: { text: "13,50 €" }, diets: "L, G" });
    expect(menu.groups[0].items[1].text).toBeUndefined();
    expect(menu.note?.text).toMatch(/allergener/);
    expect(result.pages.menu).toBe("meny/index.html");
    const files = build({ content: result.content, design: { ...result.design, direction: "cafe" } });
    const page = files.find((f) => f.path === "meny/index.html")!.text;
    expect(page).toContain("Laxsoppa");
    expect(page).toContain('class="menu-diets"');
    expect(files.find((f) => f.path === "index.html")!.text).toContain('href="./meny/"');
  });

  it("shows opening hours as a timetable when there are several lines", () => {
    const spec = companySpec();
    contactOf(spec).hours = { sv: "Mån–fre 11–22\nLör: 12–23\nSön stängt" };
    const result = servicesContent(spec, {}, mode);
    if (!result.ok) throw new Error(result.missing.join(" "));
    expect(result.content.business.openingHours).toEqual([
      { days: "Mån–fre", time: "11–22" },
      { days: "Lör", time: "12–23" },
      { days: "Sön", time: "stängt" },
    ]);
    expect(result.content.business.hours).toBe("Mån–fre 11–22 · Lör: 12–23 · Sön stängt");
    const contact = build({ content: result.content, design: result.design }).find((f) => f.path === `${result.content.contact.slug}/index.html`)!.text;
    expect(contact).toContain('<dl class="hours">');
  });

  it("keeps one line of hours as it is, and reads lines it cannot split as days only", () => {
    expect(hoursLine("Ma–Pe klo 10.30–14")).toEqual({ days: "Ma–Pe", time: "klo 10.30–14" });
    expect(hoursLine("Juhlapyhinä poikkeavat ajat")).toEqual({ days: "Juhlapyhinä poikkeavat ajat" });
    const spec = companySpec();
    contactOf(spec).hours = { sv: "Varje dag 8–16" };
    const result = servicesContent(spec, {}, mode);
    expect(result.ok && result.content.business).toMatchObject({ hours: "Varje dag 8–16" });
    expect(result.ok && result.content.business.openingHours).toBeUndefined();
  });

  it("makes the main button book when there is a booking address, and refuses one that is not https", () => {
    const spec = companySpec();
    contactOf(spec).bookingUrl = "https://booking.example.fi/bistro";
    const result = servicesContent(spec, {}, mode);
    if (!result.ok) throw new Error(result.missing.join(" "));
    expect(result.content.promise.action.by).toBe("booking");
    const home = build({ content: result.content, design: result.design }).find((f) => f.path === "index.html")!.text;
    expect(home).toContain('href="https://booking.example.fi/bistro"');
    contactOf(spec).bookingUrl = "http://booking.example.fi";
    const bad = servicesContent(spec, {}, mode);
    expect(bad.ok ? [] : bad.missing.join(" ")).toMatch(/whole https address/);
  });
});

describe("a portfolio: the projects page and a page per project", () => {
  const mode = { prototype: { madeBy: "Axivo" } } as const;
  const file = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const images = Object.fromEntries([1, 2, 3].map((n) => [file(n), { src: `/images/p${n}.webp`, width: 1600, height: 1200, source: "The client", licence: "Client's own, written permission", showsPerson: false }]));
  const withProjects = () => {
    const spec = companySpec();
    spec.assets.push(...([1, 2, 3].map((n) => ({ id: `p${n}`, kind: "photo", alt: { sv: `Rum ${n}` }, origin: "client", description: `Rum ${n}`, fileId: file(n) })) as unknown as typeof spec.assets));
    spec.pages.push({
      id: "projects",
      slug: { sv: "projekt" },
      title: { sv: "Projekt" },
      nav: "main",
      seo: { title: {}, description: {}, noindex: false },
      sections: [
        { id: "intro", kind: "text", variant: "single_column", heading: { sv: "Projekt" }, body: { sv: "Hem och arbetsplatser vi ritat." } },
        { id: "villa", kind: "gallery", variant: "grid", heading: { sv: "Villa Ängsbacka" }, assetIds: ["p1", "p2"], year: { sv: "2023" }, place: { sv: "Esbo" }, role: { sv: "Inredning och ljussättning" }, body: { sv: "Ett hus från 1950-talet.\n\nVi öppnade köket mot trädgården." } },
        { id: "kontor", kind: "gallery", variant: "grid", heading: { sv: "Kontor vid hamnen" }, slug: { sv: "hamnkontoret" }, assetIds: ["p3", "saknas"] },
      ] as never,
    });
    return spec;
  };

  it("builds the projects page and one page per project, in the order written", () => {
    const result = servicesContent(withProjects(), images, mode);
    expect(result.ok ? [] : result.missing).toEqual([]);
    if (!result.ok) return;
    const projects = result.content.projects!;
    expect(projects.lead?.text).toBe("Hem och arbetsplatser vi ritat.");
    expect(projects.items.map((p) => p.slug)).toEqual(["villa-angsbacka", "hamnkontoret"]);
    expect(projects.items[0]).toMatchObject({ year: "2023", place: "Esbo", role: { text: "Inredning och ljussättning" }, imageIds: ["p1", "p2"] });
    expect(projects.items[0].text.map((p) => p.text)).toEqual(["Ett hus från 1950-talet.", "Vi öppnade köket mot trädgården."]);
    expect(projects.items[1].imageIds).toEqual(["p3"]);
    const files = build({ content: result.content, design: { ...result.design, direction: "atelier" } });
    const paths = files.map((f) => f.path);
    expect(paths).toEqual(expect.arrayContaining(["projekt/index.html", "villa-angsbacka/index.html", "hamnkontoret/index.html"]));
    const villa = files.find((f) => f.path === "villa-angsbacka/index.html")!.text;
    expect(villa).toContain("Vår roll");
    expect(villa).toContain('href="../hamnkontoret/"');
    expect(files.find((f) => f.path === "projekt/index.html")!.text).toContain('href="../villa-angsbacka/"');
  });

  it("asks for a cover image and a name instead of drawing an empty project", () => {
    const spec = withProjects();
    const page = spec.pages.at(-1)!;
    const kontor = page.sections.find((s) => s.id === "kontor");
    if (kontor?.kind !== "gallery") throw new Error("no gallery");
    kontor.assetIds = ["saknas"];
    kontor.heading = {};
    const result = servicesContent(spec, images, mode);
    expect(result.ok ? [] : result.missing.join(" ")).toMatch(/needs a heading, the project's name/);
    expect(result.ok ? [] : result.missing.join(" ")).toMatch(/at least one image with a stored file/);
  });

  it("makes a page address from a name", () => {
    expect(slugFrom("Villa Ängsbacka – kök & bad")).toBe("villa-angsbacka-kok-bad");
    expect(slugFrom("Kesämökki, Hanko")).toBe("kesamokki-hanko");
  });
});

describe("a clinic: the clinic direction, treatment lengths and the booking bar", () => {
  const mode = { prototype: { madeBy: "Axivo" } } as const;

  it("draws the clinic home with a price list that shows each treatment's length", () => {
    const spec = companySpec();
    spec.brand.servicesStyle = { direction: "clinic", palette: "teal" };
    const services = spec.pages.flatMap((p) => p.sections).find((s) => s.kind === "services");
    if (services?.kind !== "services") throw new Error("no services");
    services.items[0].duration = { sv: "60 min" };
    services.items[0].price = { sv: "75 €" };
    const result = servicesContent(spec, {}, mode);
    if (!result.ok) throw new Error(result.missing.join(" "));
    expect(result.design.direction).toBe("clinic");
    expect(result.content.services.items[0]).toMatchObject({ duration: "60 min", price: { text: "75 €" } });
    const home = build({ content: result.content, design: result.design }).find((f) => f.path === "index.html")!.text;
    expect(home).toContain("d-clinic");
    // The page sets the length with a no-break space (design-systems/typeset.ts).
    expect(home).toContain('<span class="treatment-time">60\u00a0min</span>');
    expect(home).not.toContain("book-bar");
  });

  it("keeps the way to book at hand on every page when the clinic books online", () => {
    const spec = companySpec();
    spec.brand.servicesStyle = { direction: "clinic", palette: "plum" };
    const contact = spec.pages.flatMap((p) => p.sections).find((s) => s.kind === "contact");
    if (contact?.kind !== "contact") throw new Error("no contact");
    contact.bookingUrl = "https://booking.example.fi/klinik";
    const result = servicesContent(spec, {}, mode);
    if (!result.ok) throw new Error(result.missing.join(" "));
    const files = build({ content: result.content, design: result.design }).filter((f) => f.path.endsWith("index.html") && !/sent/.test(f.path));
    for (const file of files) expect(file.text).toContain('class="book-bar" href="https://booking.example.fi/klinik"');
    expect(files[0].text).toContain("has-book-bar");
  });
});
