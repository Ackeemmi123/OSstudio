import { reviewPreflight } from "@/server/site-reviews/cors";
import { reviewDeps } from "@/server/site-reviews/deps";
import { postApproval } from "@/server/site-reviews/review";

/** A client's written approval of the version behind the link. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const deps = reviewDeps(new URL(request.url).origin);
  if (!deps) return Response.json({ error: "Not available." }, { status: 503 });
  return postApproval((await params).token, await request.json().catch(() => null), deps);
}

/** The browser's preflight from a review page, which runs sandboxed (src/server/site-reviews/cors.ts). */
export function OPTIONS() {
  return reviewPreflight();
}
