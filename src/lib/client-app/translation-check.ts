/**
 * Whether a translation of a client's text may stand. The rule is the
 * existing invented-facts check (src/lib/site-spec/invented-facts.ts): every
 * name, number, e-mail address and web address in the translation must be in
 * the client's own text. A translation that adds one is not kept, and the
 * text is then not shown in that language.
 *
 * A translation legitimately changes some words that check reads as facts,
 * so a few equivalences are allowed, each only when the client's text has
 * the same thing in its own language:
 * - a number in words or digits for the same number ("kaksi", "två", "2"),
 *   with digits compared as written ("40" is not "040");
 * - weekdays and months, in any case and with their endings ("maanantaina",
 *   "på måndag", "Monday"), and a few holidays;
 * - places and peoples with a known name in both languages ("Turku", "Åbo");
 * - a name with or without a Finnish case ending ("Rantalassa", "Rantala").
 * The first word of a sentence is not treated as a name by its capital alone.
 * Anything else new is refused, so some good translations are left out; that
 * is the safe side.
 *
 * Pure and the same every time, so it runs when the translation is made and
 * again when the offer is published.
 */
import { inflectedForms, inventedFacts, sayings, type Fact } from "@/lib/site-spec/invented-facts";
import type { ClientLunch } from "./lunch";
import type { ClientOffer, ContentLocale, ProductNote } from "./offers";
import { addedMeanings, numberInWords } from "./translation-meanings";

/** Words that are the same thing in Finnish, Swedish and English. Lower case; one word each. */
const SAME: string[][] = [
  ["maanantai", "måndag", "monday"],
  ["tiistai", "tisdag", "tuesday"],
  ["keskiviikko", "onsdag", "wednesday"],
  ["torstai", "torsdag", "thursday"],
  ["perjantai", "fredag", "friday"],
  ["lauantai", "lördag", "saturday"],
  ["sunnuntai", "söndag", "sunday"],
  ["tammikuu", "januari", "january"],
  ["helmikuu", "februari", "february"],
  ["maaliskuu", "mars", "march"],
  ["huhtikuu", "april"],
  ["toukokuu", "maj", "may"],
  ["kesäkuu", "juni", "june"],
  ["heinäkuu", "juli", "july"],
  ["elokuu", "augusti", "august"],
  ["syyskuu", "september"],
  ["lokakuu", "oktober", "october"],
  ["marraskuu", "november"],
  ["joulukuu", "december"],
  ["joulu", "jul", "julen", "christmas"],
  ["pääsiäinen", "påsk", "påsken", "easter"],
  ["juhannus", "midsommar", "midsummer"],
  ["vappu", "valborg", "vappen"],
  ["laskiainen", "fastlagen", "shrovetide"],
  ["adventti", "advent"],
  ["suomi", "finland"],
  ["suomalainen", "finsk", "finländsk", "finnish"],
  ["ruotsi", "sverige", "sweden"],
  ["ruotsalainen", "svensk", "swedish"],
  ["ahvenanmaa", "åland"],
  ["eurooppa", "europa", "europe"],
  ["turku", "åbo"],
  ["helsinki", "helsingfors"],
  ["tampere", "tammerfors"],
  ["espoo", "esbo"],
  ["vantaa", "vanda"],
  ["porvoo", "borgå"],
  ["vaasa", "vasa"],
  ["oulu", "uleåborg"],
  ["pori", "björneborg"],
  ["lahti", "lahtis"],
  ["kauniainen", "grankulla"],
  ["tammisaari", "ekenäs"],
  ["hanko", "hangö"],
  ["pietarsaari", "jakobstad"],
  ["kokkola", "karleby"],
  ["loviisa", "lovisa"],
  ["raasepori", "raseborg"],
  ["parainen", "pargas"],
  ["naantali", "nådendal"],
  ["uusikaarlepyy", "nykarleby"],
  ["kirkkonummi", "kyrkslätt"],
  ["sipoo", "sibbo"],
  ["hämeenlinna", "tavastehus"],
  ["lappeenranta", "villmanstrand"],
  ["savonlinna", "nyslott"],
];

/** A word is a base word, or that word with a Finnish case ending or a genitive s. */
const isFormOf = (word: string, base: string) => word === base || inflectedForms(base).has(word);

function allowedName(key: string, originalWords: readonly string[]): boolean {
  // The same name, with a case ending on either side.
  if (originalWords.some((word) => isFormOf(key, word) || isFormOf(word, key))) return true;
  for (const group of SAME) {
    if (!group.some((member) => isFormOf(key, member))) continue;
    if (group.some((member) => originalWords.some((word) => isFormOf(word, member)))) return true;
  }
  return false;
}

/**
 * What a translation says that the client's own text does not: names,
 * numbers, e-mail and web addresses, as the text writes them. Empty when the
 * translation may stand.
 */
export function addedFacts(original: string, translation: string): string[] {
  // Days, months and amounts, by what they mean: found in any case and with their endings (translation-meanings.ts).
  const added = addedMeanings(original, translation).map((meaning) => meaning.shown);
  const facts: Fact[] = inventedFacts(translation, [original], original).filter((fact) => !fact.onlyByPlace);
  const originalWords = [...sayings(original)].filter((entry) => entry.startsWith("word:")).map((entry) => entry.slice(5));
  for (const fact of facts) {
    // Every run of digits, and every number word the pass above can read, was judged there.
    if (fact.kind === "number" && (/^\d+$/.test(fact.key) || numberInWords(fact.key) !== undefined)) continue;
    if (fact.kind === "name" && allowedName(fact.key, originalWords)) continue;
    added.push(fact.shown);
  }
  return [...new Set(added)];
}

/**
 * Why a set of translated texts may not stand beside the client's own, or
 * null. Every text the client wrote has its translation and there is no
 * other; none is empty; none adds a fact.
 */
export function unsafeTranslation(original: Record<string, string | undefined>, translated: Record<string, string | undefined>): string | null {
  const keys = Object.keys(original).filter((key) => original[key] !== undefined);
  const others = Object.keys(translated).filter((key) => translated[key] !== undefined);
  if (keys.length !== others.length || keys.some((key) => !translated[key]?.trim())) return "A text is missing its translation.";
  for (const key of keys) {
    const added = addedFacts(original[key]!, translated[key]!);
    if (added.length) return `The translation added ${added.slice(0, 5).map((fact) => `"${fact}"`).join(", ")}, which the text does not say.`;
  }
  return null;
}

type Words = Record<string, string | undefined>;

/** The words in the other languages that may stand beside the ones in `language`, and the languages left out with the reason. */
function safeWords<W extends object>(words: Partial<Record<ContentLocale, W>>, language: ContentLocale): { words: Partial<Record<ContentLocale, W>>; left: { language: ContentLocale; reason: string }[] } {
  const original = words[language];
  const kept: Partial<Record<ContentLocale, W>> = {};
  const left: { language: ContentLocale; reason: string }[] = [];
  for (const [locale, entry] of Object.entries(words) as [ContentLocale, W][]) {
    const reason = locale === language || !original ? null : unsafeTranslation(original as Words, entry as Words);
    if (reason) left.push({ language: locale, reason });
    else kept[locale] = entry;
  }
  return { words: kept, left };
}

/** An offer with only the translations that pass the check. The publish runs this on every offer, whatever a form sent. */
export function safeOffer(offer: ClientOffer): { offer: ClientOffer; left: { language: ContentLocale; reason: string }[] } {
  const { words, left } = safeWords(offer.words, offer.language);
  return { offer: { ...offer, words }, left };
}

/** The same for a product note. */
export function safeProductNote(note: ProductNote): { note: ProductNote; left: { language: ContentLocale; reason: string }[] } {
  if (!note.words || !note.language) return { note, left: [] };
  const { words, left } = safeWords(note.words, note.language);
  return { note: { ...note, words }, left };
}

/**
 * A lunch menu with only the dish names in other languages that pass the check. A dish whose translation does not
 * pass keeps the client's own words, which a site then shows in that language too. The publish runs this on every
 * lunch, whatever a form sent.
 */
export function safeLunch(lunch: ClientLunch): { lunch: ClientLunch; left: { language: ContentLocale; reason: string }[] } {
  const left = new Map<ContentLocale, string>();
  const days = lunch.days.map((day) => ({
    ...day,
    dishes: day.dishes.map((dish) => {
      const original = dish.words[lunch.language];
      const words: typeof dish.words = {};
      for (const [locale, name] of Object.entries(dish.words) as [ContentLocale, string][]) {
        const reason = locale === lunch.language || original === undefined ? null : unsafeTranslation({ name: original }, { name });
        if (reason) left.set(locale, left.get(locale) ?? reason);
        else words[locale] = name;
      }
      return { ...dish, words };
    }),
  }));
  return { lunch: { ...lunch, days }, left: [...left].map(([language, reason]) => ({ language, reason })) };
}
