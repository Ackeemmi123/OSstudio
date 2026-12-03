/**
 * A photo a client picks in the client app, checked from its bytes before
 * anything is stored: a well-formed JPEG, PNG or WebP (the file name and
 * the type the browser declares are never trusted), at most 3 MB, between
 * 200 and 2560 pixels a side. The same reader the studio's own uploads go
 * through (src/lib/site-assets/inspect.ts). That reader looks at a file's
 * outer structure only, so the store then has the picture step read the
 * whole picture (`readablePicture`), and refuses what it cannot read. The
 * site's image formats are made from the photo when the site is built
 * (src/server/site-builds/images.ts); a build leaves out a photo it cannot
 * read, and never publishes one as uploaded.
 */
import { createHash } from "node:crypto";
import { inspectImage } from "@/lib/site-assets/inspect";
import { IMAGE_LIMITS } from "@/lib/site-assets/limits";
import { MAX_PHOTO_DESCRIPTION } from "@/lib/client-app/offers";
import type { NewPhoto, PhotoRefusal } from "./contract";

export interface MeasuredPhoto {
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  sha256: string;
}

export type PhotoCheck = { ok: true; measured: MeasuredPhoto } | { ok: false; reason: PhotoRefusal };

export function checkPhoto(photo: NewPhoto): PhotoCheck {
  const { bytes } = photo;
  if (bytes.length === 0) return { ok: false, reason: "type" };
  if (bytes.length > IMAGE_LIMITS.storedBytes) return { ok: false, reason: "too_large" };
  const inspected = inspectImage(bytes);
  if (!inspected.ok || (photo.declaredType && photo.declaredType !== inspected.mimeType)) return { ok: false, reason: "type" };
  if (Math.min(inspected.width, inspected.height) < IMAGE_LIMITS.minSide || Math.max(inspected.width, inspected.height) > IMAGE_LIMITS.maxSide) return { ok: false, reason: "dimensions" };
  const description = photo.description;
  if (!description || description !== description.trim() || [...description].length > MAX_PHOTO_DESCRIPTION) return { ok: false, reason: "description" };
  if (/[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(description)) return { ok: false, reason: "characters" };
  if (!photo.agreed || photo.consent.trim().length < 10) return { ok: false, reason: "consent" };
  return { ok: true, measured: { mimeType: inspected.mimeType, byteSize: bytes.length, width: inspected.width, height: inspected.height, sha256: createHash("sha256").update(bytes).digest("hex") } };
}

/** The bucket the client's photos are stored in (migration 20261203000400). */
export const CLIENT_PHOTO_BUCKET = "client-photos";
