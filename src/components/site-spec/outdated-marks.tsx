"use client";

import { createContext, useContext } from "react";
import { SITE_LOCALE_LABELS, type SiteLocale } from "@/lib/site-spec/catalog";

/**
 * Texts left out of date by a change in another language (src/lib/site-spec/outdated.ts), for the editor's
 * fields: each such field says so under it, with a way to confirm it still says the same.
 */
export interface OutdatedMarksValue {
  /** Path of the text → the language whose text was changed. */
  marks: ReadonlyMap<string, SiteLocale>;
  /** Removes a mark; absent when the draft cannot be edited. */
  confirm?: (path: string) => void;
}

export const OutdatedMarks = createContext<OutdatedMarksValue>({ marks: new Map() });

/** The note under an out-of-date field. Nothing when the field is not marked. */
export function OutdatedNote({ path }: { path: string }) {
  const { marks, confirm } = useContext(OutdatedMarks);
  const changed = marks.get(path);
  if (!changed) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-[12.5px] text-caution" data-testid="outdated-note">
      <span>Out of date: the {SITE_LOCALE_LABELS[changed]} text was changed from a client&apos;s comment. Update this text to match.</span>
      {confirm ? (
        <button type="button" onClick={() => confirm(path)} className="rounded-sm font-medium underline underline-offset-2">
          It still says the same
        </button>
      ) : null}
    </p>
  );
}
