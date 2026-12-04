/**
 * The lunch menu ("Päivän lounas") as a café or restaurant keeps it in the
 * client app: day by day, each day's dishes with their diet marks and,
 * when the place wants, a price.
 *
 * The client writes one dish per line, the way lunch lists are written
 * everywhere: "Lohikeitto L, G 12,90". `parseDish` reads the marks and the
 * price off the end of the line; the app shows how each line was read
 * before anything is published.
 *
 * The client writes in one language. A dish's name in the site's other
 * languages is added by the translation agent and checked
 * (translation-check.ts `safeLunch`); a dish without a safe translation is
 * shown with the client's own words in that language, because a lunch list
 * with a dish missing would be wrong, and the client's own words say
 * nothing they did not write.
 *
 * A day's lunch is shown until that day is over. Pure: no database, no
 * clock of its own. The database repeats the checks (start_client_change).
 */
import { DAYS, datesText, dayOf, daysBetween, isDate, type HoursLocale } from "./hours";

type Locale = HoursLocale;
const LOCALES = ["fi", "sv", "en"] as const;

/**
 * The diet marks a dish may carry, as Finnish lunch lists write them. They
 * are shown as written in every language, with what each means under the
 * list (`DIET_MEANINGS`).
 */
export const DIET_MARKS = ["L", "VL", "G", "M", "VE", "VEG"] as const;
export type DietMark = (typeof DIET_MARKS)[number];

export const DIET_MEANINGS: Record<Locale, Record<DietMark, string>> = {
  fi: { L: "laktoositon", VL: "vähälaktoosinen", G: "gluteeniton", M: "maidoton", VE: "vegaaninen", VEG: "kasvisruoka" },
  sv: { L: "laktosfri", VL: "låglaktos", G: "glutenfri", M: "mjölkfri", VE: "vegansk", VEG: "vegetarisk" },
  en: { L: "lactose-free", VL: "low lactose", G: "gluten-free", M: "dairy-free", VE: "vegan", VEG: "vegetarian" },
};

/** How many days of lunch are kept at once, and how far ahead a day may be (this week and the next). */
export const MAX_LUNCH_DAYS = 14;
export const MAX_LUNCH_AHEAD = 13;
export const MAX_DISHES = 8;
export const MAX_DISH_NAME = 80;
/** A price in cents: at most 999,99 €. */
export const MAX_DISH_PRICE = 99999;

/** Markup and anything invisible: never in a text a client writes (as offers.ts). */
const FORBIDDEN = /[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

export interface LunchDish {
  /** The dish's name: the client's own under the lunch's `language`, and each translation that passed the checks. */
  words: Partial<Record<Locale, string>>;
  diets?: DietMark[];
  /** In cents, VAT included, as the place says it. */
  price?: number;
}

export interface LunchDay {
  /** "YYYY-MM-DD". */
  date: string;
  dishes: LunchDish[];
}

export interface ClientLunch {
  /** The language the client wrote in. */
  language: Locale;
  /** In order of date, one entry per day, none without dishes. */
  days: LunchDay[];
}

export interface LunchProblem {
  code: "shape" | "date" | "ended" | "too_far" | "too_many_days" | "too_many_dishes" | "dish_long" | "characters" | "price" | "diets";
  /** Which day (its date) and which dish of it (its place in the list). */
  day?: string;
  dish?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

/** What is wrong with a dish's name, or null: a text, trimmed, not empty, at most 80 characters, no markup and nothing invisible. */
export function dishNameProblem(value: unknown): LunchProblem["code"] | null {
  if (typeof value !== "string" || !value || value !== value.trim()) return "shape";
  if ([...value].length > MAX_DISH_NAME) return "dish_long";
  return FORBIDDEN.test(value) ? "characters" : null;
}

/** The lunch without the days that are over: each day's lunch drops off after its day. */
export function withoutPastLunch(lunch: ClientLunch | null | undefined, today: string): ClientLunch | null {
  if (!lunch) return null;
  const days = lunch.days.filter((day) => day.date >= today);
  return days.length ? { language: lunch.language, days } : null;
}

/** Whether the lunch holds a day that is over, which the published site may still show until it is built again. */
export const hasPastLunch = (lunch: ClientLunch | null | undefined, today: string) => Boolean(lunch?.days.some((day) => day.date < today));

export type LunchCheck = { ok: true; lunch: ClientLunch } | { ok: false; problems: LunchProblem[] };

/**
 * Checks a lunch menu from anywhere: exactly the known fields, real dates in
 * order from today to two weeks ahead, one entry per day, one to eight
 * dishes a day, each with a short name without markup in the language the
 * client wrote in, known diet marks, and a price that is a whole number of
 * cents. Returns it with nothing else in it. No days at all is a lunch
 * menu taken away.
 */
export function checkLunch(input: unknown, today: string): LunchCheck {
  if (!isRecord(input) || !onlyKeys(input, ["language", "days"]) || !(LOCALES as readonly unknown[]).includes(input.language) || !Array.isArray(input.days)) return { ok: false, problems: [{ code: "shape" }] };
  const language = input.language as Locale;
  const problems: LunchProblem[] = [];
  if (input.days.length > MAX_LUNCH_DAYS) problems.push({ code: "too_many_days" });
  const days: LunchDay[] = [];
  let last = "";
  for (const value of input.days.slice(0, MAX_LUNCH_DAYS)) {
    if (!isRecord(value) || !onlyKeys(value, ["date", "dishes"]) || !Array.isArray(value.dishes)) {
      problems.push({ code: "shape" });
      continue;
    }
    if (!isDate(value.date)) {
      problems.push({ code: "date" });
      continue;
    }
    const date = value.date;
    const add = (code: LunchProblem["code"], dish?: number) => problems.push({ code, day: date, ...(dish === undefined ? {} : { dish }) });
    const before = problems.length;
    // One entry per day, the earliest first.
    if (date <= last) add("shape");
    last = date;
    if (date < today) add("ended");
    else if (daysBetween(today, date) > MAX_LUNCH_AHEAD) add("too_far");
    if (value.dishes.length < 1) add("shape");
    if (value.dishes.length > MAX_DISHES) add("too_many_dishes");
    const dishes: LunchDish[] = [];
    for (const [index, dish] of value.dishes.slice(0, MAX_DISHES).entries()) {
      if (!isRecord(dish) || !onlyKeys(dish, ["words", "diets", "price"]) || !isRecord(dish.words) || !onlyKeys(dish.words, LOCALES) || !(language in dish.words)) {
        add("shape", index);
        continue;
      }
      const words: LunchDish["words"] = {};
      for (const locale of LOCALES) {
        if (dish.words[locale] === undefined) continue;
        const problem = dishNameProblem(dish.words[locale]);
        if (problem) add(problem, index);
        else words[locale] = dish.words[locale] as string;
      }
      let diets: DietMark[] | undefined;
      if (dish.diets !== undefined) {
        const marks = dish.diets;
        if (!Array.isArray(marks) || !marks.length || marks.some((mark) => !(DIET_MARKS as readonly unknown[]).includes(mark)) || new Set(marks).size !== marks.length) add("diets", index);
        // Always in the one order, so the same marks are the same content.
        else diets = DIET_MARKS.filter((mark) => marks.includes(mark));
      }
      if (dish.price !== undefined && (typeof dish.price !== "number" || !Number.isInteger(dish.price) || dish.price < 1 || dish.price > MAX_DISH_PRICE)) add("price", index);
      dishes.push({ words, ...(diets ? { diets } : {}), ...(dish.price !== undefined ? { price: dish.price as number } : {}) });
    }
    if (problems.length === before) days.push({ date, dishes });
  }
  return problems.length ? { ok: false, problems } : { ok: true, lunch: { language, days } };
}

/** A price as a lunch list writes it: "12,90 €", and in English "€12.90". */
export function priceText(cents: number, locale: Locale): string {
  const euros = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, "0");
  return locale === "en" ? `€${euros}.${rest}` : `${euros},${rest} €`;
}

const MARK = "(?:VEG|VE|VL|L|G|M)";
/** Marks at the end of a line: "L, G", "L G", "(L, G)", "L/G". */
const MARKS_AT_END = new RegExp(`^(.*?)[\\s,]+\\(?(${MARK}(?:[\\s,/]+${MARK})*)\\)?[\\s,.]*$`, "u");
const ONLY_MARK = new RegExp(`^${MARK}$`, "u");
/** A price at the end of a line: "12,90", "12.90 €", "12 €", "12€", "12,50 e", "12 eur". A bare "12" is not read as a price. */
const PRICE_AT_END = /^(.*?)\s+(\d{1,3})(?:[.,](\d{1,2}))?\s*(€|e|eur|euroa)?[\s.]*$/iu;

export interface ParsedDish {
  name: string;
  diets?: DietMark[];
  price?: number;
}

/**
 * Reads one line of a lunch list: the dish's name, then perhaps its diet
 * marks and a price, in either order. "Lohikeitto L, G 12,90" is a salmon
 * soup, lactose-free and gluten-free, for 12,90 €. Null for an empty line.
 * What is not clearly a mark or a price stays in the name.
 */
export function parseDish(line: string): ParsedDish | null {
  let rest = line.replace(/\s+/g, " ").trim().replace(/^[-–•*·]\s*/, "");
  if (!rest) return null;
  let diets: DietMark[] | undefined;
  let price: number | undefined;
  for (let pass = 0; pass < 2; pass++) {
    if (price === undefined) {
      const found = PRICE_AT_END.exec(rest);
      // A price has cents or a euro sign; a number alone may be part of the name ("Pizza 4").
      if (found && (found[3] !== undefined || found[4] !== undefined) && found[1].trim()) {
        const cents = Number(found[2]) * 100 + (found[3] === undefined ? 0 : Number(found[3].padEnd(2, "0")));
        if (cents >= 1 && cents <= MAX_DISH_PRICE) {
          price = cents;
          rest = found[1].trim();
        }
      }
    }
    if (!diets) {
      const found = MARKS_AT_END.exec(rest);
      // "Pihvi 200 G" is a weight, not a claim that the dish is gluten-free: a letter after a number is left in the name.
      if (found && found[1].trim() && !/\d$/.test(found[1].trim()) && !ONLY_MARK.test(found[1].trim())) {
        const marks = found[2].split(/[\s,/]+/);
        diets = DIET_MARKS.filter((mark) => marks.includes(mark));
        rest = found[1].trim();
      }
    }
  }
  const name = rest.replace(/[\s,]+$/, "");
  if (!name) return null;
  return { name, ...(diets?.length ? { diets } : {}), ...(price !== undefined ? { price } : {}) };
}

/** Known marks at the end of a name, in any case: what `parseDish` leaves in the name when they are not in capitals ("l, g"). */
const LOOSE_MARKS_AT_END = /^(.*?\S)[\s,]+\(?((?:veg|ve|vl|l|g|m)(?:[\s,/]+(?:veg|ve|vl|l|g|m))*)\)?[\s,.]*$/iu;

/**
 * Diet marks a dish's name still ends with because they were not written in
 * capitals ("Broileripasta l, g"): the site would show them as part of the
 * name and explain nothing. Null when there are none. A letter after a number
 * is a weight ("Pihvi 200 g"), as in `parseDish`.
 */
export function unreadMarks(name: string): { name: string; marks: string } | null {
  const found = LOOSE_MARKS_AT_END.exec(name);
  if (!found || /\d$/.test(found[1]) || !found[1].replace(/[\s,]+$/, "")) return null;
  return { name: found[1].replace(/[\s,]+$/, ""), marks: found[2] };
}

/** A day's text with every dish whose marks were not read written again with the marks in capitals: the one-tap fix for `unreadMarks`. Other lines stay as typed. */
export function withMarksRead(text: string): string {
  return text
    .split("\n")
    .map((line) => {
      const dish = parseDish(line);
      const unread = dish ? unreadMarks(dish.name) : null;
      if (!dish || !unread) return line;
      const read = parseDish(`${unread.name} ${unread.marks.toUpperCase()}`);
      if (!read?.diets) return line;
      const diets = DIET_MARKS.filter((mark) => read.diets!.includes(mark) || dish.diets?.includes(mark));
      return dishLine({ words: { fi: read.name }, diets, ...(dish.price !== undefined ? { price: dish.price } : {}) }, "fi");
    })
    .join("\n");
}

/**
 * One day's dishes with another day's added after them ("Kopioi maanantain
 * ruoat"): each line of `from` that `to` does not have yet, in its order.
 * Nothing typed is taken away, so a copy never loses a dish.
 */
export function withDishesFrom(to: string, from: string): string {
  const have = new Set(to.split("\n").map((line) => line.trim()).filter(Boolean));
  const added: string[] = [];
  for (const line of from.split("\n").map((entry) => entry.trim())) {
    if (!line || have.has(line)) continue;
    have.add(line);
    added.push(line);
  }
  if (!added.length) return to;
  const kept = to.replace(/\s+$/, "");
  return kept ? `${kept}\n${added.join("\n")}` : added.join("\n");
}

/** A dish as the client would write it on a line, so a stored lunch comes back into the form as it was typed. */
export function dishLine(dish: LunchDish, language: Locale): string {
  return [dish.words[language] ?? "", dish.diets?.join(", ") ?? "", dish.price !== undefined ? priceText(dish.price, "fi") : ""].filter(Boolean).join(" ");
}

const WEEKDAYS: Record<Locale, string[]> = {
  fi: ["Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai", "Lauantai", "Sunnuntai"],
  sv: ["Måndag", "Tisdag", "Onsdag", "Torsdag", "Fredag", "Lördag", "Söndag"],
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
};

const HEADING: Record<Locale, string> = { fi: "Lounaslista", sv: "Lunchmeny", en: "Lunch menu" };

/** The heading a design puts over the lunch. */
export const lunchHeading = (locale: Locale) => HEADING[locale];

/** A day as a lunch list names it: "Maanantai 7.12.", "Måndag 7.12", "Monday 7 Dec". */
export function lunchDayLabel(date: string, locale: Locale): string {
  return `${WEEKDAYS[locale][DAYS.indexOf(dayOf(date))]} ${datesText(date, date, locale)}`;
}

/** The lunch as a design draws it in one language. */
export interface DrawnLunch {
  heading: string;
  days: { date: string; label: string; dishes: { name: string; diets?: string; price?: string }[] }[];
  /** What the marks on the list mean: "L = laktoositon, G = gluteeniton". Absent when no dish has a mark. */
  legend?: string;
}

/**
 * What a site shows of the lunch on `today`, in one language: every day from
 * today on, each dish under its name in that language, or in the client's
 * own words when it has no safe translation. Null when there is nothing left
 * to show.
 */
export function drawnLunch(lunch: ClientLunch | null | undefined, locale: Locale, today: string): DrawnLunch | null {
  const current = withoutPastLunch(lunch, today);
  if (!current) return null;
  const used = new Set<DietMark>();
  const days = current.days.map((day) => ({
    date: day.date,
    label: lunchDayLabel(day.date, locale),
    dishes: day.dishes.map((dish) => {
      dish.diets?.forEach((mark) => used.add(mark));
      return { name: dish.words[locale] ?? dish.words[current.language] ?? "", ...(dish.diets?.length ? { diets: dish.diets.join(", ") } : {}), ...(dish.price !== undefined ? { price: priceText(dish.price, locale) } : {}) };
    }),
  }));
  const legend = DIET_MARKS.filter((mark) => used.has(mark)).map((mark) => `${mark} = ${DIET_MEANINGS[locale][mark]}`).join(", ");
  return { heading: HEADING[locale], days, ...(legend ? { legend } : {}) };
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/**
 * The days the lunch form offers: from today to this week's Sunday, and from
 * Friday on also the whole of next week, so next week's list can be written
 * before the weekend. Any later day that already has a lunch is kept too.
 */
export function lunchFormDays(today: string, lunch?: ClientLunch | null): string[] {
  const place = DAYS.indexOf(dayOf(today));
  const count = 7 - place + (place >= 4 ? 7 : 0);
  const days = new Set(Array.from({ length: count }, (_, n) => addDays(today, n)));
  for (const day of lunch?.days ?? []) if (day.date >= today) days.add(day.date);
  return [...days].sort();
}
