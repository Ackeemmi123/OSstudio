/** The server's reads behind "rebuild on this link", against an in-memory database and bucket. Every id is invented. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { nextPointer, pointerBody, pointerPath, sameLinkCheck } from "./same-link";

vi.mock("server-only", () => ({}));
const { readPrivate, sameLinkFor, shownToken } = await import("./same-link-store");

type Row = Record<string, unknown>;

/** Just what the reads use: select, eq, in, maybeSingle; site_build_by_token; download from the bucket. */
function fakeDb(tables: Record<string, Row[]>, files: Record<string, string> = {}, broken: string[] = []): SupabaseClient {
  return {
    async rpc(name: string, args: { p_token: string }) {
      if (name !== "site_build_by_token") return { data: null, error: { message: `no function ${name}` } };
      const rows = (tables.site_builds ?? []).filter((row) => row.share_token === args.p_token);
      return { data: rows.map((row) => ({ storage_prefix: row.storage_prefix, expires_at: row.expires_at, revoked_at: row.revoked_at })), error: null };
    },
    from(table: string) {
      const filters: ((row: Row) => boolean)[] = [];
      const rows = () => (tables[table] ?? []).filter((row) => filters.every((keep) => keep(row)));
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), query),
        in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), query),
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then: (resolve: (value: { data: Row[]; error: null }) => void) => resolve({ data: rows(), error: null }),
      };
      return query;
    },
    storage: {
      from: () => ({
        download: async (path: string) =>
          broken.includes(path) ? { data: null, error: { status: 500, message: "down" } } : path in files ? { data: new Blob([files[path]]), error: null } : { data: null, error: { status: 400, statusCode: "404" } },
      }),
    },
  } as unknown as SupabaseClient;
}

const STUDIO = "studio-1";
const DRAFT_TOKEN = "a".repeat(40);
const APPROVAL_TOKEN = "b".repeat(40);
const NEWER_TOKEN = "c".repeat(40);
const build = (id: string, token: string, spec: string, version: number, createdAt: string, checks: unknown[] = []): Row => ({
  id,
  studio_id: STUDIO,
  share_token: token,
  storage_prefix: `${STUDIO}/${id}`,
  project_id: "project-1",
  spec_id: spec,
  spec_version: version,
  created_at: createdAt,
  revoked_at: null,
  expires_at: "2099-01-01T00:00:00Z",
  checks,
});
const specs: Row[] = [
  { id: "spec-2", studio_id: STUDIO, approved_at: "2026-12-01T11:00:00Z" },
  { id: "spec-3", studio_id: STUDIO, approved_at: null },
];
const draftSpec = { project_id: "project-1", version: 3, status: "draft", approved_at: null };

describe("rebuild on this link, decided by the server (gap 4)", () => {
  it("gives the link of a live draft build", async () => {
    const db = fakeDb({ site_builds: [build("d", DRAFT_TOKEN, "spec-3", 3, "2026-12-01T10:00:00Z")], site_specs: specs });
    expect(await sameLinkFor(db, db, STUDIO, "d", draftSpec)).toEqual({ link: DRAFT_TOKEN });
  });

  it("refuses a link made for approval, asked for directly with its id", async () => {
    const db = fakeDb({ site_builds: [build("a", APPROVAL_TOKEN, "spec-2", 2, "2026-12-01T12:00:00Z")], site_specs: specs });
    expect(await sameLinkFor(db, db, STUDIO, "a", draftSpec)).toMatchObject({ status: 409 });
  });

  it("refuses a draft build that is itself shown on an approval link", async () => {
    const db = fakeDb({
      site_builds: [build("a", APPROVAL_TOKEN, "spec-2", 2, "2026-12-01T12:00:00Z"), build("d", DRAFT_TOKEN, "spec-3", 3, "2026-12-01T13:00:00Z", [sameLinkCheck(APPROVAL_TOKEN)])],
      site_specs: specs,
    });
    expect(await sameLinkFor(db, db, STUDIO, "d", draftSpec)).toMatchObject({ status: 409 });
  });

  it("refuses when a build's version cannot be read, rather than taking it for a draft", async () => {
    const db = fakeDb({ site_builds: [build("d", DRAFT_TOKEN, "spec-9", 3, "2026-12-01T10:00:00Z")], site_specs: specs });
    expect(await sameLinkFor(db, db, STUDIO, "d", draftSpec)).toMatchObject({ status: 404 });
  });

  it("refuses an older version than the link shows, and stops when the pointer cannot be read", async () => {
    const pointer = pointerPath(STUDIO, DRAFT_TOKEN);
    const builds = [build("d", DRAFT_TOKEN, "spec-3", 3, "2026-12-01T10:00:00Z"), build("n", NEWER_TOKEN, "spec-4", 4, "2026-12-01T14:00:00Z", [sameLinkCheck(DRAFT_TOKEN)])];
    const tables = { site_builds: builds, site_specs: [...specs, { id: "spec-4", studio_id: STUDIO, approved_at: null }] };
    const files = { [pointer]: new TextDecoder().decode(pointerBody(nextPointer(DRAFT_TOKEN, null, NEWER_TOKEN))) };
    expect(await sameLinkFor(fakeDb(tables, files), fakeDb(tables, files), STUDIO, "d", draftSpec)).toMatchObject({ status: 409, error: expect.stringContaining("version 4") });
    await expect(sameLinkFor(fakeDb(tables), fakeDb(tables, {}, [pointer]), STUDIO, "d", draftSpec)).rejects.toBeTruthy();
  });

  it("tells which build a link shows, and never guesses when the pointer cannot be read", async () => {
    const pointer = pointerPath(STUDIO, DRAFT_TOKEN);
    const tables = { site_builds: [build("d", DRAFT_TOKEN, "spec-3", 3, "2026-12-01T10:00:00Z")] };
    expect(await shownToken(fakeDb(tables), DRAFT_TOKEN)).toBe(DRAFT_TOKEN);
    expect(await shownToken(fakeDb(tables, { [pointer]: new TextDecoder().decode(pointerBody(nextPointer(DRAFT_TOKEN, null, NEWER_TOKEN))) }), DRAFT_TOKEN)).toBe(NEWER_TOKEN);
    await expect(shownToken(fakeDb(tables, {}, [pointer]), DRAFT_TOKEN)).rejects.toBeTruthy();
    expect(await readPrivate(fakeDb({}), "nothing/here.txt")).toBeNull();
  });
});
