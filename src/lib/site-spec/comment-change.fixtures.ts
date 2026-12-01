/**
 * An invented client (TEST) for proving comment → change: a small Finnish
 * building-conservation consultancy, its site in the company design, and the
 * five kinds of notes a client typed during one meeting, with the answers a
 * model would give. Every name, address and text here is made up.
 */
import type { CommentChangeModelOutput, ReviewNote } from "./comment-change";
import type { SiteSpec } from "./schema";
import { briefClient, websiteProject } from "./test-helpers";
import { templateSpec } from "./templates";

const OLD_EMAIL = "info@kivikko-test.example";
const NEW_EMAIL = "toimisto@kivikko-test.example";

/** Kivikko Rakennusperintö (TEST), in Finnish, built with the company design. */
export function kivikkoSpec(): SiteSpec {
  const client = briefClient();
  const spec = templateSpec(client, websiteProject(client), "services", ["fi"]).spec as SiteSpec;
  let n = 0;
  // Every instruction written out, as a person would, before the texts that matter here.
  const fill = (node: unknown, key = ""): unknown => {
    if (typeof node === "string") {
      if (!node.startsWith("[")) return node;
      n += 1;
      return key === "price" ? "" : `Teksti ${n}.`;
    }
    if (Array.isArray(node)) return node.map((child) => fill(child, key));
    if (node && typeof node === "object") return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, child]) => [k, fill(child, k === "fi" ? key : k)]));
    return node;
  };
  const s = fill(spec) as SiteSpec;
  s.brand.designSystem = "services@0.1";
  s.seo.siteName = { fi: "Kivikko Rakennusperintö (TEST)" };
  const [home, about, contact, privacy] = s.pages;

  for (const section of home.sections) {
    if (section.kind === "hero") {
      section.heading = { fi: "Rakennusperintö kuntoon oikeassa järjestyksessä" };
      section.emphasis = { fi: "" };
      section.subheading = { fi: "Autamme taloyhtiöitä, seurakuntia ja yksityisiä omistajia vanhojen rakennusten tutkimisessa, suunnittelussa ja korjaamisessa koko hankkeen ajan." };
    }
    if (section.kind === "services") section.items.forEach((item) => delete item.price);
  }
  const list = home.sections.find((section) => section.kind === "features");
  if (list?.kind === "features") {
    list.heading = { fi: "Mitä teemme" };
    list.items = [
      ["kunto", "Kuntotutkimukset", "Selvitämme rakenteiden kunnon aistinvaraisesti ja mittauksin, ja kirjaamme havainnot raporttiin, jota voi käyttää korjausten suunnittelussa."],
      ["suunnitelmat", "Korjaussuunnitelmat", "Laadimme suunnitelmat, jotka kunnioittavat rakennuksen alkuperäisiä materiaaleja ja menetelmiä ja täyttävät viranomaisten vaatimukset."],
      ["historia", "Rakennushistorialliset selvitykset", "Kokoamme arkistolähteet, piirustukset ja valokuvat yhdeksi kokonaisuudeksi, joka kertoo rakennuksen vaiheet."],
      ["valvonta", "Valvonta työmaalla", "Olemme mukana työmaalla, kun vanhaa avataan, ja autamme ratkaisemaan yllätykset ennen kuin ne kallistuvat."],
      ["koulutus", "Koulutukset taloyhtiöille", "Kerromme hallituksille ja asukkaille, miten vanhaa taloa huolletaan oikein ja mitä kannattaa jättää ennalleen."],
    ].map(([id, title, body]) => ({ id, title: { fi: title }, body: { fi: body } }));
  }

  about.title = { fi: "Tietoa meistä" };
  const story = about.sections.find((section) => section.kind === "text");
  if (story?.kind === "text") {
    story.heading = { fi: "Yhteistyökumppanit" };
    story.body = { fi: "Olemme tehneet selvityksiä muun muassa Testilän seurakuntayhtymälle (TEST) ja Esimerkkilän kunnalle (TEST). Jokainen kohde on erilainen, ja aloitamme aina kuuntelemalla omistajaa." };
  }
  const team = about.sections.find((section) => section.kind === "team");
  if (team?.kind === "team") {
    team.heading = { fi: "Asiantuntijat" };
    team.items = [
      { id: "aino", name: "Aino Testinen (TEST)", role: { fi: "Professori, rakennushistoria" }, consent: true, bio: { fi: "Aino Testinen (TEST) on professori, joka on tutkinut puurakentamista yli kolmekymmentä vuotta." } },
      { id: "eero", name: "Eero Esimerkki (TEST)", role: { fi: "Rakennusinsinööri" }, consent: true },
    ];
  }

  for (const section of contact.sections) {
    if (section.kind === "contact") section.body = { fi: `Kysy lisää: ${OLD_EMAIL} tai puhelimitse 040 000 0000. Suurista hankkeista vastaa professori Aino Testinen (TEST).` };
  }
  const legal = privacy.sections.find((section) => section.kind === "text");
  if (legal?.kind === "text") legal.body = { fi: `Tietosuojaa koskevat kysymykset: ${OLD_EMAIL}.` };
  return s;
}

export interface MeetingNote {
  /** What kind of note it is, in the words of the brief. */
  kind: string;
  comment: ReviewNote & { id: string };
  /** What a model answers to it: realistic, not tuned to pass the checks. */
  answer: CommentChangeModelOutput;
}

const author = "Aino Testinen (TEST)";

/** The five notes from one meeting, as comments on the draft link. */
export const MEETING_NOTES: MeetingNote[] = [
  {
    kind: "new hero headline and lead text",
    comment: {
      id: "11111111-1111-4111-8111-111111111111",
      page: "/",
      target: "h1: Rakennusperintö kuntoon oikeassa järjestyksessä",
      body: 'Uusi otsikko: "Vanha talo, oikeat korjaukset". Ja ingressiksi: "Selvitämme ensin, mitä talossa on, ja korjaamme sitten vain sen, mikä on tarpeen."',
      author,
    },
    answer: {
      edits: [
        { op: "set", path: "pages.0.sections.0.heading.fi", find: "", text: "Vanha talo, oikeat korjaukset" },
        { op: "set", path: "pages.0.sections.0.subheading.fi", find: "", text: "Selvitämme ensin, mitä talossa on, ja korjaamme sitten vain sen, mikä on tarpeen." },
      ],
      reply: "Etusivun otsikko ja ingressi on vaihdettu ehdottamiinne sanoihin.",
      question: "",
    },
  },
  {
    kind: "the list is too much: a simple list",
    comment: { id: "22222222-2222-4222-8222-222222222222", page: "/", target: "h2: Mitä teemme", body: "Tämä lista on liikaa. Pelkkä yksinkertainen lista riittää.", author },
    answer: {
      edits: [{ op: "list", path: "pages.0.sections.1.items", find: "", text: "Kuntotutkimukset\nKorjaussuunnitelmat\nRakennushistorialliset selvitykset\nValvonta työmaalla\nKoulutukset taloyhtiöille" }],
      reply: "Lista on nyt yksinkertainen: pelkät otsikot ilman selitystekstejä.",
      question: "",
    },
  },
  {
    kind: "a new title, also on the next page",
    comment: { id: "33333333-3333-4333-8333-333333333333", page: "/tietoa-meista/", target: "p: Professori, rakennushistoria", body: "Titteli on nykyään emeritusprofessori. Sama myös seuraavalle sivulle.", author },
    answer: {
      edits: [
        { op: "replace", path: "*", find: "Professori", text: "Emeritusprofessori" },
        { op: "replace", path: "*", find: "professori", text: "emeritusprofessori" },
      ],
      reply: "Titteli on vaihdettu emeritusprofessoriksi kaikilla sivuilla, myös yhteystiedoissa.",
      question: "",
    },
  },
  {
    kind: "two organisations added to a sentence",
    comment: { id: "44444444-4444-4444-8444-444444444444", page: "/tietoa-meista/", target: "h2: Yhteistyökumppanit", body: "Lisää tähän lauseeseen myös Mallilan kaupunginmuseo (TEST) ja Kuvitelmasäätiö (TEST).", author },
    answer: {
      edits: [
        {
          op: "replace",
          path: "pages.1.sections.1.body.fi",
          find: "Testilän seurakuntayhtymälle (TEST) ja Esimerkkilän kunnalle (TEST)",
          text: "Testilän seurakuntayhtymälle (TEST), Esimerkkilän kunnalle (TEST), Mallilan kaupunginmuseolle (TEST) ja Kuvitelmasäätiölle (TEST)",
        },
      ],
      reply: "Mallilan kaupunginmuseo ja Kuvitelmasäätiö on lisätty lauseeseen.",
      question: "",
    },
  },
  {
    kind: "a new e-mail address",
    comment: { id: "55555555-5555-4555-8555-555555555555", page: "/yhteystiedot/", target: `p: Kysy lisää: ${OLD_EMAIL}`, body: `Sähköposti on vaihtunut: ${NEW_EMAIL}`, author },
    answer: {
      edits: [{ op: "replace", path: "*", find: OLD_EMAIL, text: NEW_EMAIL }],
      reply: `Sähköpostiosoite on vaihdettu: ${NEW_EMAIL}.`,
      question: "",
    },
  },
];
