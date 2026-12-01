import "server-only";
import { certificateDaysLeft } from "@/server/maintenance/health";
import { helsinkiDay } from "@/server/reminders/mail";
import type { Probe } from "./daily";
import { BOOTSTRAP_URL, rdapDomainDaysLeft, type RdapBootstrap } from "./rdap";

/**
 * The daily check's way out in production: plain fetch, a TLS handshake for
 * the certificate, and RDAP for the domain. Not wired into the cron yet
 * (src/server/maintenance/run.ts still runs the older checkSite).
 */
export function liveProbe(now = new Date(), fetchImpl: typeof fetch = fetch): Probe {
  let bootstrap: Promise<RdapBootstrap | null> | null = null;
  return {
    fetch: fetchImpl,
    certDays: (host) => certificateDaysLeft(host, now.getTime()),
    domainDays: (domain) =>
      rdapDomainDaysLeft(domain, {
        fetch: fetchImpl,
        // One read of IANA's list per run, shared by every site.
        bootstrap: () => (bootstrap ??= fetchImpl(BOOTSTRAP_URL, { signal: AbortSignal.timeout(10_000) }).then((r) => (r.ok ? (r.json() as Promise<RdapBootstrap>) : null)).catch(() => null)),
        now,
      }),
    day: () => helsinkiDay(now),
  };
}
