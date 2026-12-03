/**
 * The one way a client's content reaches their published site:
 *
 *   the checks → a publish opened in the database → the site built from the
 *   live spec version plus the content → the hosting → the publication
 *   recorded, or nothing changed.
 *
 * A change, an Undo and the nightly rebuild all go through `publishClientContent`. The database
 * opens a publish only after its own checks (start_client_change,
 * start_client_undo), and records a publication only for a publish it
 * opened, so calling a later step directly gets nowhere. Storage, hosting
 * and the database come in as deps, so the order and the refusals are
 * tested without them.
 *
 * In the client app the checks and the opening are answered at once, and
 * the build, the hosting and the record run after the answer (`input.rest`,
 * Next's `after()`), so the client may leave the page. They are the same
 * steps in the same function; nothing outside it can start them.
 */
import { checkHours, todayInFinland, type ClientContent, type HoursProblem } from "@/lib/client-app/hours";
import { checkLunch, type LunchProblem } from "@/lib/client-app/lunch";
import { checkOffers, checkProducts, type ContentProblem } from "@/lib/client-app/offers";
import type { ShopRead } from "@/lib/client-app/shopify";
import { safeLunch, safeOffer, safeProductNote } from "@/lib/client-app/translation-check";
import { putOnHosting } from "@/server/publish/publish";
import { HostingError, hostingProjectName, type Vercel } from "@/server/publish/vercel";
import type { BuiltSite, StoredClientPhoto, StoredDocument, StoredImage } from "@/server/site-builds/build";

/** What the database hands back when it opens a publish (private.client_publish_context). */
export interface ClientPublishContext {
  publishId: string;
  studioId: string;
  clientId: string;
  clientName: string;
  projectId: string;
  specVersion: number;
  spec: unknown;
  /** The content the site is to show; null when an Undo goes back to the spec's own hours. */
  content: ClientContent | null;
  hostingProject: string;
  domain: string | null;
  /** The site's public address. */
  address: string;
  formKey: string;
  approval: { name: string; on: string } | null;
  publishedOn: string;
  images: StoredImage[];
  documents: StoredDocument[];
  /** The client's own photos from the app, and what was last read from their shop. Absent from a database without part 2. */
  photos?: StoredClientPhoto[];
  shopRead?: ShopRead | null;
}

/** Why the database did not open a publish, from its error. */
export type StartRefusal = "signed_out" | "invalid" | "unchanged" | "publishing_off" | "busy" | "limit" | "no_site" | "nothing_to_undo" | "failed";
export type StartResult = { ok: true; context: ClientPublishContext } | { ok: false; reason: StartRefusal };

export interface ClientPublishDeps {
  startChange: (token: string, content: ClientContent) => Promise<StartResult>;
  startUndo: (token: string) => Promise<StartResult>;
  /** Opens the nightly rebuild of one client's site (refresh.ts). The database decides whether there is anything to rebuild. */
  startRefresh: (clientId: string) => Promise<StartResult>;
  build: (context: ClientPublishContext, formAction: string) => Promise<BuiltSite>;
  hosting: Pick<Vercel, "upload" | "deploy" | "waitReady" | "promote">;
  /**
   * Records the publication. `conflict`: the site was published anew while this one was built.
   * `switchedOff`: the studio turned the client's publishing, or the client app, off meanwhile.
   */
  finish: (publishId: string, deployment: { hosting_project: string; deployment_id: string }, ms: number) => Promise<{ ok: true } | { ok: false; conflict: boolean; switchedOff?: boolean }>;
  /** Closes the publish with nothing changed, and says what is live for the site now. */
  fail: (publishId: string, reason: string) => Promise<{ hostingProject: string; deploymentId: string } | null>;
  now: () => number;
  log?: (message: string, details: Record<string, unknown>) => void;
}

export type ClientPublishOutcome =
  | { ok: true; ms: number }
  /** `problems`: what is wrong with the hours. `build`: the site's own build checks said no, in their words. */
  | { ok: false; reason: StartRefusal | "build" | "hosting"; problems?: HoursProblem[]; contentProblems?: ContentProblem[]; lunchProblems?: LunchProblem[]; checks?: string[] };

/** A change names the one kind of content it changes; the database keeps the others as they are. */
export type ClientPublishRequest = { kind: "hours"; hours: unknown } | { kind: "offers"; offers: unknown } | { kind: "products"; products: unknown } | { kind: "lunch"; lunch: unknown } | { kind: "undo" } | { kind: "refresh"; clientId: string };

/** The database opened the publish, and the rest of it (build, hosting, record) was handed on to run after the answer. */
export type ClientPublishOpened = { ok: true; opened: true };

interface PublishInput {
  /** This server's address, where the site's forms post. */
  origin: string;
  /** When the client pressed Publish, for the measured time. */
  startedAt: number;
  /**
   * The client app's own requests: once the checks have passed and the database has opened the publish, the rest of
   * this same publish is handed here (to run after the answer, with Next's `after()`), and the call returns at once.
   * Nothing else can reach the rest: it exists only inside a publish the database opened. Left out (the nightly
   * rebuild, the tests): the whole publish runs before the call returns, as before.
   */
  rest?: (finish: () => Promise<ClientPublishOutcome>) => void;
}

/**
 * Publishes a change to the client's content, or undoes the latest change.
 * The checks and the database's own refusals always come first and are
 * answered at once; with `input.rest`, the build and the hosting come after.
 */
export async function publishClientContent(token: string, request: ClientPublishRequest, input: PublishInput & { rest: NonNullable<PublishInput["rest"]> }, deps: ClientPublishDeps): Promise<ClientPublishOpened | Extract<ClientPublishOutcome, { ok: false }>>;
export async function publishClientContent(token: string, request: ClientPublishRequest, input: Omit<PublishInput, "rest">, deps: ClientPublishDeps): Promise<ClientPublishOutcome>;
export async function publishClientContent(token: string, request: ClientPublishRequest, input: PublishInput, deps: ClientPublishDeps): Promise<ClientPublishOutcome | ClientPublishOpened> {
  let started: StartResult;
  if (request.kind === "undo") {
    started = await deps.startUndo(token);
  } else if (request.kind === "refresh") {
    // The nightly rebuild: no user and no new content. What the site shows changes only because days have passed.
    started = await deps.startRefresh(request.clientId);
  } else if (request.kind === "offers") {
    const checked = checkOffers(request.offers, todayInFinland(new Date(deps.now())));
    if (!checked.ok) return { ok: false, reason: "invalid", contentProblems: checked.problems };
    // Whatever the form carried: a translation that adds a name, number or address never reaches the site.
    started = await deps.startChange(token, { offers: checked.offers.map((offer) => safeOffer(offer).offer) });
  } else if (request.kind === "products") {
    const checked = checkProducts(request.products, todayInFinland(new Date(deps.now())));
    if (!checked.ok) return { ok: false, reason: "invalid", contentProblems: checked.problems };
    started = await deps.startChange(token, { products: Object.fromEntries(Object.entries(checked.products).map(([id, note]) => [id, safeProductNote(note).note])) });
  } else if (request.kind === "lunch") {
    const checked = checkLunch(request.lunch, todayInFinland(new Date(deps.now())));
    if (!checked.ok) return { ok: false, reason: "invalid", lunchProblems: checked.problems };
    // Whatever the form carried: a dish's translation that adds a name or a number never reaches the site. The dish
    // then keeps the client's own words.
    started = await deps.startChange(token, { lunch: safeLunch(checked.lunch).lunch });
  } else {
    const checked = checkHours(request.hours, todayInFinland(new Date(deps.now())));
    if (!checked.ok) return { ok: false, reason: "invalid", problems: checked.problems };
    started = await deps.startChange(token, { hours: checked.hours });
  }
  if (!started.ok) return started;
  const context = started.context;
  if (input.rest) {
    input.rest(() => buildAndHost(context, request.kind, input, deps));
    return { ok: true, opened: true };
  }
  return buildAndHost(context, request.kind, input, deps);
}

/** The rest of a publish the database has opened: the build, the hosting, and the record (or the publish closed with nothing changed). */
async function buildAndHost(context: ClientPublishContext, kind: ClientPublishRequest["kind"], input: PublishInput, deps: ClientPublishDeps): Promise<ClientPublishOutcome> {
  let site: BuiltSite;
  try {
    site = await deps.build(context, `${input.origin.replace(/\/$/, "")}/api/site-forms/${context.formKey}`);
  } catch (error) {
    const checks = ((error as { checks?: { level: string; message: string }[] }).checks ?? []).filter((check) => check.level === "error").map((check) => check.message);
    await deps.fail(context.publishId, `build: ${error instanceof Error ? error.message : "not built"} ${checks.join(" ")}`.trim());
    return { ok: false, reason: "build", checks };
  }

  // From here the hosting may already show the new site. If anything goes wrong, it is pointed back at what the database says is live.
  let deployed = false;
  const giveUp = async (reason: string): Promise<void> => {
    const live = await deps.fail(context.publishId, reason).catch(() => null);
    if (deployed && live) await deps.hosting.promote(live.hostingProject, live.deploymentId).catch((error) => deps.log?.("A failed client publish could not be put back on the hosting", { publish: context.publishId, error: String(error) }));
  };
  try {
    const hosted = { upload: deps.hosting.upload.bind(deps.hosting), waitReady: deps.hosting.waitReady.bind(deps.hosting), deploy: async (...args: Parameters<Vercel["deploy"]>) => {
      deployed = true;
      return deps.hosting.deploy(...args);
    } };
    const deployment = await putOnHosting(site, hostingProjectName(context.clientName, context.projectId), hosted, context.hostingProject);
    if (deployment.projectId !== context.hostingProject) {
      await giveUp("hosting: the deployment was made outside the site's project");
      return { ok: false, reason: "hosting" };
    }
    const ms = Math.max(0, deps.now() - input.startedAt);
    const finished = await deps.finish(context.publishId, { hosting_project: deployment.projectId, deployment_id: deployment.id }, ms);
    if (!finished.ok) {
      await giveUp(finished.switchedOff ? "off: publishing was turned off meanwhile" : finished.conflict ? "conflict: the site was published anew meanwhile" : "record: the publication was not recorded");
      return { ok: false, reason: finished.switchedOff ? "publishing_off" : finished.conflict ? "busy" : "failed" };
    }
    deps.log?.("A client publish is live", { publish: context.publishId, kind, ms });
    return { ok: true, ms };
  } catch (error) {
    await giveUp(error instanceof HostingError ? `hosting: ${error.message}` : "failed");
    if (error instanceof HostingError) return { ok: false, reason: "hosting" };
    throw error;
  }
}
