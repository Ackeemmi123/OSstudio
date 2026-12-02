import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import type { AgentModelConfig } from "@/server/config";
import { aiAlertMail, checkAi } from "./ai-health";

vi.mock("server-only", () => ({}));

const withPing = (ping: () => Promise<void>) => ({ ok: true, model: { runner: "anthropic", model: "claude-opus-5-5", test: false, ping } }) as unknown as AgentModelConfig;

describe("the morning AI check", () => {
  it("is ok when the provider takes the key", async () => {
    expect(await checkAi(withPing(async () => {}))).toEqual({ state: "ok", model: "claude-opus-5-5" });
  });

  it("says the key failed when the provider refuses it, as with an expired key", async () => {
    const refused = new Anthropic.AuthenticationError(401, { error: { type: "authentication_error", message: "invalid x-api-key" } }, "401", new Headers());
    const health = await checkAi(withPing(async () => Promise.reject(refused)));
    expect(health).toEqual({ state: "failing", reason: expect.stringContaining("rejected the server's credentials") });
  });

  it("is quiet when no AI is configured on purpose", async () => {
    expect(await checkAi({ ok: false, reason: "No AI model is configured on the server." })).toEqual({ state: "off", reason: "No AI model is configured on the server." });
  });

  it("is ok for a provider without AI, which has nothing to ask", async () => {
    const fixture = { ok: true, model: { runner: "fixture", model: null, test: true } } as unknown as AgentModelConfig;
    expect((await checkAi(fixture)).state).toBe("ok");
  });

  it("writes an e-mail that says what failed and where to fix it, never the key", () => {
    const mail = aiAlertMail("The AI provider rejected the server's credentials.", "claude-opus-5-5");
    expect(mail.subject).toBe("Studio OS: the AI key stopped working");
    expect(mail.text).toContain("- The AI provider rejected the server's credentials.");
    expect(mail.text).toContain("ANTHROPIC_API_KEY");
    expect(mail.text).toContain("Claude Console");
    expect(mail.text).not.toMatch(/sk-ant/);
  });
});
