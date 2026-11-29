/**
 * An invented association, for the association design: an allotment garden society with
 * events, a board and a membership form. The association design reads a Studio OS website
 * spec, so this is one, with the files behind its pictures. Everything here is made up;
 * the footer says so, and the site is built as a prototype (hidden from search, forms off).
 * The photos are stock by address, for internal review only, as the firms' are.
 */
import type { AssociationOptions } from "../../design-systems/association";
import { STOCK } from "./parts";

const fi = (text: string) => ({ fi: text });
const seo = (title: string, description: string) => ({ title: fi(title), description: fi(description), noindex: false });

/**
 * A stock photo cut to the shape of its place, at the widths a browser chooses from.
 * `own` is the photo's own size, as the image service reports it: kept beside the address, since the cut hides it.
 */
function picture(unsplash: string, own: [number, number], alt: string, shape: [number, number], widths: number[], around: "entropy" | "faces" | "bottom" = "entropy") {
  const at = (width: number) => `https://images.unsplash.com/photo-${unsplash}?w=${width}&h=${Math.round((width * shape[1]) / shape[0])}&fit=crop&crop=${around}&q=72&auto=format`;
  const largest = widths[widths.length - 1];
  return { alt, own, file: at(largest), picture: { width: largest, height: Math.round((largest * shape[1]) / shape[0]), variants: widths.map((width) => ({ path: at(width), width })) } };
}

/** The hero's place is 1100 by 653; a picture beside text and one in a gallery are drawn 4 by 3. */
const HERO: [[number, number], number[]] = [[1100, 653], [480, 800, 1100]];
const HALF: [[number, number], number[]] = [[4, 3], [480, 800, 1040]];
const CARD: [[number, number], number[]] = [[4, 3], [360, 720]];

const PICTURES = {
  lavat: picture("1631195414013-85b70ff2c180", [3236, 2160], "Kukkivia kasvilavoja rivissä, taustalla kerrostaloja", ...HERO),
  // Tall photos whose subject is low in the frame: cut around it, not around the trees above.
  talkoot: picture("1598335624134-5bceb5de202d", [4480, 6720], "Kaksi jäsentä istuttaa taimea yhdessä talkoissa", ...HALF, "bottom"),
  kitkenta: picture("1631981787167-2a2d0a5b4492", [2783, 4175], "Jäsen kumartuu salaattipenkin ääreen", ...HALF, "faces"),
  palstat: picture("1788538812851-9aacd4189fa8", [3684, 2590], "Kaksi jäsentä kasvilavojen välissä kivimuurin edessä", ...CARD),
  kasvihuone: picture("1675782402564-d0d613ff8be3", [7360, 4912], "Pieni lasinen kasvihuone ja puutarhatuoli palstalla", ...CARD),
  istutus: picture("1581578017306-7334b15283df", [2731, 4096], "Mies ja poika istuttavat taimia kasvilavaan", ...CARD),
  polku: picture("1784039971742-99592e583154", [2304, 3072], "Nurmipolku palstojen ja aitojen välissä, taustalla metsäinen mäki", ...CARD),
  juhla: picture("1672984174312-bd153327150c", [4160, 6240], "Pitkä pöytä katettuna sadonkorjuujuhlaan puiden alla", ...CARD),
  sato: picture("1659822887922-c1386185cc6b", [3145, 4718], "Kori täynnä maissia, paprikaa, tomaatteja ja salaattia", ...CARD),
};

const spec = {
  specVersion: 1,
  locales: { available: ["fi"], default: "fi" },
  strategy: { goal: { text: "Uusia jäseniä ja palstanhakijoita kevääksi." }, audiences: [], primaryCta: { label: fi("Hae palstaa"), targetPageId: "join" }, tone: "" },
  brand: {
    colors: { primary: "#2F5D3A", secondary: "#34443A", accent: "#A8481F", background: "#F6F4EC", text: "#1F2A22", neutral: ["#56625A"] },
    typography: { heading: { family: "Georgia", weight: 700 }, body: { family: "system-ui", weight: 400 }, scale: "1.25" },
    radius: "soft",
    density: "regular",
  },
  assets: Object.entries(PICTURES).map(([id, { alt }]) => ({ id, kind: "photo", alt: fi(alt), origin: "licensed", description: `${STOCK.source}. ${STOCK.licence}` })),
  pages: [
    {
      id: "home",
      slug: { fi: "" },
      title: fi("Etusivu"),
      nav: "main",
      seo: seo("Koivurannan puutarhayhdistys", "Viljelypalstoja ja yhteinen puutarha Koivurannassa. Keksitty yhdistys testisivustolla."),
      sections: [
        {
          id: "hero",
          kind: "hero",
          variant: "split_image_right",
          heading: fi("Palsta kaupungin laidalla"),
          subheading: fi("Koivurannan puutarhayhdistys vuokraa viljelypalstoja ja hoitaa yhteistä puutarhaa. Mukaan pääsee, vaikka ei olisi ennen kasvattanut mitään."),
          mediaAssetId: "lavat",
          buttons: [{ label: fi("Hae palstaa"), targetPageId: "join" }, { label: fi("Tapahtumat"), targetPageId: "events" }],
        },
        {
          id: "together",
          kind: "text_media",
          variant: "image_left",
          heading: fi("Yhdessä tekeminen kuuluu asiaan"),
          body: fi("Keväällä kunnostamme polut ja kompostit talkoilla, ja kesällä kastelemme yhteiset lavat vuorotellen.\n\nUusi jäsen saa ensimmäiseksi kesäksi kummin, joka neuvoo alkuun."),
          mediaAssetId: "talkoot",
          buttons: [],
        },
        {
          id: "membership",
          kind: "features",
          variant: "grid_3",
          heading: fi("Mitä jäsenyyteen kuuluu"),
          items: [
            { id: "plot", title: fi("Oma palsta"), body: fi("50 tai 100 neliötä. Vesipiste ja työkaluvaja ovat lähellä.") },
            { id: "shared", title: fi("Yhteiset tilat"), body: fi("Kasvihuone, kompostit ja katos, jossa voi pitää taukoa.") },
            { id: "courses", title: fi("Kurssit ja talkoot"), body: fi("Kylvökurssi keväällä, sadonkorjuujuhla syyskuussa.") },
          ],
        },
        { id: "summer", kind: "gallery", variant: "grid", heading: fi("Kesä Koivurannassa"), assetIds: ["palstat", "kasvihuone", "istutus", "juhla", "sato", "polku"] },
        { id: "apply", kind: "cta", variant: "banner", heading: fi("Vapaita palstoja keväälle 2027"), body: fi("Hakemukset käsitellään saapumisjärjestyksessä helmikuussa. Jäsenmaksu on 25 € vuodessa."), button: { label: fi("Hae palstaa"), targetPageId: "join" } },
      ],
    },
    {
      id: "events",
      slug: { fi: "tapahtumat" },
      title: fi("Tapahtumat"),
      nav: "main",
      seo: seo("Tapahtumat | Koivurannan puutarhayhdistys", "Talkoot, kurssit ja juhlat Koivurannan puutarhassa."),
      sections: [
        { id: "events-intro", kind: "text", variant: "single_column", heading: fi("Tapahtumat"), body: fi("Tapahtumat ovat avoimia kaikille jäsenille ja heidän perheilleen. Talkoisiin ei tarvitse ilmoittautua.") },
        {
          id: "calendar",
          kind: "features",
          variant: "list",
          heading: fi("Kalenteri"),
          items: [
            { id: "e-harvest", title: fi("19.9.2026 · Sadonkorjuujuhla"), body: fi("Pitkä pöytä katoksen edessä. Jokainen toi jotain omalta palstaltaan.") },
            { id: "e-december", title: fi("12.12.2026 · Glögi-ilta katoksessa"), body: fi("Kello 17 alkaen. Yhdistys tarjoaa glögin, tuo oma muki.") },
            { id: "e-plots", title: fi("13.2.2027 · Palstojen jako"), body: fi("Vapaat palstat jaetaan hakemusten saapumisjärjestyksessä.") },
            { id: "e-spring", title: fi("24.4.2027 · Kevättalkoot"), body: fi("Kello 10–14. Polut, kompostit ja vesipisteet kuntoon. Keittolounas.") },
            { id: "e-sowing", title: fi("22.5.2027 · Kylvökurssi"), body: fi("Mitä kylvetään suoraan maahan ja mitä esikasvatetaan. Sopii aloittelijoille.") },
          ],
        },
      ],
    },
    {
      id: "about",
      slug: { fi: "yhdistys" },
      title: fi("Yhdistys"),
      nav: "main",
      seo: seo("Yhdistys | Koivurannan puutarhayhdistys", "Koivurannan puutarhayhdistys on hoitanut palsta-aluetta vuodesta 1984."),
      sections: [
        { id: "about-intro", kind: "text", variant: "single_column", heading: fi("Yhdistys"), body: fi("Koivurannan puutarhayhdistys ry on hoitanut palsta-aluetta vuodesta 1984. Palstoja on 86, ja jäseniä noin 140.") },
        {
          id: "rules",
          kind: "text_media",
          variant: "image_right",
          heading: fi("Palstalla sovitut asiat"),
          body: fi("Viljelemme ilman kemiallisia torjunta-aineita. Palsta pidetään hoidettuna koko kauden, ja jokainen osallistuu vähintään yksiin talkoisiin vuodessa.\n\nVesi avataan toukokuun alussa ja suljetaan lokakuussa."),
          mediaAssetId: "kitkenta",
          buttons: [],
        },
        {
          id: "board",
          kind: "team",
          variant: "grid",
          heading: fi("Hallitus 2026"),
          items: [
            { id: "p-chair", name: "Marja Koivisto", role: fi("Puheenjohtaja") },
            { id: "p-secretary", name: "Tuan Nguyen", role: fi("Sihteeri") },
            { id: "p-treasurer", name: "Leena Aaltonen", role: fi("Rahastonhoitaja") },
            { id: "p-plots", name: "Petri Salo", role: fi("Palstavastaava") },
          ],
        },
      ],
    },
    {
      id: "join",
      slug: { fi: "hae-palstaa" },
      title: fi("Hae palstaa"),
      nav: "main",
      seo: seo("Hae palstaa | Koivurannan puutarhayhdistys", "Hae viljelypalstaa Koivurannasta. Jäsenmaksu on 25 € vuodessa."),
      sections: [
        {
          id: "join-form",
          kind: "contact",
          variant: "form_and_details",
          heading: fi("Hae palstaa"),
          body: fi("Kerro, minkä kokoista palstaa toivot. Vastaamme viikon kuluessa.\n\nJäsenmaksu: 25 € vuodessa\nPalsta 50 m²: 40 € kaudessa\nPalsta 100 m²: 70 € kaudessa"),
          formId: "member",
        },
      ],
    },
    {
      id: "contact",
      slug: { fi: "yhteystiedot" },
      title: fi("Yhteystiedot"),
      nav: "main",
      seo: seo("Yhteystiedot | Koivurannan puutarhayhdistys", "Ota yhteyttä Koivurannan puutarhayhdistyksen hallitukseen."),
      sections: [
        {
          id: "contact-form",
          kind: "contact",
          variant: "form_and_details",
          heading: fi("Ota yhteyttä"),
          body: fi("Hallitus vastaa viesteihin yleensä parin päivän kuluessa.\n\nSähköposti: hallitus@koivuranta.example\nPuhelin: +358 40 000 0006\nOsoite: Koivurannantie 00, 20100 Turku"),
          formId: "message",
        },
      ],
    },
  ],
  forms: [
    { id: "member", purpose: "contact", fields: ["name", "email", "phone", "message"], consentText: fi("Tietojani saa käyttää hakemukseni käsittelyyn. Testiteksti, jota ei ole tarkastettu juridisesti."), recipient: "client_contact" },
    { id: "message", purpose: "contact", fields: ["name", "email", "message"], consentText: fi(""), recipient: "client_contact" },
  ],
  integrations: { analytics: { enabled: false }, maps: { enabled: false }, booking: { enabled: false }, newsletter: { enabled: false }, store: { enabled: false } },
  seo: { siteName: fi("Koivurannan puutarhayhdistys"), defaultDescription: fi("Testisivusto. Yhdistys ja kaikki sen tiedot on keksitty."), structuredData: "Organization" },
  accessibility: { target: "WCAG 2.2 AA" },
};

/** The association design's proof sites: a spec, and what a build adds to it. `today` is fixed, so the events sort the same on every build. */
export const ASSOCIATION_SITES: Record<string, { spec: unknown; options: AssociationOptions }> = {
  koivuranta: {
    spec,
    options: {
      files: Object.fromEntries(Object.entries(PICTURES).map(([id, { file }]) => [id, file])),
      pictures: Object.fromEntries(Object.entries(PICTURES).map(([id, { picture: made }]) => [id, made])),
      status: "prototype",
      today: new Date(Date.UTC(2026, 10, 29)),
    },
  },
};
