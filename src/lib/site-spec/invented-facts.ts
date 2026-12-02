/**
 * What an AI edit made from a client's comment may not invent. The rule is
 * strict and simple: every name-like word, number, e-mail address and web
 * address in the proposed text must be in the text it replaces (in any of the
 * site's languages) or in the comment. They are compared as whole normalised
 * tokens, never by prefix or substring: "24" is not in "1240", and
 * "virtanen@kivikko.fi" is not in "anna.virtanen@kivikko.fi".
 *
 * - Name-like: a word with a capital letter anywhere, including at the start
 *   of a sentence, unless it is an ordinary word there (a common word, or one
 *   the site itself writes in lower case) and not a known name. A word after a
 *   colon is not at a sentence start: Finnish and Swedish write lower case
 *   there. A lower-case word is name-like when it is a common first name or
 *   surname, or a name the site writes with a capital.
 * - Numbers: every run of digits, and numbers written in words in Finnish,
 *   Swedish and English ("tuhatyhdeksänsataa…", "noll fyra noll", "nineteen").
 * - E-mail addresses, also written around ("pekka(at)kivikko.fi"), web
 *   addresses with or without https://, bare domains and @handles.
 *
 * Finnish case endings are accepted only for a word whose base form is in the
 * comment ("Kuvitelmasäätiö" → "Kuvitelmasäätiölle"; "Virtanen" → "Virtaselle"),
 * by fixed endings on a fixed set of stems (inflectsFrom). Nothing else may
 * differ: "Saarinen" is not in "Saarijärvellä".
 */

export type FactKind = "name" | "number" | "email" | "web address";

export interface Fact {
  kind: FactKind;
  /** As the text writes it, for the reason a person reads. */
  shown: string;
  /** What is compared: lower case, normalised. */
  key: string;
  /** A name only because an unknown word starts a sentence with its capital: it may be an ordinary word. */
  onlyByPlace?: boolean;
}

/** What the site already says, for telling ordinary words from names. Empty is allowed: then only the built-in lists count. */
export interface SiteWords {
  /** Words the site writes in lower case somewhere: ordinary words there. */
  ordinary: ReadonlySet<string>;
  /** Words the site writes with a capital and never in lower case: its names. */
  names: ReadonlySet<string>;
}

export const NO_SITE_WORDS: SiteWords = { ordinary: new Set(), names: new Set() };

const lower = (value: string) => value.toLocaleLowerCase("fi").normalize("NFC");

/** Invisible characters (zero-width, soft hyphen, direction marks) go, and look-alike forms become plain (NFKC: "２４" → "24"). */
export function prepareText(text: string): string {
  return text.normalize("NFKC").replace(/\p{Cf}/gu, "");
}

/* -------------------------------------------------------------------------- */
/* E-mail and web addresses                                                   */
/* -------------------------------------------------------------------------- */

const OBFUSCATED_AT = /\s*[([{<]\s*(?:at|ät|a|@|snabel-?a|miuku(?:mauku)?)\s*[)\]}>]\s*/giu;
const OBFUSCATED_DOT = /\s*[([{<]\s*(?:dot|piste|punkt|period|\.)\s*[)\]}>]\s*/giu;
const SPELLED_OUT = /([\p{L}\p{N}._%+-]+)\s+(?:at|ät)\s+([\p{L}\p{N}-]+)\s*(?:\.|\s(?:dot|piste|punkt)\s)\s*(\p{L}{2,24})(?![\p{L}\p{N}])/giu;
/** "pekka @ kivikko.fi": an address with spaces around its @, only when a domain follows (not "seuraa @kivikko"). */
const SPACED_AT = /([\p{L}\p{N}._%+-])\s+@\s*(?=[\p{L}\p{N}-]+\.\p{L}{2,})|([\p{L}\p{N}._%+-])\s*@\s+(?=[\p{L}\p{N}-]+\.\p{L}{2,})/gu;

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const HANDLE = /(?<![\p{L}\p{N}._%+-])@[\p{L}\p{N}._]{2,}/gu;
const WEB = /(?:https?:\/\/|www\.)[^\s<>"'“”]+/giu;
const DOMAIN = /(?<![\p{L}\p{N}@._-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[A-Za-z]{2,24}(?![\p{L}\p{N}])(?:\/[^\s<>"'“”]*)?/gu;

/** E-mail addresses written around the @ ("(at)", "[at]", " at … dot ") written as addresses again. */
function unobfuscate(text: string): string {
  return text
    .replace(SPELLED_OUT, "$1@$2.$3")
    .replace(OBFUSCATED_AT, "@")
    .replace(OBFUSCATED_DOT, ".")
    .replace(SPACED_AT, (_m, a?: string, b?: string) => `${a ?? b}@`);
}

const trimAddress = (value: string) => value.replace(/[.,;:!?)\]}>'"’”]+$/u, "");
const emailKey = (value: string) => lower(trimAddress(value));
const webKey = (value: string) =>
  lower(trimAddress(value))
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");

/* -------------------------------------------------------------------------- */
/* Numbers in words                                                           */
/* -------------------------------------------------------------------------- */

const FI_UNIT = "nolla|yksi|kaksi|kolme|neljä|viisi|kuusi|seitsemän|kahdeksan|yhdeksän";
/** A whole Finnish number in the basic form, joined as Finnish writes it: "kaksituhattakaksikymmentäkuusi". */
const FI_NUMBER = new RegExp(`^(?:(?:${FI_UNIT})(?:toista|kymmentä)?|kymmenen|sata|sataa|tuhat|tuhatta|miljoona|miljoonaa|miljardi|miljardia)+$`, "u");
/** One Finnish number word with a case ending: "kolmelle", "viidestä", "kahdeksaa". "yhdessä" (together) is left out. */
const FI_INFLECTED = /^(?:(?:yhde|kahde|kolme|neljä|viide|kuude|seitsemä|kahdeksa|yhdeksä|kymmene|sada|tuhanne)(?:n|ssa|ssä|sta|stä|lle|lla|llä|lta|ltä|ksi|na|nä)|kahta|kolmea|neljää|viittä|kuutta|seitsemää|kahdeksaa|yhdeksää)$/u;
const SV_NUMBER = /^(?:noll|ett|en|två|tre|fyra|fem|sex|sju|åtta|nio|tio|elva|tolv|tretton|fjorton|femton|sexton|sjutton|arton|nitton|tjugo|trettio|fyrtio|femtio|sextio|sjuttio|åttio|nittio|hundra|tusen|miljon|miljoner)+$/u;
const EN_NUMBER = /^(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)+$/u;
/** Words that look like numbers but are mostly something else: articles, "one" as a pronoun, "yhdessä" (together). */
const NOT_NUMBERS = new Set(["en", "ett", "one", "yhdessä"]);

export function isNumberWord(word: string): boolean {
  const w = lower(word);
  if (NOT_NUMBERS.has(w)) return false;
  return FI_NUMBER.test(w) || FI_INFLECTED.test(w) || SV_NUMBER.test(w) || EN_NUMBER.test(w);
}

/* -------------------------------------------------------------------------- */
/* Ordinary words and known names                                             */
/* -------------------------------------------------------------------------- */

/** Words that often start a sentence in the site's three languages: ordinary there, never names. */
const COMMON = new Set(
  `me meillä meiltä meille meidän meitä meistä se sen sitä siinä siitä siihen ne niitä niissä niistä tämä tämän tätä tässä tästä tähän nämä näissä näistä
tuo hän he sinä sinun sinulle te teille teidän teitä ja sekä mutta tai myös lisäksi nyt aina joka jokainen jokaiselle kaikki kaikille kun jos koska että
siksi sitten ensin lopuksi ennen jälkeen uusi uutta uudet uutena tervetuloa kiitos huom ota soita kysy tilaa varaa tule tulkaa katso lue tutustu löydät
saat voit autamme teemme tarjoamme palvelemme olemme on ovat oli ei emme kyllä vain jo vielä usein joskus arkisin viikonloppuisin aamuisin iltaisin
päivittäin mikä mitä missä milloin miten miksi kuka avoinna suljettu auki tänään huomenna nykyään itse yhdessä
vi oss vår vårt våra det den de dem denna detta dessa här där och men eller också även nu alltid varje alla allt när om eftersom att därför sedan först
sist ny nytt nya välkommen välkomna tack ring fråga boka beställ kom se läs du ni er ert era din ditt dina är har kan får finns inte bara redan ännu
ofta ibland idag i på med för till från av en ett öppet stängt tillsammans
we us our ours it its they them their this that these those here there and but or also now always every each all when if because so then first
finally new welcome thanks thank call ask book order come see read visit find get you your is are was has have can will not only already still
often sometimes today the a an in on at with for to from of by open closed together more please just how what where why who which as about since
after before during daily`.split(/\s+/),
);

/**
 * Common first names and surnames in Finland, for a name written in lower case ("pekka testinen"). Names that are
 * also everyday words (Onni, Toivo, Satu, Tuuli, Anna as "give", Marja, Otto, Laine, Kallio, Niemi, Salo, Björn, Karl,
 * Karjalainen) are left out. Not a list of everyone:
 * capitals are the main rule; this catches the usual names when the capitals are missing.
 */
const NAMES = new Set(
  `juha timo matti kari mikko jari antti jukka mika markku pekka hannu heikki seppo janne ari sami petri ville marko tuomas jussi lauri juho jani eero
olli esa pertti risto raimo jorma erkki kalle joonas eetu aleksi niko jesse oskari elias eino väinö veikko aarne kimmo tero harri jarmo tommi
teemu tuomo jouni jyrki kalevi kauko lasse leevi mauri paavo pasi reijo sakari simo tapio topi unto urho vilho jaakko aki atte henri joni joel
mikael miro niklas patrik rasmus roope samuli santeri valtteri veeti
maria liisa helena johanna kaarina marjatta anneli elina katariina sofia emilia tuula päivi sari merja pirjo riitta minna tiina kirsi anne
sanna leena eija hanna outi susanna heidi jaana laura maarit mervi sirpa terhi tarja paula pia ritva raija seija sinikka sirkka ulla aino
eveliina venla aada ella emma iida lotta siiri enni linnea matilda olivia aurora saara veera heli irja kaija kaisa katja krista marika niina
noora petra reetta salla sini suvi virpi aili eila elli hilkka irma kerttu maija milla nelli oona riikka
anders carl erik fredrik gustav henrik johan lars magnus mats nils olof stefan sven göran håkan ingrid karin kristina lena margareta
märta birgitta britt eva gunilla kerstin malin ulrika åsa
virtanen korhonen mäkinen nieminen mäkelä heikkinen koskinen järvinen lehtonen lehtinen saarinen salminen heinonen heikkilä
kinnunen salonen turunen laitinen tuominen rantanen jokinen mattila lahtinen ahonen leinonen hiltunen miettinen
pitkänen lindholm lindqvist nyström johansson andersson karlsson nilsson eriksson`.split(/\s+/),
);

/** Whether a word with a capital is an ordinary word at the start of a sentence: a common word, or one the site writes in lower case. */
function ordinaryAtStart(word: string, site: SiteWords): boolean {
  const w = lower(word);
  if (NAMES.has(w) || site.names.has(w)) return false;
  // Only the first letter may be a capital: "TEST" or "McDonald" is a name wherever it stands.
  if (/\p{Lu}/u.test(word.slice(1))) return false;
  return COMMON.has(w) || site.ordinary.has(w);
}

/* -------------------------------------------------------------------------- */
/* Words, and where a sentence starts                                         */
/* -------------------------------------------------------------------------- */

const WORD = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;
const OPENERS = /[\s"“”'‘’(«»[\]\-–—•*·]+$/u;

function atSentenceStart(text: string, index: number): boolean {
  const before = text.slice(0, index);
  const trimmed = before.replace(OPENERS, "");
  if (!trimmed) return true;
  if (before.slice(trimmed.length).includes("\n")) return true;
  return /[.!?…]$/u.test(trimmed);
}

/** A word as compared: lower case, without an English or Swedish possessive "'s". */
const wordKey = (word: string) => lower(word).replace(/['’]s$/u, "");

/**
 * Every fact in a text: names, numbers (in digits and in words), e-mail and web addresses. `site` tells ordinary
 * words from names at the start of a sentence and lower-case names; it is optional.
 */
export function factsIn(text: string, site: SiteWords = NO_SITE_WORDS): Fact[] {
  const facts: Fact[] = [];
  let rest = unobfuscate(prepareText(text));
  const take = (pattern: RegExp, kind: FactKind, key: (value: string) => string) => {
    rest = rest.replace(pattern, (found) => {
      const shown = trimAddress(found);
      if (shown) facts.push({ kind, shown, key: key(shown) });
      return " ";
    });
  };
  take(EMAIL, "email", emailKey);
  take(WEB, "web address", webKey);
  take(DOMAIN, "web address", webKey);
  take(HANDLE, "web address", (value) => lower(value));
  for (const match of rest.matchAll(/\p{Nd}+/gu)) facts.push({ kind: "number", shown: match[0], key: match[0] });
  const words = rest.replace(/\p{Nd}+/gu, " ");
  for (const match of words.matchAll(WORD)) {
    const word = match[0];
    const key = wordKey(word);
    if (isNumberWord(key)) {
      facts.push({ kind: "number", shown: word, key });
      continue;
    }
    if (word === "I") continue;
    const capital = /[\p{Lu}\p{Lt}]/u.test(word);
    const start = capital && atSentenceStart(words, match.index ?? 0);
    const nameLike = capital ? !(start && ordinaryAtStart(word, site)) : NAMES.has(key) || site.names.has(key);
    if (!nameLike) continue;
    // Only its place makes it a name: an unknown word starting a sentence, which may be an ordinary word.
    const onlyByPlace = start && !NAMES.has(key) && !site.names.has(key) && !/\p{Lu}/u.test(word.slice(1));
    facts.push({ kind: "name", shown: word.replace(/['’]s$/u, ""), key, ...(onlyByPlace ? { onlyByPlace: true } : {}) });
  }
  return facts;
}

/** Everything a text says, as compared: its facts and every one of its words (a fact may be any word the comment wrote). */
export function sayings(text: string): Set<string> {
  const said = new Set<string>();
  for (const fact of factsIn(text)) said.add(`${fact.kind}:${fact.key}`);
  const plain = unobfuscate(prepareText(text)).replace(EMAIL, " ").replace(WEB, " ").replace(DOMAIN, " ").replace(HANDLE, " ");
  for (const match of plain.matchAll(WORD)) said.add(`word:${wordKey(match[0])}`);
  return said;
}

/* -------------------------------------------------------------------------- */
/* Finnish case endings, on a base form from the comment                     */
/* -------------------------------------------------------------------------- */

const VOWEL = "[aeiouyäö]";
const CASE_ENDINGS = ["n", "a", "ä", "ta", "tä", "tta", "ttä", "na", "nä", "ksi", "ssa", "ssä", "sta", "stä", "lla", "llä", "lta", "ltä", "lle", "t", "s", "seen"];
/** The weak grade of a word's last consonants, as before an ending that closes the syllable: Pekka → Peka-n, Helsinki → Helsingi-ssä. */
const WEAK_GRADE: [RegExp, string][] = [
  [new RegExp(`kk(${VOWEL}+)$`, "u"), "k$1"],
  [new RegExp(`pp(${VOWEL}+)$`, "u"), "p$1"],
  [new RegExp(`tt(${VOWEL}+)$`, "u"), "t$1"],
  [new RegExp(`nk(${VOWEL}+)$`, "u"), "ng$1"],
  [new RegExp(`mp(${VOWEL}+)$`, "u"), "mm$1"],
  [new RegExp(`lt(${VOWEL}+)$`, "u"), "ll$1"],
  [new RegExp(`nt(${VOWEL}+)$`, "u"), "nn$1"],
  [new RegExp(`rt(${VOWEL}+)$`, "u"), "rr$1"],
  [new RegExp(`ht(${VOWEL}+)$`, "u"), "hd$1"],
  [new RegExp(`rk(${VOWEL}+)$`, "u"), "r$1"],
  [new RegExp(`lk(${VOWEL}+)$`, "u"), "l$1"],
  [new RegExp(`(${VOWEL})t(${VOWEL}+)$`, "u"), "$1d$2"],
  [new RegExp(`(${VOWEL})k(${VOWEL}+)$`, "u"), "$1$2"],
  [new RegExp(`(${VOWEL})p(${VOWEL}+)$`, "u"), "$1v$2"],
];

function weakGrade(stem: string): string | null {
  for (const [pattern, replacement] of WEAK_GRADE) if (pattern.test(stem)) return stem.replace(pattern, replacement);
  return null;
}

/** The forms a base word may take with a Finnish case ending (or a Swedish genitive s). */
export function inflectedForms(base: string): Set<string> {
  const b = lower(base);
  const forms = new Set<string>();
  if (b.length < 3 || !/^\p{L}+$/u.test(b)) return forms;
  const stems = new Set<string>();
  if (b.endsWith("nen")) {
    // Virtanen → Virtase-n, Virtase-lle; Virtas-ta.
    stems.add(`${b.slice(0, -3)}se`);
    forms.add(`${b.slice(0, -3)}sta`);
    forms.add(`${b.slice(0, -3)}stä`);
  } else if (new RegExp(`${VOWEL}$`, "u").test(b)) {
    stems.add(b);
    // Saarijärvi → Saarijärve-llä.
    if (b.endsWith("i")) stems.add(`${b.slice(0, -1)}e`);
  } else {
    // Lindholm → Lindholmi-lle; yhdistys → yhdistykse-n.
    stems.add(`${b}i`);
    if (new RegExp(`${VOWEL}s$`, "u").test(b)) stems.add(`${b.slice(0, -1)}kse`);
    forms.add(`${b}s`);
    forms.add(`${b}ta`);
    forms.add(`${b}tä`);
  }
  for (const stem of [...stems]) {
    const weak = weakGrade(stem);
    if (weak) stems.add(weak);
  }
  for (const stem of stems) {
    for (const ending of CASE_ENDINGS) forms.add(stem + ending);
    const last = stem.at(-1) ?? "";
    if (new RegExp(`${VOWEL}`, "u").test(last)) {
      // Illative: Pekka-an, Saarijärve-en, maa-han.
      forms.add(`${stem}${last}n`);
      forms.add(`${stem}h${last}n`);
    }
  }
  forms.delete(b);
  return forms;
}

/** Whether a word is a base form from the comment with a case ending. */
export function inflectsFrom(word: string, commentWords: Iterable<string>): boolean {
  const w = lower(word);
  for (const base of commentWords) if (inflectedForms(base).has(w)) return true;
  return false;
}

/* -------------------------------------------------------------------------- */
/* The check                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * The facts in `after` that neither `before` (every language of the text it replaces) nor the comment states.
 * Empty when the text may stand.
 */
export function inventedFacts(after: string, before: readonly string[], comment: string, site: SiteWords = NO_SITE_WORDS): Fact[] {
  const allowed = new Set<string>();
  for (const text of [...before, comment]) for (const said of sayings(text)) allowed.add(said);
  const commentWords = [...sayings(comment)].filter((said) => said.startsWith("word:")).map((said) => said.slice(5));
  const out: Fact[] = [];
  const seen = new Set<string>();
  for (const fact of factsIn(after, site)) {
    const id = `${fact.kind}:${fact.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    if (allowed.has(id)) continue;
    if (fact.kind === "name" && (allowed.has(`word:${fact.key}`) || inflectsFrom(fact.key, commentWords))) continue;
    if (fact.kind === "number" && allowed.has(`word:${fact.key}`)) continue;
    out.push(fact);
  }
  return out;
}

/** The site's own words, for telling ordinary words from names: those it writes in lower case, and its names. */
export function siteWords(texts: Iterable<string>, names: Iterable<string> = []): SiteWords {
  const ordinary = new Set<string>();
  const capitalised = new Set<string>();
  for (const text of texts) {
    const plain = unobfuscate(prepareText(text)).replace(EMAIL, " ").replace(WEB, " ").replace(DOMAIN, " ").replace(HANDLE, " ");
    for (const match of plain.matchAll(WORD)) {
      const word = match[0];
      const key = wordKey(word);
      if (!/[\p{Lu}\p{Lt}]/u.test(word)) ordinary.add(key);
      else if (!atSentenceStart(plain, match.index ?? 0)) capitalised.add(key);
    }
  }
  for (const name of names) for (const match of prepareText(name).matchAll(WORD)) capitalised.add(wordKey(match[0]));
  const known = new Set([...capitalised].filter((word) => !ordinary.has(word) && word.length > 1));
  return { ordinary, names: known };
}

/** The reason a person reads: 'It added "Saarinen" and "24", which the comment did not say.' */
export function inventedReason(facts: readonly Fact[]): string {
  const listed = facts.slice(0, 5).map((fact) => `"${fact.shown}"`);
  const words = listed.length > 1 ? `${listed.slice(0, -1).join(", ")} and ${listed.at(-1)}` : listed[0];
  return `It added ${words}${facts.length > 5 ? ` and ${facts.length - 5} more` : ""}, which the comment did not say.`;
}
