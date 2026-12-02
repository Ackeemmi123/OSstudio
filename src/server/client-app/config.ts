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
