import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { clientAppEnabled, clientAppOriginFor } from "@/server/client-app/config";
import { clientAppStore } from "@/server/client-app/store";
import { changeStudioClientApp, clientAppOff, parseStudioAction, readStudioClientApp } from "@/server/client-app/studio";
import { APP_LOCALES, WORDS, type AppLocale } from "@/server/client-app/words";
import { serverSupabase } from "@/server/config";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Studio OS's side of the client app, for the client's page: the settings,
 * the client's users and the change log (GET), and the switches (POST).
 * 404 unless CLIENT_APP_ENABLED is set. Signed-in studio members only; what
 * each may do is decided by the database, as that member.
 */
async function member(request: Request): Promise<{ db: SupabaseClient } | Response> {
  // Read from the request first, so the answer is never decided when the app is built.
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!clientAppEnabled()) return clientAppOff();
  const supabase = serverSupabase();
  if (!supabase.ok) return clientAppOff();
  if (!token) return fail(401, "Sign in to continue.");
  const db = createClient(supabase.url, supabase.anonKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return fail(401, "Your session has ended. Sign in again to continue.");
  return { db };
}

export async function GET(request: Request) {
  const access = await member(request);
  if (access instanceof Response) return access;
  const clientId = new URL(request.url).searchParams.get("clientId") ?? "";
  if (!UUID.test(clientId)) return fail(400, "The request was not understood.");
  return readStudioClientApp(access.db, clientId);
}

export async function POST(request: Request) {
  const access = await member(request);
  if (access instanceof Response) return access;
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const action = parseStudioAction(body);
  if (typeof body.clientId !== "string" || !UUID.test(body.clientId) || !action) return fail(400, "The request was not understood.");
  // The link in the invitation: from configuration, never from the request's Host header. Null: the e-mail carries no link.
  const origin = clientAppOriginFor(request.url);
  return changeStudioClientApp(body.clientId, action, {
    db: access.db,
    invite: async (email) => {
      const store = clientAppStore();
      if (!store) return false;
      const asked = await store.requestCode(email);
      if (!asked.code || !asked.email) return false;
      // A code that is still good went to this address earlier: it is in their inbox already.
      if (asked.mail === false) return true;
      const locale: AppLocale = (APP_LOCALES as readonly string[]).includes(asked.locale ?? "") ? (asked.locale as AppLocale) : "fi";
      const words = WORDS[locale];
      return store.sendMail({ to: asked.email, subject: words.mailSubject(asked.code), text: words.mailText(asked.code, asked.client ?? "", asked.studio ?? "", origin ? `${origin}/app` : null) });
    },
  });
}
