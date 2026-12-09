/**
 * The client app's requests: every address under /app. Signing in with an
 * e-mailed code, the home screen, opening hours, Undo and the owner's one
 * staff member. Each screen is a plain form that posts here and is sent on
 * to a page (so reloading never repeats a publish). A publish is answered as
 * soon as it has passed its checks and the database has opened it; the
 * build and the hosting run after the answer, and the client follows them on
 * /app/publish (publish-status.ts).
 *
 * A request knows its client only through the session cookie; no address or
 * form field names a client. Without a good session every signed-in address
 * shows the sign-in page, whatever the reason. Pure apart from `deps`, so it
 * is tested without a server.
 */
import { closedWeek, checkHours, hoursOn, todayInFinland, weekFromText, withoutPastExceptions, type ClientHours } from "@/lib/client-app/hours";
import { withoutEndedOffers, withoutOldSoldOut, type ContentLocale } from "@/lib/client-app/offers";
import { checkOffers } from "@/lib/client-app/offers";
import type { ClientGoogle, GoogleStatus } from "./google";
import { googlePage, reviewsPage } from "./google-pages";
import { applyFix, copyMonday, readHoursForm, wasRead } from "./hours-form";
import { APP_ICONS } from "./icons";
import { hasLunch, lunchFormFrom, lunchFormFromState, lunchFormProblems, lunchFromForm, lunchPage, lunchTextsToTranslate, withDayCopied, withMarksFixed, withTranslations } from "./lunch";
import { emptyOfferForm, offerFormFrom, offerFormProblems, offerFromForm, offersPage, textsToTranslate, translationsFrom, writingLanguage, type OfferForm } from "./offers";
import { codePage, formFromHours, formFromRequest, homePage, hoursFromForm, hoursPage, messagePage, peoplePage, signInPage, type HoursForm } from "./pages";
import { noteFromForm, productFormFrom, productFormProblems, productTextsToTranslate, productTranslationsFrom, productsPage, shopProducts, withNote } from "./products";
import { publishClientContent, type ClientPublishOutcome, type ClientPublishRequest } from "./publish";
import { followFrom, homeJourney, journeyOf, journeyPath, journeyStatus, markerOf, publishStatusPage, type JourneyFrom } from "./publish-status";
import { ClientAppNotReady, type ClientAppState, type ClientAppStore } from "./contract";
import { OFFER_WORDS } from "./words-offers";
import { APP_LOCALES, WORDS, type AppLocale } from "./words";

export const SESSION_COOKIE = "client_app_session";
export const LANGUAGE_COOKIE = "client_app_lang";
const SESSION_TOKEN = /^[0-9a-f]{64}$/;
const SESSION_SECONDS = 60 * 24 * 60 * 60;
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export interface ClientAppDeps {
  /** CLIENT_APP_ENABLED. Off: every address answers 404. */
  enabled: boolean;
  store: ClientAppStore | null;
  now: () => Date;
  nonce: string;
  /** Runs work after the response is sent (the code e-mail), so a known address answers as fast as an unknown one. */
  later: (work: () => Promise<unknown>) => void;
  /**
   * The app's public address from the server's configuration (config.ts `clientAppOriginFor`), for the link in a
   * sign-in e-mail and for where a published site's forms post. Null: not configured, so e-mails carry no link and
   * nothing is published. Left out (tests that call this directly): the request's own address.
   */
  origin?: string | null;
  /**
   * The Google connection (google.ts), behind its own switch CLIENT_APP_GOOGLE_ENABLED. Null or left out: off, and
   * then no screen, link or request of Google exists and everything is as it was without it.
   */
  google?: ClientGoogle | null;
}

const notFound = () => new Response("Not found.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });

function cookies(request: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return out;
}

/** The language the person chose, or their browser's first of ours, or Finnish. */
export function localeOf(request: Request): AppLocale {
  const chosen = cookies(request)[LANGUAGE_COOKIE];
  if ((APP_LOCALES as readonly string[]).includes(chosen)) return chosen as AppLocale;
  for (const part of (request.headers.get("accept-language") ?? "").split(",")) {
    const language = part.trim().slice(0, 2).toLowerCase();
    if ((APP_LOCALES as readonly string[]).includes(language)) return language as AppLocale;
  }
  return "fi";
}

function secure(request: Request): boolean {
  const url = new URL(request.url);
  // A browser keeps a Secure cookie on localhost too; the plain-http case is only a test server on 127.0.0.1.
  return url.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https" || !["127.0.0.1", "localhost"].includes(url.hostname);
}

function sessionCookie(request: Request, token: string | null): string {
  return `${SESSION_COOKIE}=${token ?? ""}; Path=/app; HttpOnly; SameSite=Lax; Max-Age=${token ? SESSION_SECONDS : 0}${secure(request) ? "; Secure" : ""}`;
}

/**
 * A form may only be posted from the app's own pages. Safari sends "Origin: null" for a form posted from a page whose
 * referrer policy is no-referrer (as the Fetch standard says); such a post is the app's own only when the browser
 * also says Sec-Fetch-Site: same-origin. Every other "null" is refused, as before.
 */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  if (origin === "null") return request.headers.get("sec-fetch-site") === "same-origin";
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function html(body: string, nonce: string, status = 200, extra: Record<string, string> = {}): Response {
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    // Nothing about the app reaches another site, and the app's own forms keep their Origin (Safari sends "null" under no-referrer).
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  });
  for (const [key, value] of Object.entries(extra)) headers.append(key, value);
  return new Response(body, { status, headers });
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" } });
}

function goTo(path: string, setCookie?: string): Response {
  const headers = new Headers({ Location: path, "Cache-Control": "no-store" });
  if (setCookie) headers.append("Set-Cookie", setCookie);
  return new Response(null, { status: 303, headers });
}

/** The week the site's own text says (the approved spec's hours), or null when there is none or it cannot be read. */
function siteWeek(state: ClientAppState): ClientHours["week"] | null {
  const text = state.site?.specHours ? (state.site.specHours[state.site.locale] ?? Object.values(state.site.specHours)[0] ?? "") : "";
  return text ? weekFromText(text) : null;
}

/** The week the hours form starts from: the client's own, or what their site's text says, or every day closed. */
function startingHours(state: ClientAppState, today: string): { hours: ClientHours; unread: boolean } {
  if (state.hours) return { hours: withoutPastExceptions(state.hours, today), unread: false };
  const week = siteWeek(state);
  return { hours: { week: week ?? closedWeek(), exceptions: [] }, unread: !week };
}

/** The app's screens by their address under /app: where the language buttons may come back to, and what shows the sign-in page to someone signed out. */
const SCREENS = ["", "hours", "people", "offers", "products", "lunch", "google", "reviews", "publish"];

export async function handleClientApp(request: Request, segments: string[], deps: ClientAppDeps): Promise<Response> {
  if (!deps.enabled || !deps.store) return notFound();
  try {
    return await route(request, segments.join("/"), deps, deps.store);
  } catch (error) {
    // The database does not have the client app yet: the same as the app being off.
    if (error instanceof ClientAppNotReady) return notFound();
    throw error;
  }
}

async function route(request: Request, path: string, deps: ClientAppDeps, store: ClientAppStore): Promise<Response> {
  const locale = localeOf(request);
  const w = WORDS[locale];
  const { nonce } = deps;
  const url = new URL(request.url);
  // Never the request's own address when the server was told its address (or told that it has none).
  const origin = deps.origin === undefined ? url.origin : deps.origin;
  const appLink = origin ? `${origin}/app` : null;
  const today = todayInFinland(deps.now());

  if (request.method === "GET" && path === "manifest.webmanifest") {
    const manifest = { name: w.appName, short_name: w.appName, start_url: "/app", scope: "/app", display: "standalone", background_color: "#f7f9fc", theme_color: "#f7f9fc", lang: locale, icons: [192, 512].map((size) => ({ src: `/app/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose: "any maskable" })) };
    return new Response(JSON.stringify(manifest), { headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "no-store" } });
  }
  if (request.method === "GET" && (path === "icon-192.png" || path === "icon-512.png")) {
    return new Response(Buffer.from(APP_ICONS[path === "icon-192.png" ? 192 : 512], "base64"), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
  }
  if (request.method !== "GET" && request.method !== "POST") return notFound();
  if (request.method === "POST" && !sameOrigin(request)) return html(messagePage({ locale, nonce, message: w.error }), nonce, 403);
  const form = request.method === "POST" ? await request.formData().catch(() => new FormData()) : new FormData();
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };

  if (request.method === "POST" && path === "language") {
    const chosen = field("lang");
    const back = SCREENS.some((screen) => field("back") === (screen ? `/app/${screen}` : "/app")) ? field("back") : "/app";
    return goTo(back, (APP_LOCALES as readonly string[]).includes(chosen) ? `${LANGUAGE_COOKIE}=${chosen}; Path=/app; SameSite=Lax; Max-Age=31536000` : undefined);
  }

  // Signing in.
  if (request.method === "POST" && path === "code") {
    const email = field("email").toLowerCase();
    if (email.length > 254 || !EMAIL.test(email)) return html(signInPage({ locale, nonce, email: email.slice(0, 254), problem: "email" }), nonce, 400);
    const asked = await store.requestCode(email);
    if (asked.limited) return html(signInPage({ locale, nonce, email, problem: "limited" }), nonce, 429);
    // While the e-mailed code is good, asking again sends nothing (asked.mail is false).
    if (asked.code && asked.email && asked.mail !== false) {
      const mail = { to: asked.email, subject: w.mailSubject(asked.code), text: w.mailText(asked.code, asked.client ?? "", asked.studio ?? "", appLink) };
      deps.later(() => store.sendMail(mail));
    }
    // The same page whether or not the address is a user's.
    return html(codePage({ locale, nonce, email }), nonce);
  }
  if (request.method === "POST" && path === "sign-in") {
    const email = field("email").toLowerCase();
    const code = field("code").replace(/\s/g, "");
    const session = EMAIL.test(email) && /^[0-9]{6}$/.test(code) ? await store.signIn(email, code) : null;
    if (!session) return html(codePage({ locale, nonce, email: email.slice(0, 254), wrong: true }), nonce, 401);
    return goTo("/app", sessionCookie(request, session.token));
  }

  const token = cookies(request)[SESSION_COOKIE] ?? "";
  if (request.method === "POST" && path === "sign-out") {
    if (SESSION_TOKEN.test(token)) await store.signOut(token);
    return goTo("/app", sessionCookie(request, null));
  }

  // Everything below is for a signed-in user. Without a good session it is the sign-in page, whatever was asked for.
  const state = SESSION_TOKEN.test(token) ? await store.state(token) : null;
  if (!state) {
    if (request.method === "POST" || path === "google/callback") return goTo("/app", token ? sessionCookie(request, null) : undefined);
    if (!SCREENS.includes(path)) return notFound();
    return html(signInPage({ locale, nonce }), nonce, 200, token ? { "Set-Cookie": sessionCookie(request, null) } : {});
  }

  /**
   * A publish: its checks and the database's own are answered now (a refusal comes back with everything typed). Once
   * the database has opened it, the build, the hosting and the record run after the answer (`deps.later`, Next's
   * `after()`), and so does `afterLive` (Google), only when the site is live. The answer is the status screen.
   */
  const begin = async (work: ClientPublishRequest, startedAt: number, journey: { from: JourneyFrom; id?: string; share?: boolean }, afterLive?: () => Promise<unknown>): Promise<{ ok: true; to: string } | Extract<ClientPublishOutcome, { ok: false }>> => {
    const publishing = store.publishing();
    if (!publishing) return { ok: false, reason: "failed" };
    if (!origin) {
      // A site's forms post to this server. Without its configured address nothing is built: a guess would be the request's Host.
      console.error("[client-app] Nothing was published: the app's own address is not configured (CLIENT_APP_ORIGIN)");
      return { ok: false, reason: "failed" };
    }
    try {
      const opened = await publishClientContent(token, work, {
        origin,
        startedAt,
        rest: (finish) =>
          deps.later(async () => {
            const outcome = await finish().catch((error) => {
              console.error("[client-app] A client publish failed", error);
              return { ok: false as const };
            });
            if (outcome.ok && afterLive) await afterLive();
          }),
      }, publishing);
      if (!opened.ok) return opened;
    } catch (error) {
      if (error instanceof ClientAppNotReady) throw error;
      console.error("[client-app] A client publish failed", error);
      return { ok: false, reason: "failed" };
    }
    // Where the status screen starts following: the newest entry of the client's list now, with this publish open and so not in it.
    const now = await store.state(token).catch(() => null);
    return { ok: true, to: journeyPath({ from: journey.from, startedAt, after: now ? markerOf(now) : null, id: journey.id ?? null, share: journey.share ?? false }) };
  };
  const start = startingHours(state, today);
  // While a publish runs the door sign offers nothing: the running publish is shown under it instead.
  const canCloseToday = Boolean(state.site) && state.publishingEnabled && !state.publishing && hoursOn(start.hours, today) !== null && !start.unread;
  // Today closed by a one-day exception of the client's own: the door sign offers to open again.
  const canOpenToday = Boolean(state.site) && state.publishingEnabled && !state.publishing && Boolean(state.hours?.exceptions.some((exception) => exception.from === today && exception.to === today && exception.hours === null));
  const hoursScreen = (formValues: HoursForm, outcome?: Extract<ClientPublishOutcome, { ok: false }>, status = 200, note?: "copied" | "fixed") =>
    html(hoursPage({ locale, nonce, state, form: formValues, live: formFromHours(start.hours), problems: outcome?.problems, refused: outcome && outcome.reason !== "invalid" ? outcome.reason : undefined, checks: outcome?.checks, unread: start.unread, canCloseToday, note }), nonce, status);
  /** The form back on the page with what the checks say of it now, and nothing published. */
  const hoursAgain = (formValues: HoursForm, note?: "copied" | "fixed") => {
    const checked = checkHours(hoursFromForm(formValues), today);
    return checked.ok ? hoursScreen(formValues, undefined, 200, note) : hoursScreen(formValues, { ok: false, reason: "invalid", problems: checked.problems }, 422, note);
  };

  // Google: nothing of it unless its switch is on. "soon": on, but the server has no Google client yet.
  const google = deps.google ?? null;
  const isOwner = state.user.role === "owner";
  const googleStatus = async (): Promise<GoogleStatus | "soon" | null> => (!google ? null : !google.configured ? "soon" : await google.status(token));
  /**
   * After a publish that may have changed the hours: the hours that are live now go to the Google profile too. It
   * comes after the publish and is no part of it: whatever Google answers, the site is published and the client is
   * told so. How it went is kept for Home to show ("Sent to Google ✓", or why not) and written to the log.
   */
  const hoursToGoogle = async (): Promise<void> => {
    if (!google?.configured) return;
    try {
      const status = await google.status(token);
      if (!status?.connected || !status.location) return;
      const after = await store.state(token);
      if (!after) return;
      // The client's own hours. Or, when an Undo took them back to the site's own (the client had hours before
      // and has none now), the week the site's text says, so that Google does not keep the hours that were undone.
      // When that text cannot be read, nothing is sent, and Google keeps what it was last sent.
      const backToSite = !after.hours && state.hours ? siteWeek(after) : null;
      const live = after.hours ?? (backToSite ? { week: backToSite, exceptions: [] } : null);
      if (live) await google.sendHours(token, live, today);
    } catch (error) {
      console.error("[client-app] The opening hours were not sent to Google", error instanceof Error ? error.message.slice(0, 200) : "");
    }
  };

  // Offers: the language the client writes in, the site's languages, and the offers that have not ended.
  const written = writingLanguage(state, locale);
  const siteLocales: ContentLocale[] = state.site?.locales ?? [];
  const currentOffers = withoutEndedOffers(state.offers ?? [], today);
  // With Google connected, the Offers screen has the tick "also on Google".
  const offersGoogle = google?.configured && path.startsWith("offers") ? { google: await googleStatus() } : {};
  const offersScreen = (formValues: OfferForm, more: Partial<Parameters<typeof offersPage>[0]> = {}, status = 200) => html(offersPage({ locale, nonce, state, today, form: formValues, ...offersGoogle, ...more }), nonce, status);

  // Products: only for a client whose site has a shop.
  const products = shopProducts(state, locale);
  const hasProducts = products.length > 0;
  const shopDomain = state.site?.shop?.domain ?? null;
  const notes = withoutOldSoldOut(state.products ?? {}, today);

  // The lunch menu: only for a café or restaurant.
  const lunchOn = hasLunch(state);
  const lunchScreen = (more: Omit<Parameters<typeof lunchPage>[0], "locale" | "nonce" | "state" | "today">, status = 200) => html(lunchPage({ locale, nonce, state, today, ...more }), nonce, status);

  if (request.method === "GET") {
    if (path === "") {
      const done = url.searchParams.get("done");
      const journey = homeJourney({ locale, state, after: followFrom(url.searchParams).after, now: deps.now() });
      return html(homePage({ locale, nonce, state, today, google: await googleStatus(), googleDone: google ? (url.searchParams.get("google") ?? undefined) : undefined, done: done === "published" || done === "undone" ? done : undefined, refused: url.searchParams.get("refused") ?? undefined, iPhone: /iPhone|iPad|iPod/.test(request.headers.get("user-agent") ?? ""), canCloseToday, canOpenToday, journey }), nonce);
    }
    if (path === "publish" || path === "publish/status") {
      // Only ever the signed-in client's own publishes: everything is read from this session's state.
      const follow = followFrom(url.searchParams);
      const journey = journeyOf(state, follow, deps.now().getTime());
      const view = path === "publish/status" && url.searchParams.get("view") === "home" ? "home" : "full";
      // The end of an hours publish reminds of Google, unless the app sends the hours there itself.
      const connected = journey.step === "live" && view === "full" ? await googleStatus() : null;
      const input = { locale, state, follow, journey, now: deps.now(), sendsToGoogle: connected !== null && connected !== "soon" && connected.connected && connected.location !== null };
      if (path === "publish/status") return json(journeyStatus(input, view));
      return html(publishStatusPage({ ...input, nonce }), nonce);
    }
    if (path === "hours") return hoursScreen(formFromHours(start.hours));
    if (path === "offers") {
      const done = url.searchParams.get("done");
      return offersScreen(emptyOfferForm(written, today, crypto.randomUUID()), { done: done === "published" || done === "removed" ? done : undefined, share: url.searchParams.get("share") ?? undefined, refused: url.searchParams.get("refused") ?? undefined, ...(google?.configured ? { googleDone: url.searchParams.get("google") ?? undefined } : {}) });
    }
    if (path === "products" && hasProducts) {
      // The shop is read when the screen opens, so the price and stock shown are the shop's own of this minute.
      const fresh = shopDomain && (await store.readShop(token, shopDomain)) ? ((await store.state(token)) ?? state) : state;
      const done = url.searchParams.get("done");
      return html(productsPage({ locale, nonce, state: fresh, today, done: done === "published" || done === "sold_out" || done === "back" ? done : undefined, share: url.searchParams.get("share") ?? undefined, refused: url.searchParams.get("refused") ?? undefined }), nonce);
    }
    if (google && isOwner && path === "google") {
      const status = await googleStatus();
      // The database has nothing of Google yet (its migration is not applied): no such screen.
      if (!status) return notFound();
      const done = url.searchParams.get("done");
      // With an account connected and no location yet, the owner chooses from what Google lists.
      const locations = status !== "soon" && status.connected && !status.broken && !status.location ? await google.locations(token) : undefined;
      return html(googlePage({ locale, nonce, state, status, locations, done: done === "connected" || done === "chosen" || done === "disconnected" || done === "sent" ? done : undefined, problem: url.searchParams.get("problem") ?? undefined }), nonce);
    }
    if (google?.configured && isOwner && path === "google/connect") {
      // A link, not a form: the way out to Google is a plain navigation. It changes nothing here; it only makes a state for this session.
      const to = origin ? google.authUrl(token, origin) : null;
      return goTo(to ?? "/app/google?problem=failed");
    }
    if (google?.configured && isOwner && path === "google/callback") {
      const result = origin ? await google.connect(token, origin, { code: url.searchParams.get("code") ?? "", state: url.searchParams.get("state") ?? "", error: url.searchParams.get("error") ?? "" }) : "failed";
      return goTo(result === "ok" ? "/app/google?done=connected" : `/app/google?problem=${result}`);
    }
    if (google?.configured && path === "reviews") {
      // Nothing connected (or the database has nothing of Google yet): there is no such screen.
      const status = await googleStatus();
      const result = status && status !== "soon" && status.connected && status.location ? await google.reviews(token) : null;
      if (!result) return notFound();
      return html(reviewsPage({ locale, nonce, state, result }), nonce);
    }
    if (path === "lunch" && lunchOn) {
      const done = url.searchParams.get("done");
      return lunchScreen({ form: lunchFormFromState(state.lunch, written, today), done: done === "published" || done === "removed" ? done : undefined, refused: url.searchParams.get("refused") ?? undefined });
    }
    if (path.startsWith("photo/")) {
      // Only the signed-in user's own client's photos; anything else is "not found".
      const id = path.slice(6);
      const photo = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? await store.photo(token, id) : null;
      if (!photo) return notFound();
      return new Response(Buffer.from(photo.body), { headers: { "Content-Type": photo.mimeType, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" } });
    }
    if (path === "people" && state.user.role === "owner") {
      const done = url.searchParams.get("done");
      return html(peoplePage({ locale, nonce, state, done: done === "invited" || done === "removed" ? done : undefined }), nonce);
    }
    return notFound();
  }

  const startedAt = deps.now().getTime();
  if (path === "hours") {
    // Without the page's script, a one-tap fix and "Tue–Fri same as Monday" post the form: it comes back changed, and nothing is published.
    if (field("fix")) {
      const fixed = applyFix(form, field("fix"));
      return hoursAgain(readHoursForm(formFromRequest(form)), fixed ? "fixed" : undefined);
    }
    const formValues = readHoursForm(formFromRequest(form));
    // Text kept on the phone when a sign-in had ended (pages.ts DRAFT_TARGETS): the form comes back as typed, and nothing is published.
    if (field("do") === "keep") return hoursAgain(formValues);
    if (field("do") === "copy_monday") return hoursAgain(copyMonday(formValues), "copied");
    // A time typed otherwise than "07:00" ("7", "7.30", "7-15") was read: the page shows how before anything is published.
    if (wasRead(formValues)) return hoursAgain(formValues);
    const outcome = await begin({ kind: "hours", hours: hoursFromForm(formValues) }, startedAt, { from: "hours" }, hoursToGoogle);
    if (outcome.ok) return goTo(outcome.to);
    if (outcome.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
    return hoursScreen(formValues, outcome, outcome.reason === "invalid" ? 422 : 409);
  }
  if (path === "hours/closed-today") {
    // Today closed, whatever today's other exception said.
    const exceptions = [...start.hours.exceptions.filter((exception) => !(exception.from === today && exception.to === today)), { from: today, to: today, hours: null }];
    const hours = { week: start.hours.week, exceptions };
    // A longer exception that covers today is the person's to sort out on the hours screen.
    const checked = checkHours(hours, today);
    if (!checked.ok) return hoursScreen(formFromHours(hours), { ok: false, reason: "invalid", problems: checked.problems }, 422);
    const outcome = await begin({ kind: "hours", hours }, startedAt, { from: "hours/closed-today" }, hoursToGoogle);
    if (outcome.ok) return goTo(outcome.to);
    if (outcome.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
    return hoursScreen(formFromHours(hours), outcome, 409);
  }
  if (path === "hours/open-today") {
    // Today's one-day closing taken away: the week's own hours hold again. A longer exception is the hours screen's.
    const hours = { week: start.hours.week, exceptions: start.hours.exceptions.filter((exception) => !(exception.from === today && exception.to === today && exception.hours === null)) };
    const checked = checkHours(hours, today);
    if (!checked.ok) return hoursScreen(formFromHours(hours), { ok: false, reason: "invalid", problems: checked.problems }, 422);
    const outcome = await begin({ kind: "hours", hours }, startedAt, { from: "hours/open-today" }, hoursToGoogle);
    if (outcome.ok) return goTo(outcome.to);
    if (outcome.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
    return hoursScreen(formFromHours(hours), outcome, 409);
  }
  if (path === "offers/edit") return offersScreen(offerFormFrom(form, written, crypto.randomUUID()));
  if (path === "offers/preview") {
    let formValues = offerFormFrom(form, written, crypto.randomUUID());
    // A photo picked now is checked and stored first; one stored in an earlier step comes back by its id.
    const file = form.get("file");
    if (!formValues.photo && file instanceof File && file.size > 0) {
      const added = await store.addPhoto(token, { bytes: new Uint8Array(await file.arrayBuffer()), declaredType: file.type, description: formValues.description, consent: OFFER_WORDS[locale].photoConsent, agreed: field("consent") === "1" });
      if (!added.ok) {
        if (added.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
        return offersScreen(formValues, { photoProblem: OFFER_WORDS[locale].photoProblems[added.reason] }, 422);
      }
      formValues = { ...formValues, photo: added.id };
    }
    if (!formValues.photo) formValues = { ...formValues, description: "" };
    const problems = offerFormProblems(formValues, currentOffers, siteLocales, today);
    if (problems.length) return offersScreen(formValues, { problems }, 422);
    const translated = await store.translate(token, { from: formValues.language, to: siteLocales, texts: textsToTranslate(formValues) });
    if (!translated.ok) {
      if (translated.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
      return offersScreen(formValues, { refused: translated.reason === "limit_hour" ? "translation_limit_hour" : "translation_limit" }, 429);
    }
    return offersScreen({ ...formValues, translations: translationsFrom(translated.languages) }, { preview: { languages: translated.languages } });
  }
  if (path === "offers/publish") {
    const formValues = offerFormFrom(form, written, crypto.randomUUID());
    // With the tick: the same offer as a post on the Google profile, in the client's own words. After the publish is
    // live, and no part of it. The offer's row then says it is on Google.
    const site = state.site;
    const toGoogle = google?.configured && field("google") === "1" && site
      ? async () => {
          const checked = checkOffers([offerFromForm({ ...formValues, translations: {} }, siteLocales)], today);
          if (checked.ok) await google.postOffer(token, checked.offers[0], site.url);
        }
      : undefined;
    const outcome = await begin({ kind: "offers", offers: [...currentOffers.filter((offer) => offer.id !== formValues.id), offerFromForm(formValues, siteLocales)] }, startedAt, { from: "offers/publish", id: formValues.id, share: true }, toGoogle);
    if (outcome.ok) return goTo(outcome.to);
    if (outcome.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
    if (outcome.reason === "invalid") return offersScreen({ ...formValues, translations: {} }, { problems: outcome.contentProblems ?? [{ code: "shape" }] }, 422);
    return offersScreen(formValues, { refused: outcome.reason, preview: { languages: {} } }, 409);
  }
  if (path === "offers/remove") {
    const id = field("id");
    // An offer taken off the site is taken off Google too, when the app posted it there.
    const offGoogle = google?.configured && /^[0-9a-f-]{36}$/.test(id) ? () => google.removePost(token, id) : undefined;
    const outcome = await begin({ kind: "offers", offers: currentOffers.filter((offer) => offer.id !== id) }, startedAt, { from: "offers/remove", id }, offGoogle);
    if (outcome.ok) return goTo(outcome.to);
    if (outcome.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
    return goTo(`/app/offers?refused=${outcome.reason}`);
  }
  if (hasProducts && (path === "products/sold-out" || path === "products/back")) {
    const id = field("id");
    if (!products.some((product) => product.id === id)) return notFound();
    const existing = notes[id] ?? {};
    const note = { ...existing, soldOutOn: today };
    if (path === "products/back") delete (note as { soldOutOn?: string }).soldOutOn;
    // The build shows the shop's own price and stock of now.
    if (shopDomain) await store.readShop(token, shopDomain);
    const outcome = await begin({ kind: "products", products: withNote(notes, id, note) }, startedAt, { from: path, id });
    if (outcome.ok) return goTo(outcome.to);
    if (outcome.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
    return goTo(`/app/products?refused=${outcome.reason}`);
  }
  if (hasProducts && (path === "products/edit" || path === "products/preview" || path === "products/publish")) {
    let formValues = productFormFrom(form, written);
    if (!products.some((product) => product.id === formValues.id)) return notFound();
    const screen = (more: Partial<Parameters<typeof productsPage>[0]>, status = 200) => html(productsPage({ locale, nonce, state, today, form: formValues, ...more }), nonce, status);
    // The product's form open again with what was typed (text kept on the phone when a sign-in had ended): nothing read, translated or published.
    if (path === "products/edit") return screen({});
    if (path === "products/preview") {
      if (field("nophoto") === "1") formValues = { ...formValues, photo: "" };
      const file = form.get("file");
      if (!formValues.photo && file instanceof File && file.size > 0) {
        const added = await store.addPhoto(token, { bytes: new Uint8Array(await file.arrayBuffer()), declaredType: file.type, description: formValues.description, consent: OFFER_WORDS[locale].photoConsent, agreed: field("consent") === "1" });
        if (!added.ok) {
          if (added.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
          return screen({ photoProblem: OFFER_WORDS[locale].photoProblems[added.reason] }, 422);
        }
        formValues = { ...formValues, photo: added.id };
      }
      if (!formValues.photo) formValues = { ...formValues, description: "" };
      const problems = productFormProblems(formValues, today);
      if (problems.length) return screen({ problems }, 422);
      // With a text or a photo there is something to translate and to look at first; without, the note is simply taken away.
      if (formValues.text || formValues.photo) {
        const translated = await store.translate(token, { from: formValues.language, to: siteLocales, texts: productTextsToTranslate(formValues) });
        if (!translated.ok) {
          if (translated.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
          return screen({ refused: translated.reason === "limit_hour" ? "translation_limit_hour" : "translation_limit" }, 429);
        }
        formValues = { ...formValues, translations: productTranslationsFrom(translated.languages) };
        return screen({ preview: { languages: translated.languages } });
      }
    }
    if (shopDomain) await store.readShop(token, shopDomain);
    const outcome = await begin({ kind: "products", products: withNote(notes, formValues.id, noteFromForm(formValues, siteLocales, notes[formValues.id])) }, startedAt, { from: "products/publish", id: formValues.id, share: Boolean(formValues.text || formValues.photo) });
    if (outcome.ok) return goTo(outcome.to);
    if (outcome.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
    if (outcome.reason === "invalid") return screen({ problems: outcome.contentProblems ?? [{ code: "shape" }] }, 422);
    // Refused (busy, switched off, failed): the form again with everything typed, as Offers and Lunch do.
    return screen({ refused: outcome.reason }, 409);
  }
  if (lunchOn && (path === "lunch/edit" || path === "lunch/copy" || path === "lunch/preview" || path === "lunch/publish")) {
    let formValues = lunchFormFrom(form, written, today, state.lunch);
    if (path === "lunch/edit") return lunchScreen({ form: formValues });
    // "Kopioi maanantain ruoat" without the page's script: the form comes back with the dishes added, and that day's field focused.
    if (path === "lunch/copy") {
      const copied = withDayCopied(formValues, field("copy"));
      return lunchScreen({ form: copied, ...(copied !== formValues ? { focus: field("copy") } : {}) });
    }
    if (path === "lunch/preview") {
      // The preview's one-tap fix: marks written in small letters, written again in capitals.
      if (field("fix") === "marks") formValues = withMarksFixed(formValues);
      const problems = lunchFormProblems(formValues, siteLocales, today, state.lunch);
      if (problems.length) return lunchScreen({ form: formValues, problems }, 422);
      // Only the dishes that are new: one that was on the list before keeps its translation.
      const wanted = lunchTextsToTranslate(formValues, siteLocales);
      if (Object.keys(wanted.texts).length) {
        const translated = await store.translate(token, { from: formValues.language, to: siteLocales, texts: wanted.texts, each: true });
        if (!translated.ok) {
          if (translated.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
          return lunchScreen({ form: formValues, refused: translated.reason === "limit_hour" ? "translation_limit_hour" : "translation_limit" }, 429);
        }
        formValues = withTranslations(formValues, translated.languages, wanted.names);
      }
      return lunchScreen({ form: formValues, preview: true });
    }
    const lunch = lunchFromForm(formValues, siteLocales);
    const outcome = await begin({ kind: "lunch", lunch }, startedAt, { from: "lunch/publish", share: lunch.days.length > 0 });
    if (outcome.ok) return goTo(outcome.to);
    if (outcome.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
    if (outcome.reason === "invalid") return lunchScreen({ form: formValues, problems: outcome.lunchProblems ?? [{ code: "shape" }] }, 422);
    return lunchScreen({ form: formValues, refused: outcome.reason, preview: true }, 409);
  }
  if (path === "undo") {
    // An Undo may have put earlier hours back: what is live then goes to Google.
    const outcome = await begin({ kind: "undo" }, startedAt, { from: "undo" }, hoursToGoogle);
    if (outcome.ok) return goTo(outcome.to);
    if (outcome.reason === "signed_out") return goTo("/app", sessionCookie(request, null));
    return goTo(`/app?refused=${outcome.reason}`);
  }
  if (google?.configured && isOwner && path === "google/location") {
    // "accounts/1/locations/2", as the choice was written. The choice is checked against what Google lists (google.ts).
    const chosen = /^(accounts\/[0-9A-Za-z_-]{1,64})\/(locations\/[0-9A-Za-z_-]{1,64})$/.exec(field("location"));
    const outcome = chosen ? await google.choose(token, chosen[1], chosen[2]) : null;
    return goTo(outcome?.ok ? "/app/google?done=chosen" : `/app/google?problem=${outcome?.reason ?? "not_found"}`);
  }
  if (google?.configured && isOwner && path === "google/disconnect") {
    await google.disconnect(token);
    return goTo("/app/google?done=disconnected");
  }
  if (google?.configured && path === "google/send-hours") {
    // The hours that are live, sent again (or for the first time, after connecting). Staff may too: it publishes nothing new.
    // Not while the studio has turned the client's publishing off: nothing of the client's goes out then.
    const outcome = state.hours && state.publishingEnabled ? await google.sendHours(token, state.hours, today) : null;
    return goTo(outcome ? `/app?google=${outcome.ok ? "sent" : outcome.reason}` : "/app");
  }
  if (path === "people/invite" && state.user.role === "owner") {
    const email = field("email").toLowerCase();
    // On every refusal the address comes back in the field as it was typed, to be corrected rather than typed again.
    if (email.length > 254 || !EMAIL.test(email)) return html(peoplePage({ locale, nonce, state, problem: "email", email: email.slice(0, 254) }), nonce, 400);
    const invited = await store.inviteStaff(token, email);
    if (!invited.ok) {
      if (invited.refused === "signed_out") return goTo("/app");
      return html(peoplePage({ locale, nonce, state, problem: invited.refused, email }), nonce, 400);
    }
    // The invitation is the staff member's first sign-in code. The answer below is the same whether or not one is sent.
    const asked = invited.mail === false ? { limited: true as const } : await store.requestCode(email);
    if ("code" in asked && asked.code && asked.email && asked.mail !== false) {
      const mail = { to: asked.email, subject: w.mailSubject(asked.code), text: w.mailText(asked.code, asked.client ?? "", asked.studio ?? "", appLink) };
      deps.later(() => store.sendMail(mail));
    }
    return goTo("/app/people?done=invited");
  }
  if (path === "people/remove" && state.user.role === "owner") {
    await store.removeStaff(token);
    return goTo("/app/people?done=removed");
  }
  return notFound();
}
