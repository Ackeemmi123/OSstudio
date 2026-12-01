/** The translation runner, with a stubbed model and an in-memory store. Every client, person and text is invented. */
import { describe, expect, it } from "vitest";
import { translateResultOf } from "@/lib/agents/contract";
import type { TranslateInput } from "@/lib/agents/translate";
import { TRANSLATE_SYSTEM_PROMPT } from "@/lib/agents/translate-prompt";
import { buildNewClient } from "@/lib/domain/clients";
import { testDeps } from "@/lib/domain/test-helpers";
import type { Client, SiteSpecRecord, SourceDocument } from "@/lib/domain/types";
import { companySpec } from "@/lib/site-spec/test-helpers";
import { missingTranslations } from "@/lib/site-spec/translations";
import { AnthropicModel } from "./anthropic-model";
import { FixtureModel } from "./fixture-model";
import type { AgentModel, ModelAnswer } from "./model";
import { MemoryStore, NOW } from "./testing/memory-store";
import { runTranslate, type TranslateStore } from "./translate-runner";

const TRANSLATE = { id: "design", taskType: "design.translate" } as const;

class SpecStore extends MemoryStore implements TranslateStore {
  record: SiteSpecRecord | null = null;
  async loadSpec(specId: string) {
    return this.record && this.record.id === specId ? this.record : null;
  }
}

/** A model priced like Claude Opus 5.5 that translates by putting the language in front, and remembers what it was sent. */
class StubModel implements AgentModel {
  readonly runner = "stub";
  readonly model = "claude-opus-5-5";
  readonly test = true;
  readonly maxOutputTokens = { intake: 16_000, plan: 4_000, draft: 48_000, warm: 12_000, translate: 32_000 };
  sent: TranslateInput[] = [];
  constructor(private readonly output: (input: TranslateInput) => unknown = (input) => ({ translations: input.texts.map((t) => ({ path: t.path, text: `${t.language}: ${t.text}`, note: "" })) })) {}
  async translateTexts(input: TranslateInput): Promise<ModelAnswer> {
    this.sent.push(input);
    return { output: this.output(input), usage: { inputTokens: 3_000, outputTokens: 2_000, cacheReadTokens: 0, cacheWriteTokens: 0 }, servedBy: this.model };
  }
  async analyze(): Promise<ModelAnswer> {
    throw new Error("Not used by translation.");
  }
  async suggestTasks(): Promise<ModelAnswer> {
    throw new Error("Not used by translation.");
  }
  async draftSite(): Promise<ModelAnswer> {
    throw new Error("Not used by translation.");
  }
  async warmText(): Promise<ModelAnswer> {
    throw new Error("Not used by translation.");
  }
}

function setup() {
  const client: Client = { ...buildNewClient({ name: "Snickeri Testvik (TEST)", sourceType: "email" }, testDeps()).client, contactPerson: "Saga Testsson", email: "saga@example.fi" };
  const sources: SourceDocument[] = [{ id: "src-1", clientId: client.id, type: "email", label: "Mejl från Saga (TEST)", content: "Ring mig på 040 765 4321.", receivedAt: "2026-11-01T10:00:00.000Z" }];
  const store = new SpecStore(client, sources, TRANSLATE);
  const spec = companySpec();
  spec.locales = { available: ["sv", "fi"], default: "sv" };
  store.record = {
    id: "spec-1",
    clientId: client.id,
    projectId: "project-1",
    version: 4,
    basedOn: null,
    status: "draft",
    spec,
    createdBy: { kind: "human", name: "Alex" },
    submittedBy: null,
    submittedAt: null,
    approvedBy: null,
    approvedAt: null,
    reviewNote: null,
    createdAt: "2026-11-30T10:00:00.000Z",
    updatedAt: "2026-11-30T10:00:00.000Z",
  };
  return store;
}

const pass = (store: SpecStore, overrides: Partial<Parameters<typeof runTranslate>[0]> = {}) =>
  runTranslate({ store, model: new StubModel(), clientId: store.client!.id, projectId: "project-1", specId: "spec-1", requestedBy: "user-1", timeoutMs: 5_000, capMicros: 25_000_000, now: () => NOW, ...overrides });

describe("runTranslate", () => {
  it("stores checked translations of every missing text on the run, for a person to take", async () => {
    const store = setup();
    const model = new StubModel();
    const run = (await pass(store, { model })).body.run!;
    expect(run).toMatchObject({ agentId: "design", taskType: "design.translate", status: "needs_approval", runner: "stub", promptVersion: expect.stringMatching(/^translate-/) });
    const result = translateResultOf(run)!;
    const missing = missingTranslations(store.record!.spec, "fi");
    expect(result).toMatchObject({ kind: "translate", specId: "spec-1", specVersion: 4, left: 0, unanswered: 0 });
    expect(result.suggestions.length + result.dropped.length).toBe(missing.length);
    expect(result.suggestions[0]).toMatchObject({ language: "Finnish", text: expect.stringMatching(/^Finnish: /) });
    // The spec itself is untouched until a person takes them.
    expect(missingTranslations(store.record!.spec, "fi")).toEqual(missing);
    expect(store.events).toEqual(["agent.run_started", "agent.run_completed"]);
  });

  it("sends the model only the spec's texts: no source material, no contact person, email or phone", async () => {
    const store = setup();
    const model = new StubModel();
    const run = (await pass(store, { model })).body.run!;
    const sent = JSON.stringify(model.sent);
    for (const secret of ["Saga", "Testsson", "saga@example.fi", "info@example.fi", "040 123 4567", "040 765 4321"]) expect(sent).not.toContain(secret);
    expect(run.inputs.some((i) => i.type === "source")).toBe(false);
    // The phone number in the contact text comes back whole.
    expect(translateResultOf(run)!.suggestions.some((s) => s.text.includes("040 123 4567") && s.text.includes("info@example.fi"))).toBe(true);
  });

  it("does not call the model for a site in one language, or one with nothing missing", async () => {
    const store = setup();
    store.record!.spec.locales = { available: ["sv"], default: "sv" };
    const model = new StubModel();
    expect((await pass(store, { model })).body.run).toMatchObject({ status: "needs_input", blocker: expect.stringContaining("one language") });
    expect(model.sent).toEqual([]);
    expect(store.events).toEqual([]);
  });

  it("reuses the translations for the same texts and runs again on request", async () => {
    const store = setup();
    const first = await pass(store);
    expect((await pass(store)).body).toMatchObject({ reused: true, run: { id: first.body.run!.id } });
    expect((await pass(store, { force: true })).body.run!.id).not.toBe(first.body.run!.id);
  });

  it("refuses a spec of another client or project", async () => {
    const store = setup();
    expect((await pass(store, { projectId: "project-2" })).status).toBe(404);
    expect((await pass(store, { specId: "spec-9" })).status).toBe(404);
  });

  it("fails cleanly on an answer in the wrong shape, and within the monthly budget", async () => {
    const store = setup();
    const wrong = await pass(store, { model: new StubModel(() => ({ translations: "none" })) });
    expect(wrong.body.run).toMatchObject({ status: "failed", error: { message: "The model's answer was not in the expected form.", retryable: true } });
    const broke = setup();
    broke.spentMicros = 25_000_000;
    expect((await pass(broke)).body.run).toMatchObject({ status: "failed", error: { message: expect.stringContaining("budget") } });
  });

  it("runs with the test provider", async () => {
    const run = (await pass(setup(), { model: new FixtureModel() })).body.run!;
    expect(run).toMatchObject({ status: "needs_approval", runner: "fixture" });
  });
});

describe("the Anthropic call for translation", () => {
  it("streams one request with the translation prompt and a strict output format, and reads the parsed answer", async () => {
    const model = new AnthropicModel("test-key-not-real", "claude-opus-5-5", 5_000);
    let params: Record<string, unknown> | null = null;
    // A stub in place of the SDK client: no request leaves the machine. Stop here if the field is renamed.
    expect(Object.hasOwn(model, "client")).toBe(true);
    (model as unknown as { client: unknown }).client = {
      beta: {
        messages: {
          stream: (sent: Record<string, unknown>) => {
            params = sent;
            return { finalMessage: async () => ({ stop_reason: "end_turn", model: "claude-opus-5-5", usage: { input_tokens: 10, output_tokens: 5 }, content: [], parsed_output: { translations: [] } }) };
          },
          parse: () => {
            throw new Error("Translation streams its answer.");
          },
        },
      },
    };
    const input: TranslateInput = { client: { name: "Snickeri Testvik (TEST)" }, industry: null, from: "Swedish", texts: [{ path: "pages.0.title.fi", name: "Home: the page title", language: "Finnish", text: "Hem", maxLength: 80 }], examples: [] };
    const answer = await model.translateTexts(input, new AbortController().signal);
    expect(answer.output).toEqual({ translations: [] });
    expect(params).toMatchObject({ model: "claude-opus-5-5", max_tokens: 32_000, system: TRANSLATE_SYSTEM_PROMPT, output_config: { effort: "medium", format: expect.anything() }, fallbacks: "default" });
    expect(JSON.stringify((params as unknown as { messages: unknown }).messages)).toContain('path=\\"pages.0.title.fi\\"');
  });
});
