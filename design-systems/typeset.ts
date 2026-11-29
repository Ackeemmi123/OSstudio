/**
 * Typographic care for the prose of a built site, in Finnish, Swedish and
 * English. One pure function, applied when a site is built: the text a client
 * wrote or approved stays as it is in the spec, and the page shows it set as
 * a careful typesetter would.
 *
 * It only ever swaps one character for another of the same meaning (a space
 * for a no-break space, a hyphen for a dash, a straight quote for a curved
 * one, three dots for an ellipsis), so a text never gets longer, no word
 * changes, and running it twice gives the same result as running it once.
 *
 * What each rule follows:
 *
 * [FI-1] Kielitoimiston ohjepankki, "Ajatusviiva: rajakohdat ja osapuolet"
 *        https://kielitoimistonohjepankki.fi/ohje/ajatusviiva-rajakohdat-ja-osapuolet-20-29-vuotiaat-suomi-ruotsi-maaottelu/
 *        A range takes a dash without spaces (10–15 %, ma–ke klo 9–12, 1853–1862, 1.–4.1.);
 *        with spaces when a side is in several parts (23 500 – 24 700; "~ 23 500–24 700" is allowed too).
 * [FI-2] Kielitoimiston ohjepankki, "Ajanilmaukset: aikavälit" https://kielitoimistonohjepankki.fi/ohje/56
 *        1.3.–22.4.2014, 8–17, 7.30–8.15, vuosina 1999–2009; "ma 10.4. – pe 21.4." with spaces.
 * [FI-3] Kielitoimiston ohjepankki, "Luvut ja numerot: numeroiden ryhmittely"
 *        https://kielitoimistonohjepankki.fi/ohje/luvut-ja-numerot-numeroiden-ryhmittely/
 *        Groups of three, apart by a space, kept on one line with a no-break space (sitova välilyönti);
 *        years, codes, phone numbers and postal codes are not grouped this way.
 * [FI-4] Kielitoimiston ohjepankki, "Lyhenteet: taivutuspäätteen merkitseminen" and "Prosenttimerkki (%)"
 *        https://kielitoimistonohjepankki.fi/ohje/lyhenteet-taivutuspaatteen-merkitseminen/
 *        https://kielitoimistonohjepankki.fi/ohje/prosenttimerkki/
 *        Always a space between a number and its unit or the per cent sign: 3 m, 12 kpl, 15 %:n.
 * [FI-5] Kielitoimiston ohjepankki, "Lainausmerkit" https://kielitoimistonohjepankki.fi/ohje/lainausmerkit/
 *        The curved mark ” at both ends. "Heittomerkki" https://kielitoimistonohjepankki.fi/ohje/heittomerkki/
 *        The apostrophe ’ (vaa’an), and the same mark as a half quotation mark.
 * [FI-6] Kielitoimiston ohjepankki, "Kolme pistettä" https://kielitoimistonohjepankki.fi/ohje/47
 *        The ellipsis character; three full stops only where it cannot be had.
 * [FI-7] Kielitoimiston ohjepankki, "Ajanilmaukset: kellonajat" https://kielitoimistonohjepankki.fi/ohje/51
 *        klo 9.15, klo 12–21. (It advises a full stop in a clock time, not a colon. That is the writer's
 *        choice of notation, not typography, so 10:00 stays 10:00.)
 * [SV-1] Myndigheternas skrivregler (Språkrådet, 8th edition, 2014), 13.8.2 and 12.4.1; read in the copy at
 *        https://internt.slu.se/globalassets/mw/stod-serv/kommmarkn.for/text-sprak/myndigheternas-skrivregler.pdf
 *        It follows Svenska skrivregler and refers to it for more.
 *        "Tankstreck (utan mellanslag före eller efter)" for from–to: kl. 8.00–9.00, 2000–2020, s. 3–5,
 *        and also between sides in several words: 1 januari–30 juni 2013.
 *        The same in Språkbruk (Institutet för de inhemska språken), "Tankstreck och bindestreck"
 *        https://sprakbruk.fi/artiklar/tankstreck-och-bindestreck/ (2–3 meter, 1–15 juli, 1985–1995).
 * [SV-2] Myndigheternas skrivregler 12.1.7 and 12.5.1: groups of three "med fast mellanslag" (512 419, 1 234,50 kr);
 *        phone numbers are written 08-713 10 00 and +46 8 763 42 52, with a hyphen and ordinary spaces.
 * [SV-3] Myndigheternas skrivregler 13.15 and 13.14: "fast mellanslag mellan siffror och tecken" (3,8 %, §);
 *        12.1.4: a no-break space wherever figures and letters belong on one line.
 * [SV-4] Myndigheternas skrivregler 13.11 and 13.11.3: typographic quotation marks (”), the same at both ends;
 *        a quote inside a quote takes ’.
 * [SV-5] Myndigheternas skrivregler 12.2.1: kl. 9.45 (a colon is also allowed).
 *
 * Where the two languages differ: a range between figures written in groups. Finnish puts spaces
 * around the dash (2 600 – 2 700) and also allows it without (FI-1), so the spaces stay as they were
 * written; Swedish has none (2 600–2 700, SV-1), so they are taken out. Each follows its own.
 *
 * The no-break space is U+00A0. None of the sources ask for the narrow one (U+202F): they say
 * "sitova välilyönti" and "fast mellanslag", and U+00A0 is in every font the designs use.
 *
 * English follows common practice (Chicago, Oxford): an en dash in a range of figures, “…” and ’.
 */

export type TypesetLanguage = "fi" | "sv" | "en";

const NBSP = "\u00a0";
/** An ordinary or a no-break space, as a rule may meet either on a second run. */
const SP = "[ \u00a0]";
const DASH = "–";

// What is not prose, wherever it stands in a text. It is lifted out before any rule runs and put back untouched.
// First what leads somewhere: web and e-mail addresses.
const LINKS = new RegExp(
  [
    // Web addresses, with or without the protocol.
    String.raw`(?:https?:\/\/|www\.)[^\s<>"”]+`,
    // E-mail addresses and @handles.
    String.raw`[\p{L}\d._%+-]+@[\p{L}\d.-]+\.\p{L}{2,}`,
    String.raw`(?<![\p{L}\d])@[A-Za-z0-9._]+`,
    // A bare domain, with its path.
    String.raw`(?<![\p{L}\d@.-])[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?:fi|se|ax|com|org|net|eu|io|no|dk|de|ee|uk|info|app|dev)(?![\p{L}\d-])(?:\/[^\s<>"”]*)?`,
  ].join("|"),
  "gu",
);
// Then the figures that are not amounts: dates, identity numbers, street numbers, phone numbers, codes.
const NOT_AMOUNTS = new RegExp(
  [
    // ISO dates and times: 2026-11-29, 2026-11-29T10:00.
    String.raw`(?<![\d-])\d{4}-\d{2}-\d{2}(?:T[\d:.+-]+Z?)?(?![\d-])`,
    // Finnish business ID (1234567-8), Finnish and Swedish personal and organisation numbers.
    String.raw`(?<![\d-])\d{7}-\d(?![\d-])`,
    String.raw`(?<![\d-])\d{6}[-+A]\d{3}[\dA-Z](?![\dA-Za-z-])`,
    String.raw`(?<![\d-])(?:\d{6}|\d{8})-\d{4}(?![\d-])`,
    // A street address, from its number on: the number and stair when a postal code follows, or when the word before names a street.
    String.raw`(?<=\p{L}${SP})\d{1,4}(?:${SP}?[-–]${SP}?\d{1,4})?(?:${SP}?[A-Za-z](?!\p{L}))?(?:${SP}\d{1,3})?,?${SP}(?:[A-Z]{2}-)?(?:\d{5}|\d{3} \d{2})(?!\d)`,
    String.raw`(?<=\p{L}${SP})(?<=(?:katu|tie|kuja|polku|kaari|rinne|ranta|väylä|tori|aukio|bulevardi|esplanadi|gatan|gata|vägen|väg|gränden|gränd|stigen|stig|allén|esplanaden|torget|backen|[Ss]treet|[Rr]oad|[Aa]venue|[Ll]ane)${SP})\d{1,4}(?:[-–]\d{1,4})?(?:${SP}?[A-Za-z](?!\p{L}))?(?:${SP}\d{1,3})?(?!\d)`,
    String.raw`(?<![\p{L}\d-])\d{1,4}(?:[-–]\d{1,4})?[A-Za-z]? (?:\p{Lu}[\p{L}.'’-]* ){1,3}(?:Street|Road|Avenue|Lane|Square|Drive|St\.|Rd\.|Ave\.)(?!\p{L})`,
    // IBAN.
    String.raw`(?<![\p{L}\d])[A-Z]{2}\d{2}(?: ?[\dA-Z]{4}){2,7}(?: ?[\dA-Z]{1,3})?(?![\p{L}\d])`,
    // Phone numbers: international, after a word for "phone", and national ones that start with 0.
    String.raw`\+\d{1,3}(?:[ \u00a0-]?(?:\(\d+\)|\d+)){2,7}`,
    String.raw`(?<![\p{L}])(?:puh|puhelin|tel|tfn|telefon|gsm|fax|faksi|phone|mob|mobil)\.?:?${SP}(?:\(\d+\)|\d+)(?:[ \u00a0-]?(?:\(\d+\)|\d+)){1,7}`,
    String.raw`(?<![\p{L}\d.,:/-])\(?0\d{1,3}\)?(?:[ -]\d{2,8}){1,4}(?!\d)`,
    // Codes: letters joined to figures (A4-12, ABC-123-45), and three or more groups of figures (12-34-56).
    String.raw`(?<![\p{L}\d-])[A-Za-z]{1,8}-?\d+(?:-[A-Za-z\d]+)+(?![\p{L}\d-])`,
    String.raw`(?<![\p{L}\d-])\d+(?:-\d+){2,}(?![\p{L}\d-])`,
  ].join("|"),
  "gu",
);

/**
 * What stands in for a piece that was lifted out: a private-use character, then another that says which piece.
 * Neither is a letter, a figure or a space, so no rule reads into it. A text that already has one is left alone.
 */
const HOLD = "\ue000";
const HOLD_FIRST = 0xe100;
const HOLD_MOST = 0x1000;

const WEEKDAYS: Record<TypesetLanguage, string> = {
  fi: "ma|ti|ke|to|pe|la|su|maanantai|tiistai|keskiviikko|torstai|perjantai|lauantai|sunnuntai",
  sv: "mån|tis|ons|tors|tor|fre|lör|sön|må|ti|on|to|fr|lö|sö|måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag",
  en: "Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday",
};

/** Units and signs that follow a figure. Longest first, so "min" is not read as "m". */
const UNITS_COMMON = ["km/h", "km²", "km2", "kWh", "kcal", "m²", "m³", "m2", "m3", "°C", "°F", "EUR", "SEK", "USD", "min", "km", "cm", "mm", "kg", "mg", "dl", "cl", "ml", "kW", "MW", "GB", "MB", "kB", "ha", "€", "%", "‰", "$", "£", "§", "m", "g", "l", "h", "s", "W"];
const UNITS: Record<TypesetLanguage, string[]> = {
  fi: ["kpl", "hlö", "vrk", "snt", "krs", "vk", "kk", "mk", "t", "v", "e"],
  sv: ["tim", "mkr", "tkr", "sek", "st", "kr"],
  en: ["a.m.", "p.m.", "mph", "pcs", "am", "pm", "ft", "lb", "oz"],
};

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

interface Rules {
  weekdayRange: RegExp;
  afterWeekdayOrClock: RegExp;
  unit: RegExp;
}

const RULES = Object.fromEntries(
  (["fi", "sv", "en"] as const).map((lang) => {
    const days = WEEKDAYS[lang];
    const units = [...UNITS_COMMON, ...UNITS[lang]].sort((a, b) => b.length - a.length).map(escapeRegExp).join("|");
    const rules: Rules = {
      weekdayRange: new RegExp(String.raw`(?<![\p{L}\d-])(${days})(${SP}?)-(${SP}?)(${days})(?![\p{L}\d-])`, "giu"),
      afterWeekdayOrClock: new RegExp(String.raw`(?:^|[^\p{L}])(?:klo|kello|kl\.?|${days})${SP}$`, "iu"),
      unit: new RegExp(String.raw`(?<=\d) (?!s\.${SP}\d)(?=(?:${units})(?![\p{L}\d]))`, "gu"),
    };
    return [lang, rules];
  }),
) as Record<TypesetLanguage, Rules>;

/** A figure in a range: a whole number, a clock time (7.30, 10:00) or a decimal (2,5). */
const FIGURE = String.raw`\d{1,4}(?:[.:]\d{2}|,\d{1,2})?`;
/** A figure written in groups of three: 1 000, 23 500, 2 429 500. */
const GROUPED = String.raw`[1-9]\d{0,2}(?:${SP}\d{3})+`;

// "1.-15.6.", "1.3.-22.4.2026", "12-14.3.2026": a range of dates. FI-1, FI-2.
const DATE_RANGE = new RegExp(String.raw`(?<![\d.,:/-])(\d{1,2}(?:\.(?:\d{1,2}\.)?(?:\d{4})?)?)(${SP}?)-(${SP}?)(\d{1,2}\.\d{1,2}\.(?:\d{4})?)(?!\d)`, "g");
// "2 600 - 2 700", "900-1 200": a range where a side is written in groups.
const GROUPED_RANGE = new RegExp(String.raw`(?<![\p{L}\d.,:/+–-]|\d${SP})(${GROUPED}|\d{1,3})(${SP}?)-(${SP}?)(${GROUPED}|\d{1,3})(?!\d|[.:]\d|-\d|${SP}\d)`, "gu");
// "7-15", "7.30-16.00", "10:00-18:00", "2011-2026", "2,5-3,5".
const RANGE = new RegExp(String.raw`(?<![\p{L}\d.,:/+–-])(${FIGURE})(${SP}?)-(${SP}?)(${FIGURE})(?!\d|[.,:]\d|-\d|${SP}\d{3}(?!\d))`, "gu");
// "7.30 – 16.00", "2011 – 2026": a dash that is already there, with spaces it should not have.
const SPACED_DASH = new RegExp(String.raw`(?<![\p{L}\d.,:/+–-])(${FIGURE})${SP}–${SP}(${FIGURE})(?!\d|[.,:]\d|-\d|${SP}\d{3}(?!\d))`, "gu");
// A number in groups of three, not part of a longer run of figures (a phone number, a list of numbers).
const GROUPED_NUMBER = new RegExp(String.raw`(?<![\p{L}\d+.,:/-]|\d${SP})[1-9]\d{0,2}(?: \d{3})+(?!${SP}?\d|\p{L})`, "gu");
/** The words before a figure that make it a number of something, not an amount. */
const CODE_WORD = new RegExp(String.raw`(?:nro|nr|no|n:o|numero|nummer|number|koodi|kod|code|tuote|artikel|art|ref|viite|tilaus|order|malli|modell|model|#)\.?:?${SP}?$`, "iu");

const PAGE_WORD = new RegExp(String.raw`(?<![\p{L}])(?:s|ss|sid|sidor|sidorna|sivu|sivut|sivuilla|p|pp|pages)\.?${SP}$`, "iu");

const AFTER_A_FIGURE = new RegExp(String.raw`\d${SP}$`);
const BEFORE_WHAT_IS_COUNTED = new RegExp(String.raw`^(?:${SP}?[%€‰$£]|${SP}\p{L}|-\p{L})`, "u");

const CLOCK = /^(\d{1,2})[.:](\d{2})$/;
const isClock = (figure: string) => {
  const match = CLOCK.exec(figure);
  return !!match && Number(match[1]) <= 24 && Number(match[2]) < 60;
};
const isWhole = (figure: string) => /^\d+$/.test(figure);
const isHour = (figure: string) => /^\d{1,2}$/.test(figure) && Number(figure) <= 24;
const isYear = (figure: string) => /^\d{4}$/.test(figure) && Number(figure) >= 1000 && Number(figure) <= 2100;
const amount = (figure: string) => Number(figure.replace(/[ \u00a0]/g, "").replace(",", "."));

/**
 * Whether two figures with a hyphen between them are a range: "from a to b".
 * `spaced`: the hyphen had a space on each side, as a dash in a sentence also has ("2011 - 15 years ago"),
 * so only what can be nothing but a range counts. `before` and `after` are the text around the pair.
 */
function isRange(a: string, b: string, spaced: boolean, before: string, after: string, rules: Rules): boolean {
  // Clock times: 7.30–16.00, 9.15–12, 22.00–02.00. A night shift ends before it starts, so no order is asked for.
  if (isClock(a) && (isClock(b) || isHour(b))) return true;
  if (isHour(a) && isClock(b)) return true;
  if (a.includes(".") || b.includes(".") || a.includes(":") || b.includes(":")) return false;
  const toldByContext = rules.afterWeekdayOrClock.test(before);
  if (!isWhole(a) || !isWhole(b)) return !spaced && amount(a) < amount(b); // 2,5–3,5
  // A leading zero is an hour (08–16) or part of a phone number or a code, never an amount.
  if (/^0\d/.test(a) || /^0\d/.test(b)) return isHour(a) && isHour(b) && a.length === 2 && b.length === 2 && (toldByContext || !spaced);
  // Three figures after a figure and a space are the end of a longer number.
  if (a.length === 3 && AFTER_A_FIGURE.test(before)) return false;
  // After "klo", "kl." or a weekday, two hours are opening hours whichever is larger: klo 20–2.
  if (toldByContext && isHour(a) && isHour(b)) return a !== b;
  if (Number(a) >= Number(b)) return false;
  if (isYear(a) && isYear(b)) return true;
  if (spaced) return false;
  // Two long numbers are a range when something is counted ("100–200 euroa"), a code when they stand alone ("123-456").
  if (CODE_WORD.test(before)) return false;
  // Pages: s. 123–145, pp. 211–230.
  if (PAGE_WORD.test(before)) return true;
  // Two long numbers are a range when round amounts of something are counted ("100–200 euroa"); alone, or uneven, they are a code or a number to call ("123-4567").
  if (a.length >= 3 && b.length >= 3) return Number(a) % 5 === 0 && Number(b) % 5 === 0 && BEFORE_WHAT_IS_COUNTED.test(after);
  return true;
}

/** A phrase between two of the same straight mark, not inside a word or a figure (5" is inches). */
const pair = (mark: string) => new RegExp(String.raw`(?<![\p{L}\d${mark}])${mark}([^${mark}\n]+)${mark}(?![\p{L}\d${mark}])`, "gu");
const DOUBLE_QUOTED = pair('"');
const SINGLE_QUOTED = pair("'");

function quotes(text: string, lang: TypesetLanguage): string {
  // FI-5, SV-4: the same mark at both ends. English: “ to open, ” to close.
  const [open, close] = lang === "en" ? ["“", "”"] : ["”", "”"];
  const [openSingle, closeSingle] = lang === "en" ? ["‘", "’"] : ["’", "’"];
  const set = (opening: string, closing: string) => (whole: string, inner: string) => (/^\s|\s$/.test(inner) ? whole : `${opening}${inner}${closing}`);
  let out = text.replace(DOUBLE_QUOTED, set(open, close));
  // A phrase in single quotes (SV-4: a quote inside a quote). A lone ' beside a letter is an apostrophe.
  out = out.replace(SINGLE_QUOTED, (whole: string, inner: string) => (inner.length < 2 ? `’${inner}’` : set(openSingle, closeSingle)(whole, inner)));
  out = out.replace(/(?<=\p{L})'|'(?=\p{L})/gu, "’");
  // The '90s.
  return out.replace(/(?<![\p{L}\d])'(?=\d0s(?![\p{L}\d]))/gu, "’");
}

function ranges(text: string, lang: TypesetLanguage): string {
  const rules = RULES[lang];
  const even = (left: string, right: string) => (left === "") === (right === "");
  let out = text.replace(DATE_RANGE, (whole, a: string, left: string, right: string, b: string) => (even(left, right) && (a.includes(".") || (left === "" && Number(a) >= 1 && Number(a) < parseInt(b, 10) && parseInt(b, 10) <= 31)) ? `${a}${DASH}${b}` : whole));
  out = out.replace(rules.weekdayRange, (whole, a: string, left: string, right: string, b: string) => (even(left, right) && a.toLowerCase() !== b.toLowerCase() ? `${a}${DASH}${b}` : whole));
  out = out.replace(GROUPED_RANGE, (whole, a: string, left: string, right: string, b: string, at: number, all: string) => {
    const grouped = /\d[ \u00a0]\d/;
    if (!even(left, right) || (!grouped.test(a) && !grouped.test(b)) || amount(a) >= amount(b)) return whole;
    if (CODE_WORD.test(all.slice(0, at))) return whole;
    // Where the languages differ. FI-1 has both "23 500 – 24 700" and "23 500–24 700", so Finnish keeps the
    // spaces as they were written; SV-1 has no spaces even between sides in several parts.
    return lang === "fi" && left !== "" ? `${a} ${DASH} ${b}` : `${a}${DASH}${b}`;
  });
  out = out.replace(RANGE, (whole, a: string, left: string, right: string, b: string, at: number, all: string) =>
    even(left, right) && isRange(a, b, left !== "", all.slice(0, at), all.slice(at + whole.length), rules) ? `${a}${DASH}${b}` : whole,
  );
  // A dash already there keeps its spaces unless the pair can only be a range: two clock times, or two years.
  return out.replace(SPACED_DASH, (whole, a: string, b: string, at: number, all: string) => {
    const clocks = (isClock(a) && (isClock(b) || isHour(b))) || (isHour(a) && isClock(b));
    const hours = isHour(a) && isHour(b) && a !== b && rules.afterWeekdayOrClock.test(all.slice(0, at));
    const years = isYear(a) && isYear(b) && Number(a) < Number(b);
    return clocks || hours || years ? `${a}${DASH}${b}` : whole;
  });
}

function spaces(text: string, lang: TypesetLanguage): string {
  // FI-3, SV-2: the groups of a long number stay on one line.
  let out = text.replace(GROUPED_NUMBER, (number) => number.replace(/ /g, NBSP));
  // FI-4, SV-3: a figure and its unit or sign stay on one line.
  out = out.replace(RULES[lang].unit, NBSP);
  // SV-3: the section sign before its number too.
  out = out.replace(/(?<=§) (?=\d)/g, NBSP);
  // FI-7, SV-5: "klo" and "kl." stay with the time they announce. Both in both languages: Swedish is written in Finland too.
  if (lang !== "en") out = out.replace(/(?<![\p{L}\d])(klo|kl\.?) (?=\d)/giu, `$1${NBSP}`);
  return out;
}

const cache = new Map<string, string>();

/**
 * The text as it is set on a page. Only prose: an address, e-mail, phone number, web address, date in
 * ISO form, business ID or code inside the text comes out exactly as it went in.
 */
export function typeset(text: string, lang: TypesetLanguage): string {
  // Nothing a rule looks at: most labels and many sentences.
  if (!/[\d"']|\.\.\.|-/.test(text) || /[\ue000-\uf8ff]/.test(text)) return text;
  const key = `${lang}\n${text}`;
  const known = cache.get(key);
  if (known !== undefined) return known;

  // Each step only where it has something to look at: most of a site's prose has no figure in it.
  const figures = /\d/.test(text);
  const held: string[] = [];
  const hold = (found: string) => (held.length >= HOLD_MOST ? found : HOLD + String.fromCharCode(HOLD_FIRST + held.push(found) - 1));
  let out = /[@.]/.test(text) ? text.replace(LINKS, hold) : text;
  if (figures) {
    // "08-16" starts like a phone number and is opening hours: a phone number has seven figures or more.
    out = out.replace(NOT_AMOUNTS, (found) => (/^\(?0\d/.test(found) && /^[\d ()-]+$/.test(found) && found.replace(/\D/g, "").length < 7 ? found : hold(found)));
  }
  // FI-6: three full stops are an ellipsis. Four or more are something else (a row of dots to fill in).
  out = out.replace(/(?<!\.)\.\.\.(?!\.)/g, "…");
  if (/["']/.test(out)) out = quotes(out, lang);
  if (/[-–]/.test(out)) out = ranges(out, lang);
  if (figures) out = spaces(out, lang);
  if (held.length) out = out.replace(/\ue000([\ue100-\uf0ff])/g, (_, which: string) => held[which.charCodeAt(0) - HOLD_FIRST]);

  if (cache.size > 4000) cache.clear();
  cache.set(key, out);
  return out;
}

/**
 * Every string in a value, typeset, except the strings under the keys named: for content that is an
 * object of prose with a few fields that are not (an address, a slug, an image's file).
 */
export function typesetStrings<T>(value: T, lang: TypesetLanguage, notProse: ReadonlySet<string>, key = ""): T {
  if (typeof value === "string") return (notProse.has(key) ? value : typeset(value, lang)) as T;
  if (Array.isArray(value)) return value.map((entry) => typesetStrings(entry, lang, notProse, key)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, typesetStrings(v, lang, notProse, k)])) as T;
  return value;
}
