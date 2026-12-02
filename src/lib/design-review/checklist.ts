/**
 * The design study's taste checklist (29.11.2026) as checks a reviewer can run on a
 * built site, each marked by who can judge it:
 *
 * - "measured": a program reads it exactly from the rendered page (DOM, computed
 *   styles, boxes at 320/390/1440 px, network bytes, layout shifts, animations).
 * - "vision": it needs judgement from screenshots, a job for a vision model.
 * - "human": it needs a fact only a person has (the client's word, a contract).
 *
 * The study's sentences split into 28 atomic checks here: its image point holds two
 * that are judged differently (one photo tone, a photo of the people). Some measured
 * checks have a part a person must still confirm; `alsoNeeds` says which.
 *
 * `gate` is the proposed default before a draft link: "block" stops it until fixed or
 * overridden, "warn" only shows. The owner decides; nothing blocks yet. Pure.
 */
export type CheckKind = "measured" | "vision" | "human";
export type CheckGate = "block" | "warn";

export interface DesignCheck {
  id: string;
  area: "First screen" | "Type" | "Images" | "Colour and form" | "Trust" | "Speed and motion";
  rule: string;
  kind: CheckKind;
  /** How a program computes it, or what the model or the person is asked. */
  how: string;
  /** What a program cannot settle about a measured check. */
  alsoNeeds?: string;
  gate: CheckGate;
}

export const DESIGN_CHECKS: DesignCheck[] = [
  { id: "headline-length", area: "First screen", rule: "Headline at most 8 words, 45 characters and three lines at 390 px.", kind: "measured", how: "The h1's words and characters as drawn, and its lines at 390 px counted from the text's boxes.", gate: "block" },
  { id: "headline-promise", area: "First screen", rule: "The headline says what the visitor gets, not just the name.", kind: "vision", how: "The model reads the 390 px first screen and the business name.", gate: "warn" },
  { id: "italic-ending", area: "First screen", rule: "No italic headline endings.", kind: "measured", how: "The computed font-style of the last word of every h1–h3.", gate: "block" },
  { id: "reads-fast", area: "First screen", rule: "It reads in under 3 seconds on a phone.", kind: "vision", how: "The model looks at the 390 px first screen; the measured headline length is given as a hint.", gate: "warn" },
  { id: "first-photo", area: "First screen", rule: "Café, interior and health show their own photo in the first phone screen.", kind: "measured", how: "A photo covering at least 10% of the 390×844 first screen, for the café, atelier and clinic directions.", alsoNeeds: "Whether the photo is the client's own (the asset's origin in Studio OS).", gate: "block" },
  { id: "text-over-subject", area: "First screen", rule: "No text sits over a face or the main subject.", kind: "vision", how: "Measured first: text boxes that overlap a photo at 390 and 1440 px. None means a pass; any overlap goes to the model with a crop.", gate: "warn" },
  { id: "main-action", area: "First screen", rule: "The main action is visible at 390 px and stays reachable.", kind: "measured", how: "A filled action inside the 390×844 first screen, and a fixed or sticky action still on screen at 50% and 90% of the page.", gate: "block" },
  { id: "hero-buttons", area: "First screen", rule: "At most two hero buttons, one of them filled.", kind: "measured", how: "Links and buttons in the first section drawn as buttons (a background or a border with padding); filled means an opaque background.", gate: "warn" },
  { id: "font-families", area: "Type", rule: "At most two families.", kind: "measured", how: "The first family of every visible text's computed font-family, at 390 and 1440 px.", gate: "warn" },
  { id: "body-text", area: "Type", rule: "Body text at least 17 px, 45–75 characters per line wide and 30–40 on a phone.", kind: "measured", how: "Paragraphs of 80+ characters in main: font size, and characters per drawn line at 1440 and 390 px (median per page).", gate: "warn" },
  { id: "small-text", area: "Type", rule: "Nothing under 14 px.", kind: "measured", how: "Every visible text's computed font size at 390 px.", gate: "block" },
  { id: "headline-weight", area: "Type", rule: "Headlines over four words are regular or semi-bold.", kind: "measured", how: "Computed font-weight 400–600 for h1–h3 of more than four words.", gate: "warn" },
  { id: "thin-giant", area: "Type", rule: "No thin giant text in health.", kind: "measured", how: "Clinic direction: no text of 40 px or more under weight 400.", gate: "warn" },
  { id: "photo-minimum", area: "Images", rule: "The direction's minimum of own photos is met, with no stock.", kind: "measured", how: "Distinct photos on the home page against the direction's least (first-impression.ts), and photos from known stock hosts.", alsoNeeds: "Whether a local file is the client's own or bought stock.", gate: "block" },
  { id: "photo-tone", area: "Images", rule: "One consistent photo tone.", kind: "vision", how: "The model compares the photos in the 1440 px full page.", gate: "warn" },
  { id: "people-photo", area: "Images", rule: "At least one photo of the people.", kind: "vision", how: "The model looks for the business's people in the photos; alt texts are given as a hint.", gate: "warn" },
  { id: "captions", area: "Images", rule: "Project images get a caption with name and place.", kind: "measured", how: "Photos outside the first section without a figcaption or caption text beside them; atelier fails, others are listed.", alsoNeeds: "Whether each caption names the project and the place (the model reads them).", gate: "warn" },
  { id: "alt-text", area: "Images", rule: "Alt text everywhere.", kind: "measured", how: "Every img has a non-empty alt, unless hidden from assistive technology.", gate: "block" },
  { id: "straight-images", area: "Images", rule: "Straight rectangles only.", kind: "measured", how: "Photos and their frames: no border-radius over 2 px, clip-path, mask or rotation.", gate: "warn" },
  { id: "one-accent", area: "Colour and form", rule: "One accent colour, used for actions.", kind: "measured", how: "Saturated colours on the page grouped by hue (within 25°), and the filled action's colour inside the main group.", alsoNeeds: "Thresholds are a heuristic; a person confirms a second hue is not a photo duotone or a brand colour.", gate: "warn" },
  { id: "empty-shapes", area: "Colour and form", rule: "No shape that carries no content (arches, tilted cards, rings, giant year, pills).", kind: "measured", how: "Elements and ::before/::after with no text or image that are round, clipped, ringed or rotated; giant number text; pill-shaped labels; large decorative SVG.", gate: "warn" },
  { id: "distinct-from-previous", area: "Colour and form", rule: "With the logo covered, not mistakable for our previous site in the same direction.", kind: "vision", how: "Measured hint: the order of section types against the previous site in the direction. The model compares the two 1440 px first screens with the logos covered.", gate: "warn" },
  { id: "three-facts", area: "Trust", rule: "Three verifiable facts within two screens of the top.", kind: "human", how: "Measured hint: fact-like statements (numbers, years, credentials) in the first 2×844 px at 390. The model lists them; a person confirms each against the brief's confirmed facts.", gate: "warn" },
  { id: "walk-in-info", area: "Trust", rule: "Walk-in businesses show address, hours or phone without scrolling.", kind: "measured", how: "A phone link, a street address or opening hours inside the 390×844 first screen.", alsoNeeds: "Whether the business takes walk-ins: café and clinic are assumed to; the person confirms.", gate: "block" },
  { id: "footer-details", area: "Trust", rule: "The footer has full contact details, business ID and memberships.", kind: "measured", how: "The footer's phone, email, postcode address and business ID (1234567-8).", alsoNeeds: "Which memberships the business has.", gate: "block" },
  { id: "no-popups", area: "Speed and motion", rule: "No popups, loaders or autoplay video.", kind: "measured", how: "Autoplay video or audio, open dialogs, loaders, and fixed layers over 25% of the first screen.", gate: "block" },
  { id: "speed", area: "Speed and motion", rule: "Under 1.2 MB, CLS 0, Lighthouse mobile 95+.", kind: "measured", how: "Bytes of the first load at 390 px, layout shift while fonts and photos arrive late and the page is scrolled. Lighthouse runs with real photos only (not in the proof).", alsoNeeds: "In the proof the photos are stock by address; their bytes are estimated from their drawn size.", gate: "block" },
  { id: "motion", area: "Speed and motion", rule: "No motion over 0.3 s, and the page is complete with motion off, without scripts and at 320 px.", kind: "measured", how: "Every transition and animation duration; scroll-linked motion listed; with reduced motion no faded text; the same words without scripts; no sideways scroll or clipped text at 320 px.", gate: "block" },
];

export const CHECK_BY_ID = new Map(DESIGN_CHECKS.map((check) => [check.id, check]));
