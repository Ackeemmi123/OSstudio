/**
 * The privacy promise for a prospect's free draft (axivo.fi/tietosuoja): the AI
 * gets only the public content of the company's website, never the contact
 * person's name, e-mail address or phone number.
 *
 * Three layers, all before the model is called:
 * 1. Only public web page sources go in: no call notes, no brief values (they
 *    hold the recorded contact person), no kept files, and no contact person
 *    in the client line.
 * 2. Each page's text is redacted: every e-mail address and phone number, the
 *    recorded contact person's name, and any person's name in a contact role
 *    (next to a role word such as "yhteyshenkilö", "VD" or "owner", or on the
 *    same line as an e-mail address or phone number).
 * 3. A gate reads the exact message the model would get and refuses when any
 *    e-mail address, phone number or recorded contact detail is still there.
 *
 * Kept on purpose: the business name and the business's street address and
 * opening hours. They are the company's own public facts, not the contact
 * person's, and a draft without them cannot show the business. When the
 * recorded contact person's name is part of the business name (a sole
 * trader named after the owner), the gate refuses and a person decides.
 * When in doubt a name is removed: the draft can ask who works there.
 */
import type { SourceDocument } from "@/lib/domain/types";
import type { SiteDraftInput } from "./site-draft";

/** Labels of sources read from a public web page (add-source-dialog and the draft-from-website flow). */
export const PUBLIC_WEB_PREFIXES = ["Webbsida: ", "Verkkosivu: ", "Web page: "] as const;

export function isPublicWebSource(source: Pick<SourceDocument, "label">): boolean {
  return PUBLIC_WEB_PREFIXES.some((prefix) => source.label.startsWith(prefix));
}

/** What the studio has recorded about the contact person; removed wherever it appears. */
export interface KnownContact {
  names: (string | null | undefined)[];
  emails: (string | null | undefined)[];
  phones?: (string | null | undefined)[];
}

export interface Redaction {
  text: string;
  removed: { emails: number; phones: number; names: number };
}

const EMAIL = /[\p{L}\p{N}._%+-]+\s*(?:@|\(at\)|\[at\]|\{at\}|\s+at\s+)\s*[\p{L}\p{N}-]+(?:\s*(?:\.|\(dot\)|\[dot\]|\s+dot\s+)\s*[\p{L}\p{N}-]+)*\s*(?:\.|\(dot\)|\[dot\])\s*[a-z]{2,}/giu;
/** International (+358 …, 00358 …) or national (0…) numbers, with spaces, hyphens or brackets; validated by digit count below. */
const PHONE = /(?:\+|\b00)\d[\d\s().\-–]{5,20}\d|\(?\b0\d{1,3}\)?[\s-]?\d[\d\s-]{3,14}\d/g;
const LETTER = "A-ZÅÄÖÜÉa-zåäöüéèçñ";
const UPPER = "A-ZÅÄÖÜÉ";
/** One capitalised word of a name, hyphenated parts allowed: "Anna-Liisa", "Testinen". */
const NAME_WORD = `[${UPPER}][${LETTER}'’]+(?:-[${UPPER}][${LETTER}'’]+)?`;
const NAME_2_3 = `${NAME_WORD}(?:[ \\t]+${NAME_WORD}){1,2}`;
const NAME_1_3 = `${NAME_WORD}(?:[ \\t]+${NAME_WORD}){0,2}`;

/** Labels and verbs that introduce whoever to contact: the next name, even a first name alone, is a contact person. */
const CONTACT_WORDS = [
  "yhteyshenkilö", "yhteyshenkilömme", "yhteyshenkilönä", "ota yhteyttä", "soita", "kysy", "lisätietoja antaa", "lisätiedot",
  "kontaktperson", "kontakta", "ring", "fråga efter", "mer information ger", "kontakt",
  "contact person", "contact", "call", "ask for", "speak to", "talk to",
];
/** Roles: a full name next to one is a person in a contact role. */
const ROLE_WORDS = [
  "omistaja", "yrittäjä", "toimitusjohtaja", "perustaja", "johtaja", "myyntipäällikkö", "päällikkö", "vastaava", "esihenkilö",
  "kirjanpitäjä", "tilintarkastaja", "fysioterapeutti", "hieroja", "osteopaatti", "leipuri", "leipurimestari", "kondiittori", "kokki", "keittiömestari",
  "ägare", "vd", "verkställande direktör", "grundare", "företagare", "chef", "ansvarig", "bokförare", "revisor", "fysioterapeut", "massör", "bagare", "konditor", "kock",
  "owner", "founder", "co-founder", "ceo", "managing director", "director", "manager", "partner", "accountant", "auditor", "physiotherapist", "therapist", "baker", "chef",
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A word list as a pattern that ignores case only in the words, so a name must still be capitalised. */
const ci = (w: string) => [...w].map((c) => (c.toLowerCase() !== c.toUpperCase() ? `[${c.toLowerCase()}${c.toUpperCase()}]` : escape(c))).join("");
const words = (list: string[]) => list.map((w) => ci(w).replace(/\s+/g, "[ \\t]+")).join("|");
/** Word edges that know Nordic letters (\b does not). */
const START = `(?<![${LETTER}])`;
const END = `(?![${LETTER}])`;
const CONTACT_THEN_NAME = new RegExp(`(${START}(?:${words(CONTACT_WORDS)})${END}[ \\t:,–-]*(?:(?:on|är|is|to|med|with|till)[ \\t]+)?)(${NAME_1_3})${END}`, "gu");
const ROLE_THEN_NAME = new RegExp(`(${START}(?:${words(ROLE_WORDS)})${END}[ \\t:,–-]*(?:(?:on|är|is)[ \\t]+)?)(${NAME_2_3})${END}`, "gu");
const NAME_THEN_ROLE = new RegExp(`${START}(${NAME_2_3})([ \\t]*[,–(-]?[ \\t]*(?:${START}(?:${words(ROLE_WORDS)})${END}))`, "gu");
const NAME_ANYWHERE = new RegExp(`${START}(${NAME_1_3})${END}`, "gu");

/** Capitalised words that start a sentence after "call –" or "kontakt:" and are never a name. */
const NOT_A_NAME = /^(?:We|You|Our|Us|The|This|It|I|Vi|Du|Ni|Oss|Vår|Det|Den|Me|Te|Meillä|Meille|Meihin|Sinä|Hän|Han|Hon|Tämä|Se)(?![A-Za-zÅÄÖåäö])/;

/** What is left of a contact line once its details are gone: labels only. */
const LABEL_ONLY = /^(?:(?:puh|puhelin|tel|tfn|telefon|phone|mobile|gsm|e-?mail|e-post|sähköposti|s-posti|yhteyshenkilö|kontaktperson|contact|kontakt|tilaukset|orders|general enquiries|ring oss|soita meille|call us)[.:]?[\s·|,–-]*)+$/iu;

function digits(s: string) {
  return s.replace(/\D/g, "");
}

/** A phone-shaped match that is really a time span ("09.00–17.00") or a date is not a phone number. */
function isPhone(match: string): boolean {
  const n = digits(match).length;
  if (n < 7 || n > 15) return false;
  if (/\d{1,2}[.:]\d{2}\s*[–-]\s*\d{1,2}[.:]\d{2}/.test(match)) return false;
  if (/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(match.trim())) return false;
  return true;
}

function nameParts(name: string): string[] {
  return name.split(/[\s,]+/).map((p) => p.trim()).filter((p) => p.length >= 3);
}

/** Words of the business name, which may stay even when capitalised next to contact details. */
function businessWords(businessName: string): Set<string> {
  return new Set(businessName.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

/**
 * Removes e-mail addresses, phone numbers and people's names in a contact role
 * from one source's text. The business name stays, and so does a street
 * address (a capitalised word followed by a number) and the town after a
 * postal code.
 */
export function redactContacts(text: string, options: { businessName: string; known?: KnownContact }): Redaction {
  const removed = { emails: 0, phones: 0, names: 0 };
  const keep = businessWords(options.businessName);
  const isBusiness = (name: string) => name.toLocaleLowerCase().split(/\s+/).every((w) => keep.has(w));

  // The recorded contact person, wherever the name appears: full name, then each part, inflected forms too ("Annalle").
  const knownNames = (options.known?.names ?? [])
    .flatMap((name) => (name?.trim() ? [name.trim(), ...nameParts(name)] : []))
    .map((part) => new RegExp(`${START}${escape(part)}[${LETTER}]*`, "giu"));
  const knownEmails = (options.known?.emails ?? []).flatMap((email) => (email?.trim() ? [email.trim()] : []));

  // Line by line: a line with an e-mail address or phone number is a contact line, and every name on it goes.
  const lines = text.split("\n").flatMap((original) => {
    let line = original;
    let contactLine = false;
    const drop = () => {
      removed.names++;
      return "";
    };
    for (const pattern of knownNames) line = line.replace(pattern, drop);
    for (const email of knownEmails) line = line.split(email).join("");
    line = line.replace(EMAIL, () => {
      removed.emails++;
      contactLine = true;
      return "";
    });
    line = line.replace(PHONE, (match) => {
      if (!isPhone(match)) return match;
      removed.phones++;
      contactLine = true;
      return "";
    });
    line = line.replace(CONTACT_THEN_NAME, (all: string, lead: string, found: string) => (isBusiness(found) || NOT_A_NAME.test(found) ? all : (drop(), lead)));
    line = line.replace(ROLE_THEN_NAME, (all: string, lead: string, found: string) => (isBusiness(found) ? all : (drop(), lead)));
    line = line.replace(NAME_THEN_ROLE, (all: string, found: string, role: string) => (isBusiness(found) ? all : (drop(), role)));
    if (contactLine) {
      line = line.replace(NAME_ANYWHERE, (found: string, _n: string, at: number, whole: string) => {
        if (isBusiness(found)) return found;
        const before = whole.slice(0, at);
        const after = whole.slice(at + found.length);
        // A street ("Testikatu 5") or a town after its postal code ("00100 Helsinki") is the business's address.
        if (/^[ \t]+\d/.test(after) || /\d{5}[ \t]+$/.test(before)) return found;
        // One capitalised word that starts a line or a sentence ("Owner and …", "Puh.") is not a name by itself.
        if (!/\s/.test(found) && /(?:^|[.!?:][ \t]+)[-•·*\s]*$/.test(before)) return found;
        return drop();
      });
    }
    if (line === original) return [line];
    const tidy = line
      .replace(/\(\s*\)|\[\s*\]|<\s*>/g, "")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\s+([,.;:])/g, "$1")
      .replace(/([,;:])(?:\s*[,;:])+/g, "$1")
      .trim();
    // A changed line left with only a label ("Puh.", "E-post:", "Yhteyshenkilö:") or punctuation says nothing.
    const bare = tidy.replace(/^[-•·|*\s]+/, "").replace(/[\s,.;:|•·–—-]+$/, "");
    if (!bare || /:$/.test(tidy) || !/\s/.test(bare) || LABEL_ONLY.test(bare)) return [];
    return [tidy];
  });
  return { text: lines.join("\n"), removed };
}

/**
 * The website draft's input for a prospect: only public web page sources,
 * redacted, with no contact person, no brief and no files. The business name
 * and its website address are what the client line holds.
 */
export function publicOnlyDraftInput(client: { name: string; website: string | null; contactPerson: string | null; email: string | null }, sources: SourceDocument[], projectType: SiteDraftInput["projectType"], phones: string[] = []): { input: SiteDraftInput; removed: Redaction["removed"]; left: number } {
  const known: KnownContact = { names: [client.contactPerson], emails: [client.email], phones };
  const removed = { emails: 0, phones: 0, names: 0 };
  const web = sources.filter(isPublicWebSource);
  const redacted = web.map((source) => {
    const r = redactContacts(source.content, { businessName: client.name, known });
    removed.emails += r.removed.emails;
    removed.phones += r.removed.phones;
    removed.names += r.removed.names;
    return { id: source.id, label: source.label, type: source.type, content: r.text };
  });
  return {
    input: { client: { name: client.name, contactPerson: null, website: client.website }, projectType, brief: [], sources: redacted, files: [] },
    removed,
    left: sources.length - web.length,
  };
}

export interface Leak {
  kind: "email" | "phone" | "contact_person" | "contact_email" | "contact_phone" | "contact_role";
  sample: string;
}

/**
 * The gate: what in a text (the exact message the model would get) still
 * looks like a contact person's details. Empty when it is safe to send.
 * The sample is masked, so a refusal never repeats the detail it found.
 */
export function findLeaks(message: string, known: KnownContact, businessName: string): Leak[] {
  const leaks: Leak[] = [];
  const mask = (s: string) => `${s.slice(0, 2)}…(${s.length})`;
  for (const m of message.match(EMAIL) ?? []) leaks.push({ kind: "email", sample: mask(m) });
  for (const m of message.match(PHONE) ?? []) if (isPhone(m)) leaks.push({ kind: "phone", sample: mask(m) });
  const lower = message.toLocaleLowerCase();
  const business = businessName.toLocaleLowerCase();
  for (const name of known.names) {
    if (!name?.trim()) continue;
    for (const part of [name.trim(), ...nameParts(name)]) {
      const p = part.toLocaleLowerCase();
      if (new RegExp(`(?<![${LETTER}])${escape(p)}`, "iu").test(lower) || business.includes(p)) leaks.push({ kind: "contact_person", sample: mask(part) });
    }
  }
  for (const email of known.emails) if (email?.trim() && lower.includes(email.trim().toLocaleLowerCase())) leaks.push({ kind: "contact_email", sample: mask(email) });
  for (const phone of known.phones ?? []) {
    const d = phone ? digits(phone) : "";
    if (d.length >= 7 && digits(message).includes(d.slice(-7))) leaks.push({ kind: "contact_phone", sample: mask(phone!) });
  }
  const keep = businessWords(businessName);
  for (const pattern of [new RegExp(ROLE_THEN_NAME.source, "gu"), new RegExp(CONTACT_THEN_NAME.source, "gu")]) {
    for (const m of message.matchAll(pattern)) {
      const name = m[2];
      if (!NOT_A_NAME.test(name) && !name.toLocaleLowerCase().split(/\s+/).every((w) => keep.has(w))) leaks.push({ kind: "contact_role", sample: mask(name) });
    }
  }
  return leaks;
}
