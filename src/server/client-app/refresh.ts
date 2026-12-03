/**
 * The nightly rebuild: when a client's dated content has passed since their
 * site was last built (an opening-hours exception, an offer's last day, a
 * "sold out today" mark), the site is built and published again, so the
 * line does not stay on it until someone presses Publish.
 *
 * It is the same checked way as a client's own change
 * (`publishClientContent`): the database opens the publish, and only for a
 * client with the client app and its publishing on whose content has
 * something that passed (start_client_refresh); the server builds from the
 * live spec version and the content; the publication is recorded as started
 * by "system" and written to the log. It does not count towards the
 * client's 20 changes a day. If anything fails, the publish is closed with
 * the reason and the live site stays as it is.
 *
 * Called by the daily job (src/app/api/reminders/daily/route.ts), behind
 * CLIENT_APP_ENABLED. No other client's site is ever touched.
 */
import { publishClientContent, type ClientPublishDeps } from "./publish";

export interface RefreshDeps {
  /** The clients the database says are due, with what passed. */
  due: () => Promise<{ clientId: string; reason: string }[]>;
  publishing: ClientPublishDeps;
  /** This server's address, where the sites' forms post. */
  origin: string;
  now: () => number;
  /** How long one run may take before it leaves the rest for the next one. */
  budgetMs?: number;
  log?: (message: string, details: Record<string, unknown>) => void;
}

export interface RefreshReport {
  due: number;
  refreshed: number;
  failed: number;
  /** Left for the next run: no time. */
  left: number;
}

export async function refreshClientSites(deps: RefreshDeps): Promise<RefreshReport> {
  const started = deps.now();
  const due = await deps.due();
  const report: RefreshReport = { due: due.length, refreshed: 0, failed: 0, left: 0 };
  for (const [index, client] of due.entries()) {
    if (deps.now() - started > (deps.budgetMs ?? 200_000)) {
      report.left = due.length - index;
      break;
    }
    // One client's failure never stops the others.
    const outcome = await publishClientContent("", { kind: "refresh", clientId: client.clientId }, { origin: deps.origin, startedAt: deps.now() }, deps.publishing).catch((error) => {
      deps.log?.("A nightly rebuild failed", { client: client.clientId, error: String(error) });
      return { ok: false as const, reason: "failed" as const };
    });
    if (outcome.ok) report.refreshed++;
    // Nothing had passed after all (someone published meanwhile): not a failure.
    else if (outcome.reason !== "unchanged") {
      report.failed++;
      deps.log?.("A nightly rebuild did not publish", { client: client.clientId, reason: outcome.reason });
    }
  }
  return report;
}
