/**
 * The words in a client's text that say WHEN or HOW MANY, read by what they
 * mean and not by how they are written: weekdays, months, numbers in words
 * or digits, a dozen, a half. For the translation check
 * (translation-check.ts): a translation may only say a day, a month or an
 * amount that the client's own text says.
 *
 * The check for names (src/lib/site-spec/invented-facts.ts) finds words by
 * their capital letter. That is right for names, and wrong for these:
 * Swedish and Finnish write "tisdag", "tiistaina", "januari" and
 * "tammikuussa" in lower case, so a translation could move an offer to
 * another day or month. Here they are found in any case and with their
 * endings ("maanantaina", "måndagar", "Mondays", "joulukuussa").
 *
 * Finnish, Swedish and English only. Pure.
 */
import { prepareText } from "@/lib/site-spec/invented-facts";

/**
 * One thing a text says, as compared between a text and its translation:
 * "weekday:2", "month:12", "number:20" (in words), "digits:040" (as
 * written, so 040 is not 40), "half".
 */
export interface Meaning {
  id: string;
  /** As the text writes it. */
  shown: string;
}

const lower = (value: string) => value.toLocaleLowerCase("fi").normalize("NFC");

/* -------------------------------------------------------------------------- */
/* Weekdays and months                                                        */
/* -------------------------------------------------------------------------- */

/** A weekday at the start of a word, so endings and compounds count: "tiistaina", "lördagsbrunch", "Sundays". */
const WEEKDAYS: RegExp[] = [
  /^(?:maanantai|måndag|monday)/u,
  /^(?:tiistai|tisdag|tuesday)/u,
  /^(?:keskiviikko|keskiviiko|onsdag|wednesday)/u,
  /^(?:torstai|torsdag|thursday)/u,
  /^(?:perjantai|fredag|friday)/u,
  /^(?:lauantai|lördag|saturday)/u,
  /^(?:sunnuntai|söndag|sunday)/u,
];

const FI_MONTHS = ["tammi", "helmi", "maalis", "huhti", "touko", "kesä", "heinä", "elo", "syys", "loka", "marras", "joulu"];
/** Swedish and English months. The long ones also start compounds ("decemberkväll"); the short ones only stand alone or with a genitive s. */
const MONTHS: RegExp[] = [
  /^(?:januari|january)/u,
  /^(?:februari|february)/u,
  /^mars$/u,
  /^aprils?$/u,
  /^majs?$/u,
  /^(?:junis?|june)$/u,
  /^(?:julis?|july)$/u,
  /^(?:augusti|august)/u,
  /^september/u,
  /^(?:oktober|october)/u,
  /^november/u,
  /^december/u,
];
/** English months that are also everyday words in lower case ("you may", "to march"): months only with their capital. */
const CAPITAL_ONLY_MONTHS: Record<string, number> = { March: 3, May: 5 };

function calendar(word: string): string | null {
  const w = lower(word);
  const weekday = WEEKDAYS.findIndex((pattern) => pattern.test(w));
  if (weekday >= 0) return `weekday:${weekday + 1}`;
  // With a case ending, never a compound: "joulukuussa" is December, "joulukuusi" is a Christmas tree.
  const finnish = FI_MONTHS.findIndex((stem) => new RegExp(`^${stem}kuu(?:n|ta|ssa|sta|hun|lla|lta|lle|na|ksi)?$`, "u").test(w));
  if (finnish >= 0) return `month:${finnish + 1}`;
  const month = MONTHS.findIndex((pattern) => pattern.test(w));
  if (month >= 0) return `month:${month + 1}`;
  const capital = CAPITAL_ONLY_MONTHS[word.replace(/s$/u, "")];
  return capital ? `month:${capital}` : null;
}

/* -------------------------------------------------------------------------- */
/* Numbers in words                                                           */
/* -------------------------------------------------------------------------- */

/**
 * A Finnish numeral in every case a text is likely to use. Finnish inflects
 * each part of a number: "kaksikymmentä" is "kahdenkymmenen" in the genitive
 * and "viisitoista" is "viidelletoista" in the allative.
 * [basic form, weak stem, partitive, illative, strong stem].
 */
const FI_PARTS: Record<string, [string, string, string, string, string]> = {
  1: ["yksi", "yhde", "yhtä", "yhteen", "yhte"],
  2: ["kaksi", "kahde", "kahta", "kahteen", "kahte"],
  3: ["kolme", "kolme", "kolmea", "kolmeen", "kolme"],
  4: ["neljä", "neljä", "neljää", "neljään", "neljä"],
  5: ["viisi", "viide", "viittä", "viiteen", "viite"],
  6: ["kuusi", "kuude", "kuutta", "kuuteen", "kuute"],
  7: ["seitsemän", "seitsemä", "seitsemää", "seitsemään", "seitsemä"],
  8: ["kahdeksan", "kahdeksa", "kahdeksaa", "kahdeksaan", "kahdeksa"],
  9: ["yhdeksän", "yhdeksä", "yhdeksää", "yhdeksään", "yhdeksä"],
  10: ["kymmenen", "kymmene", "kymmentä", "kymmeneen", "kymmene"],
  100: ["sata", "sada", "sataa", "sataan", "sata"],
  1000: ["tuhat", "tuhanne", "tuhatta", "tuhanteen", "tuhante"],
};
const FI_ENDINGS = "(?:n|ssa|ssä|sta|stä|lle|lla|llä|lta|ltä|ksi)";
const fiForms = ([basic, weak, partitive, illative, strong]: [string, string, string, string, string]) => `${basic}|${weak}${FI_ENDINGS}|${partitive}|${illative}|${strong}(?:na|nä)`;
const FI_UNIT = Object.entries(FI_PARTS).filter(([value]) => Number(value) < 10);
const fiUnit = (name: string) => `(?<${name}>${FI_UNIT.map(([, forms]) => fiForms(forms)).join("|")})`;
const FI_NUMBER = new RegExp(
  `^(?:${fiUnit("thousands")}?(?<thousand>${fiForms(FI_PARTS[1000])}))?(?:${fiUnit("hundreds")}?(?<hundred>${fiForms(FI_PARTS[100])}))?(?:${fiUnit("tens")}?(?<ten>${fiForms(FI_PARTS[10])}))?(?:${fiUnit("units")}(?<teen>toista)?)?$`,
  "u",
);
/** Which of one to nine a Finnish unit in any case is. Eight and nine are tried first: they start like two and one. */
function fiUnitValue(form: string): number {
  for (const value of [8, 9, 1, 2, 3, 4, 5, 6, 7]) {
    if (new RegExp(`^(?:${fiForms(FI_PARTS[value])})$`, "u").test(form)) return value;
  }
  return 0;
}

function finnishNumber(word: string): number | undefined {
  if (word === "nolla") return 0;
  const parts = FI_NUMBER.exec(word)?.groups;
  if (!parts || !word) return undefined;
  const unit = (form?: string) => (form ? fiUnitValue(form) : 1);
  let value = 0;
  if (parts.thousand) value += unit(parts.thousands) * 1000;
  if (parts.hundred) value += unit(parts.hundreds) * 100;
  if (parts.ten) value += unit(parts.tens) * 10;
  if (parts.units) value += fiUnitValue(parts.units) + (parts.teen ? 10 : 0);
  return value;
}

const SV_SMALL: Record<string, number> = {
  noll: 0, ett: 1, en: 1, två: 2, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, åtta: 8, nio: 9, tio: 10, elva: 11, tolv: 12, tretton: 13, fjorton: 14,
  femton: 15, sexton: 16, sjutton: 17, arton: 18, nitton: 19,
};
const SV_TENS: Record<string, number> = { tjugo: 20, trettio: 30, fyrtio: 40, femtio: 50, sextio: 60, sjuttio: 70, åttio: 80, nittio: 90 };
const svSmall = (name: string) => `(?<${name}>${Object.keys(SV_SMALL).sort((a, b) => b.length - a.length).join("|")})`;
const SV_NUMBER = new RegExp(`^(?:${svSmall("thousands")}?(?<thousand>tusen))?(?:${svSmall("hundreds")}?(?<hundred>hundra))?(?:(?<tens>${Object.keys(SV_TENS).join("|")})${svSmall("ones")}?|${svSmall("small")})?$`, "u");

function swedishNumber(word: string): number | undefined {
  const parts = SV_NUMBER.exec(word)?.groups;
  if (!parts || !word) return undefined;
  let value = 0;
  if (parts.thousand) value += (parts.thousands ? SV_SMALL[parts.thousands] : 1) * 1000;
  if (parts.hundred) value += (parts.hundreds ? SV_SMALL[parts.hundreds] : 1) * 100;
  if (parts.tens) value += SV_TENS[parts.tens] + (parts.ones ? SV_SMALL[parts.ones] : 0);
  if (parts.small) value += SV_SMALL[parts.small];
  return value;
}

const EN_SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, hundred: 100, thousand: 1000,
};
const EN_TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** Twelve of something: "tusina", "tusinan", "dussin", "dussinet", "dozen". */
const DOZEN = /^(?:tusina(?:n|a|ssa|sta|lle|lla|lta|ksi|an|na)?|dussin(?:et|ets|en)?|dozens?)$/u;
/** A half. Only the forms that mostly mean the amount: "puolesta" (on behalf of) and "puolella" (on the side of) are left out. */
const HALF = /^(?:puoli|puolet|puolen|puolta|puoleen|puolikas|puolikkaan|puolikasta|puolikkaat|halv|halva|halvt|halvan|hälften|half|halves|halved)$/u;

/** Words that are a number only sometimes: the Swedish and English articles, "one" as a pronoun, "yhdessä" (together). */
const WEAK_ONES = new Set(["en", "ett", "one", "yhdessä"]);

/** The number a word says, in Finnish, Swedish or English: "kahdenkymmenen" → 20, "femton" → 15, "dozen" → 12. */
export function numberInWords(word: string): number | undefined {
  const w = lower(word);
  if (DOZEN.test(w)) return 12;
  if (w in EN_SMALL) return EN_SMALL[w];
  if (w in EN_TENS) return EN_TENS[w];
  return swedishNumber(w) ?? finnishNumber(w);
}

/* -------------------------------------------------------------------------- */
/* Everything a text says of these                                            */
/* -------------------------------------------------------------------------- */

const WORD = /[\p{L}\p{M}]+/gu;

/**
 * The days, months and amounts in a text. `lenient`: for the client's own
 * text, where "en bulle" and "one bun" also stand for the number one, so a
 * translation may say "yksi" or "1"; a translation's own "en" or "one" is
 * never counted as a number.
 */
export function meaningsIn(text: string, lenient = false): Meaning[] {
  const found: Meaning[] = [];
  // English "twenty-five" is read as its two words, twenty and five: both must be the client's own.
  const rest = prepareText(text);
  for (const match of rest.matchAll(/\p{Nd}+/gu)) found.push({ id: `digits:${match[0]}`, shown: match[0] });
  for (const match of rest.matchAll(WORD)) {
    const word = match[0];
    const w = lower(word);
    const day = calendar(word);
    if (day) {
      found.push({ id: day, shown: word });
      continue;
    }
    if (HALF.test(w)) {
      found.push({ id: "half", shown: word });
      continue;
    }
    if (WEAK_ONES.has(w) && !(lenient && w !== "yhdessä")) continue;
    const value = numberInWords(w);
    if (value !== undefined) found.push({ id: `number:${value}`, shown: word });
  }
  return found;
}

/**
 * The days, months and amounts a translation says that the client's own
 * text does not. A number in words and the same number in digits are the
 * same thing ("kaksi", "två", "2"), but digits are compared as written:
 * "40" is not "040", the start of a phone number.
 */
export function addedMeanings(original: string, translation: string): Meaning[] {
  const said = new Set(meaningsIn(original, true).map((meaning) => meaning.id));
  const added: Meaning[] = [];
  const seen = new Set<string>();
  for (const meaning of meaningsIn(translation)) {
    if (seen.has(meaning.id)) continue;
    seen.add(meaning.id);
    if (said.has(meaning.id)) continue;
    const [kind, value] = meaning.id.split(":");
    // In words here and in digits there, or the other way round. Never through a leading zero.
    if (kind === "number" && said.has(`digits:${value}`)) continue;
    if (kind === "digits" && String(Number(value)) === value && said.has(`number:${value}`)) continue;
    added.push(meaning);
  }
  return added;
}
