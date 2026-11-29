/**
 * Two things the best sites in every trade share, which a spec can be held to
 * before a client sees it: a home headline short enough to read at a glance,
 * and enough of the client's own photos to carry the site. The limits come
 * from the design study of 29.11.2026. Nothing here stops an approval: the
 * warnings (checks.ts), the quality score (src/lib/quality) and the photo
 * brief all read these numbers, so they agree. Pure.
 */
import { SITE_LOCALE_LABELS, type SERVICES_DIRECTIONS, type SiteLocale } from "./catalog";
import type { SiteSpec } from "./schema";
import { isPlaceholderText } from "./texts";
import { assetIdsOf } from "./validate";

/** The most a home headline holds and still reads at a glance on a phone. */
export const HEADLINE_WORDS = 8;
export const HEADLINE_CHARACTERS = 45;

type Direction = (typeof SERVICES_DIRECTIONS)[number];
export type PhotoDesign = Direction | "association";

/** The fewest of the client's own photos a site of each design needs. */
export const OWN_PHOTOS_NEEDED: Record<PhotoDesign, number> = { atelier: 8, cafe: 5, clinic: 4, association: 4, formal: 3, statement: 3, editorial: 3 };

const DESIGN_NAMES: Record<PhotoDesign, string> = { atelier: "an atelier", cafe: "a café", clinic: "a clinic", association: "an association", formal: "a formal", statement: "a statement", editorial: "an editorial" };

export interface HomeHeadline {
  locale: SiteLocale;
  /** Where the heading is in the spec. */
  path: string;
  words: number;
  /** Characters as a visitor sees them: spaces between words count, spaces around the heading do not. */
  characters: number;
  long: boolean;
}

export interface OwnPhotos {
  design: PhotoDesign;
  used: number;
  needed: number;
}

export interface FirstImpression {
  headlines: HomeHeadline[];
  /** Null for a design with no minimum (the Studio OS template). */
  photos: OwnPhotos | null;
}

/** Which design's minimum a spec answers to, or null when it has none. */
export function photoDesign(spec: SiteSpec): PhotoDesign | null {
  if (spec.brand.designSystem === "association@0.1") return "association";
  if (spec.brand.designSystem === "services@0.1") return spec.brand.servicesStyle?.direction ?? "editorial";
  return null;
}

/**
 * The home page's headline in each language of the site: its hero's heading, or the first
 * section's when the page opens with something else. A template's instruction is not a headline yet.
 */
export function homeHeadlines(spec: SiteSpec): HomeHeadline[] {
  const sections = spec.pages[0]?.sections ?? [];
  const hero = sections.findIndex((section) => section.kind === "hero");
  const s = hero === -1 ? 0 : hero;
  const section = sections[s];
  if (!section) return [];
  return spec.locales.available.flatMap((locale) => {
    const text = (section.heading[locale] ?? "").replace(/­/g, "").replace(/\s+/g, " ").trim();
    if (!text || isPlaceholderText(text)) return [];
    // A dash or an ampersand standing alone is not a word.
    const words = text.split(" ").filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
    const characters = Array.from(text).length;
    return [{ locale, path: `pages.0.sections.${s}.heading.${locale}`, words, characters, long: words > HEADLINE_WORDS || characters > HEADLINE_CHARACTERS }];
  });
}

/** The client's own: a stored photo that is neither a placeholder nor a licensed stock photo. Its rights state does not matter here. */
function isOwnPhoto(asset: SiteSpec["assets"][number]): boolean {
  return Boolean(asset.fileId) && asset.kind === "photo" && (asset.origin === "client_supplied" || asset.origin === "studio_photo");
}

/** The ids of the client's own photos that a page shows. */
export function ownPhotoIds(spec: SiteSpec): Set<string> {
  const own = new Set(spec.assets.filter(isOwnPhoto).map((asset) => asset.id));
  return new Set(spec.pages.flatMap((page) => page.sections.flatMap(assetIdsOf)).filter((id) => own.has(id)));
}

/** How many of the client's own photos the site shows, against what its design needs. */
export function ownPhotos(spec: SiteSpec): OwnPhotos | null {
  const design = photoDesign(spec);
  return design ? { design, used: ownPhotoIds(spec).size, needed: OWN_PHOTOS_NEEDED[design] } : null;
}

export function firstImpression(spec: SiteSpec): FirstImpression {
  return { headlines: homeHeadlines(spec), photos: ownPhotos(spec) };
}

/** "The home headline has 11 words in Finnish; the best sites use at most 8." */
export function longHeadlineText(headline: HomeHeadline): string {
  const words = headline.words > HEADLINE_WORDS;
  const characters = headline.characters > HEADLINE_CHARACTERS;
  const has = [...(words ? [`${headline.words} words`] : []), ...(characters ? [`${headline.characters} characters`] : [])].join(" and ");
  const limit = words && characters ? `${HEADLINE_WORDS} words and ${HEADLINE_CHARACTERS} characters` : String(words ? HEADLINE_WORDS : HEADLINE_CHARACTERS);
  return `The home headline has ${has} in ${SITE_LOCALE_LABELS[headline.locale]}; the best sites use at most ${limit}.`;
}

/** "The site uses 2 of the client's own photos; an atelier site needs at least 8." */
export function ownPhotosText(photos: OwnPhotos): string {
  return `The site uses ${photos.used === 0 ? "none" : photos.used} of the client's own photos; ${DESIGN_NAMES[photos.design]} site needs at least ${photos.needed}.`;
}
