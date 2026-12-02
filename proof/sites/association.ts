/**
 * An invented association, for the association design: an allotment garden society with
 * events, a board and a membership form. The association design reads a Studio OS website
 * spec, so this is one, with the files behind its pictures. Everything here is made up;
 * the footer says so, and the site is built as a prototype (hidden from search, forms off).
 * The photos are stock by address, for internal review only, as the firms' are.
 */
import type { AssociationOptions } from "../../design-systems/association";
import { STOCK } from "./parts";

type Text = { fi: string; sv?: string };
const fi = (text: string): Text => ({ fi: text });
/** A text in Finnish and Swedish. The Swedish has not been read by a native speaker. */
const fs = (fiText: string, svText: string): Text => ({ fi: fiText, sv: svText });
const seo = (title: Text, description: Text) => ({ title, description, noindex: false });

/**
 * A stock photo cut to the shape of its place, at the widths a browser chooses from.
 * `own` is the photo's own size, as the image service reports it: kept beside the address, since the cut hides it.
 */
function picture(unsplash: string, own: [number, number], alt: Text, shape: [number, number], widths: number[], around: "entropy" | "faces" | "bottom" = "entropy") {
  const at = (width: number) => `https://images.unsplash.com/photo-${unsplash}?w=${width}&h=${Math.round((width * shape[1]) / shape[0])}&fit=crop&crop=${around}&q=72&auto=format`;
  const largest = widths[widths.length - 1];
  return { alt, own, file: at(largest), picture: { width: largest, height: Math.round((largest * shape[1]) / shape[0]), variants: widths.map((width) => ({ path: at(width), width })) } };
}

/** The hero's place is 1100 by 653; a picture beside text and one in a gallery are drawn 4 by 3. */
const HERO: [[number, number], number[]] = [[1100, 653], [480, 800, 1100]];
const HALF: [[number, number], number[]] = [[4, 3], [480, 800, 1040]];
const CARD: [[number, number], number[]] = [[4, 3], [360, 720]];

const PICTURES = {
  lavat: picture("1631195414013-85b70ff2c180", [3236, 2160], fs("Kukkivia kasvilavoja rivissä, taustalla asuintaloja", "Blommande odlingslådor i rad, bostadshus i bakgrunden"), ...HERO),
  // Tall photos whose subject is low in the frame: cut around it, not around the trees above.
  talkoot: picture("1598335624134-5bceb5de202d", [4480, 6720], fs("Kaksi jäsentä istuttaa taimea yhdessä talkoissa", "Två medlemmar planterar en planta tillsammans på talko"), ...HALF, "bottom"),
  kitkenta: picture("1631981787167-2a2d0a5b4492", [2783, 4175], fs("Jäsen kumartuu salaattipenkin ääreen", "En medlem böjer sig över en sallatsbädd"), ...HALF, "faces"),
  palstat: picture("1788538812851-9aacd4189fa8", [3684, 2590], fs("Kaksi jäsentä kasvilavojen välissä kivimuurin edessä", "Två medlemmar mellan odlingslådorna framför en stenmur"), ...CARD),
  kasvihuone: picture("1675782402564-d0d613ff8be3", [7360, 4912], fs("Pieni lasinen kasvihuone ja puutarhatuoli palstalla", "Ett litet växthus av glas och en trädgårdsstol på en lott"), ...CARD),
  istutus: picture("1581578017306-7334b15283df", [2731, 4096], fs("Mies ja poika istuttavat taimia kasvilavaan", "En man och en pojke planterar plantor i en odlingslåda"), ...CARD),
  polku: picture("1784039971742-99592e583154", [2304, 3072], fs("Nurmipolku palstojen ja aitojen välissä, taustalla metsäinen mäki", "En gräsgång mellan lotter och staket, en skogig backe i bakgrunden"), ...CARD),
  juhla: picture("1672984174312-bd153327150c", [4160, 6240], fs("Pitkä pöytä katettuna sadonkorjuujuhlaan puiden alla", "Ett långbord dukat för skördefesten under träden"), ...CARD),
  sato: picture("1659822887922-c1386185cc6b", [3145, 4718], fs("Kori täynnä maissia, paprikaa, tomaatteja ja salaattia", "En korg full av majs, paprika, tomater och sallad"), ...CARD),
};

const spec = {
  specVersion: 1,
  locales: { available: ["fi", "sv"], default: "fi" },
  strategy: { goal: { text: "Uusia jäseniä ja palstanhakijoita kevääksi." }, audiences: [], primaryCta: { label: fs("Hae palstaa", "Ansök om odlingslott"), targetPageId: "join" }, tone: "" },
  brand: {
    colors: { primary: "#2F5D3A", secondary: "#34443A", accent: "#A8481F", background: "#F6F4EC", text: "#1F2A22", neutral: ["#56625A"] },
    typography: { heading: { family: "Georgia", weight: 700 }, body: { family: "system-ui", weight: 400 }, scale: "1.25" },
    radius: "soft",
    density: "regular",
  },
  assets: Object.entries(PICTURES).map(([id, { alt }]) => ({ id, kind: "photo", alt, origin: "licensed", description: `${STOCK.source}. ${STOCK.licence}` })),
  pages: [
    {
      id: "home",
      slug: { fi: "", sv: "" },
      title: fs("Etusivu", "Startsida"),
      nav: "main",
      seo: seo(fs("Koivurannan puutarhayhdistys", "Koivuranta trädgårdsförening"), fs("Viljelypalstoja ja yhteinen puutarha Koivurannassa. Keksitty yhdistys testisivustolla.", "Odlingslotter och en gemensam trädgård i Koivuranta. En påhittad förening på en testsida.")),
      sections: [
        {
          id: "hero",
          kind: "hero",
          variant: "split_image_right",
          heading: fs("Palsta kaupungin laidalla", "En odlingslott i utkanten av staden"),
          subheading: fs("Koivurannan puutarhayhdistys vuokraa viljelypalstoja ja hoitaa yhteistä puutarhaa. Mukaan pääsee, vaikka ei olisi ennen kasvattanut mitään.", "Koivuranta trädgårdsförening hyr ut odlingslotter och sköter en gemensam trädgård. Du får vara med även om du aldrig har odlat något förut."),
          mediaAssetId: "lavat",
          buttons: [{ label: fs("Hae palstaa", "Ansök om odlingslott"), targetPageId: "join" }, { label: fs("Tapahtumat", "Evenemang"), targetPageId: "events" }],
        },
        {
          id: "together",
          kind: "text_media",
          variant: "image_left",
          heading: fs("Tehdään yhdessä", "Vi gör det tillsammans"),
          body: fs("Keväällä kunnostamme polut ja kompostit talkoilla, ja kesällä kastelemme yhteiset lavat vuorotellen.\n\nUusi jäsen saa ensimmäiseksi kesäksi kummin, joka neuvoo alkuun.", "På våren rustar vi upp gångarna och komposterna på talko, och på sommaren vattnar vi de gemensamma lådorna i tur och ordning.\n\nEn ny medlem får en fadder för den första sommaren, som hjälper en i gång."),
          mediaAssetId: "talkoot",
          buttons: [],
        },
        {
          id: "membership",
          kind: "features",
          variant: "grid_3",
          heading: fs("Mitä jäsenyyteen kuuluu", "Det här ingår i medlemskapet"),
          items: [
            { id: "plot", title: fs("Oma palsta", "En egen lott"), body: fs("50 tai 100 neliötä. Vesipiste ja työkaluvaja ovat lähellä.", "50 eller 100 kvadratmeter. Vattenpost och redskapsbod finns nära.") },
            { id: "shared", title: fs("Yhteiset tilat", "Gemensamma utrymmen"), body: fs("Kasvihuone, kompostit ja katos, jossa voi pitää taukoa.", "Växthus, komposter och ett skjul där man kan ta en paus.") },
            { id: "courses", title: fs("Kurssit ja talkoot", "Kurser och talko"), body: fs("Kylvökurssi keväällä, sadonkorjuujuhla syyskuussa.", "Såkurs på våren, skördefest i september.") },
          ],
        },
        { id: "summer", kind: "gallery", variant: "grid", heading: fs("Kesä Koivurannassa", "Sommar i Koivuranta"), assetIds: ["palstat", "kasvihuone", "istutus", "juhla", "sato", "polku"] },
        { id: "apply", kind: "cta", variant: "banner", heading: fs("Vapaita palstoja keväälle 2027", "Lediga lotter till våren 2027"), body: fs("Hakemukset käsitellään saapumisjärjestyksessä helmikuussa. Jäsenmaksu on 25 € vuodessa.", "Ansökningarna behandlas i den ordning de kommer in i februari. Medlemsavgiften är 25 € om året."), button: { label: fs("Hae palstaa", "Ansök om odlingslott"), targetPageId: "join" } },
      ],
    },
    {
      id: "events",
      slug: { fi: "tapahtumat", sv: "evenemang" },
      title: fs("Tapahtumat", "Evenemang"),
      nav: "main",
      seo: seo(fs("Tapahtumat | Koivurannan puutarhayhdistys", "Evenemang | Koivuranta trädgårdsförening"), fs("Talkoot, kurssit ja juhlat Koivurannan puutarhassa.", "Talko, kurser och fester i Koivurantas trädgård.")),
      sections: [
        { id: "events-intro", kind: "text", variant: "single_column", heading: fs("Tapahtumat", "Evenemang"), body: fs("Tapahtumat ovat avoimia kaikille jäsenille ja heidän perheilleen. Talkoisiin ei tarvitse ilmoittautua.", "Evenemangen är öppna för alla medlemmar och deras familjer. Till talkona behöver man inte anmäla sig.") },
        {
          id: "calendar",
          kind: "features",
          variant: "list",
          heading: fs("Kalenteri", "Kalender"),
          items: [
            { id: "e-harvest", title: fs("19.9.2026 · Sadonkorjuujuhla", "19.9.2026 · Skördefest"), body: fs("Pitkä pöytä katoksen edessä. Jokainen toi jotain omalta palstaltaan.", "Ett långbord framför skjulet. Alla tog med något från sin egen lott.") },
            { id: "e-december", title: fs("12.12.2026 · Glögi-ilta katoksessa", "12.12.2026 · Glöggkväll i skjulet"), body: fs("Kello 17 alkaen. Yhdistys tarjoaa glögin, tuo oma muki.", "Från klockan 17. Föreningen bjuder på glögg, ta med en egen mugg.") },
            { id: "e-plots", title: fs("13.2.2027 · Palstojen jako", "13.2.2027 · Lotterna delas ut"), body: fs("Vapaat palstat jaetaan hakemusten saapumisjärjestyksessä.", "De lediga lotterna delas ut i den ordning ansökningarna kommit in.") },
            { id: "e-spring", title: fs("24.4.2027 · Kevättalkoot", "24.4.2027 · Vårtalko"), body: fs("Kello 10–14. Polut, kompostit ja vesipisteet kuntoon. Keittolounas.", "Klockan 10–14. Gångar, komposter och vattenposter i skick. Soppa till lunch.") },
            { id: "e-sowing", title: fs("22.5.2027 · Kylvökurssi", "22.5.2027 · Såkurs"), body: fs("Mitä kylvetään suoraan maahan ja mitä esikasvatetaan. Sopii aloittelijoille.", "Vad sår man direkt i jorden och vad förodlar man. Passar nybörjare.") },
          ],
        },
      ],
    },
    {
      id: "about",
      slug: { fi: "yhdistys", sv: "foreningen" },
      title: fs("Yhdistys", "Föreningen"),
      nav: "main",
      seo: seo(fs("Yhdistys | Koivurannan puutarhayhdistys", "Föreningen | Koivuranta trädgårdsförening"), fs("Koivurannan puutarhayhdistys on hoitanut palsta-aluetta vuodesta 1984.", "Koivuranta trädgårdsförening har skött odlingsområdet sedan 1984.")),
      sections: [
        { id: "about-intro", kind: "text", variant: "single_column", heading: fs("Yhdistys", "Föreningen"), body: fs("Koivurannan puutarhayhdistys ry on hoitanut palsta-aluetta vuodesta 1984. Palstoja on 86, ja jäseniä noin 140.", "Koivuranta trädgårdsförening rf har skött odlingsområdet sedan 1984. Det finns 86 lotter och cirka 140 medlemmar.") },
        {
          id: "rules",
          kind: "text_media",
          variant: "image_right",
          heading: fs("Palstalla sovitut asiat", "Det här har vi kommit överens om"),
          body: fs("Viljelemme ilman kemiallisia torjunta-aineita. Palsta pidetään hoidettuna koko kauden, ja jokainen osallistuu vähintään yksiin talkoisiin vuodessa.\n\nVesi avataan toukokuun alussa ja suljetaan lokakuussa.", "Vi odlar utan kemiska bekämpningsmedel. Lotten hålls skött hela säsongen, och alla deltar i minst ett talko om året.\n\nVattnet öppnas i början av maj och stängs i oktober."),
          mediaAssetId: "kitkenta",
          buttons: [],
        },
        {
          id: "board",
          kind: "team",
          variant: "grid",
          heading: fs("Hallitus 2026", "Styrelsen 2026"),
          items: [
            { id: "p-chair", name: "Marja Koivisto", role: fs("Puheenjohtaja", "Ordförande") },
            { id: "p-secretary", name: "Tuan Nguyen", role: fs("Sihteeri", "Sekreterare") },
            { id: "p-treasurer", name: "Leena Aaltonen", role: fs("Rahastonhoitaja", "Kassör") },
            { id: "p-plots", name: "Petri Salo", role: fs("Palstavastaava", "Lottansvarig") },
          ],
        },
      ],
    },
    {
      id: "join",
      slug: { fi: "hae-palstaa", sv: "ansok-om-lott" },
      title: fs("Hae palstaa", "Ansök om odlingslott"),
      nav: "main",
      seo: seo(fs("Hae palstaa | Koivurannan puutarhayhdistys", "Ansök om odlingslott | Koivuranta trädgårdsförening"), fs("Hae viljelypalstaa Koivurannasta. Jäsenmaksu on 25 € vuodessa.", "Ansök om en odlingslott i Koivuranta. Medlemsavgiften är 25 € om året.")),
      sections: [
        {
          id: "join-form",
          kind: "contact",
          variant: "form_and_details",
          heading: fs("Hae palstaa", "Ansök om odlingslott"),
          body: fs("Kerro, minkä kokoista palstaa toivot. Vastaamme viikon kuluessa.\n\nJäsenmaksu: 25 € vuodessa\nPalsta 50 m²: 40 € kaudessa\nPalsta 100 m²: 70 € kaudessa", "Berätta hur stor lott du önskar. Vi svarar inom en vecka.\n\nMedlemsavgift: 25 € om året\nLott 50 m²: 40 € per säsong\nLott 100 m²: 70 € per säsong"),
          formId: "member",
        },
      ],
    },
    {
      id: "contact",
      slug: { fi: "yhteystiedot", sv: "kontakt" },
      title: fs("Yhteystiedot", "Kontakt"),
      nav: "main",
      seo: seo(fs("Yhteystiedot | Koivurannan puutarhayhdistys", "Kontakt | Koivuranta trädgårdsförening"), fs("Ota yhteyttä Koivurannan puutarhayhdistyksen hallitukseen.", "Kontakta styrelsen för Koivuranta trädgårdsförening.")),
      sections: [
        {
          id: "contact-form",
          kind: "contact",
          variant: "form_and_details",
          heading: fs("Ota yhteyttä", "Kontakta oss"),
          body: fs("Hallitus vastaa viesteihin yleensä parin päivän kuluessa.\n\nSähköposti: hallitus@koivuranta.example\nPuhelin: +358 40 000 0006\nOsoite: Koivurannantie 00, 20100 Turku", "Styrelsen svarar oftast inom ett par dagar.\n\nE-post: hallitus@koivuranta.example\nTelefon: +358 40 000 0006\nAdress: Koivurannantie 00, 20100 Åbo"),
          formId: "message",
        },
      ],
    },
  ],
  forms: [
    { id: "member", purpose: "contact", fields: ["name", "email", "phone", "message"], consentText: fs("Tietojani saa käyttää hakemukseni käsittelyyn. Testiteksti, jota ei ole tarkastettu juridisesti.", "Mina uppgifter får användas för att behandla min ansökan. Testtext som inte har granskats juridiskt."), recipient: "client_contact" },
    { id: "message", purpose: "contact", fields: ["name", "email", "message"], consentText: fi(""), recipient: "client_contact" },
  ],
  integrations: { analytics: { enabled: false }, maps: { enabled: false }, booking: { enabled: false }, newsletter: { enabled: false }, store: { enabled: false } },
  seo: { siteName: fs("Koivurannan puutarhayhdistys", "Koivuranta trädgårdsförening"), defaultDescription: fs("Testisivusto. Yhdistys ja kaikki sen tiedot on keksitty.", "Testsida. Föreningen och alla dess uppgifter är påhittade."), structuredData: "Organization" },
  accessibility: { target: "WCAG 2.2 AA" },
};

/**
 * The facts of the site's accessibility statement. The audit's numbers are those of
 * `node proof/qa/accessibility.mjs koivuranta` on this build. Not read by a screen reader yet,
 * so the statement says "partly" and names that gap: the design refuses "fully" without it.
 */
const ACCESSIBILITY: NonNullable<AssociationOptions["accessibility"]> = {
  organisation: fs("Koivurannan puutarhayhdistys ry (TEST)", "Koivuranta trädgårdsförening rf (TEST)"),
  handledBy: fs("yhdistyksen hallitus", "föreningens styrelse"),
  feedbackEmail: "hallitus@koivuranta.example",
  prepared: "2026-12-01",
  assessed: "2026-12-01",
  method: "self",
  compliance: "partial",
  checks: ["automated", "keyboard", "reflow"],
  audit: { tool: "axe-core 4.10.3", pages: 17, widths: [320, 390, 1280], failures: 0 },
  exceptions: [
    {
      what: fs("Ruudunlukijalla ei ole vielä tarkistettu (TEST).", "Inte kontrollerad med skärmläsare ännu (TEST)."),
      why: fs(
        "Testisivusto on tarkistettu automaattisesti ja näppäimistöllä, mutta ei ruudunlukijalla, joten kaikkia puutteita ei ehkä ole löydetty.",
        "Testsidan har kontrollerats automatiskt och med tangentbord, men inte med skärmläsare, så alla brister har kanske inte hittats.",
      ),
      instead: fs(
        "Jos jokin ei toimi apuvälineelläsi, kerro siitä lomakkeella tai sähköpostilla, niin lähetämme tiedon toisessa muodossa.",
        "Om något inte fungerar med ditt hjälpmedel, berätta det i formuläret eller per e-post, så skickar vi informationen i en annan form.",
      ),
    },
  ],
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
      accessibility: ACCESSIBILITY,
    },
  },
};
