/**
 * A text left with its earlier wording when the same text in another language
 * was changed from a client's comment (comment-change.ts). Nothing is deleted:
 * the text stays as the studio wrote it, and a mark in the spec says it is out
 * of date. The mark blocks approval, shows in the editor beside the field and
 * in the to-do list, and goes when a person updates the text (its wording no
 * longer matches the fingerprint) or confirms it still says the same.
 */
import { SITE_LOCALE_LABELS, type SiteLocale } from "./catalog";
import { localeOfPath } from "./paths";
import type { SiteSpec } from "./schema";
import { visibleTexts } from "./texts";

export type OutdatedMark = NonNullable<SiteSpec["outdated"]>[number];

/** The most marks a spec keeps; the schema says the same. */
export const OUTDATED_LIMIT = 200;

/** A short fingerprint of a text's wording (FNV-1a), so a mark knows whether the text changed since. */
export function textFingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (const ch of text.trim()) {
    hash ^= ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export function textAt(spec: unknown, path: string): string | null {
  const value = path.split(".").reduce<unknown>((at, key) => (at && typeof at === "object" ? (at as Record<string, unknown>)[key] : undefined), spec);
  return typeof value === "string" ? value : null;
}

export interface OutdatedSibling {
  /** The text in the other language, as it stands. */
  path: string;
  locale: SiteLocale;
  text: string;
  /** The language whose text was changed. */
  changed: SiteLocale;
}

/**
 * The other languages' versions of changed texts that the change does not
 * touch: they would keep the earlier meaning. Only texts that have words.
 */
export function outdatedSiblings(spec: SiteSpec, changedPaths: Iterable<string>): OutdatedSibling[] {
  const changed = new Set(changedPaths);
  const out: OutdatedSibling[] = [];
  const seen = new Set<string>();
  for (const path of changed) {
    const locale = localeOfPath(path);
    if (!locale) continue;
    const base = path.slice(0, -locale.length - 1);
    for (const other of spec.locales.available) {
      const sibling = `${base}.${other}`;
      if (other === locale || changed.has(sibling) || seen.has(sibling)) continue;
      const text = textAt(spec, sibling)?.trim();
      if (!text) continue;
      seen.add(sibling);
      out.push({ path: sibling, locale: other, text, changed: locale });
    }
  }
  return out;
}

/** Marks those texts out of date, in place. A mark already on the same text is replaced. */
export function markOutdated(spec: SiteSpec, siblings: readonly OutdatedSibling[], at: string): void {
  if (!siblings.length) return;
  const marks = new Map((spec.outdated ?? []).map((mark) => [mark.path, mark]));
  for (const sibling of siblings) {
    const text = textAt(spec, sibling.path);
    if (text === null) continue;
    marks.set(sibling.path, { path: sibling.path, was: textFingerprint(text), changed: sibling.changed, at });
  }
  spec.outdated = [...marks.values()].slice(-OUTDATED_LIMIT);
}

/** The marks whose text still has the wording it had when it was marked. */
export function openOutdated(spec: SiteSpec): OutdatedMark[] {
  return (spec.outdated ?? []).filter((mark) => {
    const text = textAt(spec, mark.path);
    return text !== null && text.trim() !== "" && textFingerprint(text) === mark.was;
  });
}

/** Drops marks whose text was updated since (or is gone), in place; the key goes when none are left. */
export function pruneOutdated(spec: SiteSpec): void {
  if (!spec.outdated) return;
  const open = openOutdated(spec);
  if (open.length) spec.outdated = open;
  else delete spec.outdated;
}

/** A person says the text still says the same: its mark goes. */
export function confirmOutdated(spec: SiteSpec, path: string): void {
  if (!spec.outdated) return;
  spec.outdated = spec.outdated.filter((mark) => mark.path !== path);
  pruneOutdated(spec);
}

/** What blocks approval: each text still out of date, by name. */
export function outdatedBlockers(spec: SiteSpec): { path: string; message: string }[] {
  const open = openOutdated(spec);
  if (!open.length) return [];
  const names = new Map(visibleTexts(spec).map((t) => [t.path, t.name]));
  return open.map((mark) => {
    const locale = localeOfPath(mark.path);
    const language = locale ? SITE_LOCALE_LABELS[locale] : "this";
    return {
      path: mark.path,
      message: `${names.get(mark.path) ?? mark.path}: the ${language} text is out of date. The ${SITE_LOCALE_LABELS[mark.changed]} text was changed from a client's comment. Update it, or confirm it still says the same.`,
    };
  });
}
