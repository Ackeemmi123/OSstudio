import { createHash } from "node:crypto";
import { PICTURE_QUALITY, PICTURE_WIDTHS, webpPictures, type Pictures } from "./images";

/**
 * The pictures a build has made, kept in this server's memory so that the next build of the same picture
 * (a preview rebuilt while the spec is edited, a client's publish and its undo, the nightly refresh) does not
 * encode it again: about a second of work per photograph.
 *
 * Kept by what the picture is (a hash of its bytes, and whether it is the logo), never by whose it is, and only in
 * memory: nothing is written anywhere, and everything goes when the server stops. A picture can only be found
 * here by a build that has just read the very same bytes from Storage, so a deleted picture is never served from
 * here. The settings the pictures are made with are part of the key, so a change to them makes them again.
 *
 * At most LIMIT_BYTES of pictures are kept; the least recently used go first. A picture that cannot be made is
 * not kept, so the next build tries again. Two builds that want the same picture at once share one making.
 */
const LIMIT_BYTES = 96 * 1024 * 1024;
const SETTINGS = `q${PICTURE_QUALITY}-w${PICTURE_WIDTHS.join(".")}-v1`;

interface Entry {
  pictures: Promise<Pictures>;
  bytes: number;
}

const entries = new Map<string, Entry>();
let kept = 0;
let limit = LIMIT_BYTES;
const counts = { hits: 0, made: 0 };

const sizeOf = (pictures: Pictures) => pictures.variants.reduce((sum, variant) => sum + variant.body.byteLength, 0) + (pictures.icon?.byteLength ?? 0);

function forget(key: string): void {
  const entry = entries.get(key);
  if (!entry) return;
  entries.delete(key);
  kept -= entry.bytes;
}

/** As webpPictures (images.ts), from memory when this server has made the same picture before. */
export function cachedWebpPictures(body: Uint8Array, options: { icon?: boolean } = {}): Promise<Pictures> {
  const key = `${createHash("sha256").update(body).digest("hex")}:${options.icon ? "icon" : "picture"}:${SETTINGS}`;
  const found = entries.get(key);
  if (found) {
    // Used again: to the back of the line, last to be let go.
    entries.delete(key);
    entries.set(key, found);
    counts.hits++;
    return found.pictures;
  }
  counts.made++;
  const making = webpPictures(body, options);
  const entry: Entry = { pictures: making, bytes: 0 };
  entries.set(key, entry);
  making.then(
    (pictures) => {
      if (entries.get(key) !== entry) return;
      entry.bytes = sizeOf(pictures);
      kept += entry.bytes;
      // A picture larger than a quarter of the room is not kept at all; otherwise the oldest go until it fits.
      if (entry.bytes > limit / 4) forget(key);
      for (const oldest of entries.keys()) {
        if (kept <= limit) break;
        if (oldest !== key) forget(oldest);
      }
    },
    () => forget(key),
  );
  return making;
}

/** How often a picture came from memory, and how often it was made. For the build's own report and the tests. */
export function pictureCacheCounts(): { hits: number; made: number; kept: number; bytes: number } {
  return { ...counts, kept: entries.size, bytes: kept };
}

/** For tests only: empty the memory, and optionally set how much it may hold. */
export function resetPictureCache(limitBytes = LIMIT_BYTES): void {
  entries.clear();
  kept = 0;
  limit = limitBytes;
  counts.hits = 0;
  counts.made = 0;
}
