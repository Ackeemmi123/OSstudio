import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { handleClientApp } from "@/server/client-app/app";
import { clientAppEnabled, clientAppOriginFor } from "@/server/client-app/config";
import { clientAppGoogle, clientAppStore } from "@/server/client-app/store";

// A publish builds the site, uploads it and waits for the hosting: a few minutes at most. It runs after the answer
// (`later`, Next's after()), which gets this same limit. The status screen counts on it: a publish still open after
// 330 seconds is called stopped (publish-status.ts STOPPED_AFTER_MS). Raise both together.
export const maxDuration = 300;

/**
 * The client app: every address under /app, for a client's own people.
 * Off unless CLIENT_APP_ENABLED is set on the server; then every address
 * here answers 404. Never cached or indexed. See docs/client-app.md.
 */
async function handle(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path } = await params;
  return handleClientApp(request, path ?? [], {
    enabled: clientAppEnabled(),
    store: clientAppEnabled() ? clientAppStore() : null,
    // Null unless CLIENT_APP_GOOGLE_ENABLED is set too.
    google: clientAppGoogle(),
    now: () => new Date(),
    nonce: randomBytes(16).toString("base64"),
    later: (work) => after(() => work().catch((error) => console.error("[client-app] Work after the response failed", error))),
    // From configuration, never from the request's Host header.
    origin: clientAppOriginFor(request.url),
  });
}

export { handle as GET, handle as POST };
