/**
 * Awkward content a real client will eventually bring: no photo, no proof, one
 * service, very long words and very long sentences. The design must hold for
 * each of these, in every direction. A site that is here to show a direction is
 * the firm of that trade: the café, the interior studio, the clinic.
 */
import type { Site, SiteDesign } from "../../design-systems/services/content";
import { pageFolders } from "../../design-systems/services/folders";
import { SITES } from "./index";
import { w } from "./parts";

/** The design a changed site is drawn with: the base's, without a signature part the change took away. */
function designFor(content: Site["content"], design: SiteDesign): SiteDesign {
  if (!design.signature || content.signature?.[design.signature]) return design;
  const rest = { ...design };
  delete rest.signature;
  return rest;
}

function variant(base: Site, direction: SiteDesign["direction"], palette: SiteDesign["palette"], change: (content: Site["content"]) => void): Site {
  const content = structuredClone(base.content);
  change(content);
  return { content, design: designFor(content, { ...base.design, direction, palette }) };
}

const { lindqvist, kivela, norrsken, kuura, linden } = SITES;
const wikarHolm = SITES["wikar-holm"];

/** One site with a concept: a hero choice, a signature part, a photo feel and a motion level. */
function concept(base: Site, design: Partial<SiteDesign> & Pick<SiteDesign, "direction" | "palette">, change: (content: Site["content"]) => void): Site {
  const content = structuredClone(base.content);
  change(content);
  return { content, design: { ...base.design, ...design } };
}

/** A firm with no usable photo at all: every picture gone, and everything that needs one. */
const withoutPhotos = (content: Site["content"]) => {
  content.assets = [];
  delete content.promise.imageId;
  delete content.proof.imageId;
  delete content.about.imageId;
  content.about.people.forEach((person) => delete person.imageId);
  delete content.gallery;
  delete content.projects;
  if (content.signature) {
    delete content.signature.everyday;
    delete content.signature.ownerLine?.imageId;
  }
};

export const STRESS_SITES: Record<string, Site> = {
  "concept-editorial-year-full": concept(lindqvist.site, { direction: "editorial", palette: "pine", hero: "full", signature: "year", feel: "warm", motion: "lively" }, (c) => {
    c.signature = { year: { year: "2009", heading: w("Since 2009, one office on the same street."), events: [{ when: "2009", text: w("Anna opens the office with three clients.") }, { when: "2016", text: w("Payroll added, for the first café on the street.") }, { when: "Today", text: w("About a hundred owner-run companies.") }] } };
  }),
  "concept-editorial-everyday": concept(lindqvist.site, { direction: "editorial", palette: "timber", signature: "everyday", feel: "grain" }, () => undefined),
  "concept-formal-owner": concept(kivela.site, { direction: "formal", palette: "oxblood", hero: "type", signature: "ownerLine", feel: "mono" }, (c) => {
    c.signature = { ownerLine: { text: w("Perheyrityksen omistajanvaihdos ei ole kauppa vaan sukupolvien välinen sopimus. Siihen kannattaa käyttää aikaa."), who: "Juhani Kivelä", role: "Asianajaja, osakas", imageId: "juhani", consent: "invented_test_data" } };
  }),
  // The café's own season: what is on now, with the photo behind the words.
  "concept-cafe-season-full": concept(kuura.site, { direction: "cafe", palette: "terracotta", hero: "full", signature: "season", motion: "lively" }, () => undefined),
  // The studio's own area: where it works, with its photos given a grain.
  "concept-atelier-area": concept(wikarHolm.site, { direction: "atelier", palette: "slate", signature: "area", feel: "grain" }, () => undefined),
  "concept-statement-numbers": concept(norrsken.site, { direction: "statement", palette: "signal", signature: "numbers", motion: "lively" }, (c) => {
    c.signature = { numbers: { label: "Siffror från verkstaden", items: [{ value: "1 200", text: w("utryckningar förra året") }, { value: "45 min", text: w("i snitt till dörren i Åbo") }, { value: "24/7", text: w("jour, också på helger") }] } };
  }),

  // The note pinned to the photo shows the first thing with a price.
  "cafe-priced-note": variant(kuura.site, "cafe", "terracotta", (c) => {
    c.services.items[0] = { ...c.services.items[0], price: w("12 €") };
  }),
  "cafe-no-photo-no-hours": variant(kuura.site, "cafe", "ochre", (c) => {
    withoutPhotos(c);
    delete c.business.hours;
    delete c.business.openingHours;
    delete c.business.address;
    c.services.items.forEach((item) => delete item.price);
  }),
  "atelier-gallery": variant(wikarHolm.site, "atelier", "slate", () => undefined),
  "atelier-no-gallery": variant(wikarHolm.site, "atelier", "verdigris", (c) => {
    delete c.gallery;
  }),
  "no-photo-editorial": variant(lindqvist.site, "editorial", "pine", withoutPhotos),
  "no-proof-formal": variant(kivela.site, "formal", "oxblood", (c) => {
    c.proof = { quotes: [], credentials: [] };
    c.about.people = [];
    delete c.about.peopleLabel;
  }),
  "one-service-statement": variant(norrsken.site, "statement", "signal", (c) => {
    c.services.items = [c.services.items[0]];
    c.firstSteps.items = c.firstSteps.items.slice(0, 2);
    c.reasons.items = c.reasons.items.slice(0, 2);
    c.questions.items = c.questions.items.slice(0, 1);
  }),
  "long-finnish-formal": variant(kivela.site, "formal", "oxblood", (c) => {
    c.promise.headline = w("Sukupolvenvaihdosjärjestelyt ja yrityskauppaneuvottelut perheyritysten omistajanvaihdostilanteissa");
    delete c.promise.turn;
    c.services.items[0].name = w("Sukupolvenvaihdosjärjestelyt");
    c.services.heading = w("Osakassopimusneuvottelut, yritysjärjestelyt ja omistajanvaihdostilanteet");
    c.business.name = "Asianajotoimisto Kivelä, Rautio ja Kumppanit";
    c.about.heading = w("Perheyritysten omistajanvaihdosasiantuntijat");
  }),
  "long-finnish-statement": variant(kivela.site, "statement", "signal", (c) => {
    withoutPhotos(c);
    c.promise.headline = w("Lämpöpumppuasennuspalvelut taloyhtiöille");
    delete c.promise.turn;
    c.promise.action = { label: "Soita asennusneuvontapalveluumme", by: "phone" };
    c.services.items[0].name = w("Maalämpöjärjestelmäasennukset");
  }),
  "many-services-editorial": variant(lindqvist.site, "editorial", "pine", (c) => {
    const [first] = c.services.items;
    c.services.items = Array.from({ length: 8 }, (_, i) => ({ ...first, name: w(`${first.name.text} ${i + 1}`) }));
    c.questions.items = Array.from({ length: 12 }, (_, i) => ({ ...c.questions.items[0], question: w(`${c.questions.items[0].question.text} ${i + 1}`) }));
    c.promise.headline = w("Know exactly where your company stands, every single month, without having to ask anyone");
    delete c.promise.turn;
    c.business.name = "Lindqvist, Koski & Partners Accounting Services";
  }),
};

/**
 * One site in several languages, the main one first, each knowing where the others keep their pages.
 * The words stay the base site's: these are here for the header's language link, in every direction,
 * beside the menu's button on a phone (a short name) and on a line of its own (a long name, or three languages).
 */
function inLanguages(base: Site, direction: SiteDesign["direction"], palette: SiteDesign["palette"], languages: Site["content"]["language"][], name?: string): Site[] {
  const sites = languages.map((language) =>
    variant(base, direction, palette, (c) => {
      c.language = language;
      if (name) c.business.name = name;
    }),
  );
  return sites.map((site) => ({ ...site, languages: { main: languages[0], others: sites.filter((other) => other !== site).map((other) => ({ language: other.content.language, pages: pageFolders(other.content) })) } }));
}

export const LANGUAGE_SITES: Record<string, Site[]> = {
  "languages-editorial-two": inLanguages(lindqvist.site, "editorial", "pine", ["en", "fi"], "Lindqvist"),
  "languages-formal-two": inLanguages(kivela.site, "formal", "oxblood", ["fi", "sv"]),
  "languages-statement-three": inLanguages(norrsken.site, "statement", "signal", ["sv", "fi", "en"]),
  "languages-cafe-two": inLanguages(kuura.site, "cafe", "terracotta", ["fi", "sv"], "Kahvila Kuura"),
  "languages-atelier-three": inLanguages(wikarHolm.site, "atelier", "slate", ["sv", "fi", "en"], "Wikar"),
  "languages-clinic-two": inLanguages(linden.site, "clinic", "teal", ["en", "fi"]),
};
