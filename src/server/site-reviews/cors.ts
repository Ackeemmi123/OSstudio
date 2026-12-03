/**
 * A review link's pages (/s/<token>/) run in a sandbox: next.config.ts gives them
 * a Content-Security-Policy with `sandbox` and without `allow-same-origin`, so
 * they have an opaque origin and nothing in them can reach Studio OS's own
 * pages, storage or a signed-in member's session. Their requests then carry
 * "Origin: null": the review bar's calls to /api/site-reviews/<token>, and the
 * site's own fonts under /s/<token>/. next.config.ts lets that one origin in,
 * with no credentials; the review API takes the link's token, never a cookie.
 */

/** The answer to a browser's preflight before a review page posts JSON. Its CORS headers come from next.config.ts. */
export function reviewPreflight(): Response {
  return new Response(null, { status: 204 });
}
