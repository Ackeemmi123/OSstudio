/**
 * What the client app says to Google Business Profile, as Google's own
 * reference documents it. One way only: from the app to Google. Nothing here
 * reads a profile's hours or posts back.
 *
 * - Opening hours: `regularHours` and `specialHours` of a Location, sent with
 *   locations.patch.
 *   https://developers.google.com/my-business/reference/businessinformation/rest/v1/accounts.locations
 *   https://developers.google.com/my-business/reference/businessinformation/rest/v1/locations/patch
 * - An offer or a piece of news: a LocalPost of topic type EVENT.
 *   https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts
 * - Reviews, read only.
 *   https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews
 *
 * Pure: no network, no clock of its own. The requests are made in
 * src/server/client-app/google.ts. No real Google account has answered any
 * of this yet: the shapes are the documented ones.
 */
import { DAYS, type ClientHours, type Day, type DayHours } from "./hours";
import type { ClientOffer } from "./offers";

/** The one right the app asks for. Google has no narrower one for a Business Profile. */
export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/business.manage";

/** google.type.TimeOfDay and google.type.Date, as the reference writes them. */
export interface GoogleTime {
  hours: number;
  minutes: number;
}
export interface GoogleDate {
  year: number;
  month: number;
  day: number;
}

const DAY_OF_WEEK: Record<Day, string> = { mon: "MONDAY", tue: "TUESDAY", wed: "WEDNESDAY", thu: "THURSDAY", fri: "FRIDAY", sat: "SATURDAY", sun: "SUNDAY" };

const timeOf = (time: string): GoogleTime => ({ hours: Number(time.slice(0, 2)), minutes: Number(time.slice(3, 5)) });
const dateOf = (date: string): GoogleDate => ({ year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)) });
const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

export interface GoogleTimePeriod {
  openDay: string;
  openTime: GoogleTime;
  closeDay: string;
  closeTime: GoogleTime;
}

export interface GoogleSpecialHourPeriod {
  startDate: GoogleDate;
  endDate?: GoogleDate;
  openTime?: GoogleTime;
  closeTime?: GoogleTime;
  closed?: boolean;
}

/** The part of a Location the app sends. */
export interface GoogleHours {
  regularHours: { periods: GoogleTimePeriod[] };
  specialHours: { specialHourPeriods: GoogleSpecialHourPeriod[] };
}

/** The fields locations.patch is told to replace, and no others. */
export const HOURS_UPDATE_MASK = "regularHours,specialHours";

/** How many special days are sent at most. An exception may be a year long; a profile is not sent more than this. */
export const MAX_SPECIAL_DAYS = 400;

/**
 * A client's hours as a Location's `regularHours` and `specialHours`.
 *
 * A special period may end at most one day after it starts (the reference:
 * "must be the same day as startDate or at most one day later"), so an
 * exception of several days becomes one period per day. Days before `today`
 * are left out. `left`: how many special days did not fit.
 */
export function googleHours(hours: ClientHours, today: string): { body: GoogleHours; left: number } {
  const periods: GoogleTimePeriod[] = [];
  for (const day of DAYS) {
    const open: DayHours | null = hours.week[day];
    if (open) periods.push({ openDay: DAY_OF_WEEK[day], openTime: timeOf(open.open), closeDay: DAY_OF_WEEK[day], closeTime: timeOf(open.close) });
  }
  const special: { date: string; period: GoogleSpecialHourPeriod }[] = [];
  let left = 0;
  for (const exception of hours.exceptions) {
    for (let date = exception.from < today ? today : exception.from; date <= exception.to; date = nextDay(date)) {
      if (special.length >= MAX_SPECIAL_DAYS) {
        left++;
        continue;
      }
      special.push({ date, period: exception.hours ? { startDate: dateOf(date), endDate: dateOf(date), openTime: timeOf(exception.hours.open), closeTime: timeOf(exception.hours.close), closed: false } : { startDate: dateOf(date), closed: true } });
    }
  }
  special.sort((a, b) => a.date.localeCompare(b.date));
  return { body: { regularHours: { periods }, specialHours: { specialHourPeriods: special.map((entry) => entry.period) } }, left };
}

/** A LocalPost as the app creates it: an event with a title, its days, a text and a link to the site. */
export interface GooglePost {
  languageCode: string;
  summary: string;
  topicType: "EVENT";
  event: { title: string; schedule: { startDate: GoogleDate; startTime: GoogleTime; endDate: GoogleDate; endTime: GoogleTime } };
  callToAction: { actionType: "LEARN_MORE"; url: string };
}

/** The reference states no lengths. These are the ones Google's own editor has held to: 58 for an event's title, 1500 for the text. */
export const MAX_POST_TITLE = 58;
export const MAX_POST_SUMMARY = 1500;

const cut = (text: string, max: number) => ([...text].length > max ? `${[...text].slice(0, max - 1).join("").trimEnd()}…` : text);

/**
 * An offer or a piece of news as a Google post, in the client's own words
 * (never a translation). An EVENT, because it fits both an offer and news:
 * a title, the days it holds, a text, and a button to the site. (A post of
 * topic type OFFER ignores the button, and reads wrong for news.) The
 * schedule has all four fields, as the reference requires: the first day
 * from 00:00 to the last day at 23:59. The photo is not sent.
 */
export function googlePost(offer: ClientOffer, siteUrl: string): GooglePost {
  const words = offer.words[offer.language]!;
  return {
    languageCode: offer.language,
    summary: cut(words.text ?? words.title, MAX_POST_SUMMARY),
    topicType: "EVENT",
    event: { title: cut(words.title, MAX_POST_TITLE), schedule: { startDate: dateOf(offer.from), startTime: { hours: 0, minutes: 0 }, endDate: dateOf(offer.to), endTime: { hours: 23, minutes: 59 } } },
    callToAction: { actionType: "LEARN_MORE", url: siteUrl },
  };
}

/** A review as the app shows it. Never stored: it names a person. */
export interface GoogleReview {
  /** The reviewer's name as Google shows it; "" when anonymous. */
  by: string;
  /** 1 to 5; 0 when Google gives none. */
  stars: number;
  comment: string;
  /** When it was written or last changed (RFC 3339), or "". */
  at: string;
  /** The business has answered it. */
  answered: boolean;
}

export interface GoogleReviews {
  reviews: GoogleReview[];
  /** The profile's average, 1 to 5, and how many reviews it has in all. Null when Google gives none. */
  average: number | null;
  total: number | null;
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
/** How much of a review's text and a reviewer's name the app shows. */
const MAX_REVIEW_COMMENT = 2000;
const MAX_REVIEWER_NAME = 80;

/** Characters that may not be shown: control characters and the ones that turn text around. */
const UNSHOWN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const shown = (value: unknown, max: number) => (typeof value === "string" ? [...value.replace(/\s+/g, " ").replace(UNSHOWN, "").trim()].slice(0, max).join("") : "");

/**
 * Reads the answer of reviews.list. It is somebody else's text from the
 * network: every field is checked for its type, cut to a length, and
 * anything unexpected is read as empty. At most `max` reviews.
 */
export function googleReviews(answer: unknown, max = 10): GoogleReviews {
  const body = answer && typeof answer === "object" && !Array.isArray(answer) ? (answer as Record<string, unknown>) : {};
  const list = Array.isArray(body.reviews) ? body.reviews : [];
  const reviews: GoogleReview[] = [];
  for (const entry of list.slice(0, max)) {
    if (!entry || typeof entry !== "object") continue;
    const review = entry as Record<string, unknown>;
    const reviewer = review.reviewer && typeof review.reviewer === "object" ? (review.reviewer as Record<string, unknown>) : {};
    const reply = review.reviewReply && typeof review.reviewReply === "object" ? (review.reviewReply as Record<string, unknown>) : null;
    const at = typeof review.updateTime === "string" ? review.updateTime : typeof review.createTime === "string" ? review.createTime : "";
    reviews.push({
      by: reviewer.isAnonymous === true ? "" : shown(reviewer.displayName, MAX_REVIEWER_NAME),
      stars: typeof review.starRating === "string" && Object.hasOwn(STARS, review.starRating) ? STARS[review.starRating] : 0,
      comment: shown(review.comment, MAX_REVIEW_COMMENT),
      at: Number.isNaN(Date.parse(at)) ? "" : at,
      answered: Boolean(reply && typeof reply.comment === "string" && reply.comment.trim()),
    });
  }
  const average = typeof body.averageRating === "number" && body.averageRating >= 1 && body.averageRating <= 5 ? Math.round(body.averageRating * 10) / 10 : null;
  const total = typeof body.totalReviewCount === "number" && Number.isInteger(body.totalReviewCount) && body.totalReviewCount >= 0 ? body.totalReviewCount : null;
  return { reviews, average, total };
}

/** A location of a profile, for the client to choose from. */
export interface GoogleLocation {
  /** "accounts/123" and "locations/456", as Google names them. */
  account: string;
  location: string;
  title: string;
  /** The street address on one line, to tell two places apart. */
  address: string;
}

export const ACCOUNT_NAME = /^accounts\/[0-9A-Za-z_-]{1,64}$/;
export const LOCATION_NAME = /^locations\/[0-9A-Za-z_-]{1,64}$/;

/** The accounts of accounts.list's answer, by name. */
export function googleAccounts(answer: unknown): string[] {
  const list = answer && typeof answer === "object" && Array.isArray((answer as { accounts?: unknown }).accounts) ? (answer as { accounts: unknown[] }).accounts : [];
  return list.flatMap((entry) => (entry && typeof entry === "object" && typeof (entry as { name?: unknown }).name === "string" && ACCOUNT_NAME.test((entry as { name: string }).name) ? [(entry as { name: string }).name] : []));
}

/** The locations of accounts.locations.list's answer for one account. */
export function googleLocations(account: string, answer: unknown): GoogleLocation[] {
  const list = answer && typeof answer === "object" && Array.isArray((answer as { locations?: unknown }).locations) ? (answer as { locations: unknown[] }).locations : [];
  return list.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const location = entry as { name?: unknown; title?: unknown; storefrontAddress?: unknown };
    if (typeof location.name !== "string" || !LOCATION_NAME.test(location.name)) return [];
    const address = location.storefrontAddress && typeof location.storefrontAddress === "object" ? (location.storefrontAddress as { addressLines?: unknown; postalCode?: unknown; locality?: unknown }) : {};
    const lines = Array.isArray(address.addressLines) ? address.addressLines.filter((line): line is string => typeof line === "string") : [];
    return [{ account, location: location.name, title: shown(location.title, 120) || location.name, address: shown([...lines, [address.postalCode, address.locality].filter((part) => typeof part === "string").join(" ")].filter(Boolean).join(", "), 200) }];
  });
}
