import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientHours } from "@/lib/client-app/hours";
import { HostingError } from "@/server/publish/vercel";
import { BuildRefused, type BuiltSite } from "@/server/site-builds/build";
import { refreshClientSites } from "./refresh";
import { publishClientContent, type ClientPublishContext, type ClientPublishDeps, type StartResult } from "./publish";

const day = { open: "07:00", close: "15:00" };
const hours: ClientHours = { week: { mon: null, tue: day, wed: day, thu: day, fri: day, sat: day, sun: null }, exceptions: [] };

const context: ClientPublishContext = {
  publishId: "publish-1", studioId: "studio", clientId: "client", clientName: "Leipomo Rantala (TEST)", projectId: "11111111-2222-4333-8444-555555555555", specVersion: 3, spec: {}, content: { hours },
  hostingProject: "prj_site", domain: "leipomo.example", address: "https://leipomo.example", formKey: "form-key", approval: { name: "Riitta Rantala (TEST)", on: "2026-11-20" }, publishedOn: "2026-11-21", images: [], documents: [],
};
const site = { files: [{ path: "index.html", body: new TextEncoder().encode("<h1>Leipomo</h1>"), contentType: "text/html" }] } as BuiltSite;

/** Everything the publish touches, recorded in order. */
function deps(change: Partial<{ start: StartResult; build: () => Promise<BuiltSite>; deployProject: string; waitReady: () => Promise<void>; finish: Awaited<ReturnType<ClientPublishDeps["finish"]>>; live: { hostingProject: string; deploymentId: string } | null }> = {}) {
  const calls: string[] = [];
  let clock = 1000;
  const value: ClientPublishDeps = {
    startChange: async (_token, content) => {
      calls.push(`start change ${JSON.stringify(content.hours?.week.tue)}`);
      return change.start ?? { ok: true, context };
    },
    startUndo: async () => {
      calls.push("start undo");
      return change.start ?? { ok: true, context: { ...context, content: null } };
    },
    startRefresh: async (clientId) => {
      calls.push(`start refresh ${clientId}`);
      return change.start ?? { ok: true, context };
    },
    build: async (opened, formAction) => {
      calls.push(`build v${opened.specVersion} ${opened.content ? "with the client's hours" : "with the spec's own hours"} ${formAction}`);
      return change.build ? change.build() : site;
    },
    hosting: {
      upload: async (body) => ({ sha: `sha-${body.byteLength}`, size: body.byteLength }),
      deploy: async (name, files, projectId) => {
        calls.push(`deploy ${files.length} files to ${projectId} (${name})`);
        return { id: "dpl_new", url: "https://new.example", projectId: change.deployProject ?? projectId ?? "", readyState: "READY" };
      },
      waitReady: async () => {
        clock += 41_000;
        await change.waitReady?.();
        calls.push("ready");
      },
      promote: async (project, deployment) => void calls.push(`promote ${deployment} in ${project}`),
    },
    finish: async (id, deployment, ms) => {
      calls.push(`finish ${id} ${deployment.deployment_id} in ${deployment.hosting_project} after ${ms} ms`);
      return change.finish ?? { ok: true };
    },
    fail: async (id, reason) => {
      calls.push(`fail ${id}: ${reason}`);
      return change.live === undefined ? { hostingProject: "prj_site", deploymentId: "dpl_live" } : change.live;
    },
    now: () => clock,
  };
  return { value, calls };
}

const input = { origin: "https://studio.example/", startedAt: 1000 };

describe("publishing a client's change", () => {
  it("checks, opens the publish, builds from the live spec with the content, deploys into the site's own project, then records it with the measured time", async () => {
    const { value, calls } = deps();
    expect(await publishClientContent("token", { kind: "hours", hours }, input, value)).toEqual({ ok: true, ms: 41_000 });
    expect(calls).toEqual([
      'start change {"open":"07:00","close":"15:00"}',
      "build v3 with the client's hours https://studio.example/api/site-forms/form-key",
      "deploy 2 files to prj_site (site-leipomo-rantala-test-11111111)",
      "ready",
      "finish publish-1 dpl_new in prj_site after 41000 ms",
    ]);
  });

  it("never opens a publish for hours that fail the checks", async () => {
    const { value, calls } = deps();
    const outcome = await publishClientContent("token", { kind: "hours", hours: { ...hours, week: { ...hours.week, tue: { open: "15:00", close: "07:00" } } } }, input, value);
    expect(outcome).toEqual({ ok: false, reason: "invalid", problems: [{ code: "order", day: "tue" }] });
    expect(calls).toEqual([]);
    for (const bad of [null, "Ti–La 7–15", { ...hours, extra: true }, { week: hours.week }]) {
      expect(await publishClientContent("token", { kind: "hours", hours: bad }, input, value)).toMatchObject({ ok: false, reason: "invalid" });
    }
    expect(calls).toEqual([]);
  });

  it("sends only the checked fields on: whatever else a request carried is gone", async () => {
    let sent: unknown;
    const { value } = deps();
    value.startChange = async (_token, content) => {
      sent = content;
      return { ok: true, context };
    };
    const noted = { ...hours, exceptions: [{ from: "2026-12-24", to: "2026-12-24", hours: null, note: "  Joulu " }] };
    await publishClientContent("token", { kind: "hours", hours: noted }, { ...input, startedAt: 1000 }, { ...value, now: () => Date.parse("2026-12-02T10:00:00Z") });
    expect(sent).toEqual({ hours: { week: hours.week, exceptions: [{ from: "2026-12-24", to: "2026-12-24", hours: null, note: "Joulu" }] } });
  });

  it("stops where the database refuses to open the publish", async () => {
    for (const reason of ["signed_out", "publishing_off", "busy", "limit", "no_site", "unchanged", "nothing_to_undo"] as const) {
      const { value, calls } = deps({ start: { ok: false, reason } });
      expect(await publishClientContent("token", reason === "nothing_to_undo" ? { kind: "undo" } : { kind: "hours", hours }, input, value)).toEqual({ ok: false, reason });
      expect(calls).toHaveLength(1);
    }
  });

  it("publishes nothing when the site's build checks say no, and says why", async () => {
    const { value, calls } = deps({ build: async () => Promise.reject(new BuildRefused("The site was not built.", [{ level: "error", message: "index.html contains a script." }, { level: "warning", message: "A warning." }])) });
    expect(await publishClientContent("token", { kind: "hours", hours }, input, value)).toEqual({ ok: false, reason: "build", checks: ["index.html contains a script."] });
    expect(calls.slice(2)).toEqual(["fail publish-1: build: The site was not built. index.html contains a script."]);
  });

  it("puts the hosting back on what is live when the hosting fails after the deployment", async () => {
    const { value, calls } = deps({ waitReady: async () => Promise.reject(new HostingError("Publishing took too long.")) });
    expect(await publishClientContent("token", { kind: "hours", hours }, input, value)).toEqual({ ok: false, reason: "hosting" });
    expect(calls.slice(2)).toEqual(["deploy 2 files to prj_site (site-leipomo-rantala-test-11111111)", "fail publish-1: hosting: Publishing took too long.", "promote dpl_live in prj_site"]);
  });

  it("refuses a deployment that landed outside the site's project, and puts the hosting back", async () => {
    const { value, calls } = deps({ deployProject: "prj_other" });
    expect(await publishClientContent("token", { kind: "hours", hours }, input, value)).toEqual({ ok: false, reason: "hosting" });
    expect(calls.some((call) => call.startsWith("finish"))).toBe(false);
    expect(calls.slice(-2)).toEqual(["fail publish-1: hosting: the deployment was made outside the site's project", "promote dpl_live in prj_site"]);
  });

  it("puts the hosting back on the studio's publication when that came in meanwhile", async () => {
    const { value, calls } = deps({ finish: { ok: false, conflict: true }, live: { hostingProject: "prj_site", deploymentId: "dpl_studio" } });
    expect(await publishClientContent("token", { kind: "hours", hours }, input, value)).toEqual({ ok: false, reason: "busy" });
    expect(calls.slice(-2)).toEqual(["fail publish-1: conflict: the site was published anew meanwhile", "promote dpl_studio in prj_site"]);
  });

  it("puts the hosting back and says publishing is off when the studio pulled the switch while the site was being built", async () => {
    const { value, calls } = deps({ finish: { ok: false, conflict: false, switchedOff: true } });
    expect(await publishClientContent("token", { kind: "hours", hours }, input, value)).toEqual({ ok: false, reason: "publishing_off" });
    expect(calls.slice(-2)).toEqual(["fail publish-1: off: publishing was turned off meanwhile", "promote dpl_live in prj_site"]);
  });

  it("undoes through the same steps, building with what the database says the site goes back to", async () => {
    const { value, calls } = deps();
    expect(await publishClientContent("token", { kind: "undo" }, input, value)).toMatchObject({ ok: true });
    expect(calls).toEqual(["start undo", "build v3 with the spec's own hours https://studio.example/api/site-forms/form-key", "deploy 2 files to prj_site (site-leipomo-rantala-test-11111111)", "ready", "finish publish-1 dpl_new in prj_site after 41000 ms"]);
  });
});

describe("the one way to publish client content", () => {
  const files = (folder: string): string[] => readdirSync(folder).flatMap((name) => {
    const file = path.join(folder, name);
    return statSync(file).isDirectory() ? files(file) : /\.(ts|tsx|mjs)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [file] : [];
  });
  const source = files("src").map((file) => ({ file: file.split(path.sep).join("/"), text: readFileSync(file, "utf8") }));
  const using = (pattern: RegExp) => source.filter((entry) => pattern.test(entry.text)).map((entry) => entry.file).sort();

  it("rebuilds at night through the same steps, one client at a time, and a failure stops nobody else", async () => {
    const one = deps();
    const report = await refreshClientSites({ due: async () => [{ clientId: "client-a", reason: "offers" }, { clientId: "client-b", reason: "hours" }], publishing: one.value, origin: "https://studio.example", now: one.value.now });
    expect(report).toEqual({ due: 2, refreshed: 2, failed: 0, left: 0 });
    expect(one.calls.filter((call) => /^(start|build|deploy|finish)/.test(call)).map((call) => call.split(" ").slice(0, 2).join(" "))).toEqual(["start refresh", "build v3", "deploy 2", "finish publish-1", "start refresh", "build v3", "deploy 2", "finish publish-1"]);
    // The build refuses: the publish is closed with the reason, nothing is deployed, and the count says so.
    const broken = deps({ build: async () => Promise.reject(new Error("not built")) });
    expect(await refreshClientSites({ due: async () => [{ clientId: "client-a", reason: "offers" }], publishing: broken.value, origin: "https://studio.example", now: broken.value.now })).toEqual({ due: 1, refreshed: 0, failed: 1, left: 0 });
    expect(broken.calls.some((call) => call.startsWith("deploy"))).toBe(false);
    expect(broken.calls.some((call) => call.startsWith("fail"))).toBe(true);
    // The database says nothing had passed after all, or refuses the client: nothing is built.
    for (const reason of ["unchanged", "publishing_off", "no_site", "busy"] as const) {
      const refused = deps({ start: { ok: false, reason } });
      const counted = await refreshClientSites({ due: async () => [{ clientId: "client-a", reason: "offers" }], publishing: refused.value, origin: "https://studio.example", now: refused.value.now });
      expect(counted, reason).toEqual({ due: 1, refreshed: 0, failed: reason === "unchanged" ? 0 : 1, left: 0 });
      expect(refused.calls).toEqual(["start refresh client-a"]);
    }
    // Nobody due: nothing happens at all.
    const none = deps();
    expect(await refreshClientSites({ due: async () => [], publishing: none.value, origin: "https://studio.example", now: none.value.now })).toEqual({ due: 0, refreshed: 0, failed: 0, left: 0 });
    expect(none.calls).toEqual([]);
  });

  it("has one place that talks to the database's publish functions, and one caller of the publish itself", () => {
    // The database functions that open, record and close a publish are named in the store and nowhere else.
    expect(using(/["'`](start_client_change|start_client_undo|start_client_refresh|finish_client_publish|fail_client_publish)["'`]/)).toEqual(["src/server/client-app/store.ts"]);
    // The store's publishing deps are handed to publishClientContent by the app's request handler only.
    // ... and by the nightly rebuild (refresh.ts, started from store.ts by the daily job), which sends no content at all.
    expect(using(/\.publishing\(\)/)).toEqual(["src/server/client-app/app.ts", "src/server/client-app/store.ts"]);
    expect(using(/publishClientContent\(/)).toEqual(["src/server/client-app/app.ts", "src/server/client-app/publish.ts", "src/server/client-app/refresh.ts"]);
    // Nothing writes the client-app tables directly: they are reached through the database functions.
    expect(using(/\.from\(["'`](client_content_versions|client_publishes|client_changes|client_users|client_sessions|client_login_codes)["'`]\)\s*\.(insert|update|upsert|delete)/)).toEqual([]);
  });
});
