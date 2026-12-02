/**
 * The privacy promise for a prospect's free draft (axivo.fi/tietosuoja): the AI
 * gets only the public content of the company's website, never the contact
 * person's name, e-mail address or phone number.
 *
 * Four layers, all before the model is called:
 * 1. Only public web page sources go in: no call notes, no brief values (they
 *    hold the recorded contact person), no kept files, and no contact person
 *    in the client line. Web addresses are cut to their site (no paths).
 * 2. Each page's text and title are redacted here: e-mail addresses in their
 *    usual and hidden forms ("anna (at) leipomo piste fi"), phone numbers with
 *    any separators, people's names (common first names in every inflected
 *    form with the surname next to them, names in a contact role, every name
 *    on a contact line, the recorded contact person anywhere), letters spelled
 *    out one by one and words in look-alike alphabets.
 * 3. A final check (outgoing-check.ts) reads the exact message the model would
 *    get with its own rules, not these, and refuses the run when anything
 *    still looks like a contact detail.
 * 4. A person reads exactly what will be sent, with the removals marked
 *    (public-preview.ts), and the server sends only the message they approved.
 *
 * Kept on purpose: the business name and the business's street address and
 * opening hours. They are the company's own public facts, not the contact
 * person's, but a person's name inside them still goes. When in doubt a word
 * is removed: a missing word costs little, a leaked name breaks the promise.
 */
import type { SourceDocument } from "@/lib/domain/types";
import { firstNameTier, foldName, isExactFirstName } from "./first-names";
import type { SiteDraftInput } from "./site-draft";

/** Label of the pages "Draft from a website" reads. The retention rule finds a prospect's material by it (supabase/migrations/20261202000200_prospect_draft_retention.sql). */
export const PROSPECT_SOURCE_PREFIX = "Public web page: ";
/** Labels of sources read from a public web page (add-source-dialog and the draft-from-website flow). */
export const PUBLIC_WEB_PREFIXES = ["Webbsida: ", "Verkkosivu: ", "Web page: ", PROSPECT_SOURCE_PREFIX] as const;

export function isPublicWebSource(source: Pick<SourceDocument, "label">): boolean {
  return PUBLIC_WEB_PREFIXES.some((prefix) => source.label.startsWith(prefix));
}

/** What the studio has recorded about the contact person; removed wherever it appears. */
export interface KnownContact {
  names: (string | null | undefined)[];
  emails: (string | null | undefined)[];
  phones?: (string | null | undefined)[];
}

export interface Removed {
  emails: number;
  phones: number;
  names: number;
  /** Letters spelled out one by one, look-alike alphabets, web addresses with a name. */
  other: number;
}

export interface Redaction {
  text: string;
  removed: Removed;
}

export interface RedactOptions {
  businessName: string;
  known?: KnownContact;
  /** The business's own web site (its host may hold a name and still stay). */
  website?: string | null;
}

/* ------------------------------------------------------------------------ */
/* Normalising: what a reader sees, not how it is encoded                    */
/* ------------------------------------------------------------------------ */

/** Cyrillic and Greek letters that look like Latin ones. */
const LOOKALIKES: Record<string, string> = Object.fromEntries(
  [..."аaеeоoрpсcуyхxіiјjѕsһhԁdԛqԝwӏlАAВBЕEКKМMНHОOРPСCТTХXУYІIЈJЅSԜWαaοoρpνvιiκkτtυuΑAΒBΕEΖZΗHΙIΚKΜMΝNΟOΡPΤTΥYΧX"]
    .reduce<string[][]>((pairs, ch, i, all) => (i % 2 === 0 ? [...pairs, [ch, all[i + 1]]] : pairs), []),
);

/**
 * Text as a reader sees it: compatibility forms folded (full-width "＠",
 * "０４０", circled and mathematical letters), invisible characters gone,
 * look-alike Cyrillic and Greek letters as Latin, and the few HTML entities
 * that hide an address written out.
 */
export function normaliseText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[­͏؜ᅟᅠ឴឵᠋-᠎​-‏‪-‮⁠-⁯︀-️﻿]/gu, "")
    .replace(/&(?:commat|#0*64|#x0*40);/giu, "@")
    .replace(/&(?:period|#0*46|#x0*2e);/giu, ".")
    .replace(/&(?:nbsp|#0*160|#x0*a0);/giu, " ")
    .replace(/[  -   　]/gu, " ")
    .replace(/[Ͱ-ϿЀ-ӿԀ-ԯ]/gu, (ch) => LOOKALIKES[ch] ?? ch)
    // A number written with look-alike letters: "O4O l23 4567".
    .replace(/(?<![\p{L}\p{N}])(?=[0-9OoIl]*\d)[0-9OoIl]{2,}(?![\p{L}\p{N}])/gu, (token) => token.replace(/[Oo]/g, "0").replace(/[Il]/g, "1"));
}

/* ------------------------------------------------------------------------ */
/* E-mail addresses                                                          */
/* ------------------------------------------------------------------------ */

const TLDS = "fi|se|ax|com|net|org|eu|io|info|nu|dk|no|de|uk|ee|co|me|biz|app|dev|online|site|shop|store|tech|xyz|cloud|email|example|test|invalid|local";
const LOCAL = String.raw`[\p{L}\p{N}._%+'’-]+`;
const LABEL = String.raw`[\p{L}\p{N}-]+`;
const DOT_WORD = String.raw`(?:dot|piste|punkt|pkt)`;
const DOT = String.raw`(?:\s*(?:\.|·|[(\[{]\s*(?:\.|${DOT_WORD})\s*[)\]}])\s*|\s+${DOT_WORD}\s+)`;
/** "@", "(at)", "[at]", "(ät)", "miukumauku", "snabel-a": never ordinary words. */
const STRONG_AT = String.raw`(?:\s*(?:@|[(\[{<]\s*(?:at|ät|et)\s*[)\]}>])\s*|\s*[(\[]?\s*(?:miuku(?:mauku)?|kissanhäntä|snabel-?a|arroba)\s*[)\]]?\s*)`;
const EMAIL_STRONG = new RegExp(`${LOCAL}${STRONG_AT}${LABEL}(?:${DOT}${LABEL})*`, "giu");
/** "(a)" is also a list marker: an address only with a domain after it. */
const EMAIL_LETTER = new RegExp(String.raw`${LOCAL}\s*[(\[{<]\s*[aä]\s*[)\]}>]\s*${LABEL}(?:${DOT}${LABEL})+`, "giu");
/** " at " and " ät " are words too: an address only with a domain and a known ending after it ("anna at leipomo dot fi"). */
const EMAIL_WEAK = new RegExp(String.raw`${LOCAL}\s+(?:at|ät)\s+${LABEL}(?:(?:\.|\s+${DOT_WORD}\s+)${LABEL})*(?:\.|\s+${DOT_WORD}\s+)(?:${TLDS})(?![\p{L}\p{N}])`, "giu");
/** Whatever "@" is left: a handle ("@leipomo") or half an address. */
const AT_TOKEN = /[^\s]*@[^\s]*/gu;

/* ------------------------------------------------------------------------ */
/* Phone numbers                                                             */
/* ------------------------------------------------------------------------ */

const TIME = String.raw`(?:[01]?\d|2[0-3])`;
/** "07.00–17.00", "8.30 - 16", "10–14.30": opening hours, not a number. */
const DASH = "-–—‐‑‒−";
const TIME_SPAN = new RegExp(String.raw`(?<![\p{Nd}.:])(?:${TIME}[.:][0-5]\d\s*[${DASH}]\s*${TIME}(?:[.:][0-5]\d)?|${TIME}\s*[${DASH}]\s*${TIME}[.:][0-5]\d)(?![\p{Nd}]|[.:]\d)`, "gu");
const DATE = /(?<![\p{Nd}.])(?:[0-2]?\d|3[01])\.(?:0?[1-9]|1[0-2])\.(?:19|20)\d{2}(?![\p{Nd}])/gu;
const YEAR_SPAN = new RegExp(String.raw`(?<![\p{Nd}])(?:1[89]|20)\d{2}\s*[${DASH}]\s*(?:(?:1[89]|20)\d{2}|\d{2})(?![\p{Nd}])`, "gu");
/** A postal code before its town ("00100 Helsinki"), unless it follows a number starting with 0 or + (then it is part of a phone number). */
const POSTAL = /(?<![\p{Nd}+])\d{5}(?=[ \t]+\p{Lu})/gu;
/** Digit groups joined by up to four characters that are not letters, digits, commas, currency or line breaks, or by a comma before three digits. */
const DIGIT_RUN = /(?:\+|(?<![\p{Nd}])00)?\p{Nd}(?:(?:[^\p{L}\p{N}\p{Sc},%\n-]{1,8}|,(?=\p{Nd}{3}))?\p{Nd})*/gu;
const NUMBER_WORDS = "nolla|yksi|kaksi|kolme|neljä|viisi|kuusi|seitsemän|kahdeksan|yhdeksän|noll|ett|en|två|tre|fyra|fem|sex|sju|åtta|nio|zero|oh|one|two|three|four|five|six|seven|eight|nine";
const SPELLED_NUMBER = new RegExp(String.raw`(?<![\p{L}])(?:(?:${NUMBER_WORDS})[\s,.\-–]+){6,}(?:${NUMBER_WORDS})(?![\p{L}])`, "giu");

function countDigits(s: string): number {
  return s.match(/\p{Nd}/gu)?.length ?? 0;
}

/**
 * Puts the matches aside behind a placeholder no other rule matches (private
 * use characters: not letters, digits or separators), and gives them back
 * afterwards. Each tag has its own placeholder, so shields can be nested.
 */
function shield(text: string, tag: number, patterns: RegExp[], test: (match: string, before: string) => boolean = () => true) {
  const open = String.fromCharCode(0xe010 + tag * 2);
  const close = String.fromCharCode(0xe011 + tag * 2);
  const kept: string[] = [];
  let out = text;
  for (const pattern of patterns) {
    out = out.replace(pattern, (match: string, ...rest: unknown[]) => {
      const at = rest.find((r) => typeof r === "number") as number;
      if (!test(match, out.slice(0, at))) return match;
      kept.push(match);
      return `${open}${String.fromCharCode(0xe100 + kept.length - 1)}${close}`;
    });
  }
  const placeholder = new RegExp(`${open}([\\ue100-\\uefff])${close}`, "gu");
  return { text: out, restore: (s: string) => s.replace(placeholder, (_, code: string) => kept[code.charCodeAt(0) - 0xe100] ?? "") };
}

/* ------------------------------------------------------------------------ */
/* Names                                                                     */
/* ------------------------------------------------------------------------ */

const LETTER = "A-ZÅÄÖÜÉa-zåäöüéèçñ";
const UPPER = "A-ZÅÄÖÜÉ";
/** One capitalised word of a name, hyphenated parts allowed: "Anna-Liisa", "Testinen". */
const NAME_WORD = `[${UPPER}][${LETTER}'’]+(?:-[${UPPER}][${LETTER}'’]+)?`;
const NAME_2_3 = `${NAME_WORD}(?:[ \\t]+${NAME_WORD}){1,2}`;
const NAME_1_3 = `${NAME_WORD}(?:[ \\t]+${NAME_WORD}){0,2}`;

/** Labels and verbs that introduce whoever to contact or who runs the place: the next name, even a first name alone, is a person. */
const CONTACT_WORDS = [
  "yhteyshenkilö", "yhteyshenkilömme", "yhteyshenkilönä", "ota yhteyttä", "soita", "kysy", "lisätietoja antaa", "lisätiedot", "vastaa", "vastaavat",
  "pyörittää", "pyörittävät", "johtaa", "omistaa", "omistavat", "vetää", "luotsaa", "isännöi", "emännöi", "palvelee", "tavoitat",
  "kontaktperson", "kontakta", "ring", "fråga efter", "mer information ger", "kontakt", "svarar", "driver", "drivs av", "leder", "leds av", "äger", "ägs av",
  "contact person", "contact", "call", "ask for", "speak to", "talk to", "email", "e-mail", "run by", "owned by", "led by", "managed by", "runs", "owns",
];
/** Words that may stand between a contact word and the name: "Kontakta gärna Erik", "soita suoraan Annalle". */
const FILLERS = ["gärna", "direkt", "bara", "vänligen", "meidän", "suoraan", "rohkeasti", "vaikka", "please", "directly", "our", "vår", "vårt", "vår", "kätevästi"];
/** Roles: a full name next to one is a person in a contact role. */
const ROLE_WORDS = [
  "omistaja", "yrittäjä", "toimitusjohtaja", "perustaja", "johtaja", "myyntipäällikkö", "päällikkö", "vastaava", "esihenkilö",
  "kirjanpitäjä", "tilintarkastaja", "fysioterapeutti", "hieroja", "osteopaatti", "leipuri", "leipurimestari", "kondiittori", "kokki", "keittiömestari",
  "ägare", "vd", "verkställande direktör", "grundare", "företagare", "chef", "ansvarig", "bokförare", "revisor", "fysioterapeut", "massör", "bagare", "konditor", "kock",
  "owner", "founder", "co-founder", "ceo", "managing director", "director", "manager", "partner", "accountant", "auditor", "physiotherapist", "therapist", "baker",
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A word list as a pattern that ignores case only in the words, so a name must still be capitalised. */
const ci = (w: string) => [...w].map((c) => (c.toLowerCase() !== c.toUpperCase() ? `[${c.toLowerCase()}${c.toUpperCase()}]` : escape(c))).join("");
const words = (list: string[]) => list.map((w) => ci(w).replace(/\s+/g, "[ \\t]+")).join("|");
/** Word edges that know Nordic letters (\b does not). */
const START = `(?<![${LETTER}])`;
const END = `(?![${LETTER}])`;
const LEAD = `(?:(?:on|är|is|to|med|with|till|${words(FILLERS)})[ \\t]+){0,2}`;
const CONTACT_THEN_NAME = new RegExp(`(${START}(?:${words(CONTACT_WORDS)})${END}[ \\t:,–-]*${LEAD})(${NAME_1_3})${END}`, "gu");
const ROLE_THEN_NAME = new RegExp(`(${START}(?:${words(ROLE_WORDS)})${END}[ \\t:,–-]*(?:(?:on|är|is)[ \\t]+)?)(${NAME_2_3})${END}`, "gu");
const NAME_THEN_ROLE = new RegExp(`${START}(${NAME_2_3})([ \\t]*[,–(-]?[ \\t]*(?:${START}(?:${words(ROLE_WORDS)})${END}))`, "gu");
const NAME_ANYWHERE = new RegExp(`${START}(${NAME_1_3})${END}`, "gu");
/** An initial and a surname: "A. Testinen". */
const INITIAL_NAME = new RegExp(`${START}[${UPPER}]\\.[ \\t]*(?:[${UPPER}]\\.[ \\t]*)?[${UPPER}][${LETTER}'’-]{2,}`, "gu");

/** Capitalised words that start a sentence after "call –" or "kontakt:" and are never a name. */
const NOT_A_NAME = /^(?:We|You|Our|Us|The|This|It|I|Vi|Du|Ni|Oss|Vår|Det|Den|Me|Te|Meillä|Meille|Meihin|Meitä|Meidät|Sinä|Hän|Han|Hon|Tämä|Se)(?![A-Za-zÅÄÖåäö])/;

/** Capitalised words of contact lines and opening hours that are never a name. */
const NEVER_A_NAME = new Set(
  (
    "ma ti ke to pe la su ma-pe ma–pe arkisin mån tis ons tors fre lör sön mon tue wed thu fri sat sun maanantai tiistai keskiviikko torstai perjantai lauantai sunnuntai " +
    "måndag tisdag onsdag torsdag fredag lördag söndag monday tuesday wednesday thursday friday saturday sunday " +
    "puh puhelin tel tfn telefon phone mobile gsm email e-mail e-post sähköposti s-posti osoite adress address avoinna suljettu stängt closed öppet open " +
    "aukioloajat öppettider hours klo kl"
  ).split(" "),
);

/** What is left of a contact line once its details are gone: labels only. */
const LABEL_ONLY = /^(?:(?:puh|puhelin|tel|tfn|telefon|phone|mobile|gsm|e-?mail|e-post|sähköposti|s-posti|yhteyshenkilö|kontaktperson|contact|kontakt|tilaukset|orders|general enquiries|ring oss|soita meille|call us)[.:]?[\s·|,–-]*)+$/iu;

/** Particles inside a surname: "Erik von Exempel". */
const PARTICLES = new Set(["von", "af", "van", "de", "der", "den", "la", "le", "du", "da", "di", "zu"]);
/** Finnish and Swedish surname endings: a capitalised word ending so in the middle of a sentence is a surname ("Testinen", "Testisen", "Exempelsson"). */
const SURNAME_ENDING = /(?:nen|sen|selle|seltä|sellä|sessä|sestä|seen|sson)$/u;

interface Word {
  text: string;
  start: number;
  end: number;
}

const WORD = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu;
const isCapital = (s: string) => /^\p{Lu}/u.test(s);
/** The parts of a word a name may hide in: "Anna-Liisa", "Anna's", "AnnaTestinen". */
const partsOf = (word: string) => word.split(/['’-]/u).flatMap((part) => part.split(/(?<=\p{Ll})(?=\p{Lu})/u)).filter(Boolean);

/** Whether a word at this place starts a sentence: line start, after a full stop, a colon, a dash or a list mark. */
function sentenceStart(before: string): boolean {
  return /(?:^|[.!?:;]\s+|[–—•·|*]\s*|^\s*(?:[-#]+|\d+[.)])\s+|["“”«(]\s*)$/u.test(before);
}

/** The business name without "(TEST)" or other brackets: the words that may stay. */
function businessPhrase(businessName: string): string {
  return businessName.replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
}

/** Words of the business name, which may stay even when capitalised next to contact details. */
function businessWords(businessName: string): Set<string> {
  return new Set(businessName.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

function nameParts(name: string): string[] {
  return name.split(/[\s,]+/).map((p) => p.trim()).filter((p) => p.length >= 3);
}

function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "").toLocaleLowerCase();
  } catch {
    return null;
  }
}

/** A site's address with no path, query or user: "https://leipomo.fi/". Null when it is not a web address. */
export function siteOrigin(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  try {
    const parsed = new URL(/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? `${parsed.protocol}//${parsed.host}/` : null;
  } catch {
    return null;
  }
}

/** A host with a person's first name in it ("anna-testinen.fi"), unless it is the business's own. */
function hostHasName(host: string, own: string | null): boolean {
  const bare = host.replace(/^www\./, "").toLocaleLowerCase();
  if (own && bare === own) return false;
  return bare.split(/[.\-_]/).some((label) => (label.length >= 3 && firstNameTier(label) === "name") || nameAndSurname(label));
}

/** A first name run together with a surname in one word, as in a personal domain: "pekkavirtanen", "annasvensson". */
function nameAndSurname(word: string): boolean {
  for (let cut = 3; cut <= word.length - 4; cut += 1) {
    if (firstNameTier(word.slice(0, cut)) === "name" && SURNAME_ENDING.test(word.slice(cut))) return true;
  }
  return false;
}

/* ------------------------------------------------------------------------ */
/* One line                                                                  */
/* ------------------------------------------------------------------------ */

interface LineContext {
  removed: Removed;
  businessPhrase: string;
  keep: Set<string>;
  knownNames: RegExp[];
  knownEmails: string[];
  ownHost: string | null;
}

function contextFor(options: RedactOptions, removed: Removed): LineContext {
  return {
    removed,
    businessPhrase: businessPhrase(options.businessName),
    keep: businessWords(options.businessName),
    // The recorded contact person, wherever the name appears: full name, then each part, inflected forms too ("Annalle").
    knownNames: (options.known?.names ?? [])
      .flatMap((name) => (name?.trim() ? [name.trim(), ...nameParts(name)] : []))
      .map((part) => new RegExp(`${START}${escape(part)}[${LETTER}]*`, "giu")),
    knownEmails: (options.known?.emails ?? []).flatMap((email) => (email?.trim() ? [email.trim().toLocaleLowerCase()] : [])),
    ownHost: hostOf(options.website),
  };
}

/**
 * Removes contact details and people's names from one line. Null when nothing
 * worth sending is left (a label alone, punctuation). A line is redacted on its
 * own, so the preview can show each line next to what it became.
 */
function redactOne(original: string, ctx: LineContext): string | null {
  const { removed } = ctx;
  let line = original;
  let contactLine = false;
  const drop = (kind: keyof Removed) => () => {
    removed[kind]++;
    return " ";
  };

  for (const pattern of ctx.knownNames) line = line.replace(pattern, drop("names"));
  for (const email of ctx.knownEmails) {
    const at = line.toLocaleLowerCase().indexOf(email);
    if (at >= 0) line = `${line.slice(0, at)} ${line.slice(at + email.length)}`;
  }

  // E-mail addresses, in every written form.
  for (const pattern of [EMAIL_STRONG, EMAIL_LETTER, EMAIL_WEAK, AT_TOKEN]) {
    line = line.replace(pattern, () => {
      contactLine = true;
      return drop("emails")();
    });
  }

  // Web addresses: the site only, and not even that when its host is a person's name.
  line = line.replace(/\bhttps?:\/\/[^\s<>"'`)\]]+/giu, (url) => {
    const origin = siteOrigin(url);
    const host = hostOf(origin);
    if (!origin || !host || hostHasName(host, ctx.ownHost)) return drop("other")();
    return origin;
  });
  line = line.replace(/(?<![\p{L}\p{N}@./])(?:www\.)?[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:[a-z]{2,6})(?:\/[^\s<>"')\]]*)?(?![\p{L}\p{N}])/giu, (found) => {
    if (/^https?:/i.test(found) || !/[./]/.test(found)) return found;
    const host = found.split("/")[0];
    if (!/\.(?:[a-z]{2,6})$/i.test(host) || !/[a-z]/i.test(host.split(".").at(-1)!)) return found;
    if (hostHasName(host, ctx.ownHost)) return drop("other")();
    return found.includes("/") ? host : found;
  });

  // Phone numbers and other long numbers: hours, dates, year spans and postal codes stay.
  const dates = shield(line, 1, [TIME_SPAN, DATE, YEAR_SPAN]);
  const postal = shield(dates.text, 2, [POSTAL], (_, before) => !/(?:\+|(?<![\p{Nd}])0)[^\p{L}\p{Sc},%\n]*$/u.test(before));
  let numbers = postal.text.replace(DIGIT_RUN, (run) => {
    if (countDigits(run) < 7) return run;
    contactLine = true;
    return drop("phones")();
  });
  numbers = numbers.replace(SPELLED_NUMBER, () => {
    contactLine = true;
    return drop("phones")();
  });
  line = dates.restore(postal.restore(numbers));

  // Letters spelled out one by one ("A n n a"), and words left in look-alike alphabets.
  line = line.replace(/(?<![\p{L}\p{N}])(?:\p{L}[ .·_-]){3,}\p{L}(?![\p{L}\p{N}])/gu, drop("other"));
  line = line.replace(/[\p{L}\p{M}]*[\p{Script=Cyrillic}\p{Script=Greek}][\p{L}\p{M}]*/gu, drop("other"));

  // The business name stays as it is written; the name rules may not take it apart.
  const phrase = ctx.businessPhrase.length >= 3 ? new RegExp(`(?<![\\p{L}\\p{N}])${escape(ctx.businessPhrase).replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`, "giu") : null;
  const business = phrase ? shield(line, 0, [phrase]) : null;
  line = redactNames(business ? business.text : line, ctx, contactLine);
  if (business) line = business.restore(line);

  if (line === original) return line;
  const tidy = line
    .replace(/\(\s*\)|\[\s*\]|<\s*>|\{\s*\}/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;:!?)])/g, "$1")
    .replace(/([,;:])(?:\s*[,;:])+/g, "$1")
    .replace(/(?:^|\s)[-–—·•|](?=\s*$)/g, "")
    .trim();
  // A changed line left with only a label ("Puh.", "E-post:", "Yhteyshenkilö:") or punctuation says nothing.
  const bare = tidy.replace(/^[-•·|*\s]+/, "").replace(/[\s,.;:|•·–—-]+$/, "");
  if (!bare || /:$/.test(tidy) || !/\s/.test(bare) || LABEL_ONLY.test(bare)) return null;
  return tidy;
}

/** People's names on one line: contact and role rules, common first names, surnames, and every name on a contact line. */
function redactNames(input: string, ctx: LineContext, contactLine: boolean): string {
  const { removed, keep } = ctx;
  const isBusiness = (name: string) => name.toLocaleLowerCase().split(/\s+/).every((w) => keep.has(w) && firstNameTier(w) !== "name");
  const dropName = () => {
    removed.names++;
    return " ";
  };
  let line = input;
  line = line.replace(CONTACT_THEN_NAME, (all: string, lead: string, found: string) => (isBusiness(found) || NOT_A_NAME.test(found) ? all : (dropName(), lead)));
  line = line.replace(ROLE_THEN_NAME, (all: string, lead: string, found: string) => (isBusiness(found) ? all : (dropName(), lead)));
  line = line.replace(NAME_THEN_ROLE, (all: string, found: string, role: string) => (isBusiness(found) ? all : (dropName(), role)));
  line = line.replace(INITIAL_NAME, dropName);

  // Common first names, inflected too, and the surname next to them.
  const list: Word[] = [...line.matchAll(WORD)].map((m) => ({ text: m[0], start: m.index!, end: m.index! + m[0].length }));
  const gone = new Set<number>();
  const spaceBetween = (a: Word, b: Word) => /^[ \t]+$/.test(line.slice(a.end, b.start));
  const nearDigit = (w: Word) => /\p{Nd}[ \t]*$/u.test(line.slice(0, w.start)) || /^[ \t]*\p{Nd}/u.test(line.slice(w.end));
  list.forEach((word, i) => {
    const parts = partsOf(word.text);
    const tiers = parts.map((part) => (isCapital(part) || contactLine ? firstNameTier(part) : null));
    const before = line.slice(0, word.start);
    const next = list[i + 1];
    const nextCapital = next !== undefined && spaceBetween(word, next) && isCapital(next.text) && !NEVER_A_NAME.has(next.text.toLocaleLowerCase());
    let name = false;
    if (tiers.includes("name")) name = true;
    else if (tiers.includes("also_word") && !nearDigit(word)) name = contactLine || nextCapital || !sentenceStart(before);
    // A surname by its ending, in the middle of a sentence ("… kanssa Testisen").
    const bySurname = !name && isCapital(word.text) && word.text.length >= 6 && SURNAME_ENDING.test(foldName(word.text)) && !sentenceStart(before) && !keep.has(word.text.toLocaleLowerCase());
    if (bySurname) name = true;
    if (!name || gone.has(i)) return;
    gone.add(i);
    removed.names++;
    // Forward: surnames, middle names, particles and an initial ("Anna T.").
    for (let j = i + 1, taken = 0; j < list.length && taken < 3; j++) {
      const w = list[j];
      if (!spaceBetween(list[j - 1], w)) break;
      if (PARTICLES.has(w.text) && list[j + 1] && isCapital(list[j + 1].text)) {
        gone.add(j);
        continue;
      }
      if (!isCapital(w.text) || NEVER_A_NAME.has(w.text.toLocaleLowerCase())) break;
      gone.add(j);
      taken++;
    }
    // Backward: a surname written first ("Testinen Anna", "Mallikas Maija, leipuri"), or the first name before a surname ("Zofia Testinen").
    const prev = list[i - 1];
    if (prev && spaceBetween(prev, word) && isCapital(prev.text) && !NEVER_A_NAME.has(prev.text.toLocaleLowerCase()) && (bySurname || isExactFirstName(word.text))) gone.add(i - 1);
  });
  if (gone.size) {
    let out = "";
    let at = 0;
    for (const [i, word] of list.entries()) {
      if (!gone.has(i)) continue;
      out += `${line.slice(at, word.start)} `;
      at = word.end;
      // "Anna T." takes the full stop of the initial with it.
      if (word.text.length === 1 && line[at] === ".") at++;
    }
    line = out + line.slice(at);
  }

  // A line with an e-mail address or phone number is a contact line, and every name on it goes.
  if (contactLine) {
    line = line.replace(NAME_ANYWHERE, (found: string, _n: string, at: number, whole: string) => {
      if (isBusiness(found) || NEVER_A_NAME.has(found.toLocaleLowerCase())) return found;
      const before = whole.slice(0, at);
      const after = whole.slice(at + found.length);
      // A street ("Testikatu 5") or a town after its postal code ("00100 Helsinki") is the business's address.
      if (/^[ \t]+\d/.test(after) || /\d{5}[ \t]+$/.test(before)) return found;
      // One capitalised word that starts a line or a sentence ("Owner and …", "Puh.") is not a name by itself.
      if (!/\s/.test(found) && /(?:^|[.!?:][ \t]+)[-•·*\s]*$/.test(before)) return found;
      return dropName();
    });
  }
  return line;
}

/**
 * Removes e-mail addresses, phone numbers and people's names from one
 * source's text. The business name stays, and so do a street address, the
 * town after a postal code and the opening hours.
 */
export function redactContacts(text: string, options: RedactOptions): Redaction {
  const removed: Removed = { emails: 0, phones: 0, names: 0, other: 0 };
  const ctx = contextFor(options, removed);
  const lines = joinSplitNumbers(normaliseText(text)).split("\n");
  const out = lines.flatMap((line) => {
    const r = redactOne(line, ctx);
    return r === null ? [] : [r];
  });
  return { text: out.join("\n"), removed };
}

/** Each line of a source and what it became (null: left out), for the preview. The kept lines, joined, are the redacted text. */
export function redactLines(text: string, options: RedactOptions): { original: string; sent: string | null }[] {
  const ctx = contextFor(options, { emails: 0, phones: 0, names: 0, other: 0 });
  return joinSplitNumbers(normaliseText(text))
    .split("\n")
    .map((original) => ({ original, sent: redactOne(original, ctx) }));
}

/**
 * A number broken over two lines ("040 123" / "4567") is put on one line, so
 * the phone rule sees all of it. A postal code starting the next line stays
 * where it is.
 */
function joinSplitNumbers(text: string): string {
  return text.replace(/(\p{Nd}[ \t.\-–—/()]*)\n(?=[ \t]*\p{Nd})(?![ \t]*\d{5}[ \t]+\p{Lu})/gu, (all, head: string, at: number, whole: string) => {
    const tail = whole.slice(at + all.length).match(/^[ \t]*[\p{Nd} \t.\-–—/()]+/u)?.[0] ?? "";
    const lead = whole.slice(0, at).match(/[\p{Nd} \t.\-–—/()+]*$/u)?.[0] ?? "";
    return countDigits(lead + head) + countDigits(tail) >= 7 && countDigits(lead + head) < 7 && countDigits(tail) < 7 ? `${head} ` : all;
  });
}

/** A source label: the prefix stays, the page title is redacted like a line of text. */
export function redactLabel(label: string, options: RedactOptions): string {
  const prefix = PUBLIC_WEB_PREFIXES.find((p) => label.startsWith(p)) ?? "";
  const title = redactContacts(label.slice(prefix.length), options).text.replace(/\s+/g, " ").trim();
  return `${prefix}${title || "(title removed)"}`;
}

/** Labels in a fixed order with numbers compared as numbers ("(2/12)" before "(10/12)"), by code points otherwise: no locale. */
function compareNatural(a: string, b: string): number {
  const pa = a.match(/\d+|\D+/g) ?? [];
  const pb = b.match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const [x, y] = [pa[i], pb[i]];
    if (x === y) continue;
    if (/^\d/.test(x) && /^\d/.test(y)) return Number(x) - Number(y) || x.length - y.length;
    return x < y ? -1 : 1;
  }
  return pa.length - pb.length;
}

/**
 * The website draft's input for a prospect: only public web page sources,
 * redacted, with no contact person, no brief and no files. The business name
 * and its site's address (no path) are what the client line holds.
 */
export function publicOnlyDraftInput(client: { name: string; website: string | null; contactPerson: string | null; email: string | null }, sources: SourceDocument[], projectType: SiteDraftInput["projectType"], phones: string[] = []): { input: SiteDraftInput; removed: Removed; left: number } {
  const options: RedactOptions = { businessName: client.name, known: { names: [client.contactPerson], emails: [client.email], phones }, website: client.website };
  const removed: Removed = { emails: 0, phones: 0, names: 0, other: 0 };
  // A fixed order, the same in the browser and on the server: the person approves this exact message.
  const web = sources.filter(isPublicWebSource).sort((a, b) => compareNatural(a.label, b.label) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const redacted = web.map((source) => {
    const r = redactContacts(source.content, options);
    for (const key of Object.keys(removed) as (keyof Removed)[]) removed[key] += r.removed[key];
    return { id: source.id, label: redactLabel(source.label, options), type: source.type, content: r.text };
  });
  return {
    input: { client: { name: client.name, contactPerson: null, website: siteOrigin(client.website) }, projectType, brief: [], sources: redacted, files: [] },
    removed,
    left: sources.length - web.length,
  };
}
