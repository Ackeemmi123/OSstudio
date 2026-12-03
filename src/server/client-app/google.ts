/**
 * The client app's connection to Google Business Profile: the owner connects
 * the business's profile once (OAuth, the one right `business.manage`),
 * chooses the location, and from then on the opening hours go to the
 * profile when they are published, an offer can be posted there, and the
 * latest reviews can be read.
 *
 * Rules this file keeps:
 * - One way, from the app to Google. Nothing read from Google is stored,
 *   reviews included.
 * - Google's refresh token is encrypted here before the database sees it
 *   (AES-256-GCM, a key from the server's configuration), bound to the
 *   client it belongs to: a row copied to another client does not open. No
 *   access token is kept. No token is ever given to a screen or to the log.
 * - A client is known only by its user's session token; the database finds
 *   the connection itself. No request names a client or a location that
 *   Google did not list for the connected account.
 * - Nothing here throws at its caller, and nothing here is part of the
 *   website publish: a Google failure is an answer in words and a log entry.
 *
 * Google's documentation, which the requests follow:
 * - OAuth: https://developers.google.com/identity/protocols/oauth2/web-server
 * - accounts.list: https://developers.google.com/my-business/reference/accountmanagement/rest/v1/accounts/list
 * - locations.list: https://developers.google.com/my-business/reference/businessinformation/rest/v1/accounts.locations/list
 * - locations.patch: https://developers.google.com/my-business/reference/businessinformation/rest/v1/locations/patch
 * - localPosts: https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts
 * - reviews.list: https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews/list
 *
 * The network, the clock and the database come in as deps, so all of it is
 * tested against answers written from that documentation. No real Google
 * account has been on the other end yet.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ACCOUNT_NAME, GOOGLE_SCOPE, HOURS_UPDATE_MASK, LOCATION_NAME, googleAccounts, googleHours, googleLocations, googlePost, googleReviews, type GoogleLocation, type GoogleReviews } from "@/lib/client-app/google";
import type { ClientHours } from "@/lib/client-app/hours";
import type { ClientOffer } from "@/lib/client-app/offers";

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  /** 32 bytes: the key the refresh tokens are encrypted with. */
  key: Buffer;
}

/** The connection as the database hands it to the server (public.client_google_connection). */
export interface StoredConnection {
  clientId: string;
  role: "owner" | "staff";
  connected: boolean;
  /** Encrypted. */
  refreshToken: string | null;
  account: string | null;
  location: string | null;
  locationTitle: string | null;
  broken: boolean;
  hoursSentAt: string | null;
  hoursError: string | null;
  posts: Record<string, string>;
}

export type GoogleNote = { what: "hours"; ok: boolean; reason?: string; broken?: boolean } | { what: "connection"; ok: false; reason?: string; broken?: boolean } | { what: "post" | "post_removed"; ok: boolean; offer: string; post?: string; reason?: string; broken?: boolean };

export interface GoogleDb {
  connection: (token: string) => Promise<StoredConnection | null>;
  /** False: not the owner, or signed out. */
  connect: (token: string, sealedRefreshToken: string) => Promise<boolean>;
  choose: (token: string, account: string, location: string, title: string) => Promise<boolean>;
  disconnect: (token: string) => Promise<boolean>;
  /** Counts a request before it is made. "limit": the day's requests for this client are used up. */
  use: (token: string, kind: "send" | "read") => Promise<"ok" | "limit" | "refused">;
  note: (token: string, note: GoogleNote) => Promise<void>;
}

export interface GoogleDeps {
  /** Null: the switch is on, but the client id, the secret or the key is missing. */
  config: GoogleConfig | null;
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal; redirect: "error" }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
  now: () => Date;
  db: GoogleDb;
}

/** Why Google did not take something, as the app says it in words. */
export type GoogleRefusal = "reconnect" | "no_access" | "not_found" | "refused" | "busy" | "limit" | "failed";
/** Null: there was nothing to do (Google is not connected, or no location is chosen). */
export type GoogleOutcome = { ok: true } | { ok: false; reason: GoogleRefusal } | null;

/** What a screen may know of the connection. Never a token. */
export type GoogleStatus =
  | { connected: false }
  | { connected: true; broken: boolean; location: { title: string } | null; hours: { sentAt: string | null; error: string | null }; posted: string[] };

/** The client app's side of Google, as app.ts uses it. */
export interface ClientGoogle {
  /** False: the screen says "coming soon", and nothing else of Google exists. */
  configured: boolean;
  status: (token: string) => Promise<GoogleStatus | null>;
  /** Where the owner is sent to give access. Null when not configured. */
  authUrl: (token: string, origin: string) => string | null;
  connect: (token: string, origin: string, answer: { code: string; state: string; error: string }) => Promise<"ok" | "denied" | "state" | "no_refresh_token" | "refused" | "failed">;
  locations: (token: string) => Promise<{ ok: true; locations: GoogleLocation[] } | { ok: false; reason: GoogleRefusal }>;
  choose: (token: string, account: string, location: string) => Promise<GoogleOutcome>;
  disconnect: (token: string) => Promise<boolean>;
  sendHours: (token: string, hours: ClientHours, today: string) => Promise<GoogleOutcome>;
  postOffer: (token: string, offer: ClientOffer, siteUrl: string) => Promise<GoogleOutcome>;
  removePost: (token: string, offerId: string) => Promise<GoogleOutcome>;
  reviews: (token: string) => Promise<{ ok: true; reviews: GoogleReviews } | { ok: false; reason: GoogleRefusal } | null>;
}

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const ACCOUNTS_URL = "https://mybusinessaccountmanagement.googleapis.com/v1/accounts";
const INFORMATION_URL = "https://mybusinessbusinessinformation.googleapis.com/v1";
const V4_URL = "https://mybusiness.googleapis.com/v4";
const POST_NAME = /^accounts\/[0-9A-Za-z_-]{1,64}\/locations\/[0-9A-Za-z_-]{1,64}\/localPosts\/[0-9A-Za-z_-]{1,128}$/;
const TIMEOUT_MS = 10_000;
const STATE_MINUTES = 10;
/** How many accounts and locations are asked for. A café has one of each; an owner of many places still finds theirs. */
const MAX_ACCOUNTS = 10;
const MAX_LOCATIONS = 50;

const b64 = (bytes: Buffer) => bytes.toString("base64url");

/** Encrypts a refresh token for one client. The client's id is part of what is authenticated, so the result opens for that client only. */
export function sealToken(key: Buffer, clientId: string, token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`client-app-google:${clientId}`));
  const text = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return `v1.${b64(iv)}.${b64(cipher.getAuthTag())}.${b64(text)}`;
}

/** The refresh token a sealed value holds for this client, or null: another client's, another key's, or changed. */
export function openToken(key: Buffer, clientId: string, sealed: string | null): string | null {
  const parts = (sealed ?? "").split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(parts[1], "base64url"));
    decipher.setAAD(Buffer.from(`client-app-google:${clientId}`));
    decipher.setAuthTag(Buffer.from(parts[2], "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], "base64url")), decipher.final()]).toString("utf8") || null;
  } catch {
    return null;
  }
}

const stateKey = (key: Buffer) => createHmac("sha256", key).update("client-app-google:state").digest();
const stateMac = (key: Buffer, expires: string, nonce: string, sessionToken: string) =>
  createHmac("sha256", stateKey(key)).update(`${expires}.${nonce}.${createHash("sha256").update(sessionToken).digest("hex")}`).digest();

/**
 * The `state` that goes to Google and comes back: good for ten minutes and for the session it was made in. Someone
 * who sends a signed-in owner to the callback with their own code cannot make a state for that owner's session, so
 * they cannot connect their own Google account to the owner's client.
 */
export function signState(key: Buffer, sessionToken: string, now: Date): string {
  const expires = String(now.getTime() + STATE_MINUTES * 60_000);
  const nonce = b64(randomBytes(16));
  return `${expires}.${nonce}.${b64(stateMac(key, expires, nonce, sessionToken))}`;
}

export function checkState(key: Buffer, sessionToken: string, state: string, now: Date): boolean {
  const parts = state.split(".");
  if (parts.length !== 3 || !/^\d{1,16}$/.test(parts[0]) || Number(parts[0]) < now.getTime()) return false;
  const given = Buffer.from(parts[2], "base64url");
  const expected = stateMac(key, parts[0], parts[1], sessionToken);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Google's answer, shortened for the log: its status and message, and never anything long enough to be a token. */
function reasonOf(status: number, body: string): string {
  let message = "";
  try {
    const error = (JSON.parse(body) as { error?: { status?: unknown; message?: unknown } | string; error_description?: unknown }) ?? {};
    if (typeof error.error === "string") message = `${error.error} ${typeof error.error_description === "string" ? error.error_description : ""}`;
    else message = `${typeof error.error?.status === "string" ? error.error.status : ""} ${typeof error.error?.message === "string" ? error.error.message : ""}`;
  } catch {
    // Not JSON: the status alone.
  }
  return `${status} ${message}`.replace(/[A-Za-z0-9._~+/-]{40,}/g, "…").replace(/\s+/g, " ").trim().slice(0, 300);
}

function refusalOf(status: number): GoogleRefusal {
  if (status === 401) return "reconnect";
  if (status === 403) return "no_access";
  if (status === 404) return "not_found";
  if (status === 400) return "refused";
  if (status === 429) return "busy";
  return "failed";
}

type Answer = { ok: true; body: unknown } | { ok: false; status: number; reason: string; invalidGrant: boolean };

export function clientGoogle(deps: GoogleDeps): ClientGoogle {
  const { config, db } = deps;

  async function call(method: string, url: string, headers: Record<string, string>, body?: string): Promise<Answer> {
    try {
      const response = await deps.fetch(url, { method, headers, ...(body === undefined ? {} : { body }), signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error" });
      const text = await response.text();
      if (!response.ok) return { ok: false, status: response.status, reason: reasonOf(response.status, text), invalidGrant: /"invalid_grant"/.test(text) };
      try {
        return { ok: true, body: text ? (JSON.parse(text) as unknown) : {} };
      } catch {
        return { ok: false, status: 502, reason: "The answer was not JSON.", invalidGrant: false };
      }
    } catch {
      return { ok: false, status: 0, reason: "Google did not answer.", invalidGrant: false };
    }
  }

  const form = (fields: Record<string, string>) => new URLSearchParams(fields).toString();
  const api = (accessToken: string, method: string, url: string, body?: unknown) =>
    call(method, url, { Authorization: `Bearer ${accessToken}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body === undefined ? undefined : JSON.stringify(body));

  /** An access token for the connection, for this one use. `broken`: Google no longer takes the refresh token. */
  async function accessToken(connection: StoredConnection): Promise<{ ok: true; token: string } | { ok: false; reason: GoogleRefusal; detail: string; broken: boolean }> {
    if (!config) return { ok: false, reason: "failed", detail: "Not configured.", broken: false };
    const refresh = openToken(config.key, connection.clientId, connection.refreshToken);
    // A row that does not open for this client is not this client's connection: it is never used.
    if (!refresh) return { ok: false, reason: "reconnect", detail: "The stored connection could not be opened.", broken: true };
    const answer = await call("POST", TOKEN_URL, { "Content-Type": "application/x-www-form-urlencoded" }, form({ client_id: config.clientId, client_secret: config.clientSecret, refresh_token: refresh, grant_type: "refresh_token" }));
    if (!answer.ok) return answer.invalidGrant ? { ok: false, reason: "reconnect", detail: answer.reason, broken: true } : { ok: false, reason: "failed", detail: answer.reason, broken: false };
    const token = (answer.body as { access_token?: unknown }).access_token;
    return typeof token === "string" && token ? { ok: true, token } : { ok: false, reason: "failed", detail: "No access token came back.", broken: false };
  }

  /** The connection when it can be used: connected, a location chosen, and Google still takes the token as far as is known. */
  async function ready(token: string): Promise<{ connection: StoredConnection & { account: string; location: string } } | { outcome: GoogleOutcome }> {
    if (!config) return { outcome: null };
    const connection = await db.connection(token);
    if (!connection?.connected || !connection.account || !connection.location) return { outcome: null };
    if (!ACCOUNT_NAME.test(connection.account) || !LOCATION_NAME.test(connection.location)) return { outcome: null };
    if (connection.broken) return { outcome: { ok: false, reason: "reconnect" } };
    return { connection: connection as StoredConnection & { account: string; location: string } };
  }

  /** One sending to Google, counted before and noted after. */
  async function send(token: string, note: (ok: boolean, more: { reason?: string; broken?: boolean; post?: string }) => GoogleNote, request: (accessToken: string, connection: StoredConnection & { account: string; location: string }) => Promise<Answer>, read?: (body: unknown) => { post: string } | null): Promise<GoogleOutcome> {
    const found = await ready(token);
    if ("outcome" in found) return found.outcome;
    const allowed = await db.use(token, "send");
    if (allowed !== "ok") return allowed === "limit" ? { ok: false, reason: "limit" } : null;
    const access = await accessToken(found.connection);
    if (!access.ok) {
      await db.note(token, note(false, { reason: access.detail, ...(access.broken ? { broken: true } : {}) }));
      return { ok: false, reason: access.reason };
    }
    const answer = await request(access.token, found.connection);
    if (!answer.ok) {
      await db.note(token, note(false, { reason: answer.reason }));
      return { ok: false, reason: refusalOf(answer.status) };
    }
    const made = read ? read(answer.body) : null;
    if (read && !made) {
      await db.note(token, note(false, { reason: "The answer did not name the post." }));
      return { ok: false, reason: "failed" };
    }
    await db.note(token, note(true, made ?? {}));
    return { ok: true };
  }

  async function listLocations(accessToken: string): Promise<{ ok: true; locations: GoogleLocation[] } | { ok: false; reason: GoogleRefusal }> {
    const accounts = await api(accessToken, "GET", `${ACCOUNTS_URL}?pageSize=20`);
    if (!accounts.ok) return { ok: false, reason: refusalOf(accounts.status) };
    const locations: GoogleLocation[] = [];
    for (const account of googleAccounts(accounts.body).slice(0, MAX_ACCOUNTS)) {
      const listed = await api(accessToken, "GET", `${INFORMATION_URL}/${account}/locations?readMask=name,title,storefrontAddress&pageSize=100`);
      if (!listed.ok) return { ok: false, reason: refusalOf(listed.status) };
      locations.push(...googleLocations(account, listed.body));
      if (locations.length >= MAX_LOCATIONS) break;
    }
    return { ok: true, locations: locations.slice(0, MAX_LOCATIONS) };
  }

  /** The locations Google lists for the connected account, whether or not one is chosen yet. */
  async function locationsOf(token: string): Promise<{ ok: true; locations: GoogleLocation[] } | { ok: false; reason: GoogleRefusal }> {
    const connection = config ? await db.connection(token) : null;
    if (!connection?.connected) return { ok: false, reason: "reconnect" };
    if (connection.broken) return { ok: false, reason: "reconnect" };
    const allowed = await db.use(token, "read");
    if (allowed !== "ok") return { ok: false, reason: allowed === "limit" ? "limit" : "failed" };
    const access = await accessToken(connection);
    if (!access.ok) {
      if (access.broken) await db.note(token, { what: "connection", ok: false, reason: access.detail, broken: true });
      return { ok: false, reason: access.reason };
    }
    return listLocations(access.token);
  }

  const guarded = <T>(work: () => Promise<T>, otherwise: T): Promise<T> =>
    work().catch((error) => {
      // Never a token: only that it failed, and where.
      console.error("[client-app] A request to Google failed", error instanceof Error ? error.message.slice(0, 200) : "");
      return otherwise;
    });

  const removePost = (token: string, offerId: string): Promise<GoogleOutcome> =>
    guarded(async (): Promise<GoogleOutcome> => {
      const found = await ready(token);
      if ("outcome" in found) return found.outcome;
      const name = Object.hasOwn(found.connection.posts ?? {}, offerId) ? found.connection.posts[offerId] : null;
      // Only a post the app made for this client's own location.
      if (!name || !POST_NAME.test(name) || !name.startsWith(`${found.connection.account}/${found.connection.location}/localPosts/`)) return null;
      return send(token, (ok, more) => ({ what: "post_removed", ok, offer: offerId, ...(more.reason ? { reason: more.reason } : {}), ...(more.broken ? { broken: true } : {}) }), async (access) => {
        const answer = await api(access, "DELETE", `${V4_URL}/${name}`);
        // Already gone is gone.
        return !answer.ok && answer.status === 404 ? { ok: true, body: {} } : answer;
      });
    }, { ok: false, reason: "failed" });

  return {
    configured: Boolean(config),
    // Null too when the database cannot be asked (its Google migration is not applied yet): the app then goes on without Google.
    status: (token) =>
      guarded(async (): Promise<GoogleStatus | null> => {
        const connection = await db.connection(token);
        if (!connection) return null;
        if (!connection.connected) return { connected: false };
        return { connected: true, broken: connection.broken, location: connection.location ? { title: connection.locationTitle ?? "" } : null, hours: { sentAt: connection.hoursSentAt, error: connection.hoursError }, posted: Object.keys(connection.posts ?? {}) };
      }, null),
    authUrl: (token, origin) => {
      if (!config) return null;
      // Offline access and the consent screen every time, so that Google gives a refresh token every time.
      return `${AUTH_URL}?${form({ client_id: config.clientId, redirect_uri: `${origin}/app/google/callback`, response_type: "code", scope: GOOGLE_SCOPE, access_type: "offline", prompt: "consent", state: signState(config.key, token, deps.now()) })}`;
    },
    connect: (token, origin, answer) =>
      guarded(async () => {
        if (!config) return "failed";
        // The state first: an answer that was not asked for from this session is not looked at further.
        if (!checkState(config.key, token, answer.state, deps.now())) return "state";
        if (answer.error || !answer.code) return "denied";
        // Only the owner connects: nobody else's code is taken to Google at all.
        const connection = await db.connection(token);
        if (!connection || connection.role !== "owner") return "refused";
        const tokens = await call("POST", TOKEN_URL, { "Content-Type": "application/x-www-form-urlencoded" }, form({ code: answer.code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: `${origin}/app/google/callback`, grant_type: "authorization_code" }));
        if (!tokens.ok) return "failed";
        const given = tokens.body as { refresh_token?: unknown; access_token?: unknown; scope?: unknown };
        if (typeof given.refresh_token !== "string" || !given.refresh_token || given.refresh_token.length > 2000) return "no_refresh_token";
        // The right the app needs must be among those given.
        if (typeof given.scope === "string" && !given.scope.split(" ").includes(GOOGLE_SCOPE)) return "denied";
        if (!(await db.connect(token, sealToken(config.key, connection.clientId, given.refresh_token)))) return "refused";
        // A profile with one location needs no choosing.
        if (typeof given.access_token === "string" && given.access_token) {
          const listed = await listLocations(given.access_token);
          if (listed.ok && listed.locations.length === 1) await db.choose(token, listed.locations[0].account, listed.locations[0].location, listed.locations[0].title);
        }
        return "ok";
      }, "failed"),
    locations: (token) => guarded(() => locationsOf(token), { ok: false, reason: "failed" }),
    choose: (token, account, location) =>
      guarded(async (): Promise<GoogleOutcome> => {
        // Only a location Google lists for the connected account, with the name Google gives it: never what a form says.
        const listed = await locationsOf(token);
        if (!listed.ok) return listed;
        const chosen = listed.locations.find((entry) => entry.account === account && entry.location === location);
        if (!chosen) return { ok: false, reason: "not_found" };
        return (await db.choose(token, chosen.account, chosen.location, chosen.title)) ? { ok: true } : { ok: false, reason: "failed" };
      }, { ok: false, reason: "failed" }),
    disconnect: (token) =>
      guarded(async () => {
        const connection = config ? await db.connection(token) : null;
        if (!connection?.connected || connection.role !== "owner") return false;
        // Google is told to forget the access too. If that fails, the stored token is still deleted.
        const refresh = config ? openToken(config.key, connection.clientId, connection.refreshToken) : null;
        if (refresh) await call("POST", REVOKE_URL, { "Content-Type": "application/x-www-form-urlencoded" }, form({ token: refresh }));
        return db.disconnect(token);
      }, false),
    sendHours: (token, hours, today) =>
      guarded(() => {
        const { body } = googleHours(hours, today);
        return send(token, (ok, more) => ({ what: "hours", ok, ...more }), (access, connection) => api(access, "PATCH", `${INFORMATION_URL}/${connection.location}?updateMask=${HOURS_UPDATE_MASK}`, body));
      }, { ok: false, reason: "failed" }),
    postOffer: (token, offer, siteUrl) =>
      guarded(
        async () => {
          // An offer published again with the tick replaces its earlier post, never adds a second one. When the
          // earlier post cannot be removed, no new one is made: one post per offer, and the app keeps its name.
          const earlier = await removePost(token, offer.id);
          if (earlier && !earlier.ok) return earlier;
          return send(
            token,
            (ok, more) => ({ what: "post", ok, offer: offer.id, ...more }),
            (access, connection) => api(access, "POST", `${V4_URL}/${connection.account}/${connection.location}/localPosts`, googlePost(offer, siteUrl)),
            (body) => {
              const name = (body as { name?: unknown } | null)?.name;
              return typeof name === "string" && POST_NAME.test(name) ? { post: name } : null;
            },
          );
        },
        { ok: false, reason: "failed" },
      ),
    removePost,
    reviews: (token) =>
      guarded(async () => {
        const found = await ready(token);
        if ("outcome" in found) return found.outcome && !found.outcome.ok ? found.outcome : null;
        const allowed = await db.use(token, "read");
        if (allowed !== "ok") return allowed === "limit" ? { ok: false as const, reason: "limit" as const } : null;
        const access = await accessToken(found.connection);
        if (!access.ok) {
          if (access.broken) await db.note(token, { what: "connection", ok: false, reason: access.detail, broken: true });
          return { ok: false as const, reason: access.reason };
        }
        const answer = await api(access.token, "GET", `${V4_URL}/${found.connection.account}/${found.connection.location}/reviews?pageSize=10&orderBy=${encodeURIComponent("updateTime desc")}`);
        if (!answer.ok) return { ok: false as const, reason: refusalOf(answer.status) };
        // Shown and forgotten: a review names a person, so none is stored or logged.
        return { ok: true as const, reviews: googleReviews(answer.body, 10) };
      }, { ok: false as const, reason: "failed" as const }),
  };
}
