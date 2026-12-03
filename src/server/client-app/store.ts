import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { TRANSLATE_PROMPT_VERSION, translateBytes } from "@/lib/agents/translate-prompt";
import type { TranslateInput } from "@/lib/agents/translate";
import { worstCaseMicros } from "@/lib/agents/pricing";
import type { ClientContent } from "@/lib/client-app/hours";
import { readShopify, shopReadFrom, type ShopifyDeps } from "@/lib/client-app/shopify";
import { STORAGE_BUCKET } from "@/lib/site-assets/limits";
import { callWithinBudget } from "@/server/agents/budgeted-call";
import { SupabaseIntakeStore } from "@/server/agents/supabase-intake-store";
import { agentModel, aiMonthlyBudget, formMailConfig, publishConfig, serverSupabase } from "@/server/config";
import { sendWithResend } from "@/server/publish/forms";
import { Vercel } from "@/server/publish/vercel";
import { buildSite, type BuildDeps } from "@/server/site-builds/build";
import { readablePicture } from "@/server/site-builds/images";
import { DOCUMENT_BUCKET } from "@/server/site-documents/upload";
import { clientAppEnabled, clientAppGoogleConfig, clientAppGoogleEnabled, clientAppTestFolder } from "./config";
import { clientGoogle, type ClientGoogle, type GoogleDb, type StoredConnection } from "./google";
import { ClientAppNotReady, type ClientAppState, type ClientAppStore, type CodeRequest } from "./contract";
import { CLIENT_PHOTO_BUCKET, checkPhoto } from "./photos";
import type { ClientPublishContext, ClientPublishDeps, StartRefusal, StartResult } from "./publish";
import { refreshClientSites, type RefreshReport } from "./refresh";
import { translateForClient } from "./translate";

type DbError = { code?: string; message?: string; details?: string | null } | null;

function notReady(error: DbError): boolean {
  // PostgREST does not know the function, or Postgres does not know the function or a table it reads.
  return Boolean(error && ["PGRST202", "42883", "42P01", "42703"].includes(error.code ?? ""));
}

function unless(error: DbError): void {
  if (notReady(error)) throw new ClientAppNotReady();
  if (error) throw new Error(error.message ?? "The database refused.");
}

const START_REFUSALS: Record<string, StartRefusal> = { "42501": "signed_out", "0A000": "publishing_off", "55006": "busy", "54000": "limit", P0002: "no_site", P0001: "nothing_to_undo" };

const INVITE_REFUSALS: Record<string, "email" | "taken" | "signed_out" | "limit"> = { "22023": "email", "23505": "taken", "42501": "signed_out", "54000": "limit" };

function started(result: { data: unknown; error: DbError }): StartResult {
  if (notReady(result.error)) throw new ClientAppNotReady();
  if (!result.error) return { ok: true, context: result.data as ClientPublishContext };
  if (result.error.code === "22023") return { ok: false, reason: result.error.details === "unchanged" ? "unchanged" : "invalid" };
  return { ok: false, reason: START_REFUSALS[result.error.code ?? ""] ?? "failed" };
}

/** What a client's build reads: the client's own images and documents, as the database listed them for this publish. */
function clientBuildDeps(db: SupabaseClient, context: ClientPublishContext): BuildDeps {
  const download = (bucket: string) => async (storagePath: string) => {
    const { data, error } = await db.storage.from(bucket).download(storagePath);
    if (error || !data) throw error ?? new Error("Empty file.");
    return new Uint8Array(await data.arrayBuffer());
  };
  return {
    images: async (ids) => context.images.filter((image) => ids.includes(image.id)),
    download: download(STORAGE_BUCKET),
    documents: async (ids) => context.documents.filter((document) => ids.includes(document.id)),
    downloadDocument: download(DOCUMENT_BUCKET),
    // Only this client's own photos: the database listed them for this publish.
    clientPhotos: async (ids) => (context.photos ?? []).filter((photo) => ids.includes(photo.id)),
    downloadClientPhoto: download(CLIENT_PHOTO_BUCKET),
    now: () => new Date(),
    // Shipped with the server (next.config.ts outputFileTracingIncludes).
    font: (name) => new Uint8Array(readFileSync(path.join(process.cwd(), "design-systems/services/fonts", path.basename(name)))),
  };
}

/**
 * For the end-to-end tests: a hosting that writes each deployment's files to a folder, where the test reads them.
 * Beside the files it notes which project the deployment is in (.project) and when it became the live one (.at).
 */
function folderHosting(folder: string): ClientPublishDeps["hosting"] {
  const uploads = new Map<string, Uint8Array>();
  const live = (projectId: string, id: string) => {
    mkdirSync(path.join(folder, "sites", id), { recursive: true });
    writeFileSync(path.join(folder, "sites", id, ".project"), projectId);
    writeFileSync(path.join(folder, "sites", id, ".at"), String(Date.now()));
    writeFileSync(path.join(folder, "sites", "latest.json"), JSON.stringify({ id, projectId }));
  };
  return {
    upload: async (body) => {
      const sha = createHash("sha1").update(body).digest("hex");
      uploads.set(sha, body);
      return { sha, size: body.byteLength };
    },
    deploy: async (_name, files, projectId) => {
      const id = `dpl_test_${randomUUID().slice(0, 8)}`;
      for (const file of files) {
        const target = path.join(folder, "sites", id, file.path);
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, uploads.get(file.sha)!);
      }
      live(projectId ?? "prj_test", id);
      return { id, url: `https://${id}.example.test`, projectId: projectId ?? "prj_test", readyState: "READY" };
    },
    waitReady: async () => undefined,
    promote: async (projectId, deploymentId) => live(projectId, deploymentId),
  };
}

/**
 * One call to the translation agent's model for a client's own text, accounted like every agent run: a run in
 * the ledger (asked for by no member, so it is not one of the studio's own 30 an hour), and the month's AI budget
 * reserved before the call and settled after.
 * Null when the call could not be made (no model, no budget, the Design agent busy with this client, a failure).
 */
async function translateCall(db: SupabaseClient, studioId: string, clientId: string, input: TranslateInput): Promise<unknown | null> {
  const configured = agentModel();
  const budget = aiMonthlyBudget();
  if (!configured.ok || !budget.ok) return null;
  const model = configured.model;
  const needed = worstCaseMicros(model.model ?? "", translateBytes(input), model.maxOutputTokens.translate);
  if (needed === null) return null;
  const runs = new SupabaseIntakeStore(db, db, studioId, { id: "design", taskType: "design.translate" });
  // Not held to the studio's 30 runs an hour, and not counted in them: a client has its own limit, 10 requests an
  // hour and 40 a day, which the database checked when it took the request (client_begin_translation).
  // No member asked: the client did, in the client app (the request is in its change log).
  const run = await runs.insertRun({ clientId, idempotencyKey: `client_app.translate:${randomUUID()}`, attempt: 1, status: "running", requestedBy: null as unknown as string, inputs: [{ type: "client", id: clientId }], runner: model.runner, model: model.model, promptVersion: TRANSLATE_PROMPT_VERSION, blocker: null });
  if (!run) return null;
  const call = await callWithinBudget(runs, { runId: run.id, neededMicros: needed, capMicros: budget.capMicros, nowMs: Date.now() }, () => model.translateTexts(input, AbortSignal.timeout(60_000)));
  if (call.kind !== "answered") {
    await runs.finishRun(run.id, { status: "failed", error: { message: call.kind === "refused" ? call.message : call.error.message, retryable: true }, ...(call.kind === "failed" && call.spend ? { spend: call.spend } : {}) });
    return null;
  }
  await runs.finishRun(run.id, { status: "succeeded", spend: call.spend });
  return call.answer.output;
}

/** The client app's requests through the service role, which only the server holds. Null when the server has no database. */
export function clientAppStore(): ClientAppStore | null {
  const supabase = serverSupabase();
  if (!supabase.ok) return null;
  const db = createClient(supabase.url, supabase.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const testFolder = clientAppTestFolder();
  return {
    requestCode: async (email) => {
      const { data, error } = await db.rpc("request_client_login_code", { p_email: email });
      unless(error);
      return data as CodeRequest;
    },
    signIn: async (email, code) => {
      const { data, error } = await db.rpc("client_sign_in", { p_email: email, p_code: code });
      unless(error);
      return (data as { token: string } | null) ?? null;
    },
    signOut: async (token) => {
      const { error } = await db.rpc("client_sign_out", { p_token: token });
      unless(error);
    },
    state: async (token) => {
      const { data, error } = await db.rpc("client_app_state", { p_token: token });
      unless(error);
      return (data as ClientAppState | null) ?? null;
    },
    inviteStaff: async (token, email) => {
      const { error } = await db.rpc("client_invite_staff", { p_token: token, p_email: email });
      if (notReady(error)) throw new ClientAppNotReady();
      if (!error) return { ok: true, mail: true };
      if (error.code === "23505" && error.details === "taken") {
        // The address signs in to another client. The owner must not learn that: the invitation is kept and shown
        // like any other, and nothing is sent to the address.
        const held = await db.rpc("client_hold_staff_invitation", { p_token: token, p_email: email });
        if (notReady(held.error)) throw new ClientAppNotReady();
        if (!held.error) return { ok: true, mail: (held.data as { mail?: boolean } | null)?.mail === true };
        return { ok: false, refused: INVITE_REFUSALS[held.error.code ?? ""] ?? "taken" };
      }
      const refused = INVITE_REFUSALS[error.code ?? ""];
      if (refused) return { ok: false, refused };
      throw new Error(error.message);
    },
    removeStaff: async (token) => {
      const { error } = await db.rpc("client_remove_staff", { p_token: token });
      if (notReady(error)) throw new ClientAppNotReady();
      return !error;
    },
    sendMail: async (mail) => {
      if (testFolder) {
        mkdirSync(path.join(testFolder, "mail"), { recursive: true });
        writeFileSync(path.join(testFolder, "mail", `${Date.now()}-${randomUUID().slice(0, 8)}.json`), JSON.stringify(mail));
        return true;
      }
      const config = formMailConfig();
      if (!config.ok) return false;
      return sendWithResend(config.apiKey, config.from, mail).catch(() => false);
    },
    translate: async (token, request) => {
      let ids: { studioId: string; clientId: string } | null = null;
      return translateForClient(request, {
        begin: async (languages) => {
          const { data, error } = await db.rpc("client_begin_translation", { p_token: token, p_languages: languages });
          if (notReady(error)) throw new ClientAppNotReady();
          if (error) return { ok: false, reason: error.code === "54000" ? (error.details === "hour" ? "limit_hour" : "limit") : "signed_out" };
          const begun = data as { studioId: string; clientId: string; client: string };
          ids = { studioId: begun.studioId, clientId: begun.clientId };
          return { ok: true, client: begun.client, industry: null };
        },
        call: async (input) => (ids ? translateCall(db, ids.studioId, ids.clientId, input) : null),
        note: async (left) => {
          await db.rpc("client_note_translation", { p_token: token, p_left: left });
        },
      });
    },
    addPhoto: async (token, photo) => {
      const checked = checkPhoto(photo);
      if (!checked.ok) return checked;
      // checkPhoto reads the file's outer structure. The picture step reads the picture itself: what it cannot read is
      // not stored, so it can never be asked for by a build.
      const readable = await readablePicture(photo.bytes).catch((error) => {
        console.error("[client-app] The picture step is not available, so no photo can be taken", error);
        return null;
      });
      if (readable === null) return { ok: false, reason: "failed" };
      if (!readable) return { ok: false, reason: "unreadable" };
      const id = randomUUID();
      const { data, error } = await db.rpc("client_add_photo", { p_token: token, p_photo: { id, ...checked.measured, description: photo.description, consent: photo.consent, agreed: photo.agreed } });
      if (notReady(error)) throw new ClientAppNotReady();
      if (error) {
        if (error.code === "42501") return { ok: false, reason: "signed_out" };
        if (error.code === "54000") return { ok: false, reason: "limit" };
        const detail = error.details ?? "";
        return { ok: false, reason: detail === "consent" || detail === "description" || detail === "characters" || detail === "too_large" || detail === "dimensions" ? detail : "failed" };
      }
      const stored = await db.storage.from(CLIENT_PHOTO_BUCKET).upload((data as { storagePath: string }).storagePath, photo.bytes, { contentType: checked.measured.mimeType, upsert: false });
      return stored.error ? { ok: false, reason: "failed" } : { ok: true, id };
    },
    photo: async (token, id) => {
      const { data, error } = await db.rpc("client_photo", { p_token: token, p_photo: id });
      if (notReady(error)) throw new ClientAppNotReady();
      const found = data as { storagePath: string; mimeType: string } | null;
      if (error || !found) return null;
      const file = await db.storage.from(CLIENT_PHOTO_BUCKET).download(found.storagePath);
      if (file.error || !file.data) return null;
      return { body: new Uint8Array(await file.data.arrayBuffer()), mimeType: found.mimeType };
    },
    readShop: async (token, domain) => {
      // In the end-to-end tests the shop is two files in the test folder; otherwise its own public pages.
      const fetchPage: ShopifyDeps["fetch"] = testFolder
        ? async (url) => {
            try {
              return { ok: true, status: 200, text: async () => readFileSync(path.join(testFolder, "shop", path.basename(new URL(url).pathname)), "utf8") };
            } catch {
              return { ok: false, status: 404, text: async () => "" };
            }
          }
        : (url, init) => fetch(url, init);
      // Outside the tests the name is looked up first: a shop's name that leads into a private network is not read.
      const resolve = testFolder ? undefined : async (host: string) => (await lookup(host, { all: true })).map((entry) => entry.address);
      const read = await readShopify(domain, { fetch: fetchPage, resolve, now: () => new Date() }).catch(() => null);
      if (!read) return false;
      const { error } = await db.rpc("record_client_shop_read", { p_token: token, p_read: read });
      if (notReady(error)) throw new ClientAppNotReady();
      return !error;
    },
    refreshesDue: async () => {
      const { data, error } = await db.rpc("client_refreshes_due");
      unless(error);
      return (data as { clientId: string; reason: string }[] | null) ?? [];
    },
    publishing: () => {
      const hostingConfig = publishConfig();
      const hosting = testFolder ? folderHosting(testFolder) : hostingConfig.ok ? new Vercel(hostingConfig.token, hostingConfig.teamId) : null;
      if (!hosting) return null;
      return {
        startChange: async (token, content: ClientContent) => started(await db.rpc("start_client_change", { p_token: token, p_content: content })),
        startUndo: async (token) => started(await db.rpc("start_client_undo", { p_token: token })),
        startRefresh: async (clientId) => started(await db.rpc("start_client_refresh", { p_client: clientId })),
        build: (context, formAction) =>
          buildSite(
            {
              studioId: context.studioId,
              specVersion: context.specVersion,
              spec: context.spec,
              // The site is live, so it was approved; the name is on record while the approved build is kept.
              production: { formAction, siteUrl: context.address, approvedBy: context.approval?.name ?? "Approved before publishing", approvedOn: context.approval?.on ?? context.publishedOn },
              clientContent: context.content,
              shopRead: shopReadFrom(context.shopRead),
            },
            clientBuildDeps(db, context),
          ),
        hosting,
        finish: async (publishId, deployment, ms) => {
          const { error } = await db.rpc("finish_client_publish", { p_publish: publishId, p_deployment: deployment, p_ms: Math.round(ms) });
          return error ? { ok: false, conflict: error.code === "55006", switchedOff: error.code === "0A000" } : { ok: true };
        },
        fail: async (publishId, reason) => {
          const { data } = await db.rpc("fail_client_publish", { p_publish: publishId, p_reason: reason.slice(0, 300) });
          return (data as { hostingProject: string; deploymentId: string } | null) ?? null;
        },
        now: () => Date.now(),
        log: (message, details) => console.info(`[client-app] ${message}`, JSON.stringify(details)),
      };
    },
  };
}

/** The database's side of the Google connection, through the service role. Each function finds the client by the user's session token. */
function googleDb(db: SupabaseClient): GoogleDb {
  const refused = (error: DbError) => {
    if (notReady(error)) throw new ClientAppNotReady();
    return Boolean(error);
  };
  return {
    connection: async (token) => {
      const { data, error } = await db.rpc("client_google_connection", { p_token: token });
      unless(error);
      return (data as StoredConnection | null) ?? null;
    },
    connect: async (token, sealed) => !refused((await db.rpc("client_google_connect", { p_token: token, p_refresh_token: sealed })).error),
    choose: async (token, account, location, title) => !refused((await db.rpc("client_google_choose", { p_token: token, p_account: account, p_location: location, p_title: title })).error),
    disconnect: async (token) => {
      const { data, error } = await db.rpc("client_google_disconnect", { p_token: token });
      return !refused(error) && data === true;
    },
    use: async (token, kind) => {
      const { error } = await db.rpc("client_google_use", { p_token: token, p_kind: kind });
      if (notReady(error)) throw new ClientAppNotReady();
      return !error ? "ok" : error.code === "54000" ? "limit" : "refused";
    },
    note: async (token, note) => {
      const { error } = await db.rpc("client_google_note", { p_token: token, p_note: note });
      if (error) console.error("[client-app] A note about Google was not kept", error.code);
    },
  };
}

/**
 * The client app's Google connection, or null while CLIENT_APP_GOOGLE_ENABLED is not set (or the server has no
 * database): then nothing of Google exists in the app. `fetch`: the network, for tests.
 */
export function clientAppGoogle(fetcher: Parameters<typeof clientGoogle>[0]["fetch"] = (url, init) => fetch(url, init)): ClientGoogle | null {
  if (!clientAppGoogleEnabled()) return null;
  const supabase = serverSupabase();
  if (!supabase.ok) return null;
  const db = createClient(supabase.url, supabase.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return clientGoogle({ config: clientAppGoogleConfig(), fetch: fetcher, now: () => new Date(), db: googleDb(db) });
}

/**
 * The nightly rebuild, as the daily job calls it. Does nothing while the client app is switched off, the
 * database has no client app, or the hosting is not set up.
 */
export async function runClientRefresh(origin: string | null): Promise<RefreshReport | { skipped: string }> {
  if (!clientAppEnabled()) return { skipped: "off" };
  // `origin`: this server's configured address (config.ts). Without it no site is rebuilt: its forms would post to a guess.
  if (!origin) return { skipped: "no_address" };
  const store = clientAppStore();
  const publishing = store?.publishing();
  if (!store || !publishing) return { skipped: "not_configured" };
  try {
    return await refreshClientSites({ due: store.refreshesDue, publishing, origin, now: () => Date.now(), log: (message, details) => console.info(`[client-app] ${message}`, JSON.stringify(details)) });
  } catch (error) {
    if (error instanceof ClientAppNotReady) return { skipped: "no_database" };
    throw error;
  }
}
