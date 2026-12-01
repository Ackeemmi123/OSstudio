/**
 * An invented coffee roastery with a shop, for the company design's shop pages: eleven products,
 * some in two sizes, food at 13.5 % VAT and goods at 25.5 %, one sold out and one made to order.
 * Everything here is made up, and every page says so. The buy links lead to the test checkout,
 * pages of the site itself: nothing can be ordered or paid.
 *
 * The product pictures are drawn here and written into the site's own folder, so the site loads
 * nothing from outside and its weight can be measured whole.
 */
import type { Site } from "../../design-systems/services/content";
import type { PlatformVariant } from "../../design-systems/services/shop";
import { w } from "./parts";

type Shape = "bag" | "mug" | "box";

const DRAWN = { source: "Axivo", licence: "Drawn for this test site.", showsPerson: false, width: 800, height: 1000 };

/** A product picture: a bag, a mug or a box in the product's own colour, on paper. No text, so it needs no font. */
function drawing(shape: Shape, colour: string, band: string): string {
  const shapes: Record<Shape, string> = {
    bag: `<path d="M250 300h300l28 70v430a30 30 0 0 1-30 30H252a30 30 0 0 1-30-30V370z" fill="${colour}"/><path d="M250 300h300l-14-52H264z" fill="${colour}" opacity=".78"/><rect x="262" y="236" width="276" height="16" rx="4" fill="#2a2110" opacity=".55"/><rect x="290" y="470" width="220" height="190" rx="6" fill="#f8f3e6"/><rect x="290" y="470" width="220" height="44" fill="${band}"/><circle cx="400" cy="590" r="34" fill="none" stroke="${colour}" stroke-width="8"/><path d="M382 612c10-30 26-30 36-46" fill="none" stroke="${colour}" stroke-width="8" stroke-linecap="round"/>`,
    mug: `<path d="M250 380h260v300a70 70 0 0 1-70 70H320a70 70 0 0 1-70-70z" fill="${colour}"/><path d="M510 440h36a64 64 0 0 1 64 64v40a64 64 0 0 1-64 64h-36v-44h30a22 22 0 0 0 22-22v-36a22 22 0 0 0-22-22h-30z" fill="${colour}"/><rect x="250" y="380" width="260" height="30" fill="${band}"/><path d="M330 330c-22-34 22-52 0-90M410 330c-22-34 22-52 0-90" fill="none" stroke="#2a2110" stroke-width="10" stroke-linecap="round" opacity=".28"/>`,
    box: `<rect x="210" y="380" width="380" height="400" rx="10" fill="${colour}"/><rect x="190" y="320" width="420" height="84" rx="10" fill="${colour}"/><rect x="190" y="320" width="420" height="84" rx="10" fill="#000" opacity=".12"/><rect x="372" y="320" width="56" height="460" fill="${band}"/><path d="M400 320c-80-90-150-20-60 0M400 320c80-90 150-20 60 0" fill="none" stroke="${band}" stroke-width="22" stroke-linecap="round"/>`,
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000"><rect width="800" height="1000" fill="#efe6cf"/><ellipse cx="400" cy="842" rx="230" ry="26" fill="#2a2110" opacity=".12"/>${shapes[shape]}</svg>`;
}

const PICTURES: { id: string; shape: Shape; colour: string; band: string; alt: string }[] = [
  { id: "aamu", shape: "bag", colour: "#c98a2b", band: "#f0cf7a", alt: "Piirros: keltaruskea kahvipussi, Kajo Aamu" },
  { id: "ilta", shape: "bag", colour: "#3a2a1c", band: "#b0522d", alt: "Piirros: tummanruskea kahvipussi, Kajo Ilta" },
  { id: "guji", shape: "bag", colour: "#a8452f", band: "#f3c9a8", alt: "Piirros: punaruskea kahvipussi, Etiopia Guji" },
  { id: "huila", shape: "bag", colour: "#3d5a3a", band: "#d9dcc6", alt: "Piirros: vihreä kahvipussi, Kolumbia Huila" },
  { id: "satama", shape: "bag", colour: "#1f3a4a", band: "#8ed0f5", alt: "Piirros: tummansininen kahvipussi, Satama Espresso" },
  { id: "hiljaa", shape: "bag", colour: "#7d7466", band: "#ecdfbe", alt: "Piirros: harmaanruskea kahvipussi, kofeiiniton Hiljaa" },
  { id: "joulu", shape: "bag", colour: "#7a1616", band: "#dcb85c", alt: "Piirros: punainen kahvipussi, Joulukahvi" },
  { id: "lahja", shape: "box", colour: "#6b4e12", band: "#f0cf7a", alt: "Piirros: ruskea lahjalaatikko keltaisella nauhalla" },
  { id: "muki", shape: "mug", colour: "#e9e2cf", band: "#6b4e12", alt: "Piirros: vaalea keraaminen muki, jonka reunassa ruskea raita" },
  { id: "nimimuki", shape: "mug", colour: "#3d5a3a", band: "#f0cf7a", alt: "Piirros: vihreä keraaminen muki, jonka reunassa keltainen raita" },
  { id: "suodatin", shape: "box", colour: "#d8cfb8", band: "#a8452f", alt: "Piirros: vaalea pahvilaatikko, suodatinpaperit" },
];

/** The site's own files beside its pages: the drawn product pictures. */
export const KAJO_FILES = PICTURES.map((picture) => ({ path: `kuvat/${picture.id}.svg`, text: drawing(picture.shape, picture.colour, picture.band) }));

const coffee = (slug: string, name: string, text: string, details: string, sizes: { id: string; grams: number; price: number; soldOut?: boolean }[]) => ({
  slug,
  name: w(name),
  text: w(text),
  details: [w(details), w("Paahdamme tiistaisin ja torstaisin. Pussissa on paahtopäivä, ja kahvi on parhaimmillaan kahdesta viikosta kahteen kuukauteen paahdosta. Kokonaisia papuja; jauhamme pyynnöstä, kerro jauhatus tilauksen lisätiedoissa.")],
  imageId: slug,
  vatRate: 13.5 as const,
  variants: sizes.map((size) => ({ id: size.id, label: size.grams >= 1000 ? `${size.grams / 1000} kg` : `${size.grams} g`, price: size.price, contents: { amount: size.grams, unit: "g" as const }, ...(size.soldOut ? { soldOut: true } : {}) })),
  seo: { title: `${name} | Kahvipaahtimo Kajo (TEST)`, description: text.slice(0, 150) },
});

const TEST = "Testiteksti keksitylle yritykselle. Ei juridisesti tarkastettu.";

export const kajo: Site = {
  design: { system: "services@0.1", direction: "editorial", palette: "ochre", hero: "type" },
  content: {
    invented: true,
    language: "fi",
    business: { name: "Kahvipaahtimo Kajo (TEST)", legalName: "Kahvipaahtimo Kajo Oy (TEST)", businessId: "0000000-7", address: "Satamakatu 00, 20100 Turku", phone: "+358 40 000 0007", email: "kauppa@kajo.example", hours: "Paahtimomyymälä ke–pe 12–17, la 10–14" },
    assets: PICTURES.map((picture) => ({ id: picture.id, src: `/kuvat/${picture.id}.svg`, alt: picture.alt, ...DRAWN })),
    promise: {
      whoFor: w("Pienpaahtimo Turun satamassa"),
      headline: w("Tuoretta kahvia, paahdettu tällä viikolla."),
      turn: "paahdettu tällä viikolla.",
      why: w("Paahdamme pienissä erissä kahdesti viikossa ja lähetämme pavut samana päivänä. Tilaa kotiin tai nouda paahtimolta."),
      action: { label: "Verkkokauppaan", by: "shop" },
      reassurance: w("Toimitus alkaen 5,90 €. Yli 60 euron tilaukset ilman toimitusmaksua."),
    },
    reasons: {
      items: [
        { title: w("Paahtopäivä pussissa"), text: w("Jokaisessa pussissa lukee, milloin kahvi on paahdettu. Vanhaa emme lähetä.") },
        { title: w("Pieniä eriä"), text: w("Paahdamme 12 kilon erissä, joten ehdimme maistaa jokaisen.") },
        { title: w("Suoraan paahtimolta"), text: w("Tilaus lähtee paahtopäivänä Postin tai Matkahuollon mukana, tai noudat sen itse.") },
      ],
    },
    services: {
      label: "Myös yrityksille",
      heading: w("Kahvia toimistoon ja kahvilaan."),
      layout: "simple",
      items: [
        { name: w("Toimistokahvi"), text: w("Säännöllinen toimitus kerran tai kahdesti kuussa. Pyydä tarjous lomakkeella.") },
        { name: w("Kahvilat ja ravintolat"), text: w("Oma paahto tai valmis sekoitus, ja opastus laitteiden säätöön.") },
      ],
    },
    firstSteps: {
      label: "Näin tilaat",
      heading: w("Kolme askelta paahtimolta kuppiin."),
      items: [
        { title: w("Valitse kahvi"), text: w("Jokaisella kahvilla on oma sivu, jossa on hinta veroineen ja kilohinta.") },
        { title: w("Maksa kassalla"), text: w("Valitset toimitustavan ja maksat verkkopankilla, MobilePaylla tai kortilla.") },
        { title: w("Me paahdamme ja lähetämme"), text: w("Saat tilausvahvistuksen ja seurantatunnuksen sähköpostiisi.") },
      ],
    },
    proof: { quotes: [], credentials: [w("Paahdettu Turussa"), w("Paahtopäivä jokaisessa pussissa")] },
    questions: {
      label: "Usein kysyttyä",
      heading: w("Ennen kuin tilaat."),
      items: [
        { question: w("Paljonko toimitus maksaa?"), answer: w("Postin tai Matkahuollon noutopisteeseen 5,90 €. Nouto paahtimolta on maksuton, samoin yli 60 euron tilausten toimitus.") },
        { question: w("Voinko palauttaa tilauksen?"), answer: w("Kyllä. Kuluttajalla on 14 päivän peruuttamisoikeus tavaran vastaanottamisesta. Poikkeukset, kuten nimellä tilattu muki, on kerrottu tuotteen sivulla.") },
        { question: w("Jauhatteko kahvin?"), answer: w("Lähetämme pavut kokonaisina, ellet pyydä jauhatusta tilauksen lisätiedoissa.") },
      ],
    },
    closing: { heading: w("Kysy kahvista."), text: w("Vastaamme arkisin yhden päivän kuluessa. Tilaukset tehdään verkkokaupassa.") },
    about: {
      slug: "paahtimo",
      menuLabel: "Paahtimo",
      label: "Paahtimo",
      heading: w("Kaksi paahtajaa ja yksi rumpu."),
      lead: w("Kahvipaahtimo Kajo on keksitty turkulainen pienpaahtimo, joka paahtaa kahvia vanhassa satamamakasiinissa."),
      story: [w("Paahdamme tiistaisin ja torstaisin. Muina päivinä maistamme, pakkaamme ja lähetämme. Myymälä makasiinin päädyssä on auki keskiviikosta lauantaihin."), w("Ostamme raakakahvin maahantuojilta, jotka kertovat tilan ja sadon. Kerromme saman pussin kyljessä.")],
      people: [],
      seo: { title: "Paahtimo | Kahvipaahtimo Kajo (TEST)", description: "Keksitty turkulainen pienpaahtimo: kaksi paahtajaa ja pienet erät kahdesti viikossa." },
    },
    shop: {
      slug: "kauppa",
      menuLabel: "Kauppa",
      label: "Verkkokauppa",
      heading: w("Tämän viikon paahdot."),
      lead: w("Yksitoista tuotetta: kahvit papuina 250 gramman ja kilon pusseissa, ja muutama tavara niiden viereen."),
      checkout: { platform: "test" },
      deliveryNote: w("Toimitus 5,90 €, nouto paahtimolta 0 €, yli 60 € tilaukset 0 €."),
      products: [
        coffee("aamu", "Kajo Aamu", "Vaalea paahto suodatinkahviksi. Pehmeä ja makea: aprikoosia, hunajaa ja paahdettua pähkinää.", "Sekoitus kahdesta kahvista: pesty Etiopia ja luonnonkuivattu Brasilia. Sopii suodattimeen ja pressopannuun.", [{ id: "1001", grams: 250, price: 990 }, { id: "1002", grams: 1000, price: 3400 }]),
        coffee("ilta", "Kajo Ilta", "Tumma paahto niille, jotka pitävät kahvinsa täyteläisenä. Tummaa suklaata ja paahdettua mantelia.", "Brasilian ja Guatemalan kahveista. Kestää maidon ja sopii mokkapannuun.", [{ id: "1003", grams: 250, price: 990 }, { id: "1004", grams: 1000, price: 3400 }]),
        coffee("guji", "Etiopia Guji", "Yhden tilan kahvi, vaalea paahto. Mustikkaa, bergamottia ja kukkaisuutta.", "Luonnonkuivattu kahvi Gujin alueelta 2 000 metrin korkeudesta. Pieni erä, jota saamme kerran vuodessa.", [{ id: "1005", grams: 250, price: 1350 }]),
        coffee("huila", "Kolumbia Huila", "Keskipaahto, joka toimii sekä suodattimessa että espressona. Punaista omenaa ja karamellia.", "Pesty kahvi Huilan pienviljelijöiden osuuskunnalta.", [{ id: "1006", grams: 250, price: 1250 }, { id: "1007", grams: 1000, price: 4200 }]),
        coffee("satama", "Satama Espresso", "Espressopaahto: paksu crema, tummaa suklaata ja kirsikkaa.", "Kolmen kahvin sekoitus, jonka paahdamme hieman pidempään. Tehty espressokeittimelle ja mokkapannulle.", [{ id: "1008", grams: 250, price: 1090 }, { id: "1009", grams: 1000, price: 3700 }]),
        coffee("hiljaa", "Hiljaa, kofeiiniton", "Kofeiiniton kahvi, josta maku ei ole lähtenyt. Maitosuklaata ja keksiä.", "Kofeiini on poistettu vedellä ilman liuottimia. Keskipaahto.", [{ id: "1010", grams: 250, price: 1190 }]),
        coffee("joulu", "Joulukahvi 2026", "Vuoden joulukahvi: tumma paahto, kanelia ja taatelia.", "Paahdamme joulukahvia marraskuusta jouluun niin kauan kuin raakakahvia riittää.", [{ id: "1011", grams: 250, price: 1190, soldOut: true }]),
        {
          slug: "lahjapakkaus",
          name: w("Kolmen kahvin lahjapakkaus"),
          text: w("Aamu, Ilta ja Satama Espresso, 100 grammaa kutakin, pahvilaatikossa."),
          details: [w("Laatikossa on kortti, jossa kerrotaan jokaisesta kahvista ja sen valmistuksesta.")],
          imageId: "lahja",
          vatRate: 13.5,
          variants: [{ id: "1012", price: 2490, contents: { amount: 300, unit: "g" } }],
          seo: { title: "Kolmen kahvin lahjapakkaus | Kahvipaahtimo Kajo (TEST)", description: "Kolme kahvia, 100 grammaa kutakin, pahvilaatikossa." },
        },
        {
          slug: "muki",
          name: w("Kajo-muki"),
          text: w("Käsin dreijattu keraaminen muki, 2,5 dl. Kestää konepesun."),
          details: [w("Mukit tekee turkulainen keraamikko pienissä erissä, joten jokainen on hieman erilainen.")],
          imageId: "muki",
          vatRate: 25.5,
          variants: [{ id: "2001", price: 1900 }],
          seo: { title: "Kajo-muki | Kahvipaahtimo Kajo (TEST)", description: "Käsin dreijattu keraaminen muki, 2,5 dl." },
        },
        {
          slug: "nimimuki",
          name: w("Muki omalla nimellä"),
          text: w("Sama muki, pohjaan kaiverrettuna haluamasi nimi. Toimitus kolmessa viikossa."),
          details: [w("Kerro nimi tilauksen lisätiedoissa. Muki valmistetaan tilauksesta.")],
          imageId: "nimimuki",
          vatRate: 25.5,
          noWithdrawal: w("Muki valmistetaan tilaajan toiveen mukaan, joten sillä ei ole peruuttamisoikeutta."),
          variants: [{ id: "2002", price: 2400 }],
          seo: { title: "Muki omalla nimellä | Kahvipaahtimo Kajo (TEST)", description: "Keraaminen muki, pohjaan kaiverrettuna haluamasi nimi." },
        },
        {
          slug: "suodatinpaperit",
          name: w("Suodatinpaperit, 100 kpl"),
          text: w("Valkaisemattomat suodatinpaperit, koko 1x4."),
          details: [],
          imageId: "suodatin",
          vatRate: 25.5,
          variants: [{ id: "2003", price: 490 }],
          seo: { title: "Suodatinpaperit | Kahvipaahtimo Kajo (TEST)", description: "Valkaisemattomat suodatinpaperit, 100 kappaletta." },
        },
      ],
      terms: {
        slug: "toimitusehdot",
        menuLabel: "Toimitus ja palautus",
        heading: "Toimitus-, maksu- ja palautusehdot",
        delivery: {
          heading: "Toimitus",
          paragraphs: [
            w("Lähetämme Suomeen 1–3 arkipäivässä: Postin tai Matkahuollon noutopisteeseen 5,90 €, nouto paahtimolta 0 €."),
            w("Yli 60 euron tilaukset toimitamme ilman toimitusmaksua. Toimitusmaksu näkyy kassalla ennen kuin maksat."),
            w(TEST),
          ],
        },
        withdrawal: {
          heading: "Peruuttaminen ja palautus",
          paragraphs: [
            w("Kuluttajalla on oikeus peruuttaa tilaus 14 päivän kuluessa tavaran vastaanottamisesta. Ilmoita peruutuksesta sähköpostilla kauppa@kajo.example tai peruuttamislomakkeella, ja palauta tavara 14 päivän kuluessa ilmoituksesta."),
            w("Palautamme maksun ja alkuperäisen tavanomaisen toimitusmaksun 14 päivän kuluessa peruutusilmoituksesta. Palautuksen postikulut maksaa ostaja."),
            w("Peruuttamisoikeutta ei ole tuotteilla, jotka valmistetaan tilaajan toiveen mukaan. Tämä kerrotaan tuotteen sivulla."),
            w(TEST),
          ],
        },
        payment: {
          heading: "Maksaminen",
          paragraphs: [w("Hinnat ovat euroissa ja sisältävät arvonlisäveron: elintarvikkeet 13,5 %, muut tuotteet 25,5 %."), w("Maksu tehdään kauppa-alustan kassalla verkkopankilla, MobilePaylla, kortilla tai Klarnalla. Paahtimo ei käsittele eikä tallenna maksutietoja."), w(TEST)],
        },
        complaints: {
          heading: "Virheet ja erimielisyydet",
          paragraphs: [
            w("Myyjä vastaa tavaran virheestä kuluttajansuojalain mukaan. Ota ensin yhteyttä meihin: kauppa@kajo.example."),
            w("Jos asia ei ratkea, kuluttaja voi kääntyä kuluttajaneuvonnan ja sen jälkeen kuluttajariitalautakunnan puoleen."),
            w(TEST),
          ],
        },
        seo: { title: "Toimitus ja palautus | Kahvipaahtimo Kajo (TEST)", description: "Toimitus, maksaminen, 14 päivän peruuttamisoikeus ja virhetilanteet. Testiteksti keksitylle yritykselle." },
      },
    },
    contact: {
      slug: "yhteystiedot",
      menuLabel: "Yhteystiedot",
      heading: w("Paahtimo ja myymälä."),
      text: w("Kysy kahvista, tilauksesta tai yritystoimituksista. Vastaamme arkisin yhden päivän kuluessa."),
      detailsLabel: "Paahtimomyymälä",
      seo: { title: "Yhteystiedot | Kahvipaahtimo Kajo (TEST)", description: "Keksityn Kahvipaahtimo Kajon yhteystiedot ja myymälän aukioloajat." },
    },
    form: {
      nameLabel: "Nimesi",
      emailLabel: "Sähköposti",
      messageLabel: "Viestisi",
      send: "Lähetä viesti",
      whatHappensNext: w("Vastaamme arkisin yhden päivän kuluessa."),
      consent: w("Käytämme tietojasi vain viestiisi vastaamiseen. Testiteksti, jota ei ole tarkastettu juridisesti."),
    },
    privacy: {
      slug: "tietosuoja",
      menuLabel: "Tietosuoja",
      heading: "Näin käsittelemme tietojasi",
      paragraphs: [w("Tämä on testisivusto keksitylle yritykselle. Tämä ei ole oikea tietosuojaseloste, ja oikea seloste on tarkastettava juridisesti ennen julkaisua."), w("Oikeassa kaupassa tilaus- ja maksutiedot käsittelee kauppa-alusta yrityksen omalla tilillä. Tämä sivusto ei kerää niitä.")],
      seo: { title: "Tietosuoja | Kahvipaahtimo Kajo (TEST)", description: "Tietosuojasivun malli keksityn yrityksen testisivustolla." },
    },
    notFound: { heading: "Sivua ei löydy.", text: "Osoite on voinut muuttua. Kahvit löytyvät kaupasta.", back: "Siirry etusivulle" },
    menu: { servicesLabel: "Yrityksille", questionsLabel: "Kysymykset" },
    home: { seo: { title: "Kahvipaahtimo Kajo (TEST) | Tuoretta kahvia Turusta", description: "Keksitty pienpaahtimo: kahvit papuina 250 gramman ja kilon pusseissa, hinnat veroineen. Testisivusto, mitään ei voi tilata." } },
  },
};

/** What the shop platform would hold for Kajo: the fixture the site's prices are compared with before it is built. */
export const KAJO_PLATFORM: PlatformVariant[] = kajo.content.shop!.products.flatMap((product) => product.variants.map((variant) => ({ id: variant.id, price: variant.price, currency: "EUR", available: !variant.soldOut })));

export const SHOP_SITES: Record<string, { site: Site; files: { path: string; text: string }[] }> = { kajo: { site: kajo, files: KAJO_FILES } };
