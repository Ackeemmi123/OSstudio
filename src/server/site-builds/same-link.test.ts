import { describe, expect, it } from "vitest";
import { linkOf, nextPointer, parsePointer, pointerBody, pointerPath, sameLinkCheck, sameLinkRefusal, type LinkBuild, type SameLinkRequest } from "./same-link";
import { serveBuild, shownBuild, type ServedBuild } from "./serve";

const first = "a".repeat(40);
const second = "b".repeat(40);
const third = "c".repeat(40);
const studio = "studio-1";

function world(builds: Record<string, ServedBuild>, files: Record<string, string>) {
  return {
    find: async (token: string) => builds[token] ?? null,
    read: async (path: string) => (path in files ? new TextEncoder().encode(files[path]) : null),
    now: () => new Date("2026-12-01T12:00:00Z"),
  };
}

const build = (id: string, overrides: Partial<ServedBuild> = {}): ServedBuild => ({ storagePrefix: `${studio}/${id}`, expiresAt: "2026-12-30T00:00:00Z", revokedAt: null, ...overrides });

describe("the same link for a new build", () => {
  it("shows the newer build at the address the client already has, its links kept under that address", async () => {
    const pointer = new TextDecoder().decode(pointerBody(nextPointer(first, null, second)));
    const deps = world({ [first]: build("one"), [second]: build("two") }, {
      [`${studio}/one/index.html`]: '<html><head></head><body><h1>Vanha otsikko</h1><a href="/meista/">x</a></body></html>',
      [`${studio}/two/index.html`]: '<html><head></head><body><h1>Uusi otsikko</h1><a href="/meista/">x</a></body></html>',
      [pointerPath(studio, first)]: pointer,
    });
    const html = await (await serveBuild(first, [], deps)).text();
    expect(html).toContain("Uusi otsikko");
    expect(html).toContain(`href="/s/${first}/meista/"`);
    // The newer build's own address still works too.
    expect(await (await serveBuild(second, [], deps)).text()).toContain("Uusi otsikko");
  });

  it("is turned off when the link is, and follows the newer build's expiry", async () => {
    const files = { [pointerPath(studio, first)]: new TextDecoder().decode(pointerBody(nextPointer(first, null, second))), [`${studio}/two/index.html`]: "<h1>Uusi</h1>" };
    expect((await serveBuild(first, [], world({ [first]: build("one", { revokedAt: "2026-11-30T00:00:00Z" }), [second]: build("two") }, files))).status).toBe(410);
    expect((await serveBuild(first, [], world({ [first]: build("one"), [second]: build("two", { revokedAt: "2026-11-30T00:00:00Z" }) }, files))).status).toBe(410);
    expect((await serveBuild(first, [], world({ [first]: build("one"), [second]: build("two", { expiresAt: "2026-11-30T00:00:00Z" }) }, files))).status).toBe(410);
  });

  it("says so when the newer build is gone, instead of quietly showing the older one", async () => {
    const files = {
      [`${studio}/one/index.html`]: "<h1>Vanha</h1>",
      [pointerPath(studio, first)]: new TextDecoder().decode(pointerBody(nextPointer(first, null, second))),
    };
    const gone = await serveBuild(first, [], world({ [first]: build("one") }, files));
    expect(gone.status).toBe(410);
    expect(await gone.text()).toContain("no longer available");
    expect(await shownBuild(first, world({ [first]: build("one") }, files))).toEqual({ kind: "gone", own: build("one") });
    // A pointer to another studio's build counts as gone too.
    const foreign = world({ [first]: build("one"), [second]: { ...build("two"), storagePrefix: "studio-2/two" } }, { ...files, "studio-2/two/index.html": "<h1>Vieras</h1>" });
    expect((await serveBuild(first, [], foreign)).status).toBe(410);
    // Without a pointer, or with an unreadable one, the link shows its own build.
    expect(await shownBuild(first, world({ [first]: build("one") }, {}))).toEqual({ kind: "own", build: build("one") });
    expect(await shownBuild(first, world({ [first]: build("one") }, { [pointerPath(studio, first)]: "{" }))).toEqual({ kind: "own", build: build("one") });
  });

  it("offers no approval on a link that shows a newer build, whatever the link itself is", async () => {
    const files = {
      [`${studio}/two/index.html`]: "<html><head></head><body><h1>Uusi</h1></body></html>",
      [pointerPath(studio, first)]: new TextDecoder().decode(pointerBody(nextPointer(first, null, second))),
    };
    const brand = { name: "Studio (TEST)", color: "#1F2A37", logoUrl: null, email: null, website: null };
    const deps = { ...world({ [first]: build("one"), [second]: build("two") }, files), review: async () => brand, draft: async () => false };
    const html = await (await serveBuild(first, [], deps)).text();
    expect(html).toContain('"draft":true');
  });

  it("keeps every build the link has shown, and ignores a pointer it cannot read", () => {
    const once = nextPointer(first, null, second);
    expect(nextPointer(first, once, third)).toEqual({ current: third, history: [first, second, third] });
    expect(parsePointer(new TextEncoder().encode("not json"))).toBeNull();
    expect(parsePointer(new TextEncoder().encode(JSON.stringify({ current: "../x", history: [] })))).toBeNull();
    expect(pointerPath(studio, first)).not.toContain(first);
  });

  it("reads the link a build is shown on from its checks", () => {
    expect(linkOf({ checks: [{ level: "warning" }, sameLinkCheck(first)] })).toBe(first);
    expect(linkOf({ checks: [{ level: "link", token: "../x" }] })).toBeNull();
    expect(linkOf({ checks: null })).toBeNull();
  });
});

describe("who decides a build may go on an earlier link: the server (gap 4)", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const draftLink = (overrides: Partial<LinkBuild> = {}): LinkBuild => ({
    shareToken: first,
    projectId: "project-1",
    specVersion: 3,
    createdAt: "2026-12-01T10:00:00Z",
    revokedAt: null,
    expiresAt: "2026-12-30T00:00:00Z",
    specApprovedAt: null,
    ...overrides,
  });
  const request = (overrides: Partial<SameLinkRequest> = {}): SameLinkRequest => ({
    spec: { projectId: "project-1", version: 3, status: "draft", approvedAt: null },
    chosen: draftLink(),
    owner: draftLink(),
    shown: null,
    now,
    ...overrides,
  });

  it("takes a live draft link of the same project, to a draft at least as new", () => {
    expect(sameLinkRefusal(request())).toBeNull();
    expect(sameLinkRefusal(request({ spec: { projectId: "project-1", version: 4, status: "draft", approvedAt: null } }))).toBeNull();
    // A build made before its version was approved is still a draft link.
    expect(sameLinkRefusal(request({ chosen: draftLink({ specApprovedAt: "2026-12-01T11:00:00Z" }), owner: draftLink({ specApprovedAt: "2026-12-01T11:00:00Z" }) }))).toBeNull();
  });

  it("refuses a link made for approval, so an approval is never recorded for a version the client did not see", () => {
    const approvalLink = draftLink({ createdAt: "2026-12-01T12:00:00Z", specApprovedAt: "2026-12-01T11:00:00Z" });
    expect(sameLinkRefusal(request({ chosen: approvalLink, owner: approvalLink }))).toMatchObject({ status: 409, error: expect.stringContaining("approval") });
    // Also when the chosen build is a draft shown on an approval link (its marker names that link).
    expect(sameLinkRefusal(request({ owner: approvalLink }))).toMatchObject({ status: 409 });
  });

  it("refuses a version that is not a draft, or older than what the link shows", () => {
    expect(sameLinkRefusal(request({ spec: { projectId: "project-1", version: 3, status: "in_review", approvedAt: null } }))?.status).toBe(409);
    expect(sameLinkRefusal(request({ spec: { projectId: "project-1", version: 3, status: "approved", approvedAt: "2026-12-02T09:00:00Z" } }))?.status).toBe(409);
    expect(sameLinkRefusal(request({ spec: { projectId: "project-1", version: 2, status: "draft", approvedAt: null } }))).toMatchObject({ status: 409, error: expect.stringContaining("version 3") });
    expect(sameLinkRefusal(request({ shown: draftLink({ shareToken: second, specVersion: 5 }) }))).toMatchObject({ status: 409, error: expect.stringContaining("version 5") });
  });

  it("refuses another project's link, a missing one, and one turned off or expired", () => {
    expect(sameLinkRefusal(request({ chosen: null }))?.status).toBe(404);
    expect(sameLinkRefusal(request({ owner: null }))?.status).toBe(404);
    expect(sameLinkRefusal(request({ chosen: draftLink({ projectId: "project-2" }) }))?.status).toBe(404);
    expect(sameLinkRefusal(request({ owner: draftLink({ projectId: "project-2" }) }))?.status).toBe(404);
    expect(sameLinkRefusal(request({ owner: draftLink({ revokedAt: "2026-12-02T00:00:00Z" }) }))?.status).toBe(409);
    expect(sameLinkRefusal(request({ chosen: draftLink({ expiresAt: "2026-12-02T11:00:00Z" }) }))?.status).toBe(409);
  });
});
