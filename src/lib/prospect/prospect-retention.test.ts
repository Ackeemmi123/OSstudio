/**
 * The 30-day promise for a prospect's draft: the database rule finds the
 * prospect by exactly what the app writes, and the dialog says only what the
 * database does today. The rule itself is tested against a local database in
 * tests/db/prospect-draft-retention.test.ts.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PROSPECT_SOURCE_PREFIX } from "@/lib/agents/public-only";
import { DRAFT_SOURCE_PREFIX, keepingNote, PROSPECT_AUTO_DELETE, PROSPECT_DRAFT_DAYS } from "./draft-from-website";

const MIGRATION = readFileSync(join(process.cwd(), "supabase/migrations/20261202000200_prospect_draft_retention.sql"), "utf8");

describe("deleting a prospect's draft 30 days after the last contact", () => {
  it("the migration finds the prospect by the label the flow writes and by the run's publicOnly mark", () => {
    expect(DRAFT_SOURCE_PREFIX).toBe(PROSPECT_SOURCE_PREFIX);
    expect(MIGRATION).toContain(`starts_with(s.label, '${PROSPECT_SOURCE_PREFIX}')`);
    expect(MIGRATION).toContain(`r."trigger" ->> 'publicOnly' = 'true'`);
    expect(MIGRATION).toContain(`interval '${PROSPECT_DRAFT_DAYS} days' else interval '12 months'`);
  });

  it("the migration only moves the date: it changes no table and deletes nothing itself", () => {
    const code = MIGRATION.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n");
    expect(code).not.toMatch(/\b(?:alter|drop|delete|update|insert|truncate)\b/i);
  });

  it("the dialog says what happens today: until the migration is applied, no automatic deletion is promised", () => {
    expect(PROSPECT_AUTO_DELETE).toBe(false);
    expect(keepingNote()).toMatch(/link closes after 30 days/);
    expect(keepingNote()).toMatch(/waits for a database update/);
    expect(keepingNote()).not.toMatch(/(?<!Automatic )deleted 30 days/);
    expect(keepingNote(true)).toMatch(/deleted 30 days after the last contact/);
  });
});
