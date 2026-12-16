import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUILD_BUCKET } from "./build";
import { linkOf, parsePointer, pointerPath, sameLinkRefusal, type LinkBuild } from "./same-link";

/**
 * The reads behind "rebuild on this link" (same-link.ts), on the server. The
 * builds and specs are read as the person, so the database decides what they
 * may see; the pointer file, which only the server holds, with the service role.
 */

/**
 * A private file in the builds bucket, or null when it is not there. Any other failure throws, so nothing is
 * decided on a guess (a pointer that could not be read is not the same as no pointer).
 */
export async function readPrivate(db: SupabaseClient, path: string): Promise<Uint8Array | null> {
  const { data, error } = await db.storage.from(BUILD_BUCKET).download(path);
  if (!error && data) return new Uint8Array(await data.arrayBuffer());
  const failure = error as { status?: number; statusCode?: string; originalError?: { status?: number } } | null;
  const status = failure?.status ?? failure?.originalError?.status ?? Number(failure?.statusCode);
  // As storage-js's own exists(): a missing object answers 400 or 404.
  if (status === 400 || status === 404) return null;
  throw error ?? new Error("The file could not be read.");
}

/**
 * Which build a link shows now: its own token, or the newer build its pointer names. Throws when it cannot tell.
 * With the service role, which cannot read site_builds itself: site_build_by_token answers for one link.
 */
export async function shownToken(db: SupabaseClient, token: string): Promise<string> {
  const { data, error } = await db.rpc("site_build_by_token", { p_token: token });
  if (error) throw error;
  const build = (data as { storage_prefix: string }[] | null)?.[0];
  if (!build) return token;
  const pointer = parsePointer(await readPrivate(db, pointerPath(String(build.storage_prefix).split("/")[0], token)));
  return pointer && pointer.current !== token ? pointer.current : token;
}

const COLUMNS = "share_token, project_id, spec_id, spec_version, created_at, revoked_at, expires_at, checks";

interface BuildRow {
  share_token: string;
  project_id: string;
  spec_id: string;
  spec_version: number;
  created_at: string;
  revoked_at: string | null;
  expires_at: string;
  checks: unknown;
}

/**
 * The link a newer build of `spec` may be shown on, from the build the person chose, or why not. Refuses anything
 * but a live draft link of the same project, to a draft at least as new as what the link shows.
 */
export async function sameLinkFor(
  asUser: SupabaseClient,
  asServer: SupabaseClient,
  studioId: string,
  chosenId: string,
  spec: { project_id: string; version: number; status: string; approved_at: string | null },
): Promise<{ link: string } | { status: number; error: string }> {
  const read = async (column: "id" | "share_token", value: string): Promise<BuildRow | null> => {
    const { data, error } = await asUser.from("site_builds").select(COLUMNS).eq(column, value).eq("studio_id", studioId).maybeSingle();
    if (error) throw error;
    return (data as BuildRow | null) ?? null;
  };
  const chosen = await read("id", chosenId);
  const link = chosen ? (linkOf(chosen) ?? chosen.share_token) : null;
  const owner = !chosen || !link ? null : link === chosen.share_token ? chosen : await read("share_token", link);
  const pointer = owner && link ? parsePointer(await readPrivate(asServer, pointerPath(studioId, link))) : null;
  const shown = pointer && pointer.current !== link ? await read("share_token", pointer.current) : null;

  const rows = [chosen, owner, shown].filter((row): row is BuildRow => row !== null);
  const specIds = [...new Set(rows.map((row) => row.spec_id))];
  const approved = new Map<string, string | null>();
  if (specIds.length) {
    const { data, error } = await asUser.from("site_specs").select("id, approved_at").in("id", specIds).eq("studio_id", studioId);
    if (error) throw error;
    for (const row of (data ?? []) as { id: string; approved_at: string | null }[]) approved.set(row.id, row.approved_at);
  }
  // A build whose version cannot be read is never taken for a draft.
  if (specIds.some((id) => !approved.has(id))) return { status: 404, error: "The earlier link does not exist, or it belongs to another project." };
  const of = (row: BuildRow | null): LinkBuild | null =>
    row && { shareToken: row.share_token, projectId: row.project_id, specVersion: row.spec_version, createdAt: row.created_at, revokedAt: row.revoked_at, expiresAt: row.expires_at, specApprovedAt: approved.get(row.spec_id) ?? null };

  const refused = sameLinkRefusal({
    spec: { projectId: spec.project_id, version: spec.version, status: spec.status, approvedAt: spec.approved_at },
    chosen: of(chosen),
    owner: of(owner),
    shown: of(shown),
    now: new Date(),
  });
  return refused ?? { link: link! };
}
