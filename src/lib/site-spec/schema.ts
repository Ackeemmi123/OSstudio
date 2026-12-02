/**
 * SiteSpec v1: what a website should be, independent of the platform that
 * renders it. Studio OS owns it; a renderer (Duda, a custom renderer, a
 * person) builds from an approved version.
 *
 * The schema describes the content only. Which client and project it belongs
 * to, its version number, status and approvals are database columns (see
 * SiteSpecRecord), so the content can never contradict them.
 *
 * Drafts may be incomplete: texts may be empty. `approvalBlockers` in
 * validate.ts lists what must be filled in before a version can be approved.
 */
import { z } from "zod";
import { CONTEXT_FIELD_KEYS } from "@/lib/domain/types";
import {
  ACCESSIBILITY_TARGET,
  ASSET_KINDS,
  ASSET_ORIGINS,
  DENSITIES,
  DESIGN_SYSTEMS,
  FORM_FIELDS,
  FORM_PURPOSES,
  INTEGRATIONS,
  MOBILE_BEHAVIOURS,
  NAV_PLACEMENTS,
  RADII,
  SERVICES_DIRECTIONS,
  SERVICES_FEELS,
  SERVICES_HEROES,
  SERVICES_MOTIFS,
  SERVICES_MOTIONS,
  SERVICES_SIGNATURES,
  SERVICES_PALETTES,
  SERVICES_TYPES,
  SECTION_VARIANTS,
  SITE_LOCALES,
  SPEC_LIMITS,
  STRUCTURED_DATA_TYPES,
  TYPE_SCALES,
} from "./catalog";
import { INDUSTRIES } from "./industries";

export const SITE_SPEC_VERSION = 1;

/** Control characters and invisible bidi or zero-width characters. Multi-line text may keep newlines and tabs. */
function hasUnsafeCharacters(value: string, multiline: boolean): boolean {
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (multiline && (ch === "\n" || ch === "\t")) continue;
    if (code < 0x20 || code === 0x7f || (code >= 0x200b && code <= 0x200f) || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)) {
      return true;
    }
  }
  return false;
}

const text = (max: number, multiline = false) =>
  z.string().max(max, `Keep it under ${max} characters.`).refine((v) => !hasUnsafeCharacters(v, multiline), "Contains control characters.");

/** One text per website language. A missing or empty language is allowed in a draft. */
const localized = (max: number, multiline = false) =>
  z.strictObject({ en: text(max, multiline).optional(), sv: text(max, multiline).optional(), fi: text(max, multiline).optional() });

export const idSchema = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/, "Use lower-case letters, digits, - and _.");
/** A web address a page links to: http or https only, never one that would run script (javascript:, data:). */
const webLink = z.url({ protocol: /^https?$/ });
const slug = z.string().regex(/^$|^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lower-case letters, digits and single hyphens.").max(80);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1A2B3C.");
const fontFamily = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 -]{0,59}$/, "Use a font family name, like Inter.");
const isoDate = z.iso.datetime({ offset: true });
/** A path to one language's text, such as pages.0.sections.1.heading.en. */
const OUTDATED_PATH = new RegExp(`^[A-Za-z0-9]+(?:\\.[A-Za-z0-9]+)*\\.(?:${SITE_LOCALES.join("|")})$`);

/**
 * Where a piece of content came from. `brief` points at a brief value and
 * the moment it was confirmed: if the brief changes, the spec no longer
 * matches it and cannot be approved until a person looks again.
 */
export const sourceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("brief"), field: z.enum(CONTEXT_FIELD_KEYS), confirmedAt: isoDate }),
  z.strictObject({ kind: z.literal("person"), by: text(120), at: isoDate }),
  /** An agent's proposal. Only counts once a person accepted it (`acceptedBy`). Not created in WF-1. */
  z.strictObject({ kind: z.literal("proposal"), runId: z.string().max(80), proposalId: z.string().max(80), acceptedBy: text(120).optional() }),
]);

const button = z.strictObject({
  label: localized(40),
  targetPageId: idSchema,
  /** A section on that page to go straight to. */
  targetSectionId: idSchema.optional(),
});

const common = {
  id: idSchema,
  source: sourceSchema.optional(),
  /** A neutral hint for small screens; a renderer may follow it. */
  mobile: z.enum(MOBILE_BEHAVIOURS).optional(),
  /** A small line above the heading. */
  eyebrow: localized(60).optional(),
};

const section = <K extends keyof typeof SECTION_VARIANTS, S extends z.ZodRawShape>(kind: K, shape: S) =>
  z.strictObject({ ...common, kind: z.literal(kind), variant: z.enum(SECTION_VARIANTS[kind]), ...shape });

const item = <S extends z.ZodRawShape>(shape: S) => z.strictObject({ id: idSchema, source: sourceSchema.optional(), ...shape });

/** A price in cents, VAT included: what a consumer pays. Whole cents, so nothing is ever rounded. */
const cents = z.number().int().positive().max(10_000_000);
/** A product's variant as the shop platform knows it: public, and never a key. */
export const CHECKOUT_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const checkoutId = z.string().regex(CHECKOUT_ID, "Use the shop platform's variant number.").max(40);
const grams = z.number().int().positive().max(100_000);

/** One size or kind of a product, such as 250 g or 1 kg: its own price, its variant on the shop platform and its weight. */
const variantSchema = z.strictObject({
  id: idSchema,
  /** What sets it apart, like 250 g. Needed when a product has several. */
  label: localized(40),
  amount: cents.optional(),
  checkoutId: checkoutId.optional(),
  grams: grams.optional(),
  soldOut: z.boolean().optional(),
});

export const sectionSchema = z.discriminatedUnion("kind", [
  section("hero", {
    heading: localized(120),
    /** The end of the heading, set apart in the display. */
    emphasis: localized(60).optional(),
    subheading: localized(300),
    mediaAssetId: idSchema.optional(),
    buttons: z.array(button).max(2),
    /** An honest line under the buttons: what happens next, what it costs to ask. */
    reassurance: localized(160).optional(),
  }),
  section("text", { heading: localized(120), body: localized(4000, true) }),
  section("text_media", { heading: localized(120), body: localized(4000, true), mediaAssetId: idSchema.optional(), buttons: z.array(button).max(1) }),
  section("features", {
    heading: localized(120),
    items: z
      .array(
        item({
          title: localized(80),
          body: localized(400, true),
          /** A PDF to download from this item (site_documents.id), such as statutes or minutes. */
          documentFileId: z.uuid().optional(),
        }),
      )
      .max(12),
  }),
  /**
   * A service can have its own page (the company design): `slug` is its address, `whoFor` who it
   * is for, `matters` the matters it typically covers, one per line.
   */
  section("services", {
    heading: localized(120),
    items: z
      .array(item({ title: localized(80), body: localized(1000, true), price: localized(60).optional(), diets: localized(40).optional(), duration: localized(30).optional(), slug: localized(60).optional(), whoFor: localized(240).optional(), matters: localized(2000, true).optional() }))
      .max(24),
  }),
  /** Shown on the page. The shop platform, not the spec, owns the live catalogue. */
  /**
   * With the spec's `shop`, the company design sells each item: `amount` is its price in cents with VAT, `vatRate` the
   * rate inside it, `checkoutId` the variant as the shop platform knows it (public, not a key), `grams` its weight for
   * the price per kilo. All optional: without them a product is shown as before, and `price` stays a written text.
   * A product sold in several sizes lists them in `variants` instead of the single `amount`, `checkoutId` and `grams`;
   * `vatRate` stays the product's. `noWithdrawal`: why the 14-day right of withdrawal does not cover it, in the seller's words.
   */
  section("products", {
    heading: localized(120),
    items: z
      .array(
        item({
          title: localized(80),
          body: localized(1000, true),
          price: localized(60).optional(),
          assetId: idSchema.optional(),
          amount: cents.optional(),
          vatRate: z.union([z.literal(25.5), z.literal(13.5), z.literal(10), z.literal(0)]).optional(),
          checkoutId: checkoutId.optional(),
          grams: grams.optional(),
          variants: z.array(variantSchema).min(1).max(12).optional(),
          noWithdrawal: localized(240).optional(),
          /** The address of the product's own page in the shop. Absent: made from its name. */
          slug: localized(60).optional(),
        }).refine((product) => !product.variants || (product.amount === undefined && product.checkoutId === undefined && product.grams === undefined), {
          message: "Give the price in the product's sizes or in the product, not both.",
          path: ["variants"],
        }),
      )
      .max(24),
  }),
  /** `consent`: the person quoted agreed to be shown. The company design shows only those. */
  section("testimonials", { heading: localized(120), mediaAssetId: idSchema.optional(), items: z.array(item({ quote: localized(600, true), author: text(80), consent: z.boolean().optional() })).max(12) }),
  /** On a projects page (the company design), a gallery is one project: its page address, year, place, the firm's role and its story. */
  section("gallery", {
    heading: localized(120),
    assetIds: z.array(idSchema).max(24),
    slug: localized(60).optional(),
    year: localized(12).optional(),
    place: localized(80).optional(),
    role: localized(120).optional(),
    body: localized(3200, true).optional(),
  }),
  /** `consent`: the person agreed to be shown by name (and photo). The company design shows only those. */
  /** `bio`, `education`, `positions` and `languages` make a person's profile (the company design), as on their CV. */
  section("team", {
    heading: localized(120),
    items: z
      .array(
        item({
          name: text(80),
          role: localized(80),
          assetId: idSchema.optional(),
          consent: z.boolean().optional(),
          bio: localized(3200, true).optional(),
          education: localized(2000, true).optional(),
          positions: localized(3200, true).optional(),
          languages: localized(160).optional(),
        }),
      )
      .max(24),
  }),
  section("faq", { heading: localized(120), items: z.array(item({ question: localized(200), answer: localized(1000, true) })).max(30) }),
  section("cta", { heading: localized(120), body: localized(300, true), button }),
  /** `hours`: one line per day or days. `bookingUrl`: the place's own booking service; the main button then books. */
  section("contact", { heading: localized(120), body: localized(600, true), formId: idSchema.optional(), address: localized(120).optional(), hours: localized(400, true).optional(), bookingUrl: z.string().trim().max(300).optional() }),
  section("map", { heading: localized(120) }),
]);

export const pageSchema = z.strictObject({
  id: idSchema,
  /** Pages nest at most one level. */
  parentId: idSchema.optional(),
  /** The home page has an empty slug in every language. */
  slug: z.strictObject({ en: slug.optional(), sv: slug.optional(), fi: slug.optional() }),
  title: localized(80),
  nav: z.enum(NAV_PLACEMENTS),
  seo: z.strictObject({ title: localized(60), description: localized(160), noindex: z.boolean() }),
  sections: z.array(sectionSchema).max(SPEC_LIMITS.sectionsPerPage),
});

export const assetSchema = z.strictObject({
  id: idSchema,
  kind: z.enum(ASSET_KINDS),
  alt: localized(150),
  /** `placeholder`: no file yet, only a description of what is needed. */
  origin: z.enum(ASSET_ORIGINS),
  description: text(500, true),
  /** The stored image (site_assets) this asset shows. Only approved images of the same client can be approved in a spec. */
  fileId: z.uuid().optional(),
});

export const formSchema = z.strictObject({
  id: idSchema,
  purpose: z.enum(FORM_PURPOSES),
  fields: z.array(z.enum(FORM_FIELDS)).min(1).max(FORM_FIELDS.length),
  consentText: localized(300, true),
  /** The send button. Empty: the renderer's own word. */
  submitLabel: localized(40).optional(),
  /** What happens after sending, shown under the button. */
  replyNote: localized(160, true).optional(),
  /** Labels for this form's fields, where the catalogue's word is not right. */
  fieldLabels: z.strictObject(Object.fromEntries(FORM_FIELDS.map((name) => [name, localized(60).optional()])) as Record<(typeof FORM_FIELDS)[number], z.ZodOptional<ReturnType<typeof localized>>>).optional(),
  /** Submissions go to the client's contact. A reference, never a typed address. */
  recipient: z.literal("client_contact"),
});

const integration = z.strictObject({ enabled: z.boolean(), note: text(300, true).optional() });

/** The shop platforms whose hosted checkout a shop can hand the buyer to. */
export const SHOP_PLATFORMS = ["shopify"] as const;
/** A shop's address alone, as the company design takes it: no https://, no path. */
export const SHOP_DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

export const siteSpecSchema = z.strictObject({
  specVersion: z.literal(SITE_SPEC_VERSION),
  locales: z.strictObject({
    available: z.array(z.enum(SITE_LOCALES)).min(1).max(SITE_LOCALES.length),
    default: z.enum(SITE_LOCALES),
  }),
  strategy: z.strictObject({
    goal: z.strictObject({ text: text(1000, true), source: sourceSchema.optional() }),
    audiences: z.array(z.strictObject({ id: idSchema, text: text(300), source: sourceSchema.optional() })).max(SPEC_LIMITS.audiences),
    primaryCta: button.optional(),
    tone: text(200),
    /** What kind of business the site is for (industries.ts): its styles, tone and what each part holds. */
    industry: z.enum(INDUSTRIES).optional(),
  }),
  brand: z.strictObject({
    colors: z.strictObject({
      primary: color,
      secondary: color.optional(),
      accent: color.optional(),
      background: color,
      text: color,
      neutral: z.array(color).max(SPEC_LIMITS.neutralColors),
    }),
    typography: z.strictObject({
      heading: z.strictObject({ family: fontFamily, weight: z.number().int().min(100).max(900).multipleOf(100) }),
      body: z.strictObject({ family: fontFamily, weight: z.number().int().min(100).max(900).multipleOf(100) }),
      scale: z.enum(TYPE_SCALES),
    }),
    radius: z.enum(RADII),
    density: z.enum(DENSITIES),
    logoAssetId: idSchema.optional(),
    /** The design system the site is drawn and built with. Absent: Studio OS's template. */
    designSystem: z.enum(DESIGN_SYSTEMS).optional(),
    /** The company design's style: direction, palette and, optionally, type and a motif from the trade. */
    servicesStyle: z
      .strictObject({ direction: z.enum(SERVICES_DIRECTIONS), palette: z.enum(SERVICES_PALETTES), type: z.enum(SERVICES_TYPES).optional(), motif: z.enum(SERVICES_MOTIFS).optional() })
      .optional(),
    /** Up to three styles proposed for the company design, each with why it suits the client. A person chooses one. */
    styleProposals: z
      .array(
        z.strictObject({
          direction: z.enum(SERVICES_DIRECTIONS),
          palette: z.enum(SERVICES_PALETTES),
          type: z.enum(SERVICES_TYPES).optional(),
          motif: z.enum(SERVICES_MOTIFS).optional(),
          reason: z.string().max(240),
        }),
      )
      .max(3)
      .optional(),
    /**
     * The concept for the company design: one idea in a sentence, and the choices that make this
     * firm's site unlike others in the same direction. A signature is drawn only when its content is in `signature`.
     */
    concept: z
      .strictObject({
        idea: text(240).optional(),
        hero: z.enum(SERVICES_HEROES).optional(),
        signature: z.enum(SERVICES_SIGNATURES).optional(),
        feel: z.enum(SERVICES_FEELS).optional(),
        motion: z.enum(SERVICES_MOTIONS).optional(),
        /**
         * Axivo Signature motion, the premium layer (signature/layer): motion that fits the
         * direction, added on top of the built site without changing its design. The association
         * design reads it too (always the calm preset): the one part of the concept it uses.
         * A person chooses it; the AI draft never sets it.
         */
        signatureMotion: z.boolean().optional(),
      })
      .optional(),
    /** Set when a person chose the brand. Absent: the starting defaults, which cannot be approved. */
    source: sourceSchema.optional(),
  }),
  /**
   * What the client's own material holds for each signature part. Facts come from the material
   * with a source, like every other text; a person ticks consent for the owner's line and confirms numbers.
   */
  signature: z
    .strictObject({
      year: z.strictObject({ year: z.string().regex(/^\d{4}$/), heading: localized(110), events: z.array(z.strictObject({ when: text(12), text: localized(160) })).max(4) }).optional(),
      ownerLine: z.strictObject({ text: localized(220), who: text(80), role: localized(70).optional(), assetId: idSchema.optional(), consent: z.boolean() }).optional(),
      everyday: z.strictObject({ label: localized(60), heading: localized(110), items: z.array(z.strictObject({ assetId: idSchema, when: text(20).optional(), text: localized(140) })).max(5) }).optional(),
      area: z.strictObject({ label: localized(60), heading: localized(110), text: localized(240).optional(), places: z.array(z.strictObject({ name: text(40), note: localized(60).optional() })).max(8) }).optional(),
      numbers: z.strictObject({ label: localized(60), items: z.array(z.strictObject({ value: text(12), text: localized(80), confirmed: z.boolean() })).max(3) }).optional(),
      season: z.strictObject({ label: localized(40), title: localized(70), text: localized(200), price: localized(40).optional() }).optional(),
      books: z.strictObject({ label: localized(60), heading: localized(110), items: z.array(z.strictObject({ title: localized(140), detail: localized(140), year: z.string().regex(/^\d{4}$/), href: webLink.optional() })).max(8) }).optional(),
      source: sourceSchema.optional(),
    })
    .optional(),
  /**
   * A shop in the company design: who sells (a consumer must be told), what delivery costs, and the shop platform
   * whose hosted checkout takes the payment in the client's own account. Without a platform a prototype uses the
   * test checkout. Absent: the site sells nothing, as before. Never a key or a token: only public addresses.
   */
  shop: z
    .strictObject({
      legalName: text(80),
      businessId: text(20),
      deliveryNote: localized(160),
      platform: z.enum(SHOP_PLATFORMS).optional(),
      domain: z.string().max(120).regex(SHOP_DOMAIN, "Use the shop's address alone, like shop.example.fi.").optional(),
    })
    .optional(),
  /**
   * Texts in one language left with their earlier wording when the same text in another language was changed from a
   * client's comment (outdated.ts). Each blocks approval while the text still has that wording (`was`, a fingerprint
   * of it), until a person updates it or confirms it still says the same. Never shown on the site.
   */
  outdated: z
    .array(z.strictObject({ path: z.string().max(200).regex(OUTDATED_PATH), was: z.string().regex(/^[0-9a-f]{8}$/), changed: z.enum(SITE_LOCALES), at: isoDate }))
    .max(200)
    .optional(),
  assets: z.array(assetSchema).max(SPEC_LIMITS.assets),
  pages: z.array(pageSchema).min(1).max(SPEC_LIMITS.pages),
  forms: z.array(formSchema).max(SPEC_LIMITS.forms),
  integrations: z.strictObject(Object.fromEntries(INTEGRATIONS.map((key) => [key, integration])) as Record<(typeof INTEGRATIONS)[number], typeof integration>),
  seo: z.strictObject({
    siteName: localized(60),
    defaultDescription: localized(160),
    structuredData: z.enum(STRUCTURED_DATA_TYPES),
  }),
  accessibility: z.strictObject({ target: z.literal(ACCESSIBILITY_TARGET) }),
});

export type SiteSpec = z.infer<typeof siteSpecSchema>;
export type SiteSpecPage = z.infer<typeof pageSchema>;
export type SiteSpecSection = z.infer<typeof sectionSchema>;
export type SiteSpecAsset = z.infer<typeof assetSchema>;
export type SiteSpecForm = z.infer<typeof formSchema>;
export type SiteSpecSource = z.infer<typeof sourceSchema>;
export type LocalizedText = Partial<Record<(typeof SITE_LOCALES)[number], string>>;
export type SiteSpecButton = z.infer<typeof button>;
export type SiteSpecProduct = Extract<SiteSpecSection, { kind: "products" }>["items"][number];
export type SiteSpecVariant = z.infer<typeof variantSchema>;
export type SiteSpecShop = NonNullable<SiteSpec["shop"]>;
