import "server-only";
import { isLocalSupabase, serverSupabase } from "@/server/config";

type Env = Record<string, string | undefined>;

/**
 * The client app's one switch: CLIENT_APP_ENABLED=1 on the server. Unset,
 * every client-app address answers 404 and no Studio OS screen shows it.
 */
export function clientAppEnabled(env: Env = process.env): boolean {
  return ["1", "true"].includes((env.CLIENT_APP_ENABLED ?? "").trim().toLowerCase());
}

/**
 * The app's own public address ("https://studio.example.fi"), from the
 * server's configuration and never from a request: CLIENT_APP_ORIGIN, or on
 * Vercel the project's production domain, which the platform sets
 * (VERCEL_PROJECT_PRODUCTION_URL). Null when neither is set, or when
 * CLIENT_APP_ORIGIN is set to something that is not an https address.
 *
 * It goes into the sign-in e-mails ("enter the code at …") and into every
 * site a client publishes (where the site's forms post). A request's Host
 * header says what its sender wants it to say, so neither is built from it.
 */
export function clientAppOrigin(env: Env = process.env): string | null {
  const set = env.CLIENT_APP_ORIGIN?.trim();
  if (set) {
    try {
      const url = new URL(set);
      const local = LOCAL_HOSTS.includes(url.hostname);
      if ((url.protocol === "https:" || (url.protocol === "http:" && local)) && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash) return url.origin;
    } catch {
      // Not an address: the same as a wrong one.
    }
    return null;
  }
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim().toLowerCase();
  return vercel && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(vercel) ? `https://${vercel}` : null;
}

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/**
 * The Google part's own switch: CLIENT_APP_GOOGLE_ENABLED=1, beside CLIENT_APP_ENABLED. Unset, the client app has
 * no Google screen, sends nothing to Google and asks its database nothing about Google.
 */
export function clientAppGoogleEnabled(env: Env = process.env): boolean {
  return clientAppEnabled(env) && ["1", "true"].includes((env.CLIENT_APP_GOOGLE_ENABLED ?? "").trim().toLowerCase());
}

/**
 * What the Google connection needs from the server's configuration: the OAuth client's id and secret from the
 * studio's Google Cloud project (CLIENT_APP_GOOGLE_CLIENT_ID, CLIENT_APP_GOOGLE_CLIENT_SECRET), and the key the
 * clients' refresh tokens are encrypted with (CLIENT_APP_GOOGLE_TOKEN_KEY: 32 random bytes, as 64 hex characters or
 * as base64). Null while any of them is missing or the key is not 32 bytes: the Google screen then says "coming soon".
 */
export function clientAppGoogleConfig(env: Env = process.env): { clientId: string; clientSecret: string; key: Buffer } | null {
  const clientId = env.CLIENT_APP_GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.CLIENT_APP_GOOGLE_CLIENT_SECRET?.trim();
  const written = env.CLIENT_APP_GOOGLE_TOKEN_KEY?.trim() ?? "";
  const key = /^[0-9a-fA-F]{64}$/.test(written) ? Buffer.from(written, "hex") : /^[A-Za-z0-9+/_-]{43}=?$/.test(written) ? Buffer.from(written, "base64") : null;
  if (!clientId || !clientSecret || !key || key.length !== 32) return null;
  return { clientId, clientSecret, key };
}

/**
 * As `clientAppOrigin`, for a request. A server on this machine with nothing
 * configured (development, the tests) uses its own address; any other
 * request gets null, and never its own Host.
 */
export function clientAppOriginFor(requestUrl: string, env: Env = process.env): string | null {
  const configured = clientAppOrigin(env);
  if (configured || env.CLIENT_APP_ORIGIN?.trim()) return configured;
  const url = new URL(requestUrl);
  return LOCAL_HOSTS.includes(url.hostname) ? url.origin : null;
}

/**
 * For the end-to-end tests only: a folder where sign-in e-mails and
 * published sites are written instead of going to the mail service and the
 * hosting. Like the agents' test provider, it needs
 * STUDIO_ALLOW_TEST_PROVIDER=1 and a local Supabase stack, so a shared
 * environment can never be pointed at it.
 */
export function clientAppTestFolder(env: Env = process.env): string | null {
  const folder = env.CLIENT_APP_TEST_FOLDER?.trim();
  if (!folder || env.STUDIO_ALLOW_TEST_PROVIDER !== "1") return null;
  const supabase = serverSupabase(env);
  return supabase.ok && isLocalSupabase(supabase.url) ? folder : null;
}
