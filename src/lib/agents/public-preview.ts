/**
 * What a person sees before a prospect's draft goes to the AI: the exact
 * message (the same function builds it on the server), each page line by line
 * with the removals marked, the final check's verdict, and the message's hash.
 * The server sends only a message whose hash the person approved
 * (site-draft-runner.ts), so what was shown is what goes.
 */
import type { SourceDocument } from "@/lib/domain/types";
import { checkOutgoing, type OutgoingCheck } from "./outgoing-check";
import { isPublicWebSource, publicOnlyDraftInput, redactLines, siteOrigin, type Removed } from "./public-only";
import type { SiteDraftInput } from "./site-draft";
import { buildSiteDraftMessage } from "./site-draft-prompt";

export interface PreviewSegment {
  text: string;
  /** A place where something was removed; text is empty. */
  removed?: true;
}

export type PreviewLine = { kind: "same"; text: string } | { kind: "changed"; segments: PreviewSegment[] } | { kind: "removed" };

export interface PreviewSource {
  label: string;
  lines: PreviewLine[];
}

export interface DraftPreview {
  /** Exactly the text the AI gets after the studio's fixed instructions. */
  message: string;
  /** SHA-256 of the message: the server sends only this message. */
  hash: string;
  /** The client lines at the top of the message. */
  header: string;
  sources: PreviewSource[];
  removed: Removed;
  check: OutgoingCheck;
}

export interface ProspectRecord {
  name: string;
  website: string | null;
  contactPerson: string | null;
  email: string | null;
}

/** SHA-256 of the message, as hex. The same in the browser and on the server. */
export async function messageHash(message: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(message));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The final check on the message, with the client's recorded details and its own site. */
export function checkDraftMessage(message: string, client: ProspectRecord): OutgoingCheck {
  return checkOutgoing(message, { businessName: client.name, website: client.website, known: { names: [client.contactPerson], emails: [client.email] } });
}

/** A line and what it became, word by word: the kept words in order, a mark where words went. */
function segmentsOf(original: string, sent: string): PreviewSegment[] {
  const a = original.split(/\s+/).filter(Boolean);
  const b = sent.split(/(\s+)/);
  const words = b.filter((t, i) => i % 2 === 0 && t);
  // Longest common subsequence of words; lines are short.
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(words.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = words.length - 1; j >= 0; j--) table[i][j] = a[i] === words[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  // removedBefore[j]: original words went just before sent word j (j = words.length: at the end).
  const removedBefore = new Array<boolean>(words.length + 1).fill(false);
  let i = 0;
  let j = 0;
  while (i < a.length && j < words.length) {
    if (a[i] === words[j]) {
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      removedBefore[j] = true;
      i++;
    } else {
      j++;
    }
  }
  if (i < a.length) removedBefore[words.length] = true;
  const segments: PreviewSegment[] = [];
  let word = 0;
  for (const [k, token] of b.entries()) {
    if (k % 2 === 1 || !token) {
      if (token) segments.push({ text: token });
      continue;
    }
    if (removedBefore[word]) segments.push({ text: "", removed: true });
    segments.push({ text: token });
    word++;
  }
  if (removedBefore[words.length]) segments.push({ text: "", removed: true });
  return segments;
}

/**
 * Builds the preview from the same records the server reads: the prospect as
 * recorded and its sources. Only public web page sources appear, as on the
 * server.
 */
export async function buildDraftPreview(client: ProspectRecord, sources: SourceDocument[], projectType: SiteDraftInput["projectType"]): Promise<DraftPreview> {
  const { input, removed } = publicOnlyDraftInput(client, sources, projectType);
  const message = buildSiteDraftMessage(input);
  const options = { businessName: client.name, known: { names: [client.contactPerson], emails: [client.email] }, website: client.website };
  const byId = new Map(sources.filter(isPublicWebSource).map((s) => [s.id, s]));
  const previewSources = input.sources.map((sent) => {
    const lines: PreviewLine[] = redactLines(byId.get(sent.id)?.content ?? "", options).map(({ original, sent: line }) =>
      line === null ? { kind: "removed" } : line === original ? { kind: "same", text: line } : { kind: "changed", segments: segmentsOf(original, line) },
    );
    return { label: sent.label, lines };
  });
  const header = [`Name: ${input.client.name}`, "Contact person: not sent", `Current website: ${siteOrigin(client.website) ?? "not recorded"}`].join("\n");
  return { message, hash: await messageHash(message), header, sources: previewSources, removed, check: checkDraftMessage(message, client) };
}
