/**
 * The opening-hours form between the request and the page: times read as people type them, "Tue–Fri same as
 * Monday", the one-tap fixes, and how many days and exceptions a form changes. Pure; the page's small script does the
 * same in the browser, and these are the path without it.
 */
import { DAYS, datesText, isDate, laterCloseTime, readTimes, type HoursProblem } from "@/lib/client-app/hours";
import type { HoursForm } from "./pages";

type ExceptionRow = HoursForm["exceptions"][number];

/** Every time read as typed ("7", "7.30", "730", "7-15"). A row read from something other than "HH:MM" is marked `read`, so the page can say how it was read before anything is published. */
export function readHoursForm(form: HoursForm): HoursForm {
  const week = Object.fromEntries(
    DAYS.map((day) => {
      const row = form.week[day];
      if (row.closed) return [day, row];
      const read = readTimes(row.open, row.close);
      return [day, { closed: false, open: read.open, close: read.close, ...(read.read ? { read: true } : {}) }];
    }),
  ) as HoursForm["week"];
  const exceptions = form.exceptions.map((row): ExceptionRow => {
    if (row.kind !== "open" || row.remove) return row;
    const read = readTimes(row.open, row.close);
    return { ...row, open: read.open, close: read.close, ...(read.read ? { read: true } : {}) };
  });
  return { week, exceptions };
}

/** Whether any time had to be read: then the page shows the reading first, and nothing is published yet. */
export function wasRead(form: HoursForm): boolean {
  return DAYS.some((day) => form.week[day].read) || form.exceptions.some((row) => row.read);
}

/**
 * Tuesday to Friday get Monday's hours. Not Saturday and Sunday: those are the days that most often differ (a bakery
 * open 7–15 on weekdays opens later or not at all at the weekend), so copying them would undo the rows most likely
 * to be right already.
 */
export const COPIED_DAYS = ["tue", "wed", "thu", "fri"] as const;

export function copyMonday(form: HoursForm): HoursForm {
  const { closed, open, close } = form.week.mon;
  return { ...form, week: { ...form.week, ...Object.fromEntries(COPIED_DAYS.map((day) => [day, { closed, open, close }])) } };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const TIME_FIELD = /^(?:(?:mon|tue|wed|thu|fri|sat|sun)_(?:open|close)|ex_(?:open|close)_\d{1,2})$/;
const DATE_FIELD = /^ex_(?:from|to)_\d{1,2}$/;

/**
 * A one-tap fix as the button posts it without the page's script: "tue_close=19:00", or two pairs for dates the
 * wrong way round. Only the form's own time and date fields, and only times and dates written in full; anything else
 * changes nothing. Returns whether it was applied.
 */
export function applyFix(form: FormData, fix: string): boolean {
  const pairs = fix.trim().split(/\s+/).slice(0, 3).map((pair) => {
    const at = pair.indexOf("=");
    return [pair.slice(0, at), pair.slice(at + 1)] as const;
  });
  if (!pairs.length || pairs.length > 2) return false;
  if (!pairs.every(([name, value]) => (TIME_FIELD.test(name) && TIME.test(value)) || (DATE_FIELD.test(name) && isDate(value)))) return false;
  for (const [name, value] of pairs) form.set(name, value);
  return true;
}

/** A fix the page offers under a row: the fields it sets, and what it is in words. */
export interface HoursFix {
  set: [string, string][];
  /** A time ("19:00"), or two dates that are now the right way round. */
  value: { time: string } | { from: string; to: string };
}

/** The field names of one row: a day ("tue_open") or an exception by its place on the page ("ex_open_2"). */
export interface RowNames {
  open: string;
  close: string;
  from?: string;
  to?: string;
}

/**
 * The one-tap fix for a row's problem, when there is one that is clear: a closing time on the afternoon clock
 * (7–3 → 15.00), a time typed with one minute digit ("7.3" → 7.30), or dates the wrong way round.
 */
export function rowFix(code: HoursProblem["code"], row: { open: string; close: string; from?: string; to?: string }, names: RowNames): HoursFix | null {
  if (code === "order") {
    const later = laterCloseTime(row.open, row.close);
    return later ? { set: [[names.close, later]], value: { time: later } } : null;
  }
  if (code === "time") {
    const unclear = readTimes(row.open, row.close).unclear.find((field) => field.suggestion);
    return unclear?.suggestion ? { set: [[names[unclear.field], unclear.suggestion]], value: { time: unclear.suggestion } } : null;
  }
  if (code === "dates_order" && names.from && names.to && row.from && row.to && isDate(row.from) && isDate(row.to)) {
    return { set: [[names.from, row.to], [names.to, row.from]], value: { from: row.to, to: row.from } };
  }
  return null;
}

/** The fix's value as the page says it. */
export function fixText(fix: HoursFix, clock: (time: string) => string, locale: "fi" | "sv" | "en"): string {
  return "time" in fix.value ? clock(fix.value.time) : datesText(fix.value.from, fix.value.to, locale);
}

/** Whether an exception row says something else than the live one it started from. */
export function exceptionChanged(row: ExceptionRow, live: ExceptionRow): boolean {
  if (row.from !== live.from || (row.to || row.from) !== (live.to || live.from) || row.kind !== live.kind || row.note !== live.note) return true;
  return row.kind === "open" && (row.open !== live.open || row.close !== live.close);
}

/**
 * How many days and exceptions the form changes against what is live: a day counts once whatever changed in it, so
 * does an exception changed, added or removed. A closed day's times, and a closed exception's, do not count: they
 * are not shown and not published. The page's script counts the same way while the person types.
 */
export function changeCount(form: HoursForm, live: HoursForm): number {
  let count = DAYS.filter((day) => {
    const now = form.week[day];
    const was = live.week[day];
    return now.closed !== was.closed || (!now.closed && (now.open !== was.open || now.close !== was.close));
  }).length;
  const liveRows = new Map(live.exceptions.filter((row) => row.was).map((row) => [row.was!, row]));
  for (const row of form.exceptions) {
    const was = row.was ? liveRows.get(row.was) : undefined;
    if (!was) count += row.remove ? 0 : 1;
    else if (row.remove || exceptionChanged(row, was)) count += 1;
  }
  // A live exception the form does not carry at all is one that goes.
  count += [...liveRows.keys()].filter((key) => !form.exceptions.some((row) => row.was === key)).length;
  return count;
}

/** The checks number exceptions as published, without those marked for removal: this finds a problem's row in the form. */
export function exceptionProblem(form: HoursForm, problems: HoursProblem[], index: number): HoursProblem | undefined {
  if (form.exceptions[index]?.remove) return undefined;
  const place = form.exceptions.slice(0, index).filter((row) => !row.remove).length;
  return problems.find((problem) => problem.exception === place);
}
