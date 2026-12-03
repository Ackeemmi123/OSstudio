/** Publishing a client site, with the hosting, storage and build faked. Every client is invented. */
import { describe, expect, it } from "vitest";
import { ClientContentChanged, publishBlockers, publishSite, type PublishContext, type PublishDeps } from "./publish";
import { cleanDomain, hostingProjectName, HostingError } from "./vercel";

const ACTOR = { kind: "human" as const, name: "Owner", userId: "u1" };
const READY: PublishContext = {
  spec: { id: "spec-1", version: 3, status: "approved", spec: {}, clientId: "c1", projectId: "0b5344dc-7612-44c9-8616-1cce0ba262e6", hasForms: true },
  client: { name: "Exempelföreningen (test)", email: "kontakt@example.test" },
  approvedBuildId: "build-1",
  formKey: null,
  siteName: "Testsällskapet",
};

function deps(context: PublishContext | null = READY, hostingFails = false) {
  const calls: Record<string, unknown[]> = { upload: [], deploy: [], record: [], build: [], address: [], domain: [], open: [] };
  const d: PublishDeps = {
    load: async () => context,
    build: async (_c, formAction, siteUrl) => (calls.build.push(formAction), calls.address.push(siteUrl), { id: "x", shareToken: "t", storagePrefix: "p", designSystem: "association@0.1", checks: [], quality: { level: "quality", score: 100, verdict: "ready", groups: [] }, expiresAt: new Date(), files: [{ path: "index.html", body: new TextEncoder().encode("<h1>Hej</h1>"), contentType: "text/html" }, { path: "404.html", body: new TextEncoder().encode("404"), contentType: "text/html" }] }),
    hosting: {
      upload: async (body) => (calls.upload.push(body.byteLength), { sha: `sha${body.byteLength}`, size: body.byteLength }),
      deploy: async (project, files) => {
        if (hostingFails) throw new HostingError("The hosting service answered 500.", 500);
        calls.deploy.push({ project, files });
        return { id: "dpl_1", url: "https://site-x.vercel.app", projectId: "prj_1", readyState: "READY" };
      },
      waitReady: async () => undefined,
      openToPublic: async (projectId) => void calls.open.push(projectId),
      productionAddress: async () => "https://site-x-axivo3.vercel.app",
      connectDomain: async (projectId, domain) => (calls.domain.push({ projectId, domain }), { domain, ready: false, records: [{ type: "A" as const, name: "@", value: "203.0.113.1" }] }),
    },
    record: async (row) => void calls.record.push(row),
  };
  return { d, calls };
}

describe("publishing", () => {
  it("lists what is missing before anything is built", async () => {
    const context = { ...READY, spec: { ...READY.spec, status: "draft" }, approvedBuildId: null, client: { ...READY.client, email: null } };
    expect(publishBlockers(context)).toHaveLength(3);
    const { d, calls } = deps(context);
    const outcome = await publishSite({ specId: "spec-1", origin: "https://studio.example", actor: ACTOR, studioId: "s1" }, d);
    expect(outcome).toMatchObject({ ok: false, status: 409 });
    expect(calls.build).toEqual([]);
  });

  it("builds with a form address, uploads every file, deploys and records the publication", async () => {
    const { d, calls } = deps();
    const outcome = await publishSite({ specId: "spec-1", domain: "https://Forening.FI/", origin: "https://studio.example", actor: ACTOR, studioId: "s1" }, d);
    expect(outcome).toMatchObject({ ok: true, url: "https://forening.fi", domain: { ready: false } });
    expect(String(calls.build[0])).toMatch(/^https:\/\/studio\.example\/api\/site-forms\/[A-Za-z0-9_-]{32}$/);
    expect(calls.upload).toHaveLength(3);
    expect(calls.deploy[0]).toMatchObject({ project: "site-exempelforeningen-test-0b5344dc", files: [{ path: "index.html" }, { path: "404.html" }, { path: "vercel.json" }] });
    expect(calls.domain).toEqual([{ projectId: "prj_1", domain: "forening.fi" }]);
    expect(calls.record[0]).toMatchObject({ spec_version: 3, approved_build_id: "build-1", hosting_project: "prj_1", deployment_id: "dpl_1", domain: "forening.fi", form_recipient: "kontakt@example.test" });
  });

  it("keeps the form address of earlier publications", async () => {
    const { d, calls } = deps({ ...READY, formKey: "k".repeat(32) });
    await publishSite({ specId: "spec-1", origin: "https://studio.example", actor: ACTOR, studioId: "s1" }, d);
    expect(calls.build[0]).toBe(`https://studio.example/api/site-forms/${"k".repeat(32)}`);
    expect(calls.record[0]).toMatchObject({ form_key: "k".repeat(32), domain: "", deployment_url: "https://site-x-axivo3.vercel.app" });
    expect(calls.open).toEqual(["prj_1"]);
  });

  it("tells the build the site's public address: the domain asked for, else where it was published before, else none", async () => {
    const publish = async (context: PublishContext, domain?: string) => {
      const { d, calls } = deps(context);
      await publishSite({ specId: "spec-1", domain, origin: "https://studio.example", actor: ACTOR, studioId: "s1" }, d);
      return calls.address;
    };
    expect(await publish(READY, "https://Example.COM/")).toEqual(["https://example.com"]);
    expect(await publish({ ...READY, address: "https://earlier.example" }, "www.example.com")).toEqual(["https://www.example.com"]);
    expect(await publish({ ...READY, address: "https://earlier.example" })).toEqual(["https://earlier.example"]);
    // A first publication without a domain: the hosting gives the address only after the build.
    expect(await publish(READY)).toEqual([undefined]);
    expect(await publish({ ...READY, address: null })).toEqual([undefined]);
  });

  it("refuses a domain that is not one, and reports a hosting failure without recording", async () => {
    expect(await publishSite({ specId: "spec-1", domain: "not a domain", origin: "https://s", actor: ACTOR, studioId: "s1" }, deps().d)).toMatchObject({ ok: false, status: 400 });
    const { d, calls } = deps(READY, true);
    expect(await publishSite({ specId: "spec-1", origin: "https://s", actor: ACTOR, studioId: "s1" }, d)).toMatchObject({ ok: false, status: 502 });
    expect(calls.record).toEqual([]);
  });

  describe("when the client changes their content in the client app while the studio's site is being built", () => {
    const INPUT = { specId: "spec-1", origin: "https://s", actor: ACTOR, studioId: "s1" };
    const hours = (close: string) => ({ hours: { week: { mon: { open: "07:00", close }, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null }, exceptions: [] } });
    /** The client's content moves from v1 to v2 after the first read; the database refuses a record that names anything but what is live. */
    function crossing(changes: number) {
      const { d, calls } = deps();
      let live = 1;
      const built: unknown[] = [];
      const putBack: string[] = [];
      d.load = async () => ({ ...READY, clientContent: { versionId: `v${live}`, content: hours(`1${live}:00`) } });
      const build = d.build;
      d.build = async (context, formAction, siteUrl) => {
        built.push(context.clientContent?.versionId);
        // The client publishes or undoes while this build runs.
        if (live <= changes) live += 1;
        return build(context, formAction, siteUrl);
      };
      d.record = async (row) => {
        if (row.content_version_id !== `v${live}`) throw new ClientContentChanged();
        calls.record.push(row);
      };
      d.putBack = async (projectId) => void putBack.push(projectId);
      return { d, calls, built, putBack };
    }

    it("builds again with what the client's site shows now, and records only that", async () => {
      const { d, calls, built, putBack } = crossing(1);
      expect(await publishSite(INPUT, d)).toMatchObject({ ok: true });
      expect(built).toEqual(["v1", "v2"]);
      expect(calls.record).toHaveLength(1);
      expect(calls.record[0]).toMatchObject({ content_version_id: "v2" });
      // The deployment that was not recorded does not stay on the hosting while the second one is built.
      expect(putBack).toEqual([READY.spec.projectId]);
    });

    it("gives up after three builds, with nothing recorded and the hosting put back", async () => {
      const { d, calls, built, putBack } = crossing(99);
      expect(await publishSite(INPUT, d)).toMatchObject({ ok: false, status: 409 });
      expect(built).toHaveLength(3);
      expect(calls.record).toEqual([]);
      expect(putBack).toHaveLength(3);
    });

    it("says which content it was built with, or that there was none; and says nothing while the client app is switched off", async () => {
      const record = async (clientContent: PublishContext["clientContent"]) => {
        const { d, calls } = deps(clientContent === undefined ? READY : { ...READY, clientContent });
        await publishSite(INPUT, d);
        return calls.record[0] as Record<string, unknown>;
      };
      expect(await record({ versionId: "v1", content: hours("15:00") })).toMatchObject({ content_version_id: "v1" });
      expect(await record(null)).toMatchObject({ content_version_id: null });
      expect("content_version_id" in (await record(undefined))).toBe(false);
    });
  });

  it("names hosting projects and cleans domains", () => {
    expect(hostingProjectName("Studio Example!", "6fdbe280-57c1-4f7d-a0ef-7ef8528bd24b")).toBe("site-studio-example-6fdbe280");
    expect(cleanDomain("www.Forening.fi")).toBe("www.forening.fi");
    expect(cleanDomain("forening")).toBeNull();
  });
});
