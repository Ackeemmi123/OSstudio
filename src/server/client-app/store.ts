import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ClientContent } from "@/lib/client-app/hours";
import { STORAGE_BUCKET } from "@/lib/site-assets/limits";
import { formMailConfig, publishConfig, serverSupabase } from "@/server/config";
import { sendWithResend } from "@/server/publish/forms";
import { Vercel } from "@/server/publish/vercel";
import { buildSite, type BuildDeps } from "@/server/site-builds/build";
import { DOCUMENT_BUCKET } from "@/server/site-documents/upload";
import { clientAppTestFolder } from "./config";
import { ClientAppNotReady, type ClientAppState, type ClientAppStore, type CodeRequest } from "./contract";
import type { ClientPublishContext, ClientPublishDeps, StartRefusal, StartResult } from "./publish";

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
      if (!error) return { ok: true };
      if (error.code === "22023") return { ok: false, refused: "email" };
      if (error.code === "23505") return { ok: false, refused: "taken" };
      if (error.code === "42501") return { ok: false, refused: "signed_out" };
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
    publishing: () => {
      const hostingConfig = publishConfig();
      const hosting = testFolder ? folderHosting(testFolder) : hostingConfig.ok ? new Vercel(hostingConfig.token, hostingConfig.teamId) : null;
      if (!hosting) return null;
      return {
        startChange: async (token, content: ClientContent) => started(await db.rpc("start_client_change", { p_token: token, p_content: content })),
        startUndo: async (token) => started(await db.rpc("start_client_undo", { p_token: token })),
        build: (context, formAction) =>
          buildSite(
            {
              studioId: context.studioId,
              specVersion: context.specVersion,
              spec: context.spec,
              // The site is live, so it was approved; the name is on record while the approved build is kept.
              production: { formAction, siteUrl: context.address, approvedBy: context.approval?.name ?? "Approved before publishing", approvedOn: context.approval?.on ?? context.publishedOn },
              clientContent: context.content,
            },
            clientBuildDeps(db, context),
          ),
        hosting,
        finish: async (publishId, deployment, ms) => {
          const { error } = await db.rpc("finish_client_publish", { p_publish: publishId, p_deployment: deployment, p_ms: Math.round(ms) });
          return error ? { ok: false, conflict: error.code === "55006" } : { ok: true };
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
