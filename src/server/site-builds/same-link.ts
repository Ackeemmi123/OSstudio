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
