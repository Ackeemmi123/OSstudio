/**
 * When a domain runs out, from its registry's RDAP service: free, needs no
 * account, and replaces WHOIS. IANA's bootstrap file says which service holds
 * each ending. Null when the ending has no RDAP service or it does not say.
 */
export interface RdapBootstrap {
  services: [string[], string[]][];
}

export const BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json";

export function rdapServer(bootstrap: RdapBootstrap, domain: string): string | null {
  const labels = domain.toLowerCase().split(".");
  // The longest ending listed wins ("co.uk" before "uk").
  for (let i = 1; i < labels.length; i++) {
    const ending = labels.slice(i).join(".");
    const found = bootstrap.services.find(([endings]) => endings.includes(ending));
    if (found) return found[1].find((url) => url.startsWith("https://")) ?? null;
  }
  return null;
}

export async function rdapDomainDaysLeft(domain: string, deps: { fetch: typeof fetch; bootstrap: () => Promise<RdapBootstrap | null>; now: Date }): Promise<number | null> {
  const bootstrap = await deps.bootstrap().catch(() => null);
  const server = bootstrap ? rdapServer(bootstrap, domain) : null;
  if (!server) return null;
  try {
    const response = await deps.fetch(`${server.replace(/\/?$/, "/")}domain/${encodeURIComponent(domain)}`, { headers: { accept: "application/rdap+json" }, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return null;
    const body = (await response.json()) as { events?: { eventAction?: string; eventDate?: string }[] };
    const expires = body.events?.find((e) => e.eventAction === "expiration")?.eventDate;
    const at = expires ? Date.parse(expires) : NaN;
    return Number.isFinite(at) ? Math.floor((at - deps.now.getTime()) / 86_400_000) : null;
  } catch {
    return null;
  }
}
