/**
 * "Draft from a website" end to end on three invented TEST businesses, with
 * the real web reader, the real draft runner (public-only), the real spec
 * and build code, and the deterministic stand-in model: no network, no AI,
 * no database. With PROSPECT_OUT set, each built site and the timings are
 * written there (npm run proof:prospects).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildSiteDraftMessage, SITE_DRAFT_SYSTEM_PROMPT } from "@/lib/agents/site-draft-prompt";
import type { DraftFile } from "@/lib/agents/site-draft";
import { checkOutgoing } from "@/lib/agents/outgoing-check";
import { publicOnlyDraftInput, redactContacts } from "@/lib/agents/public-only";
import { messageHash, type DraftPreview } from "@/lib/agents/public-preview";
import { buildNewClient } from "@/lib/domain/clients";
import { buildSource } from "@/lib/domain/intake";
import { buildProject } from "@/lib/domain/projects";
import { saveSiteSpecDraft, startSiteSpec } from "@/lib/domain/site-specs";
import { testDeps } from "@/lib/domain/test-helpers";
import type { AgentRunRecord } from "@/lib/agents/contract";
import type { Client, Project, SiteBuildRecord, SiteSpecRecord, SourceDocument } from "@/lib/domain/types";
import { runSiteDraft, type SiteDraftStore } from "@/server/agents/site-draft-runner";
import { MemoryStore, NOW } from "@/server/agents/testing/memory-store";
import { WebsiteFixtureModel } from "@/server/agents/testing/website-fixture-model";
import { splitText } from "@/server/client-materials/files";
import { htmlText, readWebPage } from "@/server/client-materials/web";
import { buildSite } from "@/server/site-builds/build";
import { draftFromWebsite, NothingSent, PROSPECT_DRAFT_DAYS, type DraftRepository } from "./draft-from-website";

const FIXTURES = join(process.cwd(), "tests/fixtures/prospects");
const page = (name: string) => readFileSync(join(FIXTURES, `${name}.html`), "utf8");

/** Everything in the fixtures that belongs to a person: none of it may reach the model. */
const PERSONAL = ["Maija", "Mallikas", "Teppo", "Testinen", "Sara", "Exempelsson", "Olli", "Oletus", "maija.mallikas", "sara.exempelsson", "olli.oletus", "tilaukset@", "office@", "0000001", "0000002", "0000003", "000 0001", "000 0002", "000 0003"];

const FIRMS = [
  { slug: "ruiskukka", file: "bakery", name: "Leipomo Ruiskukka (TEST)", url: "https://ruiskukka-test.example/", industry: "cafe_restaurant", locale: "fi" },
  { slug: "strandvik", file: "physio", name: "Fysioterapi Strandvik (TEST)", url: "https://strandvik-test.example/", industry: "health_beauty", locale: "sv" },
  { slug: "ledgerline", file: "accountant", name: "Ledgerline Accounting (TEST)", url: "https://ledgerline-test.example/", industry: "law_finance", locale: "en" },
] as const;

const DESIGN = { id: "design", taskType: "design.site_draft" } as const;

class DraftStore extends MemoryStore implements SiteDraftStore {
  project: Project | null = null;
  async loadProject(projectId: string) {
    return this.project && this.project.id === projectId ? { clientId: this.project.clientId, projectType: this.project.projectType } : null;
  }
  async loadFiles() {
    // A kept file would be left out of a prospect's draft anyway: the runner never asks in public-only mode.
    return { files: [{ id: "file-1", title: "Kept photo (TEST)", mimeType: "image/png", sha256: "x", data: "", pages: 1 } satisfies DraftFile], skipped: [] };
  }
}

/** The repository the dialog uses, in memory, calling the same server code the routes call. */
class TestRepository implements DraftRepository {
  deps = testDeps({ kind: "human", name: "Studio member (TEST)" });
  client: Client | null = null;
  sources: SourceDocument[] = [];
  project: Project | null = null;
  model = new WebsiteFixtureModel();
  store: DraftStore | null = null;
  site: Awaited<ReturnType<typeof buildSite>> | null = null;
  constructor(
    private html: string,
    private extraSources: SourceDocument[] = [],
    private recorded: { contactPerson?: string; email?: string } = {},
  ) {}

  async createClient(input: Parameters<DraftRepository["createClient"]>[0]) {
    this.client = { ...buildNewClient(input, this.deps).client, contactPerson: this.recorded.contactPerson ?? null, email: this.recorded.email ?? null };
    return this.client;
  }
  async readClientWebPage(_clientId: string, url: string) {
    const read = await readWebPage(url, { fetch: async () => new Response(this.html, { headers: { "content-type": "text/html; charset=utf-8" } }), resolve: async () => ["203.0.113.10"] });
    if (!read.ok) throw new Error(read.message);
    return { title: read.title, url: read.url, parts: splitText(read.text) };
  }
  async addSource(_clientId: string, input: Parameters<DraftRepository["addSource"]>[1]) {
    const { source } = buildSource(this.client!, input, this.deps);
    this.sources.push(source);
    return source;
  }
  async createProject(_clientId: string, input: Parameters<DraftRepository["createProject"]>[1]) {
    this.project = buildProject(this.client!, input, this.deps).project;
    return this.project;
  }
  async startSiteSpec(_projectId: string, from?: Parameters<DraftRepository["startSiteSpec"]>[1]) {
    return startSiteSpec(this.client!, this.project!, [], this.deps, from).record;
  }
  async requestSiteDraft(clientId: string, projectId: string, options: { aiConsent: true; publicOnly?: boolean; approvedMessage?: string }): Promise<AgentRunRecord> {
    const store = new DraftStore(this.client, [...this.extraSources, ...this.sources], DESIGN);
    store.project = this.project;
    this.store = store;
    const outcome = await runSiteDraft({ store, model: this.model, clientId, projectId, requestedBy: "user-1", publicOnly: options.publicOnly, approvedMessage: options.approvedMessage, timeoutMs: 5_000, capMicros: 25_000_000, now: () => NOW });
    if (!outcome.body.run) throw new Error(outcome.body.error ?? "No run.");
    return outcome.body.run;
  }
  async saveSiteSpecDraft(expected: SiteSpecRecord, spec: unknown) {
    return saveSiteSpecDraft(expected, spec, this.deps).record;
  }
  async buildSite(record: SiteSpecRecord): Promise<SiteBuildRecord> {
    const site = await buildSite({ studioId: "11111111-1111-4111-8111-111111111111", specVersion: record.version, spec: record.spec, madeBy: "Axivo (TEST)" }, {
        images: async () => [],
        download: async () => new Uint8Array(),
        now: () => new Date(NOW),
        // As buildDeps does: the company design's own font files.
        font: (name) => new Uint8Array(readFileSync(join(process.cwd(), "design-systems/services/fonts", basename(name)))),
      },
    );
    this.site = site;
    return { id: site.id, specId: record.id, specVersion: record.version, designSystem: site.designSystem, link: `/s/${site.shareToken}/`, checks: site.checks, quality: site.quality, fileCount: site.files.length, expiresAt: site.expiresAt.toISOString(), revokedAt: null, createdBy: "user-1", createdAt: new Date(NOW).toISOString() } as SiteBuildRecord;
  }
}

/** What the model was given, as the exact text a provider would send. */
function sentText(model: WebsiteFixtureModel) {
  return model.seen.map((input) => `${SITE_DRAFT_SYSTEM_PROMPT}\n${buildSiteDraftMessage(input)}\n${JSON.stringify(input)}`).join("\n");
}

describe("draft from a website, on three invented TEST businesses", () => {
  const report: Record<string, unknown> = {};

  for (const firm of FIRMS) {
    it(`${firm.name}: public page in, draft link out, no contact person's details to the AI`, async () => {
      const repo = new TestRepository(page(firm.file));
      const steps: string[] = [];
      const started = performance.now();
      let shown: DraftPreview | null = null;
      const result = await draftFromWebsite(repo, { name: firm.name, urls: [firm.url], by: "Studio member (TEST)" }, { onStep: (s) => steps.push(s), approve: async (preview) => ((shown = preview), true) });
      const total = Math.round(performance.now() - started);

      expect(steps).toEqual(["client", "read", "project", "spec", "review", "draft", "apply", "build"]);
      expect(result.industry).toBe(firm.industry);
      expect(result.locale).toBe(firm.locale);
      expect(result.build.link).toMatch(/^\/s\/[A-Za-z0-9_-]{32,64}\/$/);
      expect(result.spec.spec.brand.designSystem).toBe("services@0.1");
      // The 30-day promise: the link closes with it.
      expect(new Date(result.build.expiresAt).getTime() - NOW).toBe(PROSPECT_DRAFT_DAYS * 86_400_000);

      // The AI got the public page only, with no contact person, brief or files.
      expect(repo.model.seen).toHaveLength(1);
      const input = repo.model.seen[0];
      expect(input.client.contactPerson).toBeNull();
      expect(input.brief).toEqual([]);
      expect(input.files).toEqual([]);
      const sent = sentText(repo.model);
      for (const personal of PERSONAL) expect(sent, personal).not.toContain(personal);
      expect(checkOutgoing(buildSiteDraftMessage(input), { businessName: firm.name, website: firm.url })).toEqual({ ok: true, found: {} });
      // The person saw exactly this message, and the server sent only it.
      expect(shown!.message).toBe(buildSiteDraftMessage(input));
      expect(shown!.check.ok).toBe(true);
      expect(shown!.removed.emails + shown!.removed.phones + shown!.removed.names).toBeGreaterThan(0);
      const marked = shown!.sources.flatMap((s) => s.lines).filter((line) => line.kind !== "same");
      expect(marked.length).toBeGreaterThan(0);
      // The business and its address are kept.
      expect(sent).toContain(firm.name);
      expect(sent).toMatch(/\d{5} (Helsinki|Helsingfors)/);

      // Every page built, and the quality report came with it.
      const html = repo.site!.files.filter((f) => f.path.endsWith(".html")).map((f) => f.path);
      expect(html.length).toBeGreaterThanOrEqual(4);
      const built = repo.site!.files.map((f) => new TextDecoder().decode(f.body)).join("\n");
      for (const personal of ["Maija", "Mallikas", "Teppo", "Sara Exempelsson", "Olli", "000 0001", "000 0002", "000 0003"]) expect(built, personal).not.toContain(personal);

      report[firm.slug] = { name: firm.name, industry: result.industry, locale: result.locale, style: result.spec.spec.brand.servicesStyle, link: result.build.link, quality: result.build.quality?.score, verdict: result.build.quality?.verdict, checks: result.build.checks.map((c) => c.message), files: result.build.fileCount, timingsMs: result.timings, totalMs: total };
      const out = process.env.PROSPECT_OUT;
      if (out) {
        for (const file of repo.site!.files) {
          const path = join(out, firm.slug, file.path);
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, file.body);
        }
        writeFileSync(join(out, firm.slug, "ai-input.txt"), buildSiteDraftMessage(input));
      }
    });
  }

  it("writes the report", () => {
    const out = process.env.PROSPECT_OUT;
    if (out) writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));
    expect(Object.keys(report)).toHaveLength(FIRMS.length);
  });

  it("leaves out call notes and recorded contact details, even when the page repeats them", async () => {
    const notes: SourceDocument = { id: "notes-1", clientId: "x", type: "phone", label: "Call notes", content: "Called Maija Mallikas on 040 000 0001, she wants a quote.", receivedAt: "2026-11-30T10:00:00.000Z" };
    const repo = new TestRepository(page("bakery"), [notes], { contactPerson: "Maija Mallikas", email: "maija.mallikas@ruiskukka-test.example" });
    await draftFromWebsite(repo, { name: "Leipomo Ruiskukka (TEST)", urls: ["https://ruiskukka-test.example/"], by: "Studio member (TEST)" }, { approve: async () => true });
    const sent = sentText(repo.model);
    expect(sent).not.toContain("Call notes");
    expect(sent).not.toContain("quote.");
    for (const personal of PERSONAL) expect(sent, personal).not.toContain(personal);
  });

  it("refuses to call the AI when the contact person's name is in the business name", async () => {
    const repo = new TestRepository(page("bakery"), [], { contactPerson: "Teppo Ruiskukka" });
    let shown: DraftPreview | null = null;
    await expect(draftFromWebsite(repo, { name: "Leipomo Ruiskukka (TEST)", urls: ["https://ruiskukka-test.example/"], by: "Studio member (TEST)" }, { approve: async (p) => ((shown = p), true) })).rejects.toThrow(/contact person's details/);
    // The person was shown why; even a yes sends nothing.
    expect(shown!.check.ok).toBe(false);
    expect(repo.model.seen).toHaveLength(0);
  });

  it("sends nothing when the person says no at the preview, or when there is no one to ask", async () => {
    const declined = new TestRepository(page("bakery"));
    const steps: string[] = [];
    await expect(draftFromWebsite(declined, { name: "Leipomo Ruiskukka (TEST)", urls: ["https://ruiskukka-test.example/"], by: "Studio member (TEST)" }, { onStep: (s) => steps.push(s), approve: async () => false })).rejects.toThrow(NothingSent);
    expect(steps.at(-1)).toBe("review");
    expect(declined.model.seen).toHaveLength(0);
    expect(declined.store).toBeNull();

    const unattended = new TestRepository(page("bakery"));
    await expect(draftFromWebsite(unattended, { name: "Leipomo Ruiskukka (TEST)", urls: ["https://ruiskukka-test.example/"], by: "Studio member (TEST)" })).rejects.toThrow(NothingSent);
    expect(unattended.model.seen).toHaveLength(0);
  });

  it("the server sends only the message a person approved: not without approval, not after a change", async () => {
    const repo = new TestRepository(page("bakery"));
    let shown: DraftPreview | null = null;
    // Stop at the preview: the material is stored, nothing is sent yet.
    await expect(draftFromWebsite(repo, { name: "Leipomo Ruiskukka (TEST)", urls: ["https://ruiskukka-test.example/"], by: "Studio member (TEST)" }, { approve: async (p) => ((shown = p), false) })).rejects.toThrow(NothingSent);
    const ask = (approvedMessage?: string, extra: SourceDocument[] = []) => {
      const store = new DraftStore(repo.client, [...repo.sources, ...extra], DESIGN);
      store.project = repo.project;
      return runSiteDraft({ store, model: repo.model, clientId: repo.client!.id, projectId: repo.project!.id, requestedBy: "user-1", publicOnly: true, approvedMessage, timeoutMs: 5_000, capMicros: 25_000_000, now: () => NOW });
    };
    expect((await ask()).status).toBe(409);
    expect((await ask("0".repeat(64))).status).toBe(409);
    // A page added after the person looked: the message changed, so the old approval does not cover it.
    const later: SourceDocument = { id: "later-1", clientId: repo.client!.id, type: "other", label: "Public web page: Later (TEST)", content: "Uusi sivu, jota kukaan ei nähnyt. (TEST)", receivedAt: "2026-12-01T10:00:00.000Z" };
    expect((await ask(shown!.hash, [later])).status).toBe(409);
    expect(repo.model.seen).toHaveLength(0);
    // The approved message itself goes, and the run says it was public-only (the retention rule reads that).
    const outcome = await ask(shown!.hash);
    expect(outcome.status).toBe(200);
    expect(repo.model.seen).toHaveLength(1);
    expect(outcome.body.run?.trigger).toMatchObject({ kind: "manual", publicOnly: true });
    expect(await messageHash(buildSiteDraftMessage(repo.model.seen[0]))).toBe(shown!.hash);
  });

  it("the preview's lines, joined, are exactly the text sent for each page", async () => {
    const repo = new TestRepository(page("accountant"));
    let shown: DraftPreview | null = null;
    await expect(draftFromWebsite(repo, { name: "Ledgerline Accounting (TEST)", urls: ["https://ledgerline-test.example/"], by: "Studio member (TEST)" }, { approve: async (p) => ((shown = p), false) })).rejects.toThrow(NothingSent);
    const { input } = publicOnlyDraftInput(repo.client!, repo.sources, "website");
    expect(shown!.sources.map((s) => s.label)).toEqual(input.sources.map((s) => s.label));
    shown!.sources.forEach((source, i) => {
      const text = source.lines.flatMap((line) => (line.kind === "removed" ? [] : [line.kind === "same" ? line.text : line.segments.map((s) => s.text).join("")]));
      expect(text.join("\n")).toBe(input.sources[i].content);
    });
    expect(shown!.sources.flatMap((s) => s.lines).some((line) => line.kind === "removed")).toBe(true);
    expect(shown!.sources.flatMap((s) => s.lines).some((line) => line.kind === "changed" && line.segments.some((seg) => seg.removed))).toBe(true);
  });
});

describe("redacting contact details", () => {
  const run = (text: string, known?: { names: string[]; emails: string[] }) => redactContacts(text, { businessName: "Leipomo Ruiskukka (TEST)", known });

  it("removes e-mail addresses in their usual and hidden forms", () => {
    expect(run("Kirjoita: anna.testi@example.fi tai anna(at)example.fi tai anna [at] example [dot] fi").text).not.toMatch(/anna|example/);
  });

  it("removes Finnish and international phone numbers, but keeps hours, prices, years and postal codes", () => {
    const { text, removed } = run("Puh. 09 000 1234 tai +358 (0)40 000 1234 tai 050-0001234\nMa–Pe 07.00–17.00, La 8–14\nRuisleipä 6,50 € vuodesta 1987\nTestikatu 1, 00100 Helsinki");
    expect(removed.phones).toBe(3);
    expect(text).not.toMatch(/000 ?1234|0001234/);
    expect(text).toContain("Ma–Pe 07.00–17.00, La 8–14");
    expect(text).toContain("Ruisleipä 6,50 € vuodesta 1987");
    expect(text).toContain("Testikatu 1, 00100 Helsinki");
  });

  it("removes a person's name in a contact role, in Finnish, Swedish and English", () => {
    const { text } = run("Yhteyshenkilö: Anna Testi\nToimitusjohtaja Bertil Exempel vastaa.\nKontaktperson: Cecilia Prov\nVD Dan Testsson\nOwner Erik Example answers.\nFiona Sample, accountant, helps.\nKysy Annalta lisää.");
    for (const name of ["Anna", "Bertil", "Exempel", "Cecilia", "Prov", "Dan", "Testsson", "Erik", "Example", "Fiona", "Sample", "Annalta"]) expect(text, name).not.toContain(name);
    expect(text).toContain("vastaa.");
  });

  it("removes every name on a line with contact details, but keeps the business name and its address", () => {
    const { text } = run("Leipomo Ruiskukka, Testikatu 1, 00100 Helsinki, Greta Testinen 040 000 1234");
    expect(text).toContain("Leipomo Ruiskukka");
    expect(text).toContain("Testikatu 1, 00100 Helsinki");
    expect(text).not.toContain("Greta");
  });

  it("removes the recorded contact person anywhere, inflected too", () => {
    const { text } = run("Hannalle voi soittaa. Hanna Testaaja leipoo.", { names: ["Hanna Testaaja"], emails: [] });
    expect(text).not.toMatch(/Hanna|Testaaja/);
  });

  it("keeps an ordinary text as it is", () => {
    const text = "## Tuotteet\n- Ruisleipä – Hapanjuureen leivottu – 6,50 €\nLeivomme joka aamu.";
    expect(run(text).text).toBe(text);
  });

  it("a mailto link's words stay next to its address, so the name is read as contact details", () => {
    const { text } = htmlText('<body><p><a href="mailto:anna@example.fi">Anna Testi</a></p></body>');
    expect(run(text).text).toBe("");
  });
});
