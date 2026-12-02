/**
 * The final check on its own: the redaction is switched off here (it returns
 * the pages as they are), a person "approves" the unredacted message, and the
 * runner must still refuse before the model is called. Proves the check does
 * not lean on the redaction. Every name and number is invented.
 */
import { describe, expect, it, vi } from "vitest";
import type { DraftFile } from "@/lib/agents/site-draft";
import { buildSiteDraftMessage } from "@/lib/agents/site-draft-prompt";
import { buildNewClient } from "@/lib/domain/clients";
import { testDeps } from "@/lib/domain/test-helpers";
import type { Client, SourceDocument } from "@/lib/domain/types";
import { FixtureModel } from "./fixture-model";
import { runSiteDraft, type SiteDraftStore } from "./site-draft-runner";
import { MemoryStore, NOW } from "./testing/memory-store";

vi.mock("@/lib/agents/public-only", async (original) => {
  const real = await original<typeof import("@/lib/agents/public-only")>();
  return {
    ...real,
    // No redaction at all: the web pages go as they are.
    publicOnlyDraftInput: (client: { name: string; website: string | null }, sources: SourceDocument[], projectType: "website") => ({
      input: { client: { name: client.name, contactPerson: null, website: client.website }, projectType, brief: [], sources: sources.filter(real.isPublicWebSource).map(({ id, label, type, content }) => ({ id, label, type, content })), files: [] },
      removed: { emails: 0, phones: 0, names: 0, other: 0 },
      left: 0,
    }),
  };
});

const { messageHash } = await import("@/lib/agents/public-preview");
const { publicOnlyDraftInput } = await import("@/lib/agents/public-only");

class DraftStore extends MemoryStore implements SiteDraftStore {
  async loadProject() {
    return { clientId: this.client!.id, projectType: "website" as const };
  }
  async loadFiles() {
    return { files: [] as DraftFile[], skipped: [] };
  }
}

const PAGE = [
  "Leipomo Ruiskukka (TEST) leipoo ruisleipää omasta juuresta joka aamu kuudelta, ja pullat paistetaan kahdesti päivässä.",
  "Testikatu 1, 00100 Helsinki. Ma–Pe 6–18, La 7–15.",
];

const ATTACKS: [string, string][] = [
  ["anna (at) leipomo piste fi", "email"],
  ["Puh. 040.123.4567", "phone"],
  ["Leipomoa pyörittää Anna Testinen.", "name"],
  ["аnna.tеstinen(a)leipomo-test.fi", "hidden_text"],
];

describe("the final check, with the redaction switched off", () => {
  for (const [attack, kind] of ATTACKS) {
    it(`refuses before the model is called: ${attack}`, async () => {
      const client: Client = { ...buildNewClient({ name: "Leipomo Ruiskukka (TEST)", website: "https://ruiskukka-test.example/", sourceType: "other" }, testDeps()).client };
      const sources: SourceDocument[] = [{ id: "page-1", clientId: client.id, type: "other", label: "Public web page: Etusivu", content: [...PAGE, attack].join("\n"), receivedAt: "2026-12-01T10:00:00.000Z" }];
      const store = new DraftStore(client, sources, { id: "design", taskType: "design.site_draft" });
      const model = new FixtureModel();
      const seen: unknown[] = [];
      const draftSite = model.draftSite.bind(model);
      model.draftSite = async (...args) => (seen.push(args[0]), draftSite(...args));

      // The redaction really is off: the attack is in the message, and a person approved that message.
      const message = buildSiteDraftMessage(publicOnlyDraftInput(client, sources, "website").input);
      expect(message).toContain(attack);
      const outcome = await runSiteDraft({ store, model, clientId: client.id, projectId: "project-1", requestedBy: "user-1", publicOnly: true, approvedMessage: await messageHash(message), timeoutMs: 5_000, capMicros: 25_000_000, now: () => NOW });

      expect(outcome.status).toBe(422);
      expect(outcome.body.error).toMatch(/^Nothing was sent to the AI: the final check found /);
      expect(outcome.body.error!.toLowerCase()).not.toContain(attack.toLowerCase().slice(0, 8));
      expect(outcome.body.error).toContain({ email: "e-mail address", phone: "phone number", name: "person's name", hidden_text: "hide what" }[kind]);
      expect(seen).toHaveLength(0);
      expect(store.events).toEqual([]);
    });
  }
});
