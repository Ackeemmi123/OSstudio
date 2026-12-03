import type { NextConfig } from "next";

/** What a review page (/s/<token>) may still do in its sandbox: run its scripts, send its forms, open links in a new tab, download. */
const REVIEW_PAGE_SANDBOX = "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads";
/** A sandboxed page's origin, as its requests name it (src/server/site-reviews/cors.ts). */
const REVIEW_PAGE_ORIGIN = "null";
/** The review API's routes for one link's token (32 to 64 characters, as the token is), and what they let a review page do. */
const REVIEW_API_PATHS = ["/api/site-reviews/:token([A-Za-z0-9_-]{32,64})", "/api/site-reviews/:token([A-Za-z0-9_-]{32,64})/:part(comments|approval|answers)"];
const REVIEW_API_CORS = [
  { key: "Access-Control-Allow-Origin", value: REVIEW_PAGE_ORIGIN },
  { key: "Access-Control-Allow-Methods", value: "GET, POST" },
  { key: "Access-Control-Allow-Headers", value: "content-type" },
  { key: "Access-Control-Max-Age", value: "600" },
];

const nextConfig: NextConfig = {
  // End-to-end tests build the app twice (Supabase and local demo) side by side.
  distDir: process.env.STUDIO_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // The company design's fonts are copied into every site it builds. sharp makes each site's pictures
  // (src/server/site-builds/images.ts): Next.js never bundles it (it is on its own list of server
  // packages loaded from node_modules), and its native binary and libvips (node_modules/@img, chosen
  // per platform when it is installed) are named here, so the two routes that build never depend on
  // the tracer following its optional packages.
  outputFileTracingIncludes: {
    "/api/site-builds": ["./design-systems/services/fonts/**", "./node_modules/sharp/**", "./node_modules/@img/**"],
    "/api/site-publish": ["./design-systems/services/fonts/**", "./node_modules/sharp/**", "./node_modules/@img/**"],
    // The client app publishes too (src/server/client-app/publish.ts).
    "/app/[[...path]]": ["./design-systems/services/fonts/**", "./node_modules/sharp/**", "./node_modules/@img/**"],
  },
  // Baseline protections for every page and API route. Studio OS is never
  // embedded in another site and uses no camera, microphone or location.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // A client's draft (/s/<token>) may be shown inside Studio OS itself, in the client's portal,
      // never in another site. It runs in a sandbox: without allow-same-origin it has an opaque origin,
      // so nothing in a design, or in a client's words, can reach Studio OS's pages, storage or a
      // signed-in member's session on this same address. Its own fonts are fetched from that opaque
      // origin ("Origin: null"), so they say it may.
      {
        source: "/s/:path*",
        headers: [
          { key: "Content-Security-Policy", value: `frame-ancestors 'self'; ${REVIEW_PAGE_SANDBOX}` },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Access-Control-Allow-Origin", value: REVIEW_PAGE_ORIGIN },
        ],
      },
      // The review bar on those pages calls the review API from the opaque origin. Only the token's own
      // routes, never /api/site-reviews/send, which a signed-in member calls with their session.
      ...REVIEW_API_PATHS.map((source) => ({ source, headers: [...REVIEW_API_CORS] })),
    ];
  },
  // Sections folded into Today and the client workspace in the simplified layout.
  redirects() {
    return [
      { source: "/projects", destination: "/", permanent: false },
      { source: "/tasks", destination: "/", permanent: false },
      { source: "/approvals", destination: "/", permanent: false },
      { source: "/agents", destination: "/settings", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
