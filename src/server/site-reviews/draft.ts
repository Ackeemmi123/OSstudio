import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isDraftBuild } from "@/lib/site-spec/draft";

/**
 * Whether the build behind a review link is a draft: made before its spec version was approved.
 * Reads with the service role. A link that does not exist is not a draft (it is not open at all);
 * a failed read throws, so a caller never treats an unknown link as approvable.
 */
export async function draftByToken(db: SupabaseClient, token: string): Promise<boolean> {
  const { data: build, error } = await db.from("site_builds").select("created_at, spec_id").eq("share_token", token).maybeSingle();
  if (error) throw error;
  if (!build) return false;
  return draftBuild(db, build);
}

/** The same for a build already read: its creation time and spec. */
export async function draftBuild(db: SupabaseClient, build: { created_at: string; spec_id: string }): Promise<boolean> {
  const { data: spec, error } = await db.from("site_specs").select("approved_at").eq("id", build.spec_id).maybeSingle();
  if (error) throw error;
  return isDraftBuild({ createdAt: build.created_at }, { approvedAt: (spec?.approved_at as string | null | undefined) ?? null });
}
