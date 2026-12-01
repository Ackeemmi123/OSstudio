import { z } from "zod";
import { agentError, agentRequest, logAgentError, withoutAiConsent } from "@/server/agents/agent-request";
import { SupabaseWarmTextStore } from "@/server/agents/supabase-warm-text-store";
import { runTranslate } from "@/server/agents/translate-runner";

// One model call that writes up to a few hundred short texts.
export const maxDuration = 300;

const body = z.object({ studioId: z.uuid(), clientId: z.uuid(), projectId: z.uuid(), specId: z.uuid(), force: z.boolean().optional(), aiConsent: z.boolean().optional() });

/**
 * Proposes the texts a saved website spec's other languages lack. Only owners
 * and members may ask. Nothing in the spec changes: the translations are
 * stored on the run for a person to take.
 */
export async function POST(request: Request) {
  const checked = await agentRequest(request, body, "translate the website's texts");
  if (!checked.ok) return checked.response;
  const { data, userId, asUser, asRunner, model, capMicros } = checked;
  const refused = withoutAiConsent(data);
  if (refused) return refused;
  try {
    const outcome = await runTranslate({
      store: new SupabaseWarmTextStore(asUser, asRunner, data.studioId, "design.translate"),
      model,
      clientId: data.clientId,
      projectId: data.projectId,
      specId: data.specId,
      requestedBy: userId,
      force: data.force ?? false,
      timeoutMs: 285_000,
      capMicros,
    });
    return Response.json(outcome.body, { status: outcome.status });
  } catch (error) {
    logAgentError("Translation failed", error);
    return agentError(500, "The translation could not be recorded. Try again.");
  }
}
