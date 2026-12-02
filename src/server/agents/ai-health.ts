import "server-only";
import { agentModel, type AgentModelConfig } from "@/server/config";
import { toModelError } from "./anthropic-model";

/**
 * Whether the server's AI works today. "off" is a server with no AI configured (nothing to warn about);
 * "failing" is a configured key the provider refuses, has expired, or cannot use the model.
 */
export type AiHealth = { state: "ok"; model: string | null } | { state: "off"; reason: string } | { state: "failing"; reason: string };

export async function checkAi(config: AgentModelConfig = agentModel(), timeoutMs = 15_000): Promise<AiHealth> {
  if (!config.ok) return { state: "off", reason: config.reason };
  const { model } = config;
  if (!model.ping) return { state: "ok", model: model.model };
  try {
    await model.ping(AbortSignal.timeout(timeoutMs));
    return { state: "ok", model: model.model };
  } catch (error) {
    return { state: "failing", reason: toModelError(error).message };
  }
}

/** The morning e-mail when the AI has stopped working: what the provider said, and where to fix it. */
export function aiAlertMail(reason: string, model: string | null): { subject: string; text: string } {
  return {
    subject: "Studio OS: the AI key stopped working",
    text: [
      "This morning's check of the AI (analysis, drafts, warmer texts, translation) failed:",
      "",
      `- ${reason}`,
      ...(model ? [`- Model: ${model}`] : []),
      "",
      "Until it is fixed every AI action in Studio OS fails. To fix it: in the Claude Console, check the key under API keys (expired, disabled or deleted?) and the workspace's model access; create a new key if needed. Then set it as ANTHROPIC_API_KEY in Vercel for this project and redeploy.",
      "",
      "You get this once a day while it lasts. Turn these e-mails off under Settings › E-mail.",
    ].join("\n"),
  };
}
