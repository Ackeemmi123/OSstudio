import { describe, expect, it } from "vitest";
import { nextPointer, parsePointer, pointerBody, pointerPath } from "./same-link";
import { serveBuild, type ServedBuild } from "./serve";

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

  it("keeps every build the link has shown, and ignores a pointer it cannot read", () => {
    const once = nextPointer(first, null, second);
    expect(nextPointer(first, once, third)).toEqual({ current: third, history: [first, second, third] });
    expect(parsePointer(new TextEncoder().encode("not json"))).toBeNull();
    expect(parsePointer(new TextEncoder().encode(JSON.stringify({ current: "../x", history: [] })))).toBeNull();
    expect(pointerPath(studio, first)).not.toContain(first);
  });
});
