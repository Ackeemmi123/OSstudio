/**
 * Studio OS's side of the client app, for one client: whether the app is on,
 * who the client's users are, the change log, and the switches. Everything
 * is read and written as the signed-in studio member, so the database
 * decides what they may see and do (owners turn the app on and invite;
 * owners and members turn publishing off; viewers only look). Pure apart
 * from its deps.
 */
import { shopReadFrom, type ShopRead } from "@/lib/client-app/shopify";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClientContent } from "@/lib/client-app/hours";
import type { StudioClientApp, StudioClientAppAction } from "@/lib/client-app/studio";

type DbError = { code?: string; message?: string } | null;

/** The database has no client app yet (its migrations are not applied). */
const notReady = (error: DbError) => Boolean(error && ["PGRST202", "PGRST205", "42883", "42P01", "42703"].includes(error.code ?? ""));

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
/** The same answer as when the client app is switched off. */
export const clientAppOff = () => json(404, { error: "Not found." });

function actorName(actor: unknown): string {
  const who = (actor ?? {}) as { kind?: string; name?: string; email?: string };
  if (who.kind === "client") return who.email ?? "The client";
  if (who.kind === "human") return who.name ?? "Studio member";
  return "Studio OS";
}

export async function readStudioClientApp(db: SupabaseClient, clientId: string): Promise<Response> {
  const app = await db.from("client_apps").select("enabled, publishing_enabled").eq("client_id", clientId).maybeSingle();
  if (notReady(app.error)) return clientAppOff();
  if (app.error) return json(500, { error: "The client app's settings could not be read." });
  const [users, changes] = await Promise.all([
    db.from("client_users").select("id, email, role, created_at").eq("client_id", clientId).is("removed_at", null).order("created_at", { ascending: true }),
    db.from("client_changes").select("id, actor, action, before, after, detail, created_at").eq("client_id", clientId).order("id", { ascending: false }).limit(30),
  ]);
  const state: StudioClientApp = {
    enabled: app.data?.enabled === true,
    publishingEnabled: app.data ? app.data.publishing_enabled === true : true,
    users: (users.data ?? []).map((row) => ({ id: String(row.id), email: String(row.email), role: row.role === "staff" ? "staff" : "owner" })),
    changes: (changes.data ?? []).map((row) => ({ id: Number(row.id), at: String(row.created_at), by: actorName(row.actor), action: String(row.action), before: row.before ?? null, after: row.after ?? null, detail: (row.detail ?? {}) as Record<string, unknown> })),
  };
  return json(200, state);
}

export interface StudioActionDeps {
  db: SupabaseClient;
  /** Sends the invited owner their first sign-in code; false when no e-mail went out. */
  invite: (email: string) => Promise<boolean>;
}

const REFUSALS: Record<string, [number, string]> = {
  "42501": [403, "You cannot change this. Owners turn the client app on and invite; owners and members turn publishing off."],
  "22023": [400, "That did not work. Check the e-mail address, and that the client app is on for this client."],
  "23505": [409, "That address already signs in to the client app."],
  P0002: [409, "Turn the client app on for this client first."],
};

export async function changeStudioClientApp(clientId: string, action: StudioClientAppAction, deps: StudioActionDeps): Promise<Response> {
  const call =
    action.action === "switch" ? deps.db.rpc("set_client_app", { p_client: clientId, p_enabled: action.enabled })
    : action.action === "publishing" ? deps.db.rpc("set_client_publishing", { p_client: clientId, p_enabled: action.enabled })
    : action.action === "invite" ? deps.db.rpc("invite_client_owner", { p_client: clientId, p_email: action.email })
    : deps.db.rpc("remove_client_user", { p_user: action.userId });
  const { error } = await call;
  if (notReady(error)) return clientAppOff();
  if (error) {
    const [status, message] = REFUSALS[error.code ?? ""] ?? [500, "The change was not saved. Try again."];
    return json(status, { error: message });
  }
  if (action.action !== "invite") return json(200, { ok: true });
  // The invitation is the owner's first sign-in code.
  const mailed = await deps.invite(action.email).catch(() => false);
  return json(200, { ok: true, mailed });
}

export function parseStudioAction(body: Record<string, unknown>): StudioClientAppAction | null {
  if (body.action === "switch" && typeof body.enabled === "boolean") return { action: "switch", enabled: body.enabled };
  if (body.action === "publishing" && typeof body.enabled === "boolean") return { action: "publishing", enabled: body.enabled };
  if (body.action === "invite" && typeof body.email === "string" && body.email.trim().length <= 254) return { action: "invite", email: body.email.trim().toLowerCase() };
  if (body.action === "remove" && typeof body.userId === "string" && /^[0-9a-f-]{36}$/i.test(body.userId)) return { action: "remove", userId: body.userId };
  return null;
}

/**
 * The client content a studio publish draws: the version the client's site
 * shows now, read as the member. Null when the client keeps none, or when
 * the database has no client app yet. Throws when it cannot be read.
 */
export async function liveClientContent(db: SupabaseClient, clientId: string): Promise<{ versionId: string; content: ClientContent; shopRead: ShopRead | null } | null> {
  const app = await db.from("client_apps").select("live_version_id").eq("client_id", clientId).maybeSingle();
  if (notReady(app.error)) return null;
  // Any other failure stops the publish: publishing without the client's hours would quietly put the old ones back.
  if (app.error) throw new Error("The client's own content could not be read.");
  const versionId = app.data?.live_version_id;
  if (typeof versionId !== "string") return null;
  const version = await db.from("client_content_versions").select("content").eq("id", versionId).maybeSingle();
  if (version.error || !version.data?.content) throw new Error("The client's own content could not be read.");
  // What was last read from the client's shop, so the studio's publish shows the same prices and stock as the client's own.
  const read = await db.from("client_shop_reads").select("read").eq("client_id", clientId).maybeSingle();
  return { versionId, content: version.data.content as ClientContent, shopRead: read.error ? null : shopReadFrom(read.data?.read) };
}
