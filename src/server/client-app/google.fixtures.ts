/**
 * A stand-in for Google, for tests: it answers the requests google.ts makes
 * with answers written by hand in the shapes Google's reference documents
 * (the URLs are in google.ts and docs/client-app.md). **These are not
 * recordings.** No real Google account exists yet, so nothing here has been
 * compared with what Google really sends. Every name is an invented TEST one.
 */
import { GOOGLE_SCOPE } from "@/lib/client-app/google";
import type { GoogleDeps } from "./google";

export const TEST_REFRESH_TOKEN = "1//0test-refresh-token-Rantala-0123456789abcdef";
export const TEST_ACCESS_TOKEN = "ya29.test-access-token-0123456789abcdefghij";
export const TEST_CODE = "4/0test-authorization-code";

export interface FakeLocation {
  name: string;
  title: string;
  storefrontAddress?: { regionCode: string; postalCode: string; locality: string; addressLines: string[] };
}

export const RANTALA: FakeLocation = { name: "locations/222", title: "Kahvila Rantala (TEST)", storefrontAddress: { regionCode: "FI", postalCode: "20100", locality: "Turku", addressLines: ["Testikatu 1"] } };
export const SECOND: FakeLocation = { name: "locations/333", title: "Kahvila Rantala, satama (TEST)", storefrontAddress: { regionCode: "FI", postalCode: "20100", locality: "Turku", addressLines: ["Satamakatu 2"] } };

/** As the reference writes a ListReviewsResponse. */
export const REVIEWS = {
  reviews: [
    { name: "accounts/111/locations/222/reviews/r1", reviewId: "r1", reviewer: { profilePhotoUrl: "https://lh3.example.test/p.jpg", displayName: "Maija Testinen (TEST)", isAnonymous: false }, starRating: "FIVE", comment: "Paras pulla <b>ikinä</b>!", createTime: "2026-11-30T09:00:00Z", updateTime: "2026-12-01T10:15:00Z", reviewReply: { comment: "Kiitos!", updateTime: "2026-12-01T12:00:00Z" } },
    { name: "accounts/111/locations/222/reviews/r2", reviewId: "r2", reviewer: { displayName: "A Google user", isAnonymous: true }, starRating: "THREE", createTime: "2026-11-20T09:00:00Z", updateTime: "2026-11-20T09:00:00Z" },
  ],
  averageRating: 4.6,
  totalReviewCount: 31,
};

export type FakeStep = "code" | "refresh" | "revoke" | "accounts" | "locations" | "patch" | "post" | "delete" | "reviews";

export interface FakeGoogleOptions {
  account?: string;
  locations?: FakeLocation[];
  /** The refresh token Google still takes. Null: every one is refused (the owner took the access back). */
  refreshToken?: string | null;
  /** The code exchange gives no refresh token. */
  noRefreshToken?: boolean;
  /** A step that fails, with the status and the body Google would send. */
  fail?: Partial<Record<FakeStep, { status: number; body: unknown }>>;
  /** Google does not answer at all. */
  down?: boolean;
}

export interface FakeRequest {
  step: FakeStep | "unknown";
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string;
}

/** Google's error shape for an API call (https://cloud.google.com/apis/design/errors). */
export const apiError = (code: number, status: string, message: string) => ({ status: code, body: { error: { code, message, status } } });

export function fakeGoogle(options: FakeGoogleOptions = {}): { fetch: GoogleDeps["fetch"]; requests: FakeRequest[]; options: FakeGoogleOptions } {
  const requests: FakeRequest[] = [];
  const account = options.account ?? "accounts/111";
  const answer = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });
  const fetch: GoogleDeps["fetch"] = async (url, init) => {
    const parsed = new URL(url);
    const body = init.body ?? "";
    const form = new URLSearchParams(init.headers["Content-Type"] === "application/x-www-form-urlencoded" ? body : "");
    let step: FakeRequest["step"] = "unknown";
    if (parsed.host === "oauth2.googleapis.com" && parsed.pathname === "/token") step = form.get("grant_type") === "authorization_code" ? "code" : "refresh";
    else if (parsed.host === "oauth2.googleapis.com" && parsed.pathname === "/revoke") step = "revoke";
    else if (parsed.host === "mybusinessaccountmanagement.googleapis.com" && parsed.pathname === "/v1/accounts") step = "accounts";
    else if (parsed.host === "mybusinessbusinessinformation.googleapis.com" && /^\/v1\/accounts\/[^/]+\/locations$/.test(parsed.pathname)) step = "locations";
    else if (parsed.host === "mybusinessbusinessinformation.googleapis.com" && /^\/v1\/locations\/[^/]+$/.test(parsed.pathname) && init.method === "PATCH") step = "patch";
    else if (parsed.host === "mybusiness.googleapis.com" && /\/localPosts$/.test(parsed.pathname) && init.method === "POST") step = "post";
    else if (parsed.host === "mybusiness.googleapis.com" && /\/localPosts\/[^/]+$/.test(parsed.pathname) && init.method === "DELETE") step = "delete";
    else if (parsed.host === "mybusiness.googleapis.com" && /\/reviews$/.test(parsed.pathname) && init.method === "GET") step = "reviews";
    requests.push({ step, method: init.method, url, headers: init.headers, body });
    if (options.down) throw new Error("connect ETIMEDOUT");
    const failing = step === "unknown" ? undefined : options.fail?.[step];
    if (failing) return answer(failing.status, failing.body);
    if (step === "code") {
      if (form.get("code") !== TEST_CODE) return answer(400, { error: "invalid_grant", error_description: "Bad Request" });
      return answer(200, { access_token: TEST_ACCESS_TOKEN, expires_in: 3599, ...(options.noRefreshToken ? {} : { refresh_token: TEST_REFRESH_TOKEN }), scope: GOOGLE_SCOPE, token_type: "Bearer" });
    }
    if (step === "refresh") {
      const good = options.refreshToken === undefined ? TEST_REFRESH_TOKEN : options.refreshToken;
      if (!good || form.get("refresh_token") !== good) return answer(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
      return answer(200, { access_token: TEST_ACCESS_TOKEN, expires_in: 3599, scope: GOOGLE_SCOPE, token_type: "Bearer" });
    }
    if (step === "revoke") return answer(200, {});
    if (step === "unknown") return answer(404, apiError(404, "NOT_FOUND", "Requested entity was not found.").body);
    if (init.headers.Authorization !== `Bearer ${TEST_ACCESS_TOKEN}`) return answer(401, apiError(401, "UNAUTHENTICATED", "Request had invalid authentication credentials.").body);
    const locations = options.locations ?? [RANTALA];
    if (step === "accounts") return answer(200, { accounts: [{ name: account, accountName: "Riitta Rantala (TEST)", type: "PERSONAL" }] });
    if (step === "locations") return answer(200, parsed.pathname === `/v1/${account}/locations` ? { locations } : {});
    const known = (path: string) => locations.some((location) => path.includes(`/${location.name}`));
    if (!known(parsed.pathname)) return answer(404, apiError(404, "NOT_FOUND", "Requested entity was not found.").body);
    if (step === "patch") return answer(200, { name: parsed.pathname.slice(4), ...(JSON.parse(body) as object) });
    if (step === "post") return answer(200, { name: `${parsed.pathname.slice(4)}/9001`, ...(JSON.parse(body) as object), state: "LIVE", createTime: "2026-12-07T08:00:00Z", updateTime: "2026-12-07T08:00:00Z", searchUrl: "https://local.google.com/place?id=1&use=posts" });
    if (step === "delete") return answer(200, {});
    return answer(200, REVIEWS);
  };
  return { fetch, requests, options };
}
