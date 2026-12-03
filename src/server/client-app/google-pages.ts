/**
 * The client app's Google screens: the connection (/app/google, for the
 * owner), the reviews (/app/reviews), and the card on Home that says how the
 * last sending of the opening hours went. Plain forms, like every screen.
 * Nothing here ever holds a token: the screens are drawn from `GoogleStatus`.
 */
import type { GoogleLocation, GoogleReviews } from "@/lib/client-app/google";
import type { ClientAppState } from "./contract";
import type { GoogleRefusal, GoogleStatus } from "./google";
import { escapeHtml as e, shell } from "./pages";
import { GOOGLE_WORDS, type GoogleWords } from "./words-google";
import { WORDS, type AppLocale } from "./words";

const DATE_TIME: Record<AppLocale, Intl.DateTimeFormat> = {
  fi: new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }),
  sv: new Intl.DateTimeFormat("sv-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }),
  en: new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
};
const DATE: Record<AppLocale, Intl.DateTimeFormat> = {
  fi: new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric", year: "numeric" }),
  sv: new Intl.DateTimeFormat("sv-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric", year: "numeric" }),
  en: new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", day: "numeric", month: "short", year: "numeric" }),
};
const when = (format: Intl.DateTimeFormat, value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : format.format(date);
};

/** The sentence for why Google did not take something, or "" for a reason that is not one of ours (it may come from a link). */
export function googleRefusal(g: GoogleWords, reason: string | undefined): string {
  return reason && Object.hasOwn(g.refusals, reason) ? g.refusals[reason as GoogleRefusal] : "";
}

/** How the last sending of the opening hours went, in words, with a button to send them (again). */
function hoursStatus(locale: AppLocale, status: Extract<GoogleStatus, { connected: true }>, hasHours: boolean): string {
  const g = GOOGLE_WORDS[locale];
  const send = (label: string) => (hasHours ? `<form method="post" action="/app/google/send-hours"><button class="quiet">${e(label)}</button></form>` : "");
  if (status.hours.error) return `<p class="problem" role="status">${e(g.hoursFailed)}</p>${send(g.sendAgain)}`;
  if (status.hours.sentAt) return `<p>${e(g.hoursSent(when(DATE_TIME[locale], status.hours.sentAt)))}</p>`;
  return hasHours ? `<p class="lead">${e(g.hoursNotSentYet)}</p>${send(g.sendNow)}` : "";
}

/** The card on Home. Empty when there is nothing to say (staff, and Google not connected). */
export function googleHomeCard(input: { locale: AppLocale; status: GoogleStatus | "soon"; role: "owner" | "staff"; hasHours: boolean }): string {
  const { locale, status, role } = input;
  const g = GOOGLE_WORDS[locale];
  const owner = role === "owner";
  const card = (body: string) => `<section class="card" aria-labelledby="google"><h2 id="google" style="margin-top:0">${e(g.button)}</h2>${body}</section>`;
  const manage = owner ? `<p><a class="tap" href="/app/google">${e(g.title)}</a></p>` : "";
  if (status === "soon") return owner ? card(`<p class="lead">${e(g.soonTitle)}</p>${manage}`) : "";
  if (!status.connected) return owner ? card(`<p class="lead">${e(g.homeNotConnected)}</p><a class="button quiet" href="/app/google">${e(g.connect)}</a>`) : "";
  if (status.broken) return card(`<p class="problem" role="status">${e(owner ? g.broken : g.refusals.reconnect)}</p>${owner ? `<a class="button quiet" href="/app/google">${e(g.again)}</a>` : ""}`);
  if (!status.location) return owner ? card(`<p class="lead">${e(g.homeChoose)}</p><a class="button quiet" href="/app/google">${e(g.chooseTitle)}</a>`) : "";
  return card(`<p class="lead">${e(g.connectedTo(status.location.title))}</p>${hoursStatus(locale, status, input.hasHours)}<p><a class="tap" href="/app/reviews">${e(g.reviews)}</a></p>${manage}`);
}

export interface GooglePageInput {
  locale: AppLocale;
  nonce: string;
  state: ClientAppState;
  status: GoogleStatus | "soon";
  /** The locations to choose from, when one is to be chosen. */
  locations?: { ok: true; locations: GoogleLocation[] } | { ok: false; reason: GoogleRefusal };
  done?: "connected" | "chosen" | "disconnected" | "sent";
  /** Why connecting did not work, or why Google did not take something. May come from a link. */
  problem?: string;
}

export function googlePage(input: GooglePageInput): string {
  const { locale, state, status } = input;
  const w = WORDS[locale];
  const g = GOOGLE_WORDS[locale];
  const done = input.done === "connected" ? g.connected : input.done === "chosen" ? g.chosen : input.done === "disconnected" ? g.disconnected : input.done === "sent" ? g.sent : "";
  const problem = input.problem && Object.hasOwn(g.connectProblems, input.problem) ? g.connectProblems[input.problem as keyof GoogleWords["connectProblems"]] : googleRefusal(g, input.problem);
  // A link, not a form: the page's own rules let a form post only to the app, and the way out to Google is a plain navigation.
  const connectForm = (label: string) => `<a class="button" href="/app/google/connect">${e(label)}</a>`;
  const disconnectForm = `<form method="post" action="/app/google/disconnect"><button class="quiet">${e(g.disconnect)}</button><p class="hint">${e(g.disconnectHint)}</p></form>`;

  let step: string;
  if (status === "soon") {
    step = `<div class="note" role="status"><strong>${e(g.soonTitle)}</strong>${e(g.soon)} <a class="tap" href="https://business.google.com/" rel="noopener noreferrer" target="_blank">${e(w.googleLink)}</a></div>`;
  } else if (!status.connected) {
    step = `<p>${e(g.connectLead)}</p><p class="hint">${e(g.connectWhat)}</p>${connectForm(g.connect)}`;
  } else if (status.broken) {
    step = `<div class="note bad" role="status"><strong>${e(g.broken)}</strong></div>${connectForm(g.again)}${disconnectForm}`;
  } else if (!status.location) {
    const listed = input.locations;
    const choices = listed?.ok
      ? listed.locations.length
        ? `<form method="post" action="/app/google/location"><fieldset><legend>${e(g.chooseTitle)}</legend>${listed.locations
            .map((location, n) => `<label class="check"><input type="radio" name="location" value="${e(`${location.account}/${location.location}`)}"${n === 0 ? " checked" : ""}> <span>${e(location.title)}${location.address ? `<span class="when">${e(location.address)}</span>` : ""}</span></label>`)
            .join("")}</fieldset><button>${e(g.choose)}</button></form>`
        : `<div class="note bad" role="status">${e(g.noLocations)}</div>`
      : `<div class="note bad" role="alert"><strong>${e(googleRefusal(g, listed?.reason ?? "failed"))}</strong></div>`;
    step = `<h2>${e(g.chooseTitle)}</h2><p class="lead">${e(g.chooseLead)}</p>${choices}${disconnectForm}`;
  } else {
    step = `<section class="card"><p class="big">${e(g.connectedTo(status.location.title))}</p><p class="lead">${e(g.connectedBy)}</p>${hoursStatus(locale, status, Boolean(state.hours))}<p><a class="tap" href="/app/reviews">${e(g.reviews)}</a></p></section>${disconnectForm}`;
  }

  const body = `<p><a class="tap" href="/app">← ${e(w.back)}</a></p>
<h1>${e(g.title)}</h1>
<p class="lead">${e(g.lead)}</p>
${done ? `<div class="note good" role="status"><strong>${e(done)}</strong></div>` : ""}
${problem ? `<div class="note bad" role="alert"><strong>${e(problem)}</strong></div>` : ""}
${step}`;
  return shell({ locale, nonce: input.nonce, title: g.title, body, path: "/app/google", signedIn: state.user.email });
}

/** The latest reviews, read from Google for this one look at them, with a link to answer on Google. */
export function reviewsPage(input: { locale: AppLocale; nonce: string; state: ClientAppState; result: { ok: true; reviews: GoogleReviews } | { ok: false; reason: GoogleRefusal } }): string {
  const { locale, state, result } = input;
  const w = WORDS[locale];
  const g = GOOGLE_WORDS[locale];
  let list: string;
  if (!result.ok) {
    list = `<div class="note bad" role="alert"><strong>${e(googleRefusal(g, result.reason))}</strong></div>`;
  } else {
    const { reviews, average, total } = result.reviews;
    const summary = average !== null && total !== null ? `<p class="big">${e(g.average(locale === "en" ? average.toFixed(1) : average.toFixed(1).replace(".", ","), total))}</p>` : "";
    list = reviews.length
      ? `${summary}<ul class="plain">${reviews
          .map((review) => `<li><span><strong>${e(review.by || g.anonymous)}</strong>${review.stars ? ` · <span aria-label="${e(g.stars(review.stars))}">${"★".repeat(review.stars)}${"☆".repeat(5 - review.stars)}</span>` : ""}<span class="when">${e(when(DATE[locale], review.at))}${review.answered ? ` · ${e(g.answered)}` : ""}</span>${review.comment ? `<span style="display:block;margin-top:.25rem">${e(review.comment)}</span>` : ""}</span></li>`)
          .join("")}</ul>`
      : `${summary}<p class="lead">${e(g.noReviews)}</p>`;
  }
  const body = `<p><a class="tap" href="/app">← ${e(w.back)}</a></p>
<h1>${e(g.reviewsTitle)}</h1>
<p class="lead">${e(g.reviewsLead)}</p>
${list}
<a class="button quiet" href="https://business.google.com/" rel="noopener noreferrer" target="_blank">${e(g.answer)}</a>
<p class="hint">${e(g.answerHint)}</p>`;
  return shell({ locale, nonce: input.nonce, title: g.reviewsTitle, body, path: "/app/reviews", signedIn: state.user.email });
}
