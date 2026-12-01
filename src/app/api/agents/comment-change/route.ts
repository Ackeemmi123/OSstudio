import { z } from "zod";
import { agentError, agentRequest, logAgentError, withoutAiConsent } from "@/server/agents/agent-request";
import { runCommentChange } from "@/server/agents/comment-change-runner";
import { SupabaseCommentChangeStore } from "@/server/agents/supabase-comment-change-store";

// One short model call: the comment and the texts of one page.
export const maxDuration = 60;

const body = z.object({ studioId: z.uuid(), commentId: z.uuid(), specId: z.uuid(), force: z.boolean().optional(), aiConsent: z.boolean().optional() });

/**
 * Proposes a spec change from one open review comment. Only owners and
 * members may ask. Nothing in the spec changes: the proposal is stored on the
 * run, and a person applies it with one click in the Delivery tab.
 */
export async function POST(request: Request) {
  const checked = await agentRequest(request, body, "propose changes from comments");
  if (!checked.ok) return checked.response;
  const { data, userId, asUser, asRunner, model, capMicros } = checked;
  const refused = withoutAiConsent(data);
  if (refused) return refused;
  try {
    const outcome = await runCommentChange({
      store: new SupabaseCommentChangeStore(asUser, asRunner, data.studioId),
      model,
      commentId: data.commentId,
      specId: data.specId,
      requestedBy: userId,
      force: data.force ?? false,
      timeoutMs: 50_000,
      capMicros,
    });
    return Response.json(outcome.body, { status: outcome.status });
  } catch (error) {
    logAgentError("Comment to change failed", error);
    return agentError(500, "The proposal could not be recorded. Try again.");
  }
}
