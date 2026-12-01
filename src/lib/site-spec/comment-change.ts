/**
 * From a comment on a review link to a change in the spec. The comment names
 * a page ("/meista/") and the element the client clicked ("h2: Mitä teemme");
 * this finds the texts it can be about, asks the model for edits in a small
 * shape, checks every edit against the spec, and shows each as before and
 * after. Nothing changes until a person presses Apply: then the change is
 * written into the spec only where the text is still what the proposal read.
 *
 * Edits the model can propose:
 * - set: a text on the commented page gets a whole new wording;
 * - replace: words inside a text are swapped for others, in one text or, with
 *   path "*", in every text of the site ("also on the next page");
 * - list: a list section's items become a simple list of short lines.
 * An edit may add a name, number, link or e-mail address only when the
 * comment itself says it; anything else is dropped before anyone sees it.
 */
import { z } from "zod";
import { addedFacts } from "@/lib/agents/warm-text";
import type { SiteSpec } from "./schema";
import { visibleTexts } from "./texts";
import { parseSiteSpec } from "./validate";

export const COMMENT_CHANGE_LIMITS = {
  /** Texts of the commented page sent to the model. */
  texts: 60,
  /** Edits kept per comment. */
  edits: 8,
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
}

export interface CommentChangeInput {
  comment: ReviewNote;
  /** The site's main language, by name. */
  language: string;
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

/** What the model gets: the comment and the texts of its page, the clicked one marked. */
export function commentChangeInput(spec: SiteSpec, comment: ReviewNote, language: string): CommentChangeInput {
  const page = pageFor(spec, comment.page);
  const prefix = page ? `pages.${page.index}.` : "pages.";
  const locale = page?.locale ?? spec.locales.default;
  const words = clickedWords(comment.target).replace(/…$/, "");
  const texts: CommentChangeText[] = [];
  for (const text of visibleTexts(spec)) {
    if (!text.path.startsWith(prefix)) continue;
    if (text.locale && text.locale !== locale) continue;
    // A list item's own texts go in as the list below.
    if (/\.sections\.\d+\.items\.\d+\./.test(text.path) && listSectionOf(spec, text.path)) continue;
    texts.push({ path: text.path, where: text.name, text: text.text, commented: Boolean(words) && norm(text.text).startsWith(words.slice(0, 60)) });
  }
  spec.pages.forEach((p, pi) => {
    if (page && pi !== page.index) return;
    p.sections.forEach((section, si) => {
      if (!LIST_KINDS.has(section.kind) || section.kind !== "features") return;
      const heading = section.heading[locale]?.trim() ?? "";
      const lines = section.items.map((item) => {
        const title = item.title[locale]?.trim() ?? "";
        const body = item.body[locale]?.trim() ?? "";
        return `• ${title}${body ? ` — ${body}` : ""}`;
      });
      texts.push({ path: `pages.${pi}.sections.${si}.items`, where: `${heading || "A list"}: the list`, text: lines.join("\n"), commented: Boolean(words) && norm(heading).startsWith(words.slice(0, 60)), list: true });
    });
  });
  // The clicked text first (a list before its own heading), so a long page never pushes it out.
  const rank = (t: CommentChangeText) => (t.commented ? (t.list ? 2 : 1) : 0);
  texts.sort((a, b) => rank(b) - rank(a));
  return { comment, language, texts: texts.slice(0, COMMENT_CHANGE_LIMITS.texts) };
}

function listSectionOf(spec: SiteSpec, path: string) {
  const match = /^pages\.(\d+)\.sections\.(\d+)\./.exec(path);
  const section = match ? spec.pages[Number(match[1])]?.sections[Number(match[2])] : undefined;
  return section && LIST_KINDS.has(section.kind) ? section : undefined;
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
  | { kind: "list"; path: string; where: string; before: string[]; after: string[] };

export interface CommentProposal {
  kind: "comment_change";
  changes: ProposedChange[];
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

function writeAt(root: unknown, path: string, value: unknown) {
  const keys = path.split(".");
  const last = keys.pop()!;
  const parent = readAt(root, keys.join("."));
  if (parent && typeof parent === "object") (parent as Record<string, unknown>)[last] = value;
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every replacement at once, longest words first, so one never runs inside another's result. */
function replaceAll(text: string, pairs: { find: string; text: string }[]): string {
  const sorted = [...pairs].sort((a, b) => b.find.length - a.find.length);
  const pattern = new RegExp(sorted.map((pair) => escape(pair.find)).join("|"), "g");
  return text.replace(pattern, (found) => sorted.find((pair) => pair.find === found)?.text ?? found);
}

const lineOf = (value: string) => value.replace(/^\s*(?:[•*\-–—]|\d+[.)])\s*/, "").trim();

function listTitles(spec: SiteSpec, path: string, locale: string): string[] | null {
  const items = readAt(spec, path);
  if (!Array.isArray(items)) return null;
  return items.map((item) => String((item as { title?: Record<string, string> }).title?.[locale] ?? "").trim());
}

/**
 * The model's edits, checked: each must point at a text the request gave (or
 * "*"), find words that are there, add no fact the comment does not state, and
 * leave a spec that still passes the schema with its limits.
 */
export function normalizeCommentChange(output: unknown, input: CommentChangeInput, spec: SiteSpec): CommentProposal {
  const parsed = commentChangeModelOutput.parse(output);
  const locale = pageFor(spec, input.comment.page)?.locale ?? spec.locales.default;
  const given = new Map(input.texts.map((t) => [t.path, t]));
  const names = new Map(visibleTexts(spec).map((t) => [t.path, t.name]));
  const dropped: CommentProposal["dropped"] = [];
  const said = norm(input.comment.body);
  // The facts an edit adds must be in the comment. A name may take a case ending (Finnish
  // "Kuvitelmasäätiö" → "Kuvitelmasäätiölle"), so a long word counts when its start is there;
  // numbers, links and e-mail addresses must be there exactly.
  const inComment = (fact: string) => {
    const word = norm(fact);
    if (said.includes(word)) return true;
    return /^\p{L}{6,}$/u.test(word) && said.includes(word.slice(0, Math.max(5, word.length - 4)));
  };
  const unsaid = (before: string, after: string) => addedFacts(before, after).filter((fact) => !inComment(fact));

  const texts = new Map<string, { before: string; set?: string; pairs: { find: string; text: string }[] }>();
  const lists = new Map<string, string[]>();
  for (const edit of parsed.edits.slice(0, COMMENT_CHANGE_LIMITS.edits * 2)) {
    const drop = (reason: string) => dropped.push({ path: edit.path, reason });
    if (edit.op === "list") {
      const target = given.get(edit.path);
      if (!target?.list) {
        drop("A simple list can only replace a list on the commented page.");
        continue;
      }
      const lines = edit.text.split("\n").map(lineOf).filter(Boolean);
      if (!lines.length || lines.length > COMMENT_CHANGE_LIMITS.listLines || lines.some((line) => line.length > COMMENT_CHANGE_LIMITS.listLine)) {
        drop(`A simple list has 1 to ${COMMENT_CHANGE_LIMITS.listLines} lines of at most ${COMMENT_CHANGE_LIMITS.listLine} characters.`);
        continue;
      }
      const facts = unsaid(target.text, lines.join("\n"));
      if (facts.length) {
        drop(`It added ${facts.map((f) => `"${f}"`).join(", ")}, which the comment did not say.`);
        continue;
      }
      lists.set(edit.path, lines);
      continue;
    }
    if (edit.op === "set") {
      const target = given.get(edit.path);
      const after = edit.text.replace(/[ \t]+\n/g, "\n").trim();
      if (!target || target.list) {
        drop("It pointed at a text that is not on the commented page.");
        continue;
      }
      if (!after || after === target.text) continue;
      const facts = unsaid(target.text, after);
      if (facts.length) {
        drop(`It added ${facts.map((f) => `"${f}"`).join(", ")}, which the comment did not say.`);
        continue;
      }
      texts.set(edit.path, { before: target.text, set: after, pairs: [] });
      continue;
    }
    // replace
    if (!edit.find.trim() || edit.find === edit.text) {
      drop("It had no words to find.");
      continue;
    }
    const facts = unsaid(edit.find, edit.text);
    if (facts.length) {
      drop(`It added ${facts.map((f) => `"${f}"`).join(", ")}, which the comment did not say.`);
      continue;
    }
    const where = edit.path === "*" ? visibleTexts(spec).map((t) => ({ path: t.path, text: t.text })) : given.has(edit.path) && !given.get(edit.path)!.list ? [{ path: edit.path, text: given.get(edit.path)!.text }] : [];
    const hits = where.filter((t) => t.text.includes(edit.find));
    if (!hits.length) {
      drop(`The words "${edit.find.slice(0, 60)}" are not in ${edit.path === "*" ? "any text of the site" : "that text"}.`);
      continue;
    }
    for (const hit of hits) {
      const entry = texts.get(hit.path) ?? { before: hit.text, pairs: [] };
      entry.pairs.push({ find: edit.find, text: edit.text });
      texts.set(hit.path, entry);
    }
  }

  let changes: ProposedChange[] = [];
  for (const [path, entry] of texts) {
    const start = entry.set ?? entry.before;
    const after = entry.pairs.length ? replaceAll(start, entry.pairs) : start;
    if (after !== entry.before) changes.push({ kind: "text", path, where: names.get(path) ?? given.get(path)?.where ?? path, before: entry.before, after });
  }
  for (const [path, after] of lists) {
    changes.push({ kind: "list", path, where: given.get(path)?.where ?? path, before: listTitles(spec, path, locale) ?? [], after });
  }

  // What the schema says, with its limits: an edit that breaks it is left out, and the rest checked again.
  for (let round = 0; round < 3 && changes.length; round++) {
    const issues = schemaIssues(spec, changes, locale);
    if (!issues.length) break;
    changes = changes.filter((change) => {
      const issue = issues.find((i) => i.path === change.path || i.path.startsWith(`${change.path}.`) || change.path.startsWith(`${i.path}.`));
      if (issue) dropped.push({ path: change.path, reason: `The spec would not accept it: ${issue.message}` });
      return !issue;
    });
  }
  if (changes.length > COMMENT_CHANGE_LIMITS.edits) {
    for (const change of changes.slice(COMMENT_CHANGE_LIMITS.edits)) dropped.push({ path: change.path, reason: `Only ${COMMENT_CHANGE_LIMITS.edits} changes are kept per comment.` });
    changes = changes.slice(0, COMMENT_CHANGE_LIMITS.edits);
  }
  return {
    kind: "comment_change",
    changes,
    reply: parsed.reply.trim().slice(0, COMMENT_CHANGE_LIMITS.reply),
    question: changes.length ? "" : parsed.question.trim().slice(0, COMMENT_CHANGE_LIMITS.reply),
    dropped,
  };
}

function schemaIssues(spec: SiteSpec, changes: ProposedChange[], locale: string): { path: string; message: string }[] {
  const next = structuredClone(spec);
  for (const change of changes) writeChange(next, change, locale);
  const parsed = parseSiteSpec(next);
  return parsed.ok ? [] : parsed.issues.map((issue) => ({ path: issue.path, message: issue.message }));
}

/** A simple list: one item a line, its title the line, no text under it; items kept by their title where they match. */
function writeChange(spec: SiteSpec, change: ProposedChange, locale: string) {
  if (change.kind === "text") {
    writeAt(spec, change.path, change.after);
    return;
  }
  const sectionPath = change.path.replace(/\.items$/, "");
  const section = readAt(spec, sectionPath) as { variant: string; items: { id: string; title: Record<string, string>; body: Record<string, string>; documentFileId?: string }[] } | undefined;
  if (!section) return;
  const used = new Set<string>();
  section.items = change.after.map((line, n) => {
    const kept = section.items.find((item) => !used.has(item.id) && norm(item.title[locale] ?? "") === norm(line));
    const id = kept?.id ?? uniqueId(section.items.map((item) => item.id).concat([...used]), n);
    used.add(id);
    return { id, title: { [locale]: line }, body: { [locale]: "" }, ...(kept?.documentFileId ? { documentFileId: kept.documentFileId } : {}) };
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
 * proposal read it is left alone: the person's newer words win. Throws when
 * the result would not be a valid spec.
 */
export function applyCommentProposal(spec: SiteSpec, proposal: Pick<CommentProposal, "changes">, pageAddress: string): { spec: SiteSpec; taken: number; changedSince: string[] } {
  const next = structuredClone(spec);
  const locale = pageFor(spec, pageAddress)?.locale ?? spec.locales.default;
  let taken = 0;
  const changedSince: string[] = [];
  for (const change of proposal.changes) {
    if (change.kind === "text") {
      const current = readAt(next, change.path);
      if (typeof current !== "string" || current.trim() !== change.before.trim()) {
        changedSince.push(change.where);
        continue;
      }
    } else {
      const current = listTitles(next, change.path, locale);
      if (!current || current.join("\n") !== change.before.join("\n")) {
        changedSince.push(change.where);
        continue;
      }
    }
    writeChange(next, change, locale);
    taken++;
  }
  const parsed = parseSiteSpec(next);
  if (!parsed.ok) throw new Error(`The change would make the spec invalid: ${parsed.issues[0]?.message ?? "unknown"}`);
  return { spec: parsed.spec, taken, changedSince };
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
