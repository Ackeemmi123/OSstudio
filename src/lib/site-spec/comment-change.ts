/**
 * From a comment on a review link to a change in the spec. The comment names
 * a page ("/meista/") and the element the client clicked ("h2: Mitä teemme");
 * this finds the texts it can be about, asks the model for edits in a small
 * shape, checks every edit against the spec, and shows each as before and
 * after. Nothing changes until a person presses Apply: then the change is
 * written into the spec only where the text is still what the proposal read.
 *
 * What the model reads: the texts of the commented page, the business's own
 * details wherever they stand (contact text with phone and e-mail, address,
 * opening hours, booking address, name, the shop's seller), and every other
 * language's version of each of these.
 *
 * Edits the model can propose:
 * - set: a text it was given gets a whole new wording;
 * - replace: words inside a text are swapped for others, in one text or, with
 *   path "*", in every text of the site ("also on the next page");
 * - list: a list section's items become a simple list of short lines, in each
 *   language the list has.
 *
 * The checks (all before anyone sees the proposal):
 * - an edit may add a name, number, e-mail or web address only when the text
 *   it replaces (in any language) or the comment says it (invented-facts.ts);
 * - the spec must still pass its schema with its limits;
 * - a changed text's other languages are changed in the same proposal, or
 *   shown as left out of date; Apply marks those out of date (outdated.ts),
 *   which blocks approval until a person updates or confirms them.
 */
import { z } from "zod";
import { SITE_LOCALE_LABELS, type SiteLocale } from "./catalog";
import { inventedFacts, inventedReason, siteWords, type SiteWords } from "./invented-facts";
import { markOutdated, outdatedSiblings, pruneOutdated, textAt } from "./outdated";
import { localeOfPath } from "./paths";
import type { LocalizedText, SiteSpec } from "./schema";
import { visibleTexts } from "./texts";
import { parseSiteSpec } from "./validate";

export const COMMENT_CHANGE_LIMITS = {
  /** Texts of the commented page sent to the model, before the business's details and other languages. */
  texts: 60,
  /** Texts changed per comment, each in every language it has. */
  edits: 8,
  /** Edits read from one answer: a text in each of three languages, twice over. */
  answerEdits: 48,
  /** Lines in a simple list (a features section holds at most 12 items). */
  listLines: 12,
  /** Characters of one list line (an item title holds 80). */
  listLine: 80,
  /** Characters of the reply shown to the client. */
  reply: 600,
} as const;

/** The comment as the review bar stored it. */
export interface ReviewNote {
  page: string;
  target: string;
  body: string;
  author: string;
}

export interface CommentChangeText {
  path: string;
  /** "Home › Hero: the heading". */
  where: string;
  text: string;
  /** The element the client clicked. */
  commented: boolean;
  /** A list section: its items, one per line. */
  list?: boolean;
  /** One of the business's own details, shown in the contact details and footer of every page. */
  business?: boolean;
  /** The text's language. Absent for a text written once for every language, such as a name. */
  lang?: SiteLocale;
  /** Another language's version: the path of the text it translates. */
  translationOf?: string;
}

export interface CommentChangeInput {
  comment: ReviewNote;
  /** The site's main language, by name. */
  language: string;
  /** Every language of the site, by name, the main one first. Absent in proposals made before languages were sent. */
  languages?: string[];
  texts: CommentChangeText[];
}

/* -------------------------------------------------------------------------- */
/* Which texts a comment can be about                                         */
/* -------------------------------------------------------------------------- */

const norm = (value: string) => value.replace(/\s+/g, " ").trim().toLocaleLowerCase("fi");

/** The spec page a review-link address shows, and the language it is in. Null when no page has that address. */
export function pageFor(spec: SiteSpec, address: string): { index: number; locale: SiteSpec["locales"]["default"] } | null {
  const segments = address.split(/[?#]/)[0].split("/").filter(Boolean);
  let locale = spec.locales.default;
  const first = segments[0] as SiteSpec["locales"]["default"] | undefined;
  if (first && first !== locale && spec.locales.available.includes(first)) {
    locale = first;
    segments.shift();
  }
  if (!segments.length) {
    const home = spec.pages.findIndex((page) => !Object.values(page.slug).some(Boolean));
    return { index: home >= 0 ? home : 0, locale };
  }
  const index = spec.pages.findIndex((page) => page.slug[locale] === segments[0]);
  if (index >= 0) return { index, locale };
  const any = spec.pages.findIndex((page) => Object.values(page.slug).includes(segments[0]));
  return any >= 0 ? { index: any, locale } : null;
}

/** The words the client clicked: "h2: Mitä teemme" → "mitä teemme". */
function clickedWords(target: string): string {
  const match = /^[a-z][a-z0-9]*: ([\s\S]*)$/.exec(target.trim());
  return norm(match ? match[1] : target);
}

const LIST_KINDS = new Set(["features"]);

type FeaturesSection = Extract<SiteSpec["pages"][number]["sections"][number], { kind: "features" }>;

function listSectionOf(spec: SiteSpec, path: string): FeaturesSection | undefined {
  const match = /^pages\.(\d+)\.sections\.(\d+)\./.exec(path);
  const section = match ? spec.pages[Number(match[1])]?.sections[Number(match[2])] : undefined;
  return section && LIST_KINDS.has(section.kind) && section.kind === "features" ? section : undefined;
}

/** A list's path in one language: "pages.0.sections.1.items.fi". Not a path into the spec: the items hold the languages. */
const listPath = (pi: number, si: number, locale: SiteLocale) => `pages.${pi}.sections.${si}.items.${locale}`;
const itemsPathOf = (path: string) => path.replace(/\.(?:en|sv|fi)$/, "");

/** A list's items in one language, one line each: the title, and its text after a dash. */
function listLines(spec: SiteSpec, path: string, locale: SiteLocale): string[] | null {
  const section = listSectionOf(spec, `${itemsPathOf(path)}.`);
  if (!section) return null;
  return section.items.map((item) => {
    const title = item.title[locale]?.trim() ?? "";
    const body = item.body[locale]?.trim() ?? "";
    return `${title}${body ? ` — ${body}` : ""}`;
  });
}

/** The languages a list has words in. */
function listLocales(spec: SiteSpec, path: string): SiteLocale[] {
  const section = listSectionOf(spec, `${itemsPathOf(path)}.`);
  if (!section) return [];
  return spec.locales.available.filter((locale) => section.items.some((item) => item.title[locale]?.trim() || item.body[locale]?.trim()));
}

interface Changeable {
  path: string;
  name: string;
  locale: SiteLocale | null;
  text: string;
}

/** Every text an edit may reach: what a visitor reads, and the booking address, which is a detail but not a text. */
function changeableTexts(spec: SiteSpec): Changeable[] {
  const texts: Changeable[] = visibleTexts(spec);
  spec.pages.forEach((page, p) =>
    page.sections.forEach((section, s) => {
      if (section.kind === "contact" && section.bookingUrl?.trim()) texts.push({ path: `pages.${p}.sections.${s}.bookingUrl`, name: `${page.title[spec.locales.default] || `Page ${p + 1}`} › Contact: the booking address`, locale: null, text: section.bookingUrl.trim() });
    }),
  );
  return texts;
}

/**
 * The business's own details, wherever they stand, in one language: the contact sections' text (which holds the
 * phone number and e-mail address), address, opening hours and booking address, the site's name and the shop's
 * seller. Empty ones too, so a comment can add opening hours that were not there.
 */
function businessTexts(spec: SiteSpec, locale: SiteLocale): Changeable[] {
  const out: Changeable[] = [];
  const name = (path: string, fallback: string) => visibleTexts(spec).find((t) => t.path === path)?.name ?? fallback;
  const localized = (value: LocalizedText | undefined, base: string, what: string) => out.push({ path: `${base}.${locale}`, name: name(`${base}.${locale}`, what), locale, text: value?.[locale]?.trim() ?? "" });
  localized(spec.seo.siteName, "seo.siteName", "The site name");
  spec.pages.forEach((page, p) =>
    page.sections.forEach((section, s) => {
      if (section.kind !== "contact") return;
      const base = `pages.${p}.sections.${s}`;
      const where = `${page.title[locale] || page.title[spec.locales.default] || `Page ${p + 1}`} › Contact`;
      localized(section.body, `${base}.body`, `${where}: text`);
      localized(section.address, `${base}.address`, `${where}: address`);
      localized(section.hours, `${base}.hours`, `${where}: opening hours`);
      out.push({ path: `${base}.bookingUrl`, name: `${where}: the booking address`, locale: null, text: section.bookingUrl?.trim() ?? "" });
    }),
  );
  if (spec.shop) {
    out.push({ path: "shop.legalName", name: "The seller's legal name", locale: null, text: spec.shop.legalName.trim() });
    out.push({ path: "shop.businessId", name: "The seller's business ID", locale: null, text: spec.shop.businessId.trim() });
    localized(spec.shop.deliveryNote, "shop.deliveryNote", "The shop's delivery note");
  }
  return out;
}

const multilingual = (spec: SiteSpec) => spec.locales.available.length > 1;
const withLanguage = (spec: SiteSpec, where: string, locale: SiteLocale | null | undefined) => (multilingual(spec) && locale ? `${where} (${SITE_LOCALE_LABELS[locale]})` : where);

/** What the model gets: the comment, the texts of its page with the clicked one marked, the business's details, and their other languages. */
export function commentChangeInput(spec: SiteSpec, comment: ReviewNote, language: string): CommentChangeInput {
  const page = pageFor(spec, comment.page);
  const prefix = page ? `pages.${page.index}.` : "pages.";
  const locale = page?.locale ?? spec.locales.default;
  const words = clickedWords(comment.target).replace(/…$/, "");
  const clicked = (text: string) => Boolean(words) && norm(text).startsWith(words.slice(0, 60));
  const texts: CommentChangeText[] = [];
  for (const text of visibleTexts(spec)) {
    if (!text.path.startsWith(prefix)) continue;
    if (text.locale && text.locale !== locale) continue;
    // A list item's own texts go in as the list below.
    if (/\.sections\.\d+\.items\.\d+\./.test(text.path) && listSectionOf(spec, text.path)) continue;
    texts.push({ path: text.path, where: text.name, text: text.text, commented: clicked(text.text), ...(text.locale ? { lang: text.locale } : {}) });
  }
  spec.pages.forEach((p, pi) => {
    if (page && pi !== page.index) return;
    p.sections.forEach((section, si) => {
      if (section.kind !== "features") return;
      const path = listPath(pi, si, locale);
      const lines = listLines(spec, path, locale) ?? [];
      const heading = section.heading[locale]?.trim() ?? "";
      texts.push({ path, where: `${heading || "A list"}: the list`, text: lines.map((line) => `• ${line}`).join("\n"), commented: clicked(heading), list: true, lang: locale });
    });
  });
  // The business's details, from any page: marked where they are already in, added where not.
  const business = businessTexts(spec, locale);
  for (const detail of business) {
    const already = texts.find((t) => t.path === detail.path);
    if (already) already.business = true;
    else texts.push({ path: detail.path, where: detail.name, text: detail.text, commented: false, business: true, ...(detail.locale ? { lang: detail.locale } : {}) });
  }
  // The clicked text first (a list before its own heading), then the business's details, so a long page never pushes them out.
  const rank = (t: CommentChangeText) => (t.commented ? (t.list ? 3 : 2) : t.business ? 1 : 0);
  texts.sort((a, b) => rank(b) - rank(a));
  const kept = texts.slice(0, COMMENT_CHANGE_LIMITS.texts + business.length);

  // Each text's other languages, right after it, so a change can be made in all of them.
  const all: CommentChangeText[] = [];
  for (const text of kept) {
    all.push({ ...text, where: withLanguage(spec, text.where, text.lang) });
    if (!text.lang) continue;
    for (const other of spec.locales.available) {
      if (other === text.lang) continue;
      const path = `${text.path.slice(0, -text.lang.length)}${other}`;
      const translated = text.list ? (listLocales(spec, path).includes(other) ? (listLines(spec, path, other) ?? []).map((line) => `• ${line}`).join("\n") : "") : (textAt(spec, path)?.trim() ?? "");
      if (!translated) continue;
      all.push({ path, where: withLanguage(spec, text.where, other), text: translated, commented: false, lang: other, translationOf: text.path, ...(text.list ? { list: true } : {}), ...(text.business ? { business: true } : {}) });
    }
  }
  const languages = [spec.locales.default, ...spec.locales.available.filter((l) => l !== spec.locales.default)].map((l) => SITE_LOCALE_LABELS[l]);
  return { comment, language, languages, texts: all };
}

/* -------------------------------------------------------------------------- */
/* What the model answers                                                     */
/* -------------------------------------------------------------------------- */

/** Kept small on purpose: four strings an edit, and a reply or a question. */
export const commentChangeModelOutput = z.object({
  edits: z.array(
    z.object({
      op: z.enum(["set", "replace", "list"]),
      /** A path from the request, or "*" for replace across the whole site. */
      path: z.string(),
      /** replace: the exact words to find. Otherwise "". */
      find: z.string(),
      /** set: the whole new text. replace: the words to put in. list: the new lines, one per line. */
      text: z.string(),
    }),
  ),
  /** To the client, in their language: what was changed. */
  reply: z.string(),
  /** When the comment is unclear: one question back, and no edits. */
  question: z.string(),
});
export type CommentChangeModelOutput = z.infer<typeof commentChangeModelOutput>;

/* -------------------------------------------------------------------------- */
/* A proposal: what would change, checked                                     */
/* -------------------------------------------------------------------------- */

export type ProposedChange =
  | { kind: "text"; path: string; where: string; before: string; after: string }
  /** `path` names the list in one language (…items.fi); `before` is each item's title and text, `after` the new lines. */
  | { kind: "list"; path: string; where: string; before: string[]; after: string[] };

/** A text in another language that the proposal leaves with its earlier wording; Apply marks it out of date. */
export interface StaleText {
  path: string;
  where: string;
  locale: SiteLocale;
  text: string;
  /** The language whose text the proposal changes. */
  changed: SiteLocale;
}

export interface CommentProposal {
  kind: "comment_change";
  changes: ProposedChange[];
  /** Other languages' texts left as they were. Absent in proposals made before languages were checked. */
  stale?: StaleText[];
  /** To the client, shown before Apply so a person can change it. */
  reply: string;
  /** The model's question when the comment was unclear. */
  question: string;
  /** Edits left out by the checks, and why. */
  dropped: { path: string; reason: string }[];
}

function readAt(root: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((at, key) => (at && typeof at === "object" ? (at as Record<string, unknown>)[key] : undefined), root);
}

/** Writes a text; an optional field not there yet (a contact section's opening hours, say) is made, never a list item. */
function writeAt(root: unknown, path: string, value: unknown) {
  const keys = path.split(".");
  const last = keys.pop()!;
  let at = root;
  for (const key of keys) {
    if (!at || typeof at !== "object") return;
    const record = at as Record<string, unknown>;
    if (record[key] === undefined && !Array.isArray(at) && !/^\d+$/.test(key)) record[key] = {};
    at = record[key];
  }
  if (at && typeof at === "object") (at as Record<string, unknown>)[last] = value;
}

/** A text as it stands now: "" for an optional field not there yet, null for anything that is not a text. */
function currentText(root: unknown, path: string): string | null {
  const value = readAt(root, path);
  return typeof value === "string" ? value : value === undefined ? "" : null;
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every replacement at once, longest words first, so one never runs inside another's result. */
function replaceAll(text: string, pairs: { find: string; text: string }[]): string {
  const sorted = [...pairs].sort((a, b) => b.find.length - a.find.length);
  const pattern = new RegExp(sorted.map((pair) => escape(pair.find)).join("|"), "g");
  return text.replace(pattern, (found) => sorted.find((pair) => pair.find === found)?.text ?? found);
}

const lineOf = (value: string) => value.replace(/^\s*(?:[•*\-–—]|\d+[.)])\s*/, "").trim();
/** Invisible characters (zero-width, soft hyphen, direction marks) never go into a text. */
const visible = (value: string) => value.replace(/\p{Cf}/gu, "");

/** Every language's version of a text as the spec has it now, or the text alone when it is written once for all. */
function fieldTexts(spec: SiteSpec, path: string): string[] {
  const locale = localeOfPath(path);
  if (!locale) return [textAt(spec, path) ?? ""];
  const base = path.slice(0, -locale.length - 1);
  return spec.locales.available.map((other) => textAt(spec, `${base}.${other}`) ?? "");
}

/** A list's every item, title and text, in every language. */
function listTexts(spec: SiteSpec, path: string): string[] {
  return spec.locales.available.flatMap((locale) => listLines(spec, path, locale) ?? []);
}

/** The site's names and ordinary words, for the fact check (invented-facts.ts). */
function wordsOf(spec: SiteSpec): SiteWords {
  const names: string[] = [];
  for (const page of spec.pages) for (const section of page.sections) if (section.kind === "team") for (const member of section.items) names.push(member.name);
  if (spec.shop) names.push(spec.shop.legalName);
  return siteWords(
    changeableTexts(spec).map((t) => t.text),
    names,
  );
}

/**
 * The model's edits, checked: each must point at a text the request gave (or
 * "*"), find words that are there, add no fact the comment does not state, and
 * leave a spec that still passes the schema with its limits.
 */
export function normalizeCommentChange(output: unknown, input: CommentChangeInput, spec: SiteSpec): CommentProposal {
  const parsed = commentChangeModelOutput.parse(output);
  const pageLocale = pageFor(spec, input.comment.page)?.locale ?? spec.locales.default;
  const given = new Map(input.texts.map((t) => [t.path, t]));
  const reachable = changeableTexts(spec);
  const names = new Map(reachable.map((t) => [t.path, withLanguage(spec, t.name, t.locale)]));
  const dropped: CommentProposal["dropped"] = [];
  const comment = input.comment.body;
  const site = wordsOf(spec);

  const texts = new Map<string, { before: string; set?: string; pairs: { find: string; text: string }[] }>();
  const lists = new Map<string, string[]>();
  for (const edit of parsed.edits.slice(0, COMMENT_CHANGE_LIMITS.answerEdits)) {
    const drop = (reason: string) => dropped.push({ path: edit.path, reason });
    const text = visible(edit.text);
    const find = visible(edit.find);
    if (edit.op === "list") {
      const target = given.get(edit.path);
      if (!target?.list || !localeOfPath(edit.path)) {
        drop("A simple list can only replace a list on the commented page.");
        continue;
      }
      const lines = text.split("\n").map(lineOf).filter(Boolean);
      if (!lines.length || lines.length > COMMENT_CHANGE_LIMITS.listLines || lines.some((line) => line.length > COMMENT_CHANGE_LIMITS.listLine)) {
        drop(`A simple list has 1 to ${COMMENT_CHANGE_LIMITS.listLines} lines of at most ${COMMENT_CHANGE_LIMITS.listLine} characters.`);
        continue;
      }
      lists.set(edit.path, lines);
      continue;
    }
    if (edit.op === "set") {
      const target = given.get(edit.path);
      const after = text.replace(/[ \t]+\n/g, "\n").trim();
      if (!target || target.list) {
        drop("It pointed at a text that is not on the commented page.");
        continue;
      }
      if (after === target.text) continue;
      const entry = texts.get(edit.path) ?? { before: target.text, pairs: [] };
      entry.set = after;
      texts.set(edit.path, entry);
      continue;
    }
    // replace
    if (!find.trim() || find === text) {
      drop("It had no words to find.");
      continue;
    }
    const where = edit.path === "*" ? reachable.map((t) => ({ path: t.path, text: t.text })) : given.has(edit.path) && !given.get(edit.path)!.list ? [{ path: edit.path, text: given.get(edit.path)!.text }] : [];
    const hits = where.filter((t) => t.text.includes(find));
    if (!hits.length) {
      drop(`The words "${find.slice(0, 60)}" are not in ${edit.path === "*" ? "any text of the site" : "that text"}.`);
      continue;
    }
    for (const hit of hits) {
      const entry = texts.get(hit.path) ?? { before: hit.text, pairs: [] };
      entry.pairs.push({ find, text });
      texts.set(hit.path, entry);
    }
  }

  let changes: ProposedChange[] = [];
  for (const [path, entry] of texts) {
    const start = entry.set ?? entry.before;
    const after = entry.pairs.length ? replaceAll(start, entry.pairs) : start;
    if (after === entry.before) continue;
    const invented = inventedFacts(after, fieldTexts(spec, path), comment, site);
    if (invented.length) {
      dropped.push({ path, reason: inventedReason(invented) });
      continue;
    }
    if (path.endsWith(".bookingUrl") && after && !/^https:\/\/[^\s]+$/.test(after)) {
      dropped.push({ path, reason: "A booking address must be a whole https address." });
      continue;
    }
    changes.push({ kind: "text", path, where: names.get(path) ?? given.get(path)?.where ?? path, before: entry.before, after });
  }

  // A list changes in every language it has, line for line, or not at all: a language left behind would keep the old list.
  const sections = new Map<string, string[]>();
  for (const path of lists.keys()) sections.set(itemsPathOf(path), [...(sections.get(itemsPathOf(path)) ?? []), path]);
  for (const [items, paths] of sections) {
    const needed = listLocales(spec, items);
    const missing = needed.filter((locale) => !paths.includes(`${items}.${locale}`));
    const counts = new Set(paths.map((path) => lists.get(path)!.length));
    const invented = paths.flatMap((path) => inventedFacts(lists.get(path)!.join("\n"), listTexts(spec, items), comment, site));
    const reason = missing.length
      ? `A simple list on a site in several languages needs its lines in each of them; ${missing.map((locale) => SITE_LOCALE_LABELS[locale]).join(" and ")} had none.`
      : counts.size > 1
        ? "A simple list needs the same number of lines in each language."
        : invented.length
          ? inventedReason(invented)
          : null;
    if (reason) {
      for (const path of paths) dropped.push({ path, reason });
      continue;
    }
    for (const path of paths) {
      const locale = localeOfPath(path)!;
      changes.push({ kind: "list", path, where: given.get(path)?.where ?? path, before: listLines(spec, path, locale) ?? [], after: lists.get(path)! });
    }
  }

  // What the schema says, with its limits: an edit that breaks it is left out, and the rest checked again.
  for (let round = 0; round < 3 && changes.length; round++) {
    const issues = schemaIssues(spec, changes, pageLocale);
    if (!issues.length) break;
    changes = changes.filter((change) => {
      const field = change.kind === "list" ? itemsPathOf(change.path) : change.path;
      const issue = issues.find((i) => i.path === field || i.path.startsWith(`${field}.`) || field.startsWith(`${i.path}.`));
      if (issue) dropped.push({ path: change.path, reason: `The spec would not accept it: ${issue.message}` });
      return !issue;
    });
  }
  // A list dropped in one language is dropped in all of them.
  const listsLeft = new Map<string, number>();
  for (const change of changes) if (change.kind === "list") listsLeft.set(itemsPathOf(change.path), (listsLeft.get(itemsPathOf(change.path)) ?? 0) + 1);
  changes = changes.filter((change) => {
    if (change.kind !== "list" || listsLeft.get(itemsPathOf(change.path)) === sections.get(itemsPathOf(change.path))?.length) return true;
    dropped.push({ path: change.path, reason: "Another language's version of this list was left out, so this one is too." });
    return false;
  });

  // At most so many texts, each with all its languages.
  const fieldOf = (change: ProposedChange) => (change.kind === "list" ? itemsPathOf(change.path) : localeOfPath(change.path) ? change.path.slice(0, change.path.lastIndexOf(".")) : change.path);
  const fields = [...new Set(changes.map(fieldOf))];
  if (fields.length > COMMENT_CHANGE_LIMITS.edits) {
    const kept = new Set(fields.slice(0, COMMENT_CHANGE_LIMITS.edits));
    for (const change of changes) if (!kept.has(fieldOf(change))) dropped.push({ path: change.path, reason: `Only ${COMMENT_CHANGE_LIMITS.edits} texts are changed per comment.` });
    changes = changes.filter((change) => kept.has(fieldOf(change)));
  }

  const stale = outdatedSiblings(
    spec,
    changes.filter((change) => change.kind === "text").map((change) => change.path),
  ).map((sibling) => ({ ...sibling, where: names.get(sibling.path) ?? sibling.path }));
  // The reply goes to the client: it may add no name, number or address that the comment and the changes do not
  // say. A person reads and can rewrite it before it is sent, so a sentence's first word counts only when it is a name.
  let reply = visible(parsed.reply).trim().slice(0, COMMENT_CHANGE_LIMITS.reply);
  const said = changes.flatMap((change) => (change.kind === "text" ? [change.before, change.after] : [...change.before, ...change.after]));
  const inReply = inventedFacts(reply, said, comment, site).filter((fact) => !fact.onlyByPlace);
  if (inReply.length) {
    dropped.push({ path: "reply", reason: `The reply to the client was left empty: ${inventedReason(inReply)}` });
    reply = "";
  }
  return {
    kind: "comment_change",
    changes,
    stale,
    reply,
    question: changes.length ? "" : parsed.question.trim().slice(0, COMMENT_CHANGE_LIMITS.reply),
    dropped,
  };
}

function schemaIssues(spec: SiteSpec, changes: ProposedChange[], locale: SiteLocale): { path: string; message: string }[] {
  const next = structuredClone(spec);
  writeChanges(next, changes, locale);
  const parsed = parseSiteSpec(next);
  return parsed.ok ? [] : parsed.issues.map((issue) => ({ path: issue.path, message: issue.message }));
}

function writeChanges(spec: SiteSpec, changes: readonly ProposedChange[], mainLocale: SiteLocale) {
  const lists = new Map<string, Extract<ProposedChange, { kind: "list" }>[]>();
  for (const change of changes) {
    if (change.kind === "text") writeAt(spec, change.path, change.after);
    else lists.set(itemsPathOf(change.path), [...(lists.get(itemsPathOf(change.path)) ?? []), change]);
  }
  for (const [items, group] of lists) writeList(spec, items, group, mainLocale);
}

/**
 * A simple list: one item a line, its title the line in each language, no text under it. Items are kept (with
 * their id and document) where the main language's line is their title.
 */
function writeList(spec: SiteSpec, items: string, group: readonly Extract<ProposedChange, { kind: "list" }>[], mainLocale: SiteLocale) {
  const section = listSectionOf(spec, `${items}.`);
  if (!section) return;
  const byLocale = new Map(group.map((change) => [localeOfPath(change.path) ?? mainLocale, change.after]));
  const main = byLocale.has(mainLocale) ? mainLocale : [...byLocale.keys()][0];
  const lines = byLocale.get(main) ?? [];
  const used = new Set<string>();
  section.items = lines.map((line, n) => {
    const kept = section.items.find((item) => !used.has(item.id) && norm(item.title[main] ?? "") === norm(line));
    const id = kept?.id ?? uniqueId(section.items.map((item) => item.id).concat([...used]), n);
    used.add(id);
    const title: LocalizedText = { ...(kept?.title ?? {}) };
    const body: LocalizedText = { ...(kept?.body ?? {}) };
    for (const locale of spec.locales.available) {
      title[locale] = byLocale.get(locale)?.[n] ?? kept?.title[locale] ?? "";
      body[locale] = "";
    }
    return { id, title, body, ...(kept?.documentFileId ? { documentFileId: kept.documentFileId } : {}) };
  });
  section.variant = "list";
}

function uniqueId(taken: string[], n: number): string {
  let id = `item-${n + 1}`;
  for (let i = 2; taken.includes(id); i++) id = `item-${n + 1}-${i}`;
  return id;
}

/* -------------------------------------------------------------------------- */
/* Apply: a person's click                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Writes the proposal into a copy of the spec. A text that changed since the
 * proposal read it is left alone: the person's newer words win. A changed
 * text's other languages that the proposal did not change are marked out of
 * date (outdated.ts); nothing is deleted. Throws when the result would not be
 * a valid spec.
 */
export function applyCommentProposal(
  spec: SiteSpec,
  proposal: Pick<CommentProposal, "changes">,
  pageAddress: string,
  at: string = new Date().toISOString(),
): { spec: SiteSpec; taken: number; changedSince: string[]; outdated: number } {
  const next = structuredClone(spec);
  const locale = pageFor(spec, pageAddress)?.locale ?? spec.locales.default;
  const changedSince: string[] = [];
  const takenTexts: ProposedChange[] = [];
  const lists = new Map<string, Extract<ProposedChange, { kind: "list" }>[]>();
  for (const change of proposal.changes) {
    if (change.kind === "text") {
      const current = currentText(next, change.path);
      if (current === null || current.trim() !== change.before.trim()) changedSince.push(change.where);
      else takenTexts.push(change);
    } else lists.set(itemsPathOf(change.path), [...(lists.get(itemsPathOf(change.path)) ?? []), change]);
  }
  const takenLists: ProposedChange[] = [];
  for (const [items, group] of lists) {
    // A list in every language it has, as the proposal read it, or not at all.
    const languages = new Set(group.map((change) => localeOfPath(change.path) ?? locale));
    const whole = listLocales(next, items).every((l) => languages.has(l));
    const unchanged = group.every((change) => (listLines(next, change.path, localeOfPath(change.path) ?? locale) ?? []).join("\n") === change.before.join("\n"));
    if (whole && unchanged) takenLists.push(...group);
    else changedSince.push(...group.map((change) => change.where));
  }
  writeChanges(next, [...takenTexts, ...takenLists], locale);
  const siblings = outdatedSiblings(
    next,
    takenTexts.map((change) => change.path),
  );
  markOutdated(next, siblings, at);
  pruneOutdated(next);
  const parsed = parseSiteSpec(next);
  if (!parsed.ok) throw new Error(`The change would make the spec invalid: ${parsed.issues[0]?.message ?? "unknown"}`);
  return { spec: parsed.spec, taken: takenTexts.length + takenLists.length, changedSince, outdated: siblings.length };
}

/* -------------------------------------------------------------------------- */
/* Before and after, word by word                                             */
/* -------------------------------------------------------------------------- */

export type DiffPart = { op: "same" | "del" | "add"; text: string };

/** A word diff for showing a change; long texts fall back to the whole text out and in. */
export function wordDiff(before: string, after: string): DiffPart[] {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  if (a.length * b.length > 250_000) return [{ op: "del", text: before }, { op: "add", text: after }];
  const table = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const parts: DiffPart[] = [];
  const push = (op: DiffPart["op"], text: string) => {
    const last = parts.at(-1);
    if (last && last.op === op) last.text += text;
    else parts.push({ op, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push("same", a[i]);
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) push("del", a[i++]);
    else push("add", b[j++]);
  }
  while (i < a.length) push("del", a[i++]);
  while (j < b.length) push("add", b[j++]);
  return parts.filter((part) => part.text);
}

/** A change as one line of plain text: [-old-]{+new+}, as in a word diff. */
export function diffText(change: ProposedChange): string {
  if (change.kind === "list") return `${change.before.map((line) => `[-• ${line}-]`).join(" ")} → ${change.after.map((line) => `{+• ${line}+}`).join(" ")}`;
  return wordDiff(change.before, change.after)
    .map((part) => (part.op === "same" ? part.text : part.op === "del" ? `[-${part.text}-]` : `{+${part.text}+}`))
    .join("");
}
