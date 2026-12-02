/**
 * "Draft from a website": one public address in, a draft link out, for a
 * prospect the owner is about to call. It chains what Studio OS already has,
 * in the order a person would click it today: the client, its public web
 * pages kept as sources, a website project, the spec started in the company
 * design for the trade, a person's look at exactly what will go to the AI
 * (public-preview.ts), the website draft agent (public-only, so the AI gets
 * nothing but the redacted public pages: public-only.ts), the draft taken in
 * and tidied, and a build behind a private link. A person reviews the link
 * before sending.
 */
import { siteDraftResultOf } from "@/lib/agents/contract";
import { describeFindings } from "@/lib/agents/outgoing-check";
import { PROSPECT_SOURCE_PREFIX } from "@/lib/agents/public-only";
import { buildDraftPreview, type DraftPreview } from "@/lib/agents/public-preview";
import { applyAndTidy, takeEverything } from "@/lib/agents/site-draft-apply";
import type { StudioRepository } from "@/lib/data/repository";
import type { SiteLocale } from "@/lib/site-spec/catalog";
import { INDUSTRY_PROFILES, type Industry } from "@/lib/site-spec/industries";
import type { SiteSpec } from "@/lib/site-spec/schema";
import type { Client, SiteBuildRecord, SiteSpecRecord, SourceDocument } from "@/lib/domain/types";

/** How long a prospect's draft and its material are kept after the last contact (axivo.fi/tietosuoja). */
export const PROSPECT_DRAFT_DAYS = 30;
/**
 * Whether the database deletes a prospect's material by itself 30 days after
 * the last contact. False until supabase/migrations/20261202000200_prospect_draft_retention.sql
 * is applied (the owner approves migrations): until then only the draft link
 * closes after 30 days, and the dialog says so. Turn on with the migration.
 */
export const PROSPECT_AUTO_DELETE = false;

/** What happens to a prospect's material, as the dialog says it: true to what the database does with `autoDelete`. */
export function keepingNote(autoDelete = PROSPECT_AUTO_DELETE): string {
  return autoDelete
    ? `If nothing follows, the prospect, the pages read and the draft are deleted ${PROSPECT_DRAFT_DAYS} days after the last contact (Data retention on the prospect's page shows the date).`
    : `The draft link closes after ${PROSPECT_DRAFT_DAYS} days. Automatic deletion ${PROSPECT_DRAFT_DAYS} days after the last contact waits for a database update the owner approves; until then the prospect and the pages read are kept like any lead (12 months), so if nothing follows, ask the owner to erase the prospect within ${PROSPECT_DRAFT_DAYS} days.`;
}
/** Pages read for one draft: the address and a few more of the same site. */
export const MAX_DRAFT_PAGES = 5;
export const DRAFT_SOURCE_PREFIX = PROSPECT_SOURCE_PREFIX;

const INDUSTRY_WORDS: [Industry, RegExp][] = [
  ["cafe_restaurant", /leipomo|leipä|kahvila|ravintola|lounas|bakery|café|cafe|restaurant|bageri|kafé|restaurang|konditori|pulla/giu],
  ["health_beauty", /fysioterap|hieronta|kampaamo|kauneus|hammas|klinik|physio|therapy|clinic|massage|salon|frisör|tandläkar|mottagning|kuntoutus/giu],
  ["law_finance", /tilitoimisto|kirjanpito|asianajo|lakiasia|tilintarkast|bookkeeping|accounting|accountant|payroll|law firm|lawyer|bokföring|redovisning|advokat|revision|vat return|arvonlisävero|palkanlaskenta/giu],
  ["trades", /putki|sähkö|remontti|rakennus|maalaus|lvi|plumb|electric|renovation|builder|rörmokare|elektriker|bygg|målning/giu],
  ["interior_design", /sisustus|arkkitehti|interior|architect|inredning|arkitekt/giu],
  ["retail", /myymälä|kauppa|verkkokauppa|shop|store|butik|affär/giu],
  ["consulting", /konsult|consult|koulutus|training|agency|toimisto/giu],
];

/** The trade from the public text, by the words it uses most. "other" when nothing stands out. */
export function guessIndustry(text: string): Industry {
  let best: Industry = "other";
  let most = 1;
  for (const [industry, pattern] of INDUSTRY_WORDS) {
    const count = text.match(pattern)?.length ?? 0;
    if (count > most) {
      best = industry;
      most = count;
    }
  }
  return best;
}

const LANGUAGE_WORDS: Record<SiteLocale, RegExp> = {
  fi: /\b(?:ja|on|että|tai|meille|meidän|joka|kanssa|myös|kun|ovat|olemme)\b/giu,
  sv: /\b(?:och|är|att|för|med|vi|det|som|till|på|av|har)\b/giu,
  en: /\b(?:and|the|is|that|for|with|we|our|you|your|are|of)\b/giu,
};

/** The language the public pages are written in. */
export function guessLanguage(text: string): SiteLocale {
  const scores = (Object.keys(LANGUAGE_WORDS) as SiteLocale[]).map((locale) => [locale, text.match(LANGUAGE_WORDS[locale])?.length ?? 0] as const);
  return scores.sort((a, b) => b[1] - a[1])[0][1] > 0 ? scores[0][0] : "fi";
}

const SHARED_MAILBOXES = /^(?:info|tilaukset|tilaus|toimisto|myynti|asiakaspalvelu|ajanvaraus|varaukset|posti|office|hello|contact|sales|bookings?|orders?|kontakt|kundtjanst|bokning|bestallning|post)$/i;

/**
 * The business's own shared mailbox from its public pages (info@, tilaukset@),
 * for the form and privacy texts. Used by Studio OS after the AI step, never
 * sent to the AI. A personal-looking address is never used: then null.
 */
export function publicBusinessEmail(text: string): string | null {
  for (const match of text.matchAll(/([A-Za-z0-9._%+-]+)@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g)) {
    if (SHARED_MAILBOXES.test(match[1])) return match[0];
  }
  return null;
}

const PLACEHOLDER_EMAIL: Record<SiteLocale, string> = { fi: "[sähköposti]", sv: "[e-post]", en: "[e-mail]" };
const PROJECT_NAME: Record<SiteLocale, string> = { fi: "Verkkosivuluonnos", sv: "Webbplatsutkast", en: "Website draft" };

export type DraftStep = "client" | "read" | "project" | "spec" | "review" | "draft" | "apply" | "build";
export const DRAFT_STEP_LABELS: Record<DraftStep, string> = {
  client: "Adding the prospect",
  read: "Reading the public pages",
  project: "Creating the website project",
  spec: "Starting the spec in the company design",
  review: "Your look at what goes to the AI",
  draft: "Drafting with AI (public content only)",
  apply: "Taking the draft in",
  build: "Building the draft link",
};

type Needed = "createClient" | "addSource" | "createProject";
type Optional = "readClientWebPage" | "startSiteSpec" | "requestSiteDraft" | "saveSiteSpecDraft" | "buildSite";
export type DraftRepository = Pick<StudioRepository, Needed> & Required<Pick<StudioRepository, Optional>>;

/** The person said no at the preview, or the final check found something: nothing went to the AI. */
export class NothingSent extends Error {}

export interface DraftFromWebsiteResult {
  client: Client;
  projectId: string;
  spec: SiteSpecRecord;
  build: SiteBuildRecord;
  industry: Industry;
  locale: SiteLocale;
  /** Milliseconds each step took. */
  timings: Partial<Record<DraftStep, number>>;
}

/**
 * Runs the whole chain. `onStep` hears each step as it starts. `approve`
 * gets the exact text that would go to the AI, with the removals marked, and
 * resolves true to send it; without it nothing is sent. Throws with the
 * step's own message when one fails; whatever was made by then stays, so a
 * person can continue by hand (the retention rule deletes it in time).
 */
export async function draftFromWebsite(
  repo: DraftRepository,
  input: { name: string; urls: string[]; by: string },
  options: { onStep?: (step: DraftStep) => void; approve?: (preview: DraftPreview) => Promise<boolean>; clock?: () => number } = {},
): Promise<DraftFromWebsiteResult> {
  const clock = options.clock ?? (() => performance.now());
  const timings: DraftFromWebsiteResult["timings"] = {};
  const step = async <T>(name: DraftStep, work: () => Promise<T>): Promise<T> => {
    options.onStep?.(name);
    const started = clock();
    try {
      return await work();
    } finally {
      timings[name] = Math.round(clock() - started);
    }
  };
  const urls = [...new Set(input.urls.map((u) => u.trim()).filter(Boolean))].slice(0, MAX_DRAFT_PAGES);
  if (!urls.length) throw new Error("Type the prospect's web address.");

  // No contact person, e-mail or notes: a prospect's record starts with its public name and address only.
  const client = await step("client", () => repo.createClient({ name: input.name.trim(), website: urls[0], projectType: "website", sourceType: "other" }));

  const added: SourceDocument[] = [];
  const text = await step("read", async () => {
    const all: string[] = [];
    for (const url of urls) {
      const read = await repo.readClientWebPage(client.id, url);
      for (const [i, part] of read.parts.entries()) {
        const label = `${DRAFT_SOURCE_PREFIX}${read.title}`.slice(0, 90);
        added.push(await repo.addSource(client.id, { type: "other", label: read.parts.length > 1 ? `${label} (${i + 1}/${read.parts.length})` : label, content: i === 0 ? `${read.url}\n\n${part}` : part }));
        all.push(part);
      }
    }
    return all.join("\n\n");
  });
  const industry = guessIndustry(text);
  const locale = guessLanguage(text);

  const project = await step("project", () => repo.createProject(client.id, { name: PROJECT_NAME[locale], projectType: "website", tasks: [] }));
  const started = await step("spec", () => repo.startSiteSpec(project.id, { template: "services", locales: [locale], industry, design: "services" }));

  // The person sees exactly what the AI would get, built from the same records the server reads.
  const preview = await step("review", async () => {
    const shown = await buildDraftPreview(client, added, "website");
    const approved = options.approve ? await options.approve(shown) : false;
    if (!shown.check.ok) throw new NothingSent(`The final check found ${describeFindings(shown.check.found)}, so nothing was sent to the AI.`);
    if (!approved) throw new NothingSent("Nothing was sent to the AI.");
    return shown;
  });
  const run = await step("draft", () => repo.requestSiteDraft(client.id, project.id, { aiConsent: true, publicOnly: true, approvedMessage: preview.hash }));
  const draft = siteDraftResultOf(run);
  if (!draft || run.status !== "needs_approval") throw new Error(run.error?.message ?? run.blocker ?? "The draft did not finish.");

  const saved = await step("apply", () => {
    const choice = takeEverything(draft);
    // A draft in Studio OS's template (no design chosen) keeps the company design the spec started in.
    choice.brand = draft.spec.brand.designSystem === "services@0.1" || draft.spec.brand.designSystem === "association@0.1";
    let spec: SiteSpec = applyAndTidy(started.spec, draft, choice, input.by, { name: client.name, email: publicBusinessEmail(text) ?? PLACEHOLDER_EMAIL[locale] });
    if (spec.strategy.industry === "other" && industry !== "other") spec = { ...spec, strategy: { ...spec.strategy, industry } };
    if (!spec.brand.servicesStyle && spec.brand.designSystem === "services@0.1") spec = { ...spec, brand: { ...spec.brand, servicesStyle: { ...INDUSTRY_PROFILES[spec.strategy.industry ?? industry].defaults[0] } } };
    return repo.saveSiteSpecDraft(started, spec);
  });

  const build = await step("build", () => repo.buildSite(saved));
  return { client, projectId: project.id, spec: saved, build, industry, locale, timings };
}
