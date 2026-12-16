import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isDraftBuild } from "@/lib/site-spec/draft";

/**
 * Whether the build behind a review link is a draft: made before its spec version was approved.
 * Asks with the service role, through site_build_is_draft: the service role cannot read the
 * tables themselves. A link that does not exist is not a draft (it is not open at all); a failed
 * read throws, so a caller never treats an unknown link as approvable.
 */
export async function draftByToken(db: SupabaseClient, token: string): Promise<boolean> {
  const { data, error } = await db.rpc("site_build_is_draft", { p_token: token });
  if (error) throw error;
  return data === true;
}

/** The same for a build already read, as the signed-in person: its creation time and spec. */
export async function draftBuild(db: SupabaseClient, build: { created_at: string; spec_id: string }): Promise<boolean> {
  const { data: spec, error } = await db.from("site_specs").select("approved_at").eq("id", build.spec_id).maybeSingle();
  if (error) throw error;
  return isDraftBuild({ createdAt: build.created_at }, { approvedAt: (spec?.approved_at as string | null | undefined) ?? null });
}
