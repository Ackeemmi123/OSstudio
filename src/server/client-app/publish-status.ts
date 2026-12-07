/**
 * The publish journey: what the client sees after pressing Publish.
 *
 * A publish is answered at once (the checks and the database's own come
 * first), and the build and the hosting run after the answer. The client is
 * sent to /app/publish, which names three steps: the checks (done by then),
 * the build, and live. It says the client may leave; it asks
 * /app/publish/status for the next step while it is open; Home shows a
 * publish that is running. The end is the clearest moment: "Verkossa klo
 * 14.32", a link to the site, and Undo. A failure says that the earlier
 * version is still live, and Try again sends what was typed again.
 *
 * Everything is read from what the database already tells the signed-in
 * user (client_app_state): `publishing` while a publish is open, and the
 * newest finished ones in `changes`. The link names no publish and no
 * client: only where in the client's own list to start following
 * (`after`), which screen it came from, and when it was pressed. So it can
 * only ever show the signed-in client's own publishes.
 */
import { todayInFinland } from "@/lib/client-app/hours";
import type { ClientAppState } from "./contract";
import { backLink, escapeHtml as e, shell } from "./pages";
import { OFFER_WORDS } from "./words-offers";
import { PUBLISH_WORDS, type PublishWords } from "./words-publish";
import { WORDS, type AppLocale } from "./words";

/** The requests a publish can start from: where Try again sends it. */
export const JOURNEY_FROM = ["hours", "hours/closed-today", "hours/open-today", "undo", "offers/publish", "offers/remove", "products/sold-out", "products/back", "products/publish", "lunch/publish"] as const;
export type JourneyFrom = (typeof JOURNEY_FROM)[number];
/** The ones whose Try again needs what the person typed (kept on the phone by the page's script). */
const TYPED: readonly JourneyFrom[] = ["hours", "offers/publish", "products/publish", "lunch/publish"];
/** The screen to make the change again on. */
const SCREEN: Partial<Record<JourneyFrom, string>> = { hours: "/app/hours", "offers/publish": "/app/offers", "products/publish": "/app/products", "lunch/publish": "/app/lunch" };
/** The ones that change the opening hours: the end reminds of Google when the app does not send them there itself. */
const HOURS: readonly JourneyFrom[] = ["hours", "hours/closed-today", "hours/open-today", "undo"];
/** An offer's id or a product's id, as the forms carry them. */
const ID = /^[0-9A-Za-z_-]{1,64}$/;
const MS = /^[0-9]{1,15}$/;

/**
 * A publish runs inside the request that started it, after the answer, and cannot outlive it: the route allows 300
 * seconds (src/app/app/[[...path]]/route.ts, maxDuration). One still open after this long has stopped, whatever the
 * database says (it closes such a publish only after ten minutes).
 */
export const STOPPED_AFTER_MS = 330_000;
/** How long after Publish was pressed a one-tap Try again is still offered (an hour). */
const RETRY_WINDOW_MS = 3_600_000;

/** What the status screen follows. Every part may come from a link, so each is checked and may be null. */
export interface Follow {
  from: JourneyFrom | null;
  /** The time of the newest entry in the client's list when the publish was opened (ms), or 0 when there was none. */
  after: number | null;
  /** When Publish was pressed, by this server's clock (ms). */
  startedAt: number | null;
  /** The offer or product it was about. */
  id: string | null;
  /** The end offers Share (an offer, a product note with words or a photo, a lunch menu). */
  share: boolean;
}

export function followFrom(params: URLSearchParams): Follow {
  const from = params.get("from");
  const number = (name: string) => {
    const value = params.get(name) ?? "";
    return MS.test(value) ? Number(value) : null;
  };
  const id = params.get("id") ?? "";
  return { from: (JOURNEY_FROM as readonly string[]).includes(from ?? "") ? (from as JourneyFrom) : null, after: number("after"), startedAt: number("t"), id: ID.test(id) ? id : null, share: params.get("share") === "1" };
}

function query(follow: Follow): string {
  const params = new URLSearchParams();
  if (follow.from) params.set("from", follow.from);
  if (follow.startedAt !== null) params.set("t", String(follow.startedAt));
  if (follow.after !== null) params.set("after", String(follow.after));
  if (follow.id && ID.test(follow.id)) params.set("id", follow.id);
  if (follow.share) params.set("share", "1");
  return params.toString();
}

/** The status screen's address for a publish just opened. */
export function journeyPath(follow: Follow): string {
  const asked = query(follow);
  return asked ? `/app/publish?${asked}` : "/app/publish";
}

/** Where to start following: the newest entry of the client's list (finished publishes only), or 0 for none. */
export function markerOf(state: ClientAppState): number {
  const newest = state.changes[0] ? Date.parse(state.changes[0].at) : 0;
  return Number.isFinite(newest) ? newest : 0;
}

type Change = ClientAppState["changes"][number];
export type Journey =
  | { step: "building" }
  | { step: "live"; change: Change; latest: boolean }
  | { step: "failed"; change: Change }
  | { step: "stopped" }
  | { step: "none" };

/** How the followed publish stands, from what the database says now. `now`: this server's clock (ms). */
export function journeyOf(state: ClientAppState, follow: Pick<Follow, "after" | "startedAt">, now: number): Journey {
  // The client's own changes and Undos, newest first; a nightly rebuild is not one.
  const own = state.changes.filter((change) => change.kind !== "refresh");
  if (state.publishing) return follow.startedAt !== null && now - follow.startedAt > STOPPED_AFTER_MS ? { step: "stopped" } : { step: "building" };
  let followed: Change | undefined;
  if (follow.after === null) {
    followed = own[0];
    if (!followed) return { step: "none" };
  } else {
    // At most one publish is open for a client at a time, so the first of the client's own to finish after the
    // marker is the one followed. The list holds the newest five: when all five are newer, it may have dropped off.
    const newer = state.changes.filter((change) => Date.parse(change.at) > follow.after!);
    if (newer.length >= 5 && newer.length === state.changes.length) return { step: "none" };
    followed = newer.filter((change) => change.kind !== "refresh").at(-1);
    // Only a nightly rebuild finished after the marker (Home was following that): nothing of the client's to tell.
    // Nothing at all: not open, and not finished, so it was cut off before it could say how it went.
    if (!followed) return newer.length ? { step: "none" } : { step: "stopped" };
  }
  return followed.status === "published" ? { step: "live", change: followed, latest: followed === own[0] } : { step: "failed", change: followed };
}

const TIME: Record<AppLocale, Intl.DateTimeFormat> = {
  fi: new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", hour: "numeric", minute: "2-digit" }),
  sv: new Intl.DateTimeFormat("sv-FI", { timeZone: "Europe/Helsinki", hour: "numeric", minute: "2-digit" }),
  en: new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit" }),
};
const DAY: Record<AppLocale, Intl.DateTimeFormat> = {
  fi: new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric" }),
  sv: new Intl.DateTimeFormat("sv-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric" }),
  en: new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", day: "numeric", month: "short" }),
};

/** "Verkossa klo 14.32", with the day when it was not today. */
export function liveLine(locale: AppLocale, at: string, now: Date): string {
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return PUBLISH_WORDS[locale].steps[2];
  const otherDay = todayInFinland(when) !== todayInFinland(now);
  return PUBLISH_WORDS[locale].liveAt(TIME[locale].format(when), otherDay ? DAY[locale].format(when) : null);
}

/** "unconfirmed": drawn like "stopped", but said as what it is: nobody knows whether it went live. */
type StepState = "done" | "now" | "todo" | "stopped" | "unconfirmed";
const CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const STOP = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><path d="M12 6v7"/><path d="M12 18h.01"/></svg>`;

/** The three steps, each told in words as well as by its mark: done, in progress (also visible), waiting, or did not work / not confirmed (also visible). */
function steps(p: PublishWords, states: [StepState, StepState, StepState]): string {
  return `<ol class="steps">${p.steps
    .map((label, i) => {
      const state = states[i];
      const word = state === "done" ? p.stepDone : state === "now" ? p.stepNow : state === "stopped" ? p.stepStopped : state === "unconfirmed" ? p.stepUnconfirmed : p.stepWaiting;
      const told = state === "now" || state === "stopped" || state === "unconfirmed" ? `<span class="step-state">${e(word)}</span>` : `<span class="sr">, ${e(word)}</span>`;
      return `<li class="${state === "unconfirmed" ? "stopped" : state}"${state === "now" ? ' aria-current="step"' : ""}><span class="step-mark" aria-hidden="true">${state === "done" ? CHECK : state === "stopped" || state === "unconfirmed" ? STOP : ""}</span><span class="step-text"><span class="step-label">${e(label)}</span>${told}${state === "now" ? '<span class="progress" aria-hidden="true"></span>' : ""}</span></li>`;
    })
    .join("")}</ol>`;
}

function siteLink(state: ClientAppState, p: PublishWords, className: string): string {
  return state.site ? `<a class="${className}" href="${e(state.site.url)}" rel="noopener noreferrer" target="_blank">${e(p.viewSite)}</a>` : "";
}

/** Where Share is, after the change is live. */
function shareLink(follow: Follow): string | null {
  if (!follow.share) return null;
  if (follow.from === "offers/publish" && follow.id) return `/app/offers?done=published&share=${encodeURIComponent(follow.id)}`;
  if (follow.from === "products/publish" && follow.id) return `/app/products?done=published&share=${encodeURIComponent(follow.id)}`;
  if (follow.from === "lunch/publish") return "/app/lunch?done=published";
  return null;
}

/** Try again: the same request again, through the same checks. What was typed comes back from this phone (the script). */
function retry(state: ClientAppState, p: PublishWords, follow: Follow, journey: Journey, now: Date): string {
  if (!state.publishingEnabled || !state.site) return "";
  const typed = !follow.from || TYPED.includes(follow.from);
  if (!typed) {
    // A one-tap request (Undo, close today, remove, sold out) is repeated only for a publish this person just pressed:
    // the time in the link is recent and no later than how it ended. A link made by someone else names no such thing,
    // and "Try again" must never do what the person did not ask for.
    const ended = journey.step === "failed" ? Date.parse(journey.change.at) : null;
    const fresh = follow.startedAt !== null && now.getTime() - follow.startedAt <= RETRY_WINDOW_MS && (ended === null || (Number.isFinite(ended) && follow.startedAt <= ended && now.getTime() - ended <= RETRY_WINDOW_MS));
    if (!fresh) return `<div class="retry"><a class="button quiet" href="/app">${e(p.redo)}</a></div>`;
    const id = follow.id && follow.from !== "undo" && !follow.from!.startsWith("hours") ? `<input type="hidden" name="id" value="${e(follow.id)}">` : "";
    return `<div class="retry"><form method="post" action="/app/${follow.from}" data-slow>${id}<button>${e(p.tryAgain)}</button></form></div>`;
  }
  const action = follow.from ? `/app/${follow.from}` : "";
  const allowed = JOURNEY_FROM.map((from) => `/app/${from}`).join(" ");
  const screen = follow.from ? SCREEN[follow.from] : undefined;
  return `<div class="retry"><p class="hint" data-kept hidden>${e(p.kept)}</p><form method="post" action="${e(action)}" data-retry="typed" data-allowed="${e(allowed)}" data-slow hidden><button>${e(p.tryAgain)}</button></form>${screen ? `<a class="button quiet" href="${screen}">${e(p.redo)}</a>` : ""}</div>`;
}

export interface JourneyInput {
  locale: AppLocale;
  state: ClientAppState;
  follow: Follow;
  journey: Journey;
  now: Date;
  /** The app sends the opening hours to Google itself, so the end does not remind of it. */
  sendsToGoogle: boolean;
}

/** What the status screen shows of the publish: the block that is swapped in place while it runs. */
export function journeyPanel(input: JourneyInput): string {
  const { locale, state, follow, journey } = input;
  const p = PUBLISH_WORDS[locale];
  const w = WORDS[locale];
  const head = (text: string) => `<h1 class="headline" id="journey-title">${e(text)}</h1>`;
  if (journey.step === "building") {
    return `<section class="journey" aria-labelledby="journey-title">${head(p.workingTitle)}${steps(p, ["done", "now", "todo"])}<p class="leave">${e(p.leave)}</p><p>${e(p.usually)}</p></section>`;
  }
  if (journey.step === "live") {
    const share = shareLink(follow);
    const undo = journey.latest && journey.change.kind === "change" && state.canUndo && state.publishingEnabled ? `<form method="post" action="/app/undo" class="journey-undo" data-slow><button class="quiet small">${e(w.undo)}</button></form>` : "";
    const google = !input.sendsToGoogle && follow.from && HOURS.includes(follow.from) && journey.change.kind === "change" ? `<div class="note"><strong>${e(w.googleTitle)}</strong>${e(w.googleText)} <a class="tap" href="https://business.google.com/" rel="noopener noreferrer" target="_blank">${e(w.googleLink)}</a></div>` : "";
    return `<section class="journey live" aria-labelledby="journey-title" data-journey="live">${head(liveLine(locale, journey.change.at, input.now))}${steps(p, ["done", "done", "done"])}<p>${e(journey.change.kind === "undo" ? p.liveTextUndo : p.liveText)}</p>${siteLink(state, p, "button on-pine")}</section>
${share ? `<a class="button quiet" href="${e(share)}">${e(OFFER_WORDS[locale].shareTitle)}</a>` : ""}${undo}${google}`;
  }
  if (journey.step === "failed" || journey.step === "stopped") {
    const failed = journey.step === "failed";
    const help = `<p>${e(p.failedWhat(state.studio))}${state.studioEmail ? ` <a class="tap" href="mailto:${e(state.studioEmail)}">${e(state.studioEmail)}</a>` : ""}</p>`;
    return `<section class="journey failed" aria-labelledby="journey-title">${head(failed ? p.failedTitle : p.stoppedTitle)}${steps(p, ["done", failed ? "stopped" : "unconfirmed", "todo"])}<p><strong>${e(failed ? p.failedText : p.stoppedText)}</strong></p>${failed ? help : `<p>${e(p.stoppedWhat)}</p><p>${siteLink(state, p, "tap")}</p>`}</section>
${retry(state, p, follow, journey, input.now)}`;
  }
  return `<section class="journey" aria-labelledby="journey-title">${head(p.title)}<p>${e(p.noneText)}</p></section>`;
}

/** The one sentence a screen reader is told when the step changes. */
export function journeySaid(input: Pick<JourneyInput, "locale" | "journey" | "now">): string {
  const p = PUBLISH_WORDS[input.locale];
  const { journey } = input;
  if (journey.step === "building") return p.workingTitle;
  if (journey.step === "live") return `${liveLine(input.locale, journey.change.at, input.now)}. ${journey.change.kind === "undo" ? p.liveTextUndo : p.liveText}`;
  if (journey.step === "failed") return `${p.failedTitle}. ${p.failedText}`;
  if (journey.step === "stopped") return `${p.stoppedTitle}. ${p.stoppedText}`;
  return p.noneText;
}

/** The status screen, /app/publish. */
export function publishStatusPage(input: JourneyInput & { nonce: string }): string {
  const p = PUBLISH_WORDS[input.locale];
  const poll = input.journey.step === "building" ? ` data-poll="/app/publish/status?${e(query(input.follow))}"` : "";
  const body = `${backLink(WORDS[input.locale].back)}
<div id="journey-panel"${poll}>${journeyPanel(input)}</div>
<p class="sr" id="journey-said" role="status" aria-live="polite"></p>`;
  return shell({ locale: input.locale, nonce: input.nonce, title: p.title, body, path: "/app/publish", signedIn: input.state.user.email });
}

/** What /app/publish/status answers: the step, the sentence to say, and the block to show. Home asks only for the step. */
export function journeyStatus(input: JourneyInput, view: "full" | "home"): { step: Journey["step"]; said?: string; html?: string } {
  if (view === "home") return { step: input.journey.step };
  return { step: input.journey.step, said: journeySaid(input), html: journeyPanel(input) };
}

/**
 * The block on Home: a publish that is running (its steps, small), or, when Home was opened again by the running
 * block itself (`after`), how that publish ended. Empty otherwise: the list of recent changes tells the rest.
 */
export function homeJourney(input: { locale: AppLocale; state: ClientAppState; after: number | null; now: Date }): string {
  const { locale, state } = input;
  const p = PUBLISH_WORDS[locale];
  if (state.publishing) {
    const after = markerOf(state);
    return `<section class="journey compact" aria-labelledby="journey-title" data-poll="/app/publish/status?view=home&amp;after=${after}" data-home="/app?after=${after}">
<h2 class="headline" id="journey-title">${e(p.workingTitle)}</h2>${steps(p, ["done", "now", "todo"])}
<p class="leave">${e(p.leave)}</p>
<p><a class="tap" href="/app/publish?after=${after}">${e(p.showStatus)}</a></p>
</section>`;
  }
  if (input.after === null) return "";
  const journey = journeyOf(state, { after: input.after, startedAt: null }, input.now.getTime());
  if (journey.step === "live") {
    // Quiet on Home: the door sign stays the one bold thing there.
    return `<section class="journey compact done" aria-labelledby="journey-title" data-journey="live"><h2 class="headline" id="journey-title">${CHECK.replace("<svg ", '<svg aria-hidden="true" ')}${e(liveLine(locale, journey.change.at, input.now))}</h2><p>${e(journey.change.kind === "undo" ? p.liveTextUndo : p.liveText)}</p>${state.site ? `<p>${siteLink(state, p, "tap")}</p>` : ""}</section>`;
  }
  if (journey.step === "failed" || journey.step === "stopped") {
    return `<section class="journey compact failed" aria-labelledby="journey-title"><h2 class="headline" id="journey-title">${e(journey.step === "failed" ? p.failedTitle : p.stoppedTitle)}</h2><p>${e(journey.step === "failed" ? p.failedText : p.stoppedText)}</p><p><a class="tap" href="/app/publish?after=${input.after}">${e(p.showStatus)}</a></p></section>`;
  }
  return "";
}
