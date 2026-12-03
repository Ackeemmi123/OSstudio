/**
 * Opening hours as a client keeps them in the client app: a week with one
 * opening and closing time per day (or closed), and exceptions for dates
 * (closed, or other hours). This file checks them, and writes them the way
 * the sites write hours, in each of a site's languages: "Ti–La 7–15",
 * "Tis–Lör 7–15", "Tue–Sat 7–15", and "Suljettu 24.–26.12." for an exception.
 *
 * Pure: no database, no clock of its own. The same checks run again in the
 * database (start_client_change), which is the gate nothing gets around.
 */

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Day = (typeof DAYS)[number];
export type HoursLocale = "fi" | "sv" | "en";

/** Times as "HH:MM", 24-hour. */
export interface DayHours {
  open: string;
  close: string;
}

/** Dates as "YYYY-MM-DD"; one day when `from` and `to` are the same. `hours: null` is closed. */
export interface HoursException {
  from: string;
  to: string;
  hours: DayHours | null;
  /** The client's own reminder ("Joulu"). Shown in the app only: it is in one language, and sites are in several. */
  note?: string;
}

export interface ClientHours {
  week: Record<Day, DayHours | null>;
  exceptions: HoursException[];
}

/** Everything a client keeps in the app: opening hours, offers and news, notes on shop products (offers.ts), and the lunch menu (lunch.ts). */
export interface ClientContent {
  hours?: ClientHours;
  offers?: import("./offers").ClientOffer[];
  products?: import("./offers").ProductNotes;
  lunch?: import("./lunch").ClientLunch;
}

export const MAX_EXCEPTIONS = 20;
export const MAX_NOTE = 60;
/** An exception starts at most this many days from today, so its dates read clearly without a year. */
export const MAX_DAYS_AHEAD = 366;
/** How many exceptions a site shows near its hours, the nearest first. */
export const MAX_NOTICES = 3;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What is wrong with hours, as a code the app says in the client's language. `day` or `exception` (its place in the list) says where. */
export interface HoursProblem {
  code: "shape" | "time" | "order" | "date" | "dates_order" | "too_far" | "too_long" | "too_many" | "note_long" | "note_characters" | "overlap";
  day?: Day;
  exception?: number;
}

export type HoursCheck = { ok: true; hours: ClientHours } | { ok: false; problems: HoursProblem[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

/** A real calendar date ("2026-02-30" is not). */
export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dayHoursProblem(value: unknown): "shape" | "time" | "order" | null {
  if (!isRecord(value) || !onlyKeys(value, ["open", "close"])) return "shape";
  if (typeof value.open !== "string" || typeof value.close !== "string" || !TIME.test(value.open) || !TIME.test(value.close)) return "time";
  return value.close > value.open ? null : "order";
}

/** Days between two dates, `to` minus `from`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

/**
 * Checks hours from anywhere (a form, a request made by hand): exactly the
 * known fields, times that are times, closing after opening, real dates in
 * order and not too far ahead, no two exceptions for the same day, a short
 * note without angle brackets or control characters. Returns the hours with
 * nothing else in them.
 */
export function checkHours(input: unknown, today: string): HoursCheck {
  const problems: HoursProblem[] = [];
  if (!isRecord(input) || !onlyKeys(input, ["week", "exceptions"]) || !isRecord(input.week) || !Array.isArray(input.exceptions)) return { ok: false, problems: [{ code: "shape" }] };
  if (!onlyKeys(input.week, DAYS) || DAYS.some((day) => !(day in (input.week as object)))) return { ok: false, problems: [{ code: "shape" }] };
  const week = {} as ClientHours["week"];
  for (const day of DAYS) {
    const value = input.week[day];
    if (value === null) {
      week[day] = null;
      continue;
    }
    const problem = dayHoursProblem(value);
    if (problem) problems.push({ code: problem, day });
    else week[day] = { open: (value as DayHours).open, close: (value as DayHours).close };
  }
  if (input.exceptions.length > MAX_EXCEPTIONS) problems.push({ code: "too_many" });
  const exceptions: HoursException[] = [];
  for (const [index, value] of input.exceptions.slice(0, MAX_EXCEPTIONS).entries()) {
    if (!isRecord(value) || !onlyKeys(value, ["from", "to", "hours", "note"]) || !("hours" in value)) {
      problems.push({ code: "shape", exception: index });
      continue;
    }
    const before = problems.length;
    if (!isDate(value.from) || !isDate(value.to)) problems.push({ code: "date", exception: index });
    else if (value.to < value.from) problems.push({ code: "dates_order", exception: index });
    else if (daysBetween(today, value.from) > MAX_DAYS_AHEAD) problems.push({ code: "too_far", exception: index });
    else if (daysBetween(value.from, value.to) > MAX_DAYS_AHEAD) problems.push({ code: "too_long", exception: index });
    if (value.hours !== null) {
      const problem = dayHoursProblem(value.hours);
      if (problem) problems.push({ code: problem, exception: index });
    }
    let note: string | undefined;
    if (value.note !== undefined) {
      if (typeof value.note !== "string") problems.push({ code: "shape", exception: index });
      else {
        note = value.note.trim();
        if (note.length > MAX_NOTE) problems.push({ code: "note_long", exception: index });
        // No markup and nothing invisible: the note is only ever shown as text, and this keeps it so.
        else if (/[<>\u0000-\u001f\u007f]/.test(note)) problems.push({ code: "note_characters", exception: index });
      }
    }
    if (problems.length === before) {
      const hours = value.hours as DayHours | null;
      exceptions.push({ from: value.from as string, to: value.to as string, hours: hours ? { open: hours.open, close: hours.close } : null, ...(note ? { note } : {}) });
    }
  }
  if (problems.length) return { ok: false, problems };
  // Two exceptions for the same day would leave the site saying two things about it.
  for (const [index, exception] of exceptions.entries()) {
    if (exceptions.some((other, i) => i < index && exception.from <= other.to && other.from <= exception.to)) return { ok: false, problems: [{ code: "overlap", exception: index }] };
  }
  return { ok: true, hours: { week, exceptions: exceptions.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to)) } };
}

/** Today's date in Finland, where the sites' visitors are. */
export function todayInFinland(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Helsinki", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** The hours without the exceptions whose last day has passed: they disappear by themselves. */
export function withoutPastExceptions(hours: ClientHours, today: string): ClientHours {
  return { week: hours.week, exceptions: hours.exceptions.filter((exception) => exception.to >= today) };
}

/** Which day of the week a date is. */
export function dayOf(date: string): Day {
  return DAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7];
}

/** The hours on one date: an exception for it wins over the week. Null is closed. */
export function hoursOn(hours: ClientHours, date: string): DayHours | null {
  const exception = hours.exceptions.find((entry) => entry.from <= date && date <= entry.to);
  return exception ? exception.hours : hours.week[dayOf(date)];
}

const WORDS: Record<HoursLocale, { days: Record<Day, string>; closed: string; closedOn: string; open: string; months: string[] }> = {
  fi: { days: { mon: "Ma", tue: "Ti", wed: "Ke", thu: "To", fri: "Pe", sat: "La", sun: "Su" }, closed: "suljettu", closedOn: "Suljettu", open: "avoinna", months: [] },
  sv: { days: { mon: "Mån", tue: "Tis", wed: "Ons", thu: "Tors", fri: "Fre", sat: "Lör", sun: "Sön" }, closed: "stängt", closedOn: "Stängt", open: "öppet", months: [] },
  en: { days: { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" }, closed: "closed", closedOn: "Closed", open: "open", months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] },
};

/** "07:00" as the sites write it: "7"; "07:30" is "7.30" in Finnish and Swedish and "7:30" in English. */
export function timeText(time: string, locale: HoursLocale): string {
  const [hour, minute] = time.split(":");
  return minute === "00" ? String(Number(hour)) : `${Number(hour)}${locale === "en" ? ":" : "."}${minute}`;
}

export function rangeText(hours: DayHours, locale: HoursLocale): string {
  return `${timeText(hours.open, locale)}–${timeText(hours.close, locale)}`;
}

const same = (a: DayHours | null, b: DayHours | null) => (a === null || b === null ? a === b : a.open === b.open && a.close === b.close);

/** A line of the timetable: the days, then the time, as the company design's `business.openingHours` holds them. */
export interface HoursLine {
  days: string;
  time: string;
}

/**
 * The week as the sites write it: days in a row with the same hours share a
 * line ("Ti–La 7–15"), and a run that goes over the weekend into Monday is
 * one line at the end ("Su–Ma suljettu").
 */
export function weekLines(week: ClientHours["week"], locale: HoursLocale): HoursLine[] {
  const words = WORDS[locale];
  let runs: { first: Day; last: Day; hours: DayHours | null }[] = [];
  for (const day of DAYS) {
    const run = runs[runs.length - 1];
    if (run && same(run.hours, week[day])) run.last = day;
    else runs.push({ first: day, last: day, hours: week[day] });
  }
  if (runs.length > 2 && same(runs[0].hours, runs[runs.length - 1].hours)) {
    const [start, end] = [runs[0], runs[runs.length - 1]];
    runs = [...runs.slice(1, -1), { first: end.first, last: start.last, hours: start.hours }];
  }
  return runs.map((run) => ({
    days: run.first === run.last ? words.days[run.first] : `${words.days[run.first]}–${words.days[run.last]}`,
    time: run.hours ? rangeText(run.hours, locale) : words.closed,
  }));
}

/** A day or a range of days as the sites write dates: "24.–26.12.", "24–26.12", "24–26 Dec". */
export function datesText(from: string, to: string, locale: HoursLocale): string {
  const [, fromMonth, fromDay] = from.split("-").map(Number);
  const [, toMonth, toDay] = to.split("-").map(Number);
  if (locale === "en") {
    const months = WORDS.en.months;
    if (from === to) return `${fromDay} ${months[fromMonth - 1]}`;
    return fromMonth === toMonth ? `${fromDay}–${toDay} ${months[toMonth - 1]}` : `${fromDay} ${months[fromMonth - 1]}–${toDay} ${months[toMonth - 1]}`;
  }
  // Finnish puts a full stop after every number of a date; Swedish only between the day and the month.
  const stop = locale === "fi" ? "." : "";
  if (from === to) return `${fromDay}.${fromMonth}${stop}`;
  return fromMonth === toMonth ? `${fromDay}${stop}–${toDay}.${toMonth}${stop}` : `${fromDay}.${fromMonth}${stop}–${toDay}.${toMonth}${stop}`;
}

/** One exception as a short line: "Suljettu 24.–26.12.", "Stängt 24–26.12", "Closed 24–26 Dec", "24.12. avoinna 8–12". */
export function exceptionText(exception: HoursException, locale: HoursLocale): string {
  const words = WORDS[locale];
  const dates = datesText(exception.from, exception.to, locale);
  return exception.hours ? `${dates} ${words.open} ${rangeText(exception.hours, locale)}` : `${words.closedOn} ${dates}`;
}

/** The exceptions a site shows near its hours on `today`: those not yet over, the nearest first, at most three. */
export function exceptionLines(hours: ClientHours, locale: HoursLocale, today: string): string[] {
  return withoutPastExceptions(hours, today)
    .exceptions.slice()
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to))
    .slice(0, MAX_NOTICES)
    .map((exception) => exceptionText(exception, locale));
}

/** What a design draws of a client's hours, in one language. */
export interface DrawnHours {
  /** The week, line by line. */
  lines: HoursLine[];
  /** The same in one line, for the places that have room for one: "Ti–La 7–15 · Su–Ma suljettu". */
  text: string;
  /** Exceptions now or coming, one short line each. */
  notices: string[];
}

export function drawnHours(hours: ClientHours, locale: HoursLocale, today: string): DrawnHours {
  const lines = weekLines(hours.week, locale);
  return { lines, text: lines.map((line) => `${line.days} ${line.time}`).join(" · "), notices: exceptionLines(hours, locale, today) };
}

/** The label designs put on hours when the spec has none of its own. */
export const HOURS_LABEL: Record<HoursLocale, string> = { fi: "Aukioloajat", sv: "Öppettider", en: "Opening hours" };

const DAY_PREFIXES: [string, Day][] = [
  ["maa", "mon"], ["mån", "mon"], ["mon", "mon"], ["ma", "mon"],
  ["tii", "tue"], ["tis", "tue"], ["tue", "tue"], ["ti", "tue"],
  ["kes", "wed"], ["ons", "wed"], ["wed", "wed"], ["ke", "wed"],
  ["tor", "thu"], ["thu", "thu"], ["to", "thu"],
  ["per", "fri"], ["fre", "fri"], ["fri", "fri"], ["pe", "fri"],
  ["lau", "sat"], ["lör", "sat"], ["sat", "sat"], ["la", "sat"],
  ["sun", "sun"], ["sön", "sun"], ["su", "sun"],
];

function dayFrom(word: string): Day | null {
  const lower = word.toLowerCase().replace(/\.$/, "");
  if (!/^\p{L}{2,12}$/u.test(lower)) return null;
  return DAY_PREFIXES.find(([prefix]) => lower.startsWith(prefix))?.[1] ?? null;
}

const pad = (hour: string, minute: string | undefined) => `${hour.padStart(2, "0")}:${minute ?? "00"}`;

/**
 * A week read from hours written as text in a spec ("Ti–La 7–15", "Su–Ma
 * suljettu", "Mån–fre 7–17, lör 8–14"), to start the client's week from what
 * their site already says. Days the text does not name are closed. Null when
 * any part of it is not understood: then the client fills the week in.
 */
export function weekFromText(text: string): ClientHours["week"] | null {
  const parts = text.split(/\n|·|,|;/).map((part) => part.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!parts.length) return null;
  const week = Object.fromEntries(DAYS.map((day) => [day, null])) as ClientHours["week"];
  for (const part of parts) {
    const match = part.match(/^(\p{L}+\.?)(?:\s*[–-]\s*(\p{L}+\.?))?\s*:?\s+(?:(?:klo|kl\.?)\s+)?(?:(\d{1,2})(?:[.:](\d{2}))?\s*[–-]\s*(\d{1,2})(?:[.:](\d{2}))?|(suljettu|stängt|closed))\.?$/iu);
    if (!match) return null;
    const first = dayFrom(match[1]);
    const last = match[2] ? dayFrom(match[2]) : first;
    if (!first || !last) return null;
    let hours: DayHours | null = null;
    if (!match[7]) {
      hours = { open: pad(match[3], match[4]), close: pad(match[5], match[6]) };
      if (dayHoursProblem(hours)) return null;
    }
    for (let i = DAYS.indexOf(first); ; i = (i + 1) % 7) {
      week[DAYS[i]] = hours;
      if (DAYS[i] === last) break;
    }
  }
  return week;
}

/**
 * A time as a person may type it, read on the 24-hour clock Finland uses: "7", "07", "7.30", "7:30", "7,30", "730",
 * "klo 7", "7 pm"; or a whole day in one field, "7-15". The checks above stay strict ("HH:MM" only): this is read
 * before them, and only what is clear is read. "7.3" could be 7.30 or 7.03, so it is not read; the one that is
 * most likely is offered instead (`suggestion`), for the person to choose.
 */
export type TypedTime =
  | { kind: "empty" }
  | { kind: "time"; time: string; exact: boolean }
  | { kind: "range"; open: string; close: string }
  | { kind: "unclear"; suggestion?: string };

const clockTime = (hour: number, minute: number): string | null => (hour <= 23 && minute <= 59 ? `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}` : null);

function readOneTime(typed: string): Extract<TypedTime, { kind: "time" | "unclear" }> {
  const text = typed.replace(/^(?:klo|kl)\.?\s*/i, "").trim().toLowerCase();
  let match = /^(\d{1,2})(?:[.:,](\d{2}))?$/.exec(text) ?? /^(\d{1,2})(\d{2})$/.exec(text);
  if (match) {
    const time = clockTime(Number(match[1]), Number(match[2] ?? 0));
    return time ? { kind: "time", time, exact: false } : { kind: "unclear" };
  }
  match = /^(\d{1,2})[.:,](\d)$/.exec(text);
  if (match) {
    const suggestion = Number(match[2]) <= 5 ? clockTime(Number(match[1]), Number(match[2]) * 10) : null;
    return suggestion ? { kind: "unclear", suggestion } : { kind: "unclear" };
  }
  match = /^(\d{1,2})(?:[.:](\d{2}))?\s*([ap])\.?\s*m\.?$/.exec(text);
  if (match && Number(match[1]) >= 1 && Number(match[1]) <= 12) {
    const time = clockTime((Number(match[1]) % 12) + (match[3] === "p" ? 12 : 0), Number(match[2] ?? 0));
    if (time) return { kind: "time", time, exact: false };
  }
  return { kind: "unclear" };
}

export function readTime(typed: string): TypedTime {
  const text = typed.trim();
  if (!text) return { kind: "empty" };
  if (TIME.test(text)) return { kind: "time", time: text, exact: true };
  const parts = text.split(/\s*[-–—]\s*/);
  if (parts.length === 2 && parts[0] && parts[1]) {
    const [open, close] = parts.map(readOneTime);
    return open.kind === "time" && close.kind === "time" ? { kind: "range", open: open.time, close: close.time } : { kind: "unclear" };
  }
  return parts.length === 1 ? readOneTime(text) : { kind: "unclear" };
}

/** A day's two fields as typed, read. `read`: something was typed otherwise than "HH:MM" and was read. `unclear`: fields left as typed. */
export interface ReadTimes {
  open: string;
  close: string;
  read: boolean;
  unclear: { field: "open" | "close"; suggestion?: string }[];
}

/**
 * Reads a day's opening and closing time. A range typed in one field fills both when the other is empty or says the
 * same; when the other field says something else, neither is guessed and the field with the range is unclear.
 */
export function readTimes(open: string, close: string): ReadTimes {
  const first = readTime(open);
  const second = readTime(close);
  const agrees = (other: TypedTime, time: string) => other.kind === "empty" || (other.kind === "time" && other.time === time);
  if (first.kind === "range") return agrees(second, first.close) ? { open: first.open, close: first.close, read: true, unclear: [] } : { open, close, read: false, unclear: [{ field: "open" }] };
  if (second.kind === "range") return agrees(first, second.open) ? { open: second.open, close: second.close, read: true, unclear: [] } : { open, close, read: false, unclear: [{ field: "close" }] };
  const unclear: ReadTimes["unclear"] = [];
  for (const [field, reading] of [["open", first], ["close", second]] as const) if (reading.kind === "unclear") unclear.push({ field, ...(reading.suggestion ? { suggestion: reading.suggestion } : {}) });
  return {
    open: first.kind === "time" ? first.time : open,
    close: second.kind === "time" ? second.time : close,
    read: (first.kind === "time" && !first.exact) || (second.kind === "time" && !second.exact),
    unclear,
  };
}

/**
 * When a day closes at or before it opens, the closing time on the afternoon clock, if that comes after the opening:
 * 7–3 is most likely 7–15. Null when there is no such time (16–15). Offered to the person, never applied by itself.
 */
export function laterCloseTime(open: string, close: string): string | null {
  if (!TIME.test(open) || !TIME.test(close) || close > open) return null;
  const [hour, minute] = close.split(":").map(Number);
  const later = hour < 12 ? clockTime(hour + 12, minute) : null;
  return later && later > open ? later : null;
}

/** A week with every day closed: where a client starts when their site's hours could not be read. */
export function closedWeek(): ClientHours["week"] {
  return Object.fromEntries(DAYS.map((day) => [day, null])) as ClientHours["week"];
}
