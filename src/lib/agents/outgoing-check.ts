/**
 * The final check before a prospect's draft goes to the AI: reads the exact
 * message the model would get and refuses when anything in it still looks
 * like a person's contact details.
 *
 * Deliberately independent of the redaction (public-only.ts): it imports none
 * of its patterns. It first flattens the text the way a reader would see it
 * (compatibility forms, invisible characters, look-alike letters and digits),
 * then looks for shapes rather than formats: any "@", any bracketed or spelled
 * "at", a run of seven or more digits across any separators, digits spelled out
 * as words, letters spelled out one by one, words mixing alphabets, and any
 * capitalised common first name (the shared list in first-names.ts is data).
 *
 * It says which kinds of detail it found and how many, never the detail
 * itself, so a refusal can be logged and shown without repeating it.
 */
import { firstNameTier, foldName } from "./first-names";

export type FindingKind = "email" | "phone" | "name" | "name_in_business_name" | "contact_person" | "hidden_text";

export interface OutgoingCheck {
  ok: boolean;
  found: Partial<Record<FindingKind, number>>;
}

export interface CheckOptions {
  businessName: string;
  /** The business's own site. Checked like any other address: no exemption. */
  website?: string | null;
  /** What the studio has recorded about the contact person. */
  known?: { names?: (string | null | undefined)[]; emails?: (string | null | undefined)[]; phones?: (string | null | undefined)[] };
}

const TLD = "fi|se|ax|com|net|org|eu|io|info|nu|dk|no|de|uk|ee|co|me|biz|app|dev|online|site|shop|store|tech|xyz|cloud|email|example|test|invalid|local";
const DOTS = "(?:\\.|\\s(?:dot|piste|punkt|pkt)\\s|[(\\[{]\\s*(?:\\.|dot|piste|punkt|pkt)\\s*[)\\]}])";
const NUMBER_WORD = "nolla|yksi|kaksi|kolme|neljä|viisi|kuusi|seitsemän|kahdeksan|yhdeksän|noll|ett|en|två|tre|fyra|fem|sex|sju|åtta|nio|zero|oh|one|two|three|four|five|six|seven|eight|nine";
const WEEK_AND_LABELS = new Set(
  (
    "ma ti ke to pe la su mån tis ons tors fre lör sön mon tue wed thu fri sat sun maanantai tiistai keskiviikko torstai perjantai lauantai sunnuntai " +
    "måndag tisdag onsdag torsdag fredag lördag söndag monday tuesday wednesday thursday friday saturday sunday arkisin " +
    "puh puhelin tel tfn telefon phone mobile gsm email e-post sähköposti osoite adress address avoinna suljettu stängt closed öppet open aukioloajat öppettider hours klo kl"
  ).split(" "),
);
const LOOK_ALIKE: Record<string, string> = {
  а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ј: "j", ѕ: "s", һ: "h", ԁ: "d", ӏ: "l",
  А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", Х: "X", У: "Y", І: "I", Ј: "J", Ѕ: "S",
  α: "a", ο: "o", ρ: "p", ν: "v", ι: "i", κ: "k", τ: "t", υ: "u",
  Α: "A", Β: "B", Ε: "E", Ζ: "Z", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P", Τ: "T", Υ: "Y", Χ: "X",
};

/** The text a reader sees: compatibility forms folded and format characters (zero-width, bidi, soft hyphen) gone. */
function flatten(text: string): string {
  return text.normalize("NFKC").replace(/\p{Cf}/gu, "");
}


/**
 * Checks the exact message. `found` counts each kind; `ok` is true only when
 * nothing was found.
 */
export function checkOutgoing(message: string, options: CheckOptions): OutgoingCheck {
  const found: OutgoingCheck["found"] = {};
  const add = (kind: FindingKind, n = 1) => {
    if (n > 0) found[kind] = (found[kind] ?? 0) + n;
  };
  // The source ids are the studio's own record ids (with digits), not content.
  const text = flatten(message).replace(/<source id="[^"\n]*"/g, '<source id=""');

  // Hidden text: words mixing alphabets, Cyrillic or Greek words, digits from other scripts, letters spelled out.
  for (const word of text.match(/[\p{L}\p{M}]{2,}/gu) ?? []) {
    const latin = /\p{Script=Latin}/u.test(word);
    const lookAlike = /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(word);
    const other = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(word);
    if (lookAlike || (latin && other)) add("hidden_text");
  }
  if (/[^\P{Nd}0-9]/u.test(text)) add("hidden_text");
  add("hidden_text", text.match(/(?<![\p{L}\p{N}])(?:\p{L}[\s.·_\-]){3,}\p{L}(?![\p{L}\p{N}])/gu)?.length ?? 0);

  // What the hidden text would say if read as plain Latin, for the checks below.
  const plain = text.replace(/[Ͱ-ϿЀ-ԯ]/gu, (ch) => LOOK_ALIKE[ch] ?? ch);
  const lower = plain.toLowerCase();

  // E-mail addresses: any "@", any bracketed or spelled "at", and " at " before a domain.
  add("email", lower.match(/@|&commat;|&#0*64;|&#x0*40;/g)?.length ?? 0);
  add("email", lower.match(/[(\[{<]\s*(?:at|ät|et)\s*[)\]}>]/gu)?.length ?? 0);
  add("email", lower.match(/(?<!\p{L})(?:miuku(?:mauku)?|kissanhäntä|snabel-?a|arroba)(?!\p{L})/gu)?.length ?? 0);
  add("email", lower.match(new RegExp(`[(\\[{<]\\s*[aä]\\s*[)\\]}>]\\s*[\\p{L}\\p{N}-]+\\s*${DOTS}`, "gu"))?.length ?? 0);
  add("email", lower.match(new RegExp(`[\\p{L}\\p{N}._-]\\s+(?:at|ät)\\s+[\\p{L}\\p{N}-]+(?:(?:\\.|\\s(?:dot|piste|punkt|pkt)\\s)[\\p{L}\\p{N}-]+)*?(?:\\.|\\s(?:dot|piste|punkt|pkt)\\s)(?:${TLD})(?![\\p{L}\\p{N}])`, "gu"))?.length ?? 0);

  // Phone numbers: seven or more digits across any separators, once hours, dates, year spans and postal codes are set aside.
  const digits = plain
    .replace(/(?<![\p{L}\p{N}])(?=[0-9OoIl]*[0-9])[0-9OoIl]{2,}(?![\p{L}\p{N}])/gu, (t) => t.replace(/[Oo]/g, "0").replace(/[Il]/g, "1"))
    .replace(/(?<![0-9.:])(?:[01]?[0-9]|2[0-3])(?:[.:][0-5][0-9]\s*[-–—‐‑‒−]\s*(?:[01]?[0-9]|2[0-3])(?:[.:][0-5][0-9])?|\s*[-–—‐‑‒−]\s*(?:[01]?[0-9]|2[0-3])[.:][0-5][0-9])(?![0-9]|[.:][0-9])/gu, " hours ")
    .replace(/(?<![0-9.])(?:[0-2]?[0-9]|3[01])\.(?:0?[1-9]|1[0-2])\.(?:19|20)[0-9]{2}(?![0-9])/gu, " date ")
    .replace(/(?<![0-9])(?:1[89]|20)[0-9]{2}\s*[-–—‐‑‒−]\s*(?:(?:1[89]|20)[0-9]{2}|[0-9]{2})(?![0-9])/gu, " years ")
    .replace(/(?<![0-9+])([0-9]{5})(?=[ \t]+\p{Lu})/gu, (code, _c: string, at: number, whole: string) => (/(?:\+|(?<![0-9])0)[^\p{L}\p{Sc},%]*$/u.test(whole.slice(0, at)) ? code : " postcode "));
  const runs = digits.match(/(?:\+|(?<![0-9])00)?[0-9](?:(?:[^\p{L}\p{N}\p{Sc},%]{1,8}|,(?=[0-9]{3}))?[0-9])*/gu) ?? [];
  for (const run of runs) if ((run.match(/[0-9]/g)?.length ?? 0) >= 7) add("phone");
  add("phone", lower.match(new RegExp(`(?<!\\p{L})(?:(?:${NUMBER_WORD})[\\s,.\\-–]+){6,}(?:${NUMBER_WORD})(?!\\p{L})`, "gu"))?.length ?? 0);

  // The recorded contact person: any part of the name at a word start, the e-mail address or its name part, the phone number's last seven digits.
  const known = options.known ?? {};
  const businessLower = options.businessName.toLowerCase();
  for (const name of known.names ?? []) {
    for (const part of (name ?? "").split(/[\s,]+/).filter((p) => p.trim().length >= 3)) {
      const p = part.toLowerCase();
      if (new RegExp(`(?<!\\p{L})${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u").test(lower) || businessLower.includes(p)) add("contact_person");
    }
  }
  for (const email of known.emails ?? []) {
    const e = (email ?? "").trim().toLowerCase();
    if (!e) continue;
    const local = e.split("@")[0];
    if (lower.includes(e) || (local.length >= 4 && lower.includes(local))) add("contact_person");
  }
  for (const phone of known.phones ?? []) {
    const d = (phone ?? "").replace(/[^0-9]/g, "");
    if (d.length >= 7 && runs.some((run) => run.replace(/[^0-9]/g, "").includes(d.slice(-7)))) add("contact_person");
  }

  // People's names. The business name may stay, but not when it holds a person's first name.
  const phrase = options.businessName.replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  if ((phrase.match(/\p{L}+/gu) ?? []).some((w) => firstNameTier(w) === "name")) add("name_in_business_name");
  const withoutBusiness = phrase.length >= 3 ? plain.replace(new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"), "giu"), " ") : plain;
  const tokens = [...withoutBusiness.matchAll(/\p{L}+/gu)].flatMap((m) =>
    m[0].split(/(?<=\p{Ll})(?=\p{Lu})/u).map((t, i, all) => ({ t, end: m.index! + all.slice(0, i + 1).join("").length })),
  );
  tokens.forEach(({ t, end }, i) => {
    if (!/^\p{Lu}/u.test(t)) return;
    const tier = firstNameTier(t);
    if (tier === "name") return add("name");
    const next = tokens[i + 1];
    if (tier === "also_word" && next && /^\p{Lu}/u.test(next.t) && /^[ \t]+$/.test(withoutBusiness.slice(end, next.end - next.t.length)) && !WEEK_AND_LABELS.has(next.t.toLowerCase())) {
      if (!/[0-9][ \t]*$/.test(withoutBusiness.slice(0, end - t.length))) add("name");
    }
  });
  // Names hidden in web addresses, the business's own site included: a site named after a person is that person's name.
  for (const m of withoutBusiness.matchAll(/(?:https?:\/\/)?((?:[\p{L}\p{N}-]+\.)+[\p{L}]{2,})(\/[^\s"<>]*)?/gu)) {
    const host = m[1].toLowerCase().replace(/^www\./, "");
    const labels = [...host.split(/[.\-_]/), ...(m[2] ?? "").toLowerCase().split(/[^\p{L}]+/u)];
    if (labels.some((label) => (label.length >= 3 && firstNameTier(foldName(label)) === "name") || runTogetherName(foldName(label)))) add("name");
  }

  return { ok: Object.keys(found).length === 0, found };
}

/** A listed first name followed by a surname-like ending in one word ("pekkavirtanen", "annasvensson"). Its own rule, not the redaction's. */
function runTogetherName(word: string): boolean {
  for (let cut = 3; cut <= word.length - 4; cut += 1) {
    if (firstNameTier(word.slice(0, cut)) === "name" && /(?:nen|sen|sson|son|berg|lund|qvist|kvist|ström|strom|holm|gren)$/u.test(word.slice(cut))) return true;
  }
  return false;
}

const KIND_WORDS: Record<FindingKind, [string, string]> = {
  email: ["an e-mail address", "e-mail addresses"],
  phone: ["a phone number or other long number", "phone numbers or other long numbers"],
  name: ["a person's name", "people's names"],
  name_in_business_name: ["a person's first name in the business name", "people's first names in the business name"],
  contact_person: ["the recorded contact person's details", "the recorded contact person's details"],
  hidden_text: ["text written to hide what it says (letters spelled out, look-alike alphabets)", "pieces of text written to hide what they say (letters spelled out, look-alike alphabets)"],
};

/** "2 e-mail addresses and a person's name": the kinds found, never the details. */
export function describeFindings(found: OutgoingCheck["found"]): string {
  const parts = (Object.entries(found) as [FindingKind, number][]).map(([kind, n]) => (n === 1 ? KIND_WORDS[kind][0] : `${n} ${KIND_WORDS[kind][1]}`));
  if (parts.length <= 1) return parts[0] ?? "nothing";
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
