import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CommentChangeStore, StoredComment } from "./comment-change-runner";
import { SupabaseWarmTextStore } from "./supabase-warm-text-store";

/**
 * Storage for comment to change. The comment and the spec are read as the
 * requesting person, so row-level security decides whether they may see them;
 * the run is written by the runner, like every agent run.
 */
export class SupabaseCommentChangeStore extends SupabaseWarmTextStore implements CommentChangeStore {
  constructor(
    private readonly person: SupabaseClient,
    runner: SupabaseClient,
    private readonly studioKey: string,
  ) {
    super(person, runner, studioKey, "design.comment_change");
  }

  async loadComment(commentId: string): Promise<StoredComment | null> {
    const { data, error } = await this.person
      .from("site_review_comments")
      .select("id, client_id, page_path, target, body, author_name, status, site_builds(spec_id)")
      .eq("studio_id", this.studioKey)
      .eq("id", commentId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const build = ([] as { spec_id: string }[]).concat((data.site_builds as unknown as { spec_id: string } | { spec_id: string }[] | null) ?? [])[0];
    return {
      id: String(data.id),
      clientId: String(data.client_id),
      specId: String(build?.spec_id ?? ""),
      page: String(data.page_path),
      target: String(data.target ?? ""),
      body: String(data.body),
      author: String(data.author_name),
      status: data.status === "resolved" ? "resolved" : "open",
    };
  }
}
