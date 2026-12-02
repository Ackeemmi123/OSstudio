/**
 * The same link for a new build, without a migration. A draft link the client
 * already has (/s/<token>/) can be pointed at a newer build of the same
 * project: a small pointer file, stored privately next to the builds, names
 * the build it shows now. The link's comments stay on its first build, so the
 * client and the studio keep one thread, resolved ones marked resolved.
 *
 * The pointer lives in the private site-builds bucket under the studio's
 * folder, named by a hash of the token, never the token itself. Only the
 * server reads it; no build path can reach it (filePath refuses "..").
 */
import { createHash } from "node:crypto";
import { isDraftBuild } from "@/lib/site-spec/draft";

const TOKEN = /^[A-Za-z0-9_-]{32,64}$/;

export interface LinkPointer {
  /** The build the link shows now. */
  current: string;
  /** Every build the link has shown, oldest first, the link's own first. */
  history: string[];
}

export function pointerPath(studioId: string, token: string): string {
  return `${studioId}/links/${createHash("sha256").update(token).digest("hex").slice(0, 40)}.txt`;
}

export function parsePointer(body: Uint8Array | null): LinkPointer | null {
  if (!body) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(body)) as Partial<LinkPointer>;
    if (typeof value.current !== "string" || !TOKEN.test(value.current) || !Array.isArray(value.history)) return null;
    const history = value.history.filter((t): t is string => typeof t === "string" && TOKEN.test(t)).slice(-50);
    return { current: value.current, history };
  } catch {
    return null;
  }
}

/** The pointer after a rebuild: the new build is shown, and remembered after the others. */
export function nextPointer(link: string, earlier: LinkPointer | null, newest: string): LinkPointer {
  const history = [...(earlier?.history.length ? earlier.history : [link])];
  if (!history.includes(newest)) history.push(newest);
  return { current: newest, history: history.slice(-50) };
}

export function pointerBody(pointer: LinkPointer): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(pointer));
}

/** The check entry that marks a build as shown on an earlier build's link; read back by the build list. */
export function sameLinkCheck(link: string) {
  return { level: "link" as const, token: link };
}

/** The link a build is shown on, from its checks: an earlier build's token, or null for its own. */
export function linkOf(build: { checks: unknown }): string | null {
  const marked = (Array.isArray(build.checks) ? build.checks : []).find((c: { level?: unknown; token?: unknown }) => c?.level === "link" && typeof c.token === "string") as { token: string } | undefined;
  return marked && TOKEN.test(marked.token) ? marked.token : null;
}

/** A build as the server reads it to decide whether a newer build may go on its link. */
export interface LinkBuild {
  shareToken: string;
  projectId: string;
  specVersion: number;
  createdAt: string;
  revokedAt: string | null;
  expiresAt: string;
  /** When the build's spec version was approved; null while it is not. */
  specApprovedAt: string | null;
}

export interface SameLinkRequest {
  /** The version to build now. */
  spec: { projectId: string; version: number; status: string; approvedAt: string | null };
  /** The build the person chose. */
  chosen: LinkBuild | null;
  /** The build whose token the link is: the chosen one, or the one the chosen build is itself shown on. */
  owner: LinkBuild | null;
  /** The build the link shows now when its pointer moved it on; null when it shows its own or the newer one is gone. */
  shown: LinkBuild | null;
  now: Date;
}

/**
 * Why a newer build may not go on this link, or null when it may. Only a live draft link, to a newer draft of the
 * same project: a draft link takes no approval, so the client can never approve a version they did not see, and a
 * link that takes approvals always shows the build it was made for.
 */
export function sameLinkRefusal({ spec, chosen, owner, shown, now }: SameLinkRequest): { status: number; error: string } | null {
  if (!chosen || !owner || chosen.projectId !== spec.projectId || owner.projectId !== spec.projectId) {
    return { status: 404, error: "The earlier link does not exist, or it belongs to another project." };
  }
  if ([chosen, owner].some((b) => b.revokedAt || Date.parse(b.expiresAt) <= now.getTime())) {
    return { status: 409, error: "The earlier link is turned off or expired. Make a new link instead." };
  }
  if (spec.status !== "draft" || spec.approvedAt) {
    return { status: 409, error: "Only a draft version can be shown on an earlier draft link. Make a new link for this version." };
  }
  if ([chosen, owner].some((b) => !isDraftBuild({ createdAt: b.createdAt }, { approvedAt: b.specApprovedAt }))) {
    return { status: 409, error: "That link was made for the client's approval, so it keeps showing the version it was made for. Make a new link for this version." };
  }
  const newest = Math.max(owner.specVersion, chosen.specVersion, shown && shown.projectId === spec.projectId ? shown.specVersion : 0);
  if (spec.version < newest) return { status: 409, error: `The link already shows version ${newest}. Only that version or a newer one can be shown on it.` };
  return null;
}
