import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { reviewPreflight } from "./site-reviews/cors";

/**
 * The baseline headers every page and API route sends. A change here should
 * be deliberate: a stricter Content-Security-Policy is proposed in
 * docs/production.md, and nothing may be weakened by accident.
 */
describe("security headers", () => {
  it("apply to every path and keep the baseline protections", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((rule) => rule.source === "/:path*");
    expect(all).toBeDefined();
    expect(Object.fromEntries(all!.headers.map((h) => [h.key, h.value]))).toEqual({
      "Content-Security-Policy": "frame-ancestors 'none'",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    });
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("let a client's draft be shown only inside Studio OS, after the baseline, and run it in a sandbox of its own", async () => {
    const rules = await nextConfig.headers!();
    const drafts = rules.findIndex((rule) => rule.source === "/s/:path*");
    expect(drafts).toBeGreaterThan(rules.findIndex((rule) => rule.source === "/:path*"));
    const headers = Object.fromEntries(rules[drafts].headers.map((h) => [h.key, h.value]));
    expect(headers).toEqual({
      "Content-Security-Policy": "frame-ancestors 'self'; sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads",
      "X-Frame-Options": "SAMEORIGIN",
      "Access-Control-Allow-Origin": "null",
    });
    // The point of it: without allow-same-origin the page has an opaque origin, and never Studio OS's own.
    expect(headers["Content-Security-Policy"]).not.toContain("allow-same-origin");
    expect(headers["Content-Security-Policy"]).not.toContain("allow-top-navigation");
  });

  it("let a sandboxed review page call its own link's review API, and nothing else", async () => {
    const rules = await nextConfig.headers!();
    const api = rules.filter((rule) => rule.source.startsWith("/api/"));
    expect(api.map((rule) => rule.source)).toEqual([
      "/api/site-reviews/:token([A-Za-z0-9_-]{32,64})",
      "/api/site-reviews/:token([A-Za-z0-9_-]{32,64})/:part(comments|approval|answers)",
    ]);
    for (const rule of api) {
      expect(Object.fromEntries(rule.headers.map((h) => [h.key, h.value]))).toEqual({
        "Access-Control-Allow-Origin": "null",
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": "content-type",
        "Access-Control-Max-Age": "600",
      });
      // Never with credentials, and never for any origin.
      expect(rule.headers.some((h) => h.key === "Access-Control-Allow-Credentials")).toBe(false);
    }
    // /api/site-reviews/send, which a signed-in member calls with their session, is not one of them.
    const token = /^[A-Za-z0-9_-]{32,64}$/;
    expect(token.test("send")).toBe(false);
    expect(token.test("a".repeat(43))).toBe(true);
  });

  it("answer a review page's preflight on each of the link's routes, and not on the send route", async () => {
    const answer = reviewPreflight();
    expect(answer.status).toBe(204);
    expect(await answer.text()).toBe("");
    const folder = path.join(__dirname, "../app/api/site-reviews");
    for (const route of ["[token]/route.ts", "[token]/comments/route.ts", "[token]/approval/route.ts", "[token]/answers/route.ts"]) {
      expect(readFileSync(path.join(folder, route), "utf8"), route).toMatch(/export function OPTIONS\(\) \{\n {2}return reviewPreflight\(\);\n\}/);
    }
    // /api/site-reviews/send, which a signed-in member calls with their session, keeps none: a sandboxed page cannot call it.
    expect(readFileSync(path.join(folder, "send/route.ts"), "utf8")).not.toContain("OPTIONS");
  });
});
