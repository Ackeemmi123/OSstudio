/**
 * Turns what a browser measured on a built site (proof/art-review/in-page.js) into the
 * art director's verdict: each check of the taste checklist passed or failed, with the
 * value measured, the limit, where to look and what to change. Pure: no browser, no AI.
 *
 * The score counts the measured checks only: passed / applicable × 100. Vision and
 * human checks are listed as questions, never scored, until a model and a person answer.
 */
import { OWN_PHOTOS_NEEDED, HEADLINE_CHARACTERS, HEADLINE_WORDS, type PhotoDesign } from "@/lib/site-spec/first-impression";
import { CHECK_BY_ID, DESIGN_CHECKS, type CheckGate } from "./checklist";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Boxed {
  box: Box;
}
interface Photo extends Boxed {
  key: string;
  host: string;
  alt: string | null;
  hiddenFromReaders: boolean;
  inHero: boolean;
  caption: string;
  shape: string | null;
  visible: boolean;
  firstScreenShare: number;
}

/** What in-page.js returns for one width. */
export interface PageRead {
  width: number;
  height: number;
  pageHeight: number;
  headline: ({ text: string; words: number; characters: number; lines: number } & Boxed) | null;
  italicEndings: ({ tag: string; text: string } & Boxed)[];
  heroButtons: ({ text: string; filled: boolean } & Boxed)[];
  mainAction: ({ text: string } & Boxed) | null;
  reachable: { half: string | null; end: string | null };
  photos: Photo[];
  altMissing: ({ src: string } & Boxed)[];
  families: string[];
  smallText: ({ text: string; size: number } & Boxed)[];
  smallTextCount: number;
  bodyText: ({ text: string; size: number; lines: number; perLine: number | null } & Boxed)[];
  headingWeights: ({ tag: string; text: string; weight: number } & Boxed)[];
  thinGiant: ({ text: string; size: number; weight: number } & Boxed)[];
  hueGroups: { h: number; share: number; rgb: string; where: string[] }[];
  actionColour: { rgb: string; h: number; saturated: boolean } | null;
  shapes: ({ what: string } & Boxed)[];
  facts: ({ text: string } & Boxed)[];
  walkIn: { phone: boolean; address: boolean; hours: boolean };
  footer: { found: boolean; phone: boolean; email: boolean; address: boolean; businessId: boolean; membership: boolean; box: Box | null };
  popups: ({ what: string } & Boxed)[];
  longMotion: ({ what: string; on: string; seconds: number } & Boxed)[];
  scrollLinked: number;
  animationsRunning: number;
  faded: ({ text: string; opacity: number } & Boxed)[];
  overlaps: ({ text: string } & Boxed)[];
  overflow: number;
  /** What sticks out to the right, when the page scrolls sideways. */
  offscreen: string[];
  clipped: ({ text: string } & Boxed)[];
  textLength: number;
  sections: string[];
}

export interface SiteMeasures {
  site: string;
  /** The services direction, or "association". */
  design: PhotoDesign;
  phone: PageRead;
  wide: PageRead;
  small: PageRead;
  /** Motion on, at 390 px: durations declared and the first load. */
  moving: PageRead;
  firstLoad: { localBytes: number; photoBytesEstimated: number; photoRequests: number; cls: number };
  noScriptTextLength: number;
  previous: { site: string; similarity: number } | null;
}

export type Status = "pass" | "fail" | "ask";

export interface Finding {
  check: string;
  rule: string;
  status: Status;
  gate: CheckGate;
  /** What was measured, in words a designer reads. */
  value: string;
  /** What to change. Empty for a pass. */
  fix: string;
  /** Where to look: the width and the box in page coordinates; the runner adds the crop's path. */
  evidence?: { width: number; box: Box; crop?: string };
  /** What a person or the model still has to confirm. */
  ask?: string;
}

export interface Review {
  site: string;
  design: PhotoDesign;
  score: number;
  verdict: "blocked" | "warnings" | "clear";
  findings: Finding[];
  measured: { passed: number; applicable: number };
}

export interface JudgeOptions {
  /** The proof's photos are stock by design (proof/README.md): report them, do not fail on them. */
  stockIsExpected?: boolean;
}

export const STOCK_HOSTS = ["images.unsplash.com", "plus.unsplash.com", "images.pexels.com", "cdn.pixabay.com", "media.istockphoto.com", "media.gettyimages.com", "image.shutterstock.com", "www.shutterstock.com", "t3.ftcdn.net", "as1.ftcdn.net"];

/** Directions whose visitor wants the place itself: their own photo on the first screen. Café, interior, health. */
const PHOTO_FIRST: PhotoDesign[] = ["cafe", "atelier", "clinic"];
/** Directions assumed to take walk-ins until a person says otherwise. */
const WALK_IN: PhotoDesign[] = ["cafe", "clinic"];
export const PAGE_BUDGET_BYTES = 1_200_000;
const LINE_WIDE = [45, 75] as const;
const LINE_PHONE = [30, 40] as const;

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const quote = (text: string) => `"${text}"`;

/** How alike two lists of section types are: the longest common run in order, over the longer list. */
export function sequenceSimilarity(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) table[i][j] = a[i - 1] === b[j - 1] ? table[i - 1][j - 1] + 1 : Math.max(table[i - 1][j], table[i][j - 1]);
  return Number((table[a.length][b.length] / Math.max(a.length, b.length)).toFixed(2));
}

export function judge(m: SiteMeasures, options: JudgeOptions = {}): Review {
  const findings: Finding[] = [];
  const add = (check: string, status: Status, value: string, fix = "", extra: Partial<Finding> = {}) => {
    const def = CHECK_BY_ID.get(check);
    if (!def) throw new Error(`Unknown check ${check}`);
    findings.push({ check, rule: def.rule, status, gate: def.gate, value, fix: status === "pass" ? "" : fix, ...extra });
  };
  const at = (width: number, box: Box | null | undefined) => (box ? { evidence: { width, box } } : {});
  const { phone, wide, small, moving } = m;

  // First screen.
  const h = phone.headline;
  if (!h) add("headline-length", "fail", "No h1 on the home page.", "Give the home page one h1 that says what the visitor gets.");
  else {
    const over = [h.words > HEADLINE_WORDS && `${h.words} words`, h.characters > HEADLINE_CHARACTERS && `${h.characters} characters`, h.lines > 3 && `${h.lines} lines at 390 px`].filter(Boolean);
    add(
      "headline-length",
      over.length ? "fail" : "pass",
      `${quote(h.text)}: ${h.words} words, ${h.characters} characters, ${h.lines} lines at 390 px.`,
      `Cut it to at most ${HEADLINE_WORDS} words and ${HEADLINE_CHARACTERS} characters (now ${over.join(", ")}). Keep the promise, move the rest into the line under it.`,
      at(390, h.box),
    );
  }
  const italic = [...phone.italicEndings];
  add("italic-ending", italic.length ? "fail" : "pass", italic.length ? `${italic.length} heading(s) end in italic, e.g. ${italic[0].tag} ${quote(italic[0].text)}.` : "No heading ends in italic.", "Set the last words upright: same family, normal style. Keep emphasis with weight or colour if it is needed at all.", at(390, italic[0]?.box));

  if (PHOTO_FIRST.includes(m.design)) {
    const best = [...phone.photos].sort((a, b) => b.firstScreenShare - a.firstScreenShare)[0];
    const share = best?.firstScreenShare ?? 0;
    add("first-photo", share >= 0.1 ? "pass" : "fail", best ? `The largest photo covers ${Math.round(share * 100)}% of the 390×844 first screen.` : "No photo on the home page.", "Move the hero photo above the fold on phones (at least a tenth of the first screen), before the text block if needed.", { ...at(390, best?.box), ask: "Is the photo the client's own?" });
  }

  const action = phone.mainAction;
  const reach = phone.reachable;
  add(
    "main-action",
    action && reach.half && reach.end ? "pass" : "fail",
    `${action ? `${quote(action.text)} is on the first screen` : "No filled action or phone link on the first screen"}; ${reach.half && reach.end ? `a fixed or sticky ${quote(reach.half)} stays on screen` : "nothing fixed or sticky to act with once the visitor scrolls"}.`,
    action ? "Keep the main action within reach: a sticky header button or a slim bottom bar on phones." : "Put the main action as a filled button inside the first 844 px at 390 px.",
    at(390, action?.box),
  );

  const buttons = phone.heroButtons;
  const filledButtons = buttons.filter((b) => b.filled).length;
  add("hero-buttons", buttons.length <= 2 && filledButtons <= 1 && (buttons.length === 0 || filledButtons === 1) ? "pass" : "fail", `${buttons.length} button(s) in the first section, ${filledButtons} filled: ${buttons.map((b) => quote(b.text)).join(", ") || "none"}.`, buttons.length > 2 ? "Keep one filled main action and at most one quiet second one; turn the rest into text links lower down." : "Make exactly one hero button filled, in the accent colour.", at(390, buttons[0]?.box));

  // Type.
  const families = [...new Set([...phone.families, ...wide.families])];
  add("font-families", families.length <= 2 ? "pass" : "fail", `${families.length} famil${families.length === 1 ? "y" : "ies"}: ${families.join(", ")}.`, "Drop to one display and one text family; set labels and numbers in the text family.");

  const sizes = phone.bodyText.map((p) => p.size);
  const under = phone.bodyText.filter((p) => p.size < 17);
  const wideLine = median(wide.bodyText.flatMap((p) => (p.perLine ? [p.perLine] : [])));
  const phoneLine = median(phone.bodyText.flatMap((p) => (p.perLine ? [p.perLine] : [])));
  const lineProblems = [
    under.length && `${under.length} of ${sizes.length} paragraphs under 17 px (smallest ${Math.min(...sizes)} px)`,
    wideLine !== null && (wideLine < LINE_WIDE[0] || wideLine > LINE_WIDE[1]) && `${wideLine} characters a line at 1440 px`,
    phoneLine !== null && (phoneLine < LINE_PHONE[0] || phoneLine > LINE_PHONE[1]) && `${phoneLine} characters a line at 390 px`,
  ].filter(Boolean);
  add("body-text", lineProblems.length ? "fail" : "pass", `Body ${sizes.length ? `${Math.min(...sizes)}–${Math.max(...sizes)} px` : "not found"}; median ${wideLine ?? "?"} characters a line at 1440 px, ${phoneLine ?? "?"} at 390 px.`, `Fix: ${lineProblems.join("; ")}. Body at 17–18 px, measure 45–75 characters wide (max-width ~34em) and 30–40 on a phone (side padding ~20 px).`, at(390, under[0]?.box));

  const tiny = phone.smallText;
  add("small-text", phone.smallTextCount ? "fail" : "pass", phone.smallTextCount ? `${phone.smallTextCount} text(s) under 14 px, e.g. ${tiny.map((s) => `${quote(s.text)} ${s.size} px`).slice(0, 3).join(", ")}.` : "Nothing under 14 px.", "Raise labels, captions and legal lines to 14 px at least; use weight or letter-spacing, not size, to make them quieter.", at(390, tiny[0]?.box));

  const heavy = phone.headingWeights.filter((w) => w.weight > 600 || w.weight < 400);
  add("headline-weight", heavy.length ? "fail" : "pass", heavy.length ? `${heavy.length} long heading(s) outside 400–600, e.g. ${heavy[0].tag} ${quote(heavy[0].text)} at ${heavy[0].weight}.` : `All ${phone.headingWeights.length} long headings are 400–600.`, "Set headlines of more than four words at 400–600; keep bold for short labels.", at(390, heavy[0]?.box));

  if (m.design === "clinic") {
    const thin = [...phone.thinGiant, ...wide.thinGiant];
    add("thin-giant", thin.length ? "fail" : "pass", thin.length ? `${quote(thin[0].text)} at ${thin[0].size} px, weight ${thin[0].weight}.` : "No thin text at 40 px or more.", "Use weight 400 or more for large text in health: thin giant type reads as fragile.", at(390, phone.thinGiant[0]?.box));
  }

  // Images.
  const needed = OWN_PHOTOS_NEEDED[m.design];
  const distinct = new Set(wide.photos.map((p) => p.key));
  const stock = [...new Set(wide.photos.filter((p) => STOCK_HOSTS.includes(p.host)).map((p) => p.key))];
  const stockFails = stock.length > 0 && !options.stockIsExpected;
  add(
    "photo-minimum",
    distinct.size >= needed && !stockFails ? "pass" : "fail",
    `${distinct.size} distinct photos on the home page; ${m.design} needs ${needed}.${stock.length ? ` ${stock.length} from a stock host${options.stockIsExpected ? " (expected in the proof)" : ""}.` : ""}`,
    distinct.size < needed ? `Add ${needed - distinct.size} more of the client's own photos (work, place, people) to the home page.` : "Replace the stock photos with the client's own before a client sees the link.",
    { ask: "Are the local photos the client's own?" },
  );

  const uncaptioned = wide.photos.filter((p) => !p.inHero && p.visible && !p.caption);
  const captionStatus: Status = m.design === "atelier" ? (uncaptioned.length ? "fail" : "pass") : uncaptioned.length ? "ask" : "pass";
  add("captions", captionStatus, `${uncaptioned.length} of ${wide.photos.filter((p) => !p.inHero && p.visible).length} photos outside the first section have no caption.`, "Give each project photo a caption: project name and place (e.g. \"Apartment, Töölö\").", { ...at(1440, uncaptioned[0]?.box), ask: "Does each caption name the project and the place?" });

  add("alt-text", phone.altMissing.length ? "fail" : "pass", phone.altMissing.length ? `${phone.altMissing.length} image(s) without alt text.` : `All ${phone.photos.length} photos have alt text.`, "Describe what each photo shows in one plain sentence.", at(390, phone.altMissing[0]?.box));

  const shaped = [...phone.photos, ...wide.photos].filter((p) => p.shape && p.visible);
  const shapedWide = wide.photos.find((p) => p.shape && p.visible);
  add("straight-images", shaped.length ? "fail" : "pass", shaped.length ? `${new Set(shaped.map((p) => p.key)).size} photo(s) not straight rectangles: ${shaped[0].shape}.` : "All photos are straight rectangles.", "Remove the radius, clip-path or rotation from photos and their frames.", shapedWide ? at(1440, shapedWide.box) : at(390, shaped[0]?.box));

  // Colour and form.
  const groups = wide.hueGroups;
  const ac = wide.actionColour;
  const near = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) <= 25;
  const actionInMain = ac ? ac.saturated && groups.length > 0 && near(ac.h, groups[0].h) : false;
  const accentOk = groups.length <= 1 && (groups.length === 0 || actionInMain);
  add(
    "one-accent",
    accentOk ? "pass" : "fail",
    `${groups.length} accent hue group(s) at 1440 px${groups.length ? `: ${groups.map((g) => `${g.rgb} (${Math.round(g.share * 100)}%, ${g.where.slice(0, 2).join(", ")})`).join("; ")}` : ""}. Main action ${ac ? `${ac.rgb}${ac.saturated ? "" : " (neutral)"}` : "not found"}.`,
    groups.length > 1 ? "Keep one accent hue and use it for actions; set the other saturated colours in the neutrals." : "Give the main action the accent colour, so colour means \"act here\".",
    { ask: "Is a second hue a photo duotone or part of the brand?" },
  );

  const shapes = [...wide.shapes, ...phone.shapes.filter((s) => !wide.shapes.some((w) => w.what === s.what))];
  add("empty-shapes", shapes.length ? "fail" : "pass", shapes.length ? `${shapes.length} shape(s) with no content: ${shapes.slice(0, 3).map((s) => s.what).join("; ")}.` : "No decorative shapes without content.", "Remove the shape, or let it carry content (a photo, a fact). Straight lines and plain colour fields are fine.", wide.shapes[0] ? at(1440, wide.shapes[0].box) : at(390, phone.shapes[0]?.box));

  // Trust.
  if (WALK_IN.includes(m.design)) {
    const w = phone.walkIn;
    add("walk-in-info", w.phone || w.address || w.hours ? "pass" : "fail", `First screen at 390 px: phone ${w.phone ? "yes" : "no"}, address ${w.address ? "yes" : "no"}, hours ${w.hours ? "yes" : "no"}.`, "Put today's hours and the street address (or a tap-to-call number) in the first screen on phones.", { ask: "Does this business take walk-ins?" });
  }
  const f = phone.footer;
  const missing = [!f.phone && "phone", !f.email && "email", !f.address && "address with postcode", !f.businessId && "business ID"].filter(Boolean);
  add("footer-details", f.found && !missing.length ? "pass" : "fail", f.found ? `Footer: ${missing.length ? `missing ${missing.join(", ")}` : "phone, email, address and business ID"}; membership words ${f.membership ? "found" : "not found"}.` : "No footer.", `Add to the footer: ${missing.join(", ") || "a footer"}.`, { ...at(390, f.box), ask: f.membership ? "Are the memberships shown complete?" : "Does the business belong to anything worth naming (a trade association, a register)?" });

  // Speed and motion.
  const popups = [...phone.popups, ...wide.popups];
  add("no-popups", popups.length ? "fail" : "pass", popups.length ? `${popups.map((p) => p.what).slice(0, 3).join("; ")}.` : "No popups, loaders or autoplay media.", "Remove it: no overlays, loaders or autoplay on a client site.", at(390, phone.popups[0]?.box));

  const load = m.firstLoad;
  const bytes = load.localBytes + load.photoBytesEstimated;
  add(
    "speed",
    bytes <= PAGE_BUDGET_BYTES && load.cls < 0.001 ? "pass" : "fail",
    `First load at 390 px ~${Math.round(bytes / 1000)} KB (${Math.round(load.localBytes / 1000)} KB files + ~${Math.round(load.photoBytesEstimated / 1000)} KB for ${load.photoRequests} photos, estimated); CLS ${load.cls.toFixed(3)}. Lighthouse not run.`,
    [bytes > PAGE_BUDGET_BYTES && "Cut the first load under 1.2 MB: smaller hero photo, fewer photos above the fold, lazy-load the rest", load.cls >= 0.001 && "Find what shifts (fonts or photos without size) and reserve its room"].filter(Boolean).join(". ") + ".",
  );

  const motionProblems = [
    moving.longMotion.length && `${moving.longMotion.length} motion(s) over 0.3 s (longest ${moving.longMotion[0].what} on ${moving.longMotion[0].on})`,
    phone.faded.length && `${phone.faded.length} text(s) faded with motion off`,
    phone.animationsRunning && `${phone.animationsRunning} animation(s) still run with motion off`,
    m.noScriptTextLength < phone.textLength * 0.98 && `${Math.round((1 - m.noScriptTextLength / Math.max(1, phone.textLength)) * 100)}% of the words missing without scripts`,
    small.overflow > 0 && `${small.overflow} px sideways scroll at 320 px (${small.offscreen.join(", ") || "source not found"})`,
    small.clipped.length && `clipped text at 320 px: ${quote(small.clipped[0].text)}`,
  ].filter(Boolean);
  add(
    "motion",
    motionProblems.length ? "fail" : "pass",
    motionProblems.length ? `${motionProblems.join("; ")}.${moving.scrollLinked ? ` ${moving.scrollLinked} scroll-linked motion(s) for a person to judge.` : ""}` : `No motion over 0.3 s; complete with motion off, without scripts and at 320 px.${moving.scrollLinked ? ` ${moving.scrollLinked} scroll-linked motion(s) for a person to judge.` : ""}`,
    "Shorten transitions to 0.3 s or less (hover and reveal included); make sure every word shows with motion off, without scripts and at 320 px.",
    moving.longMotion[0] ? at(390, moving.longMotion[0].box) : small.clipped[0] ? at(320, small.clipped[0].box) : {},
  );

  // Judgement and facts: questions, never scored here.
  const overlaps = [...phone.overlaps, ...wide.overlaps];
  add("text-over-subject", overlaps.length ? "ask" : "pass", overlaps.length ? `${overlaps.length} text(s) drawn over a photo, e.g. ${quote(overlaps[0].text)}.` : "No text drawn over a photo at 390 or 1440 px.", "If it covers a face or the subject, move the text beside the photo or crop the photo.", phone.overlaps[0] ? at(390, phone.overlaps[0].box) : at(1440, wide.overlaps[0]?.box));
  add("three-facts", "ask", `${phone.facts.length} fact-like statement(s) in the first two screens at 390 px${phone.facts.length ? `: ${phone.facts.slice(0, 3).map((x) => quote(x.text.slice(0, 50))).join("; ")}` : ""}.`, phone.facts.length < 3 ? "Bring three checkable facts (years, numbers, registrations) into the first two phone screens." : "", { ask: "Are three of these true and checkable (the brief's confirmed facts)?" });
  if (m.previous) add("distinct-from-previous", m.previous.similarity >= 0.8 ? "ask" : "pass", `Section order ${Math.round(m.previous.similarity * 100)}% the same as ${m.previous.site}.`, "Change the composition, not only the words: another hero layout, section order or signature section.", { ask: "With the logo covered, could it be mistaken for the previous site?" });
  for (const id of ["headline-promise", "reads-fast", "photo-tone", "people-photo"]) add(id, "ask", "Needs the vision step.", "", { ask: CHECK_BY_ID.get(id)!.how });

  const scored = findings.filter((x) => CHECK_BY_ID.get(x.check)!.kind === "measured" && x.status !== "ask");
  const passed = scored.filter((x) => x.status === "pass").length;
  const blocked = findings.some((x) => x.status === "fail" && x.gate === "block");
  const anyFail = findings.some((x) => x.status === "fail");
  return {
    site: m.site,
    design: m.design,
    score: scored.length ? Math.round((100 * passed) / scored.length) : 0,
    verdict: blocked ? "blocked" : anyFail ? "warnings" : "clear",
    findings: findings.sort((a, b) => DESIGN_CHECKS.findIndex((c) => c.id === a.check) - DESIGN_CHECKS.findIndex((c) => c.id === b.check)),
    measured: { passed, applicable: scored.length },
  };
}
