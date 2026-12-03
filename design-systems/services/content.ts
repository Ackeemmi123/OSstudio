/**
 * What a services firm's website says, and nothing about how it looks. The
 * design system decides presentation, including whether something appears at
 * all: with no quotes there is no proof section and no empty slot. A test fails
 * if a layout, colour or section-type field appears here.
 */
import { z } from "zod";

/** Where a statement came from, so nothing on a page is of unknown origin. */
export const ORIGINS = ["brief", "ai_draft", "person", "client_confirmed"] as const;

const words = (max: number) => z.string().trim().min(1).max(max);

/** A link to another site: http or https only, never one that would run script (javascript:, data:). */
const webLink = z.url({ protocol: /^https?$/ });

/** A sentence a visitor reads. A factual claim also says what confirms it. */
const statement = (max: number) => z.strictObject({ text: words(max), origin: z.enum(ORIGINS), evidence: words(200).optional() });

/** A picture's own colour: `#` and six hex digits, nothing else. */
export const PICTURE_COLOUR = /^#[0-9a-f]{6}$/i;

const asset = z.strictObject({
  id: words(40),
  /**
   * A file in the site's folder; for a proof, a licensed stock image by address; in Studio OS's preview,
   * a signed link to the stored image, which runs to several hundred characters.
   */
  src: words(2048),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  alt: words(200),
  source: words(120),
  licence: words(120),
  /** Whether a person is recognisable, so consent can be asked for. */
  showsPerson: z.boolean(),
  /** The same picture at several widths, narrowest first: files in the site's folder, for the browser to choose from. */
  variants: z.array(z.strictObject({ src: words(2048), width: z.number().int().positive() })).min(1).max(8).optional(),
  /** The picture's own colour, which its box shows until the picture has loaded. Written into a `style`, so nothing but six hex digits. */
  color: z.string().regex(PICTURE_COLOUR).optional(),
});

const seo = z.strictObject({ title: words(70), description: words(170) });

const point = z.strictObject({ title: statement(60), text: statement(240) });

export const siteContent = z.strictObject({
  /** Set by the proof's invented businesses. A site is either this or a concept. */
  invented: z.literal(true).optional(),
  /** An unrequested proposal for a real firm, from its public information only. Each page says so. */
  concept: z.strictObject({ preparedBy: words(60), sources: z.array(words(300)).min(1) }).optional(),
  /** A client's site under review in Studio OS: hidden from search, forms off, named as the agency's prototype. */
  prototype: z.strictObject({ madeBy: words(60) }).optional(),
  /** A paying client's real site, published only after this person approved it in writing. */
  client: z.strictObject({ approvedBy: words(80), approvedOn: words(10) }).optional(),
  language: z.enum(["en", "sv", "fi"]),
  business: z.strictObject({
    name: words(60),
    legalName: words(80).optional(),
    businessId: words(20).optional(),
    address: words(120).optional(),
    phone: words(30).optional(),
    email: z.email().optional(),
    hours: words(120).optional(),
    /** Opening hours line by line, as the firm writes them: the days, then the time (none when closed). */
    openingHours: z.array(z.strictObject({ days: words(60), time: words(60).optional() })).min(2).max(10).optional(),
    /** Exceptions to the hours, now or coming, one short line each ("Suljettu 24.–26.12."). From the client app; shown near the hours. */
    hoursNotices: z.array(words(60)).max(3).optional(),
    /** Where guests book: the firm's own booking service, an https address. */
    booking: z.strictObject({ href: z.url({ protocol: /^https$/ }) }).optional(),
  }),
  assets: z.array(asset).max(24),
  promise: z.strictObject({
    whoFor: statement(70),
    headline: statement(110),
    /** The end of the headline, where it turns. Must be how the headline ends. */
    turn: words(60).optional(),
    why: statement(280),
    action: z.strictObject({ label: words(36), by: z.enum(["form", "phone", "booking", "shop"]) }),
    secondAction: words(36).optional(),
    reassurance: statement(140).optional(),
    imageId: words(40).optional(),
  }),
  reasons: z.strictObject({ items: z.array(point).min(2).max(4) }),
  services: z.strictObject({
    label: words(60),
    heading: statement(110),
    /** "simple": a light, plain list of the services instead of the direction's large rows. A service whose text repeats its name shows the name only. */
    layout: z.enum(["simple"]).optional(),
    items: z
      .array(
        z.strictObject({
          name: statement(60),
          text: statement(320),
          price: statement(50).optional(),
          /** Diet markings on a menu, as the place writes them: L, G, VEG. */
          diets: words(40).optional(),
          /** How long a treatment or appointment takes, as the place writes it: 60 min. */
          duration: words(30).optional(),
          /**
           * The service's own page, for firms whose areas each deserve one (a law firm's practice
           * areas): who it is for and the matters it typically covers, in the firm's own words.
           */
          page: z
            .strictObject({ slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(60), whoFor: statement(240).optional(), matters: z.array(statement(200)).max(12), seo })
            .optional(),
        }),
      )
      .min(1)
      .max(8),
  }),
  firstSteps: z.strictObject({ label: words(60), heading: statement(110), items: z.array(point).min(2).max(4) }),
  proof: z.strictObject({
    quotes: z.array(z.strictObject({ text: statement(320), who: words(80), permission: z.enum(["given", "invented_test_data"]) })).max(4),
    credentials: z.array(statement(100)).max(6),
    imageId: words(40).optional(),
  }),
  questions: z.strictObject({ label: words(60), heading: statement(110), items: z.array(z.strictObject({ question: statement(140), answer: statement(500) })).min(1).max(12) }),
  closing: z.strictObject({ heading: statement(90), text: statement(200) }),
  /**
   * What makes this firm unlike others in its trade, from its own material. Each part is
   * optional; the design draws at most one of them (siteDesign.signature), and only when it is here.
   */
  signature: z
    .strictObject({
      /** The founding year and what happened since. */
      year: z.strictObject({ year: z.string().regex(/^\d{4}$/), heading: statement(110), events: z.array(z.strictObject({ when: words(12), text: statement(160) })).max(4) }).optional(),
      /** One sentence from the owner, in their own words. */
      ownerLine: z.strictObject({ text: statement(220), who: words(80), role: words(70).optional(), imageId: words(40).optional(), consent: z.enum(["given", "invented_test_data"]) }).optional(),
      /** An ordinary day, in the firm's own photos. */
      everyday: z.strictObject({ label: words(60), heading: statement(110), items: z.array(z.strictObject({ imageId: words(40), when: words(20).optional(), text: statement(140) })).min(3).max(5) }).optional(),
      /** The places the firm works in. */
      area: z.strictObject({ label: words(60), heading: statement(110), text: statement(240).optional(), places: z.array(z.strictObject({ name: words(40), note: statement(60).optional() })).min(2).max(8) }).optional(),
      /** Two or three numbers the client confirmed. */
      numbers: z.strictObject({ label: words(60), items: z.array(z.strictObject({ value: words(12), text: statement(80) })).min(2).max(3) }).optional(),
      /** The books the firm's people wrote: for experts whose authority is in print. */
      books: z
        .strictObject({
          label: words(60),
          heading: statement(110),
          items: z.array(z.strictObject({ title: statement(140), detail: statement(140), year: z.string().regex(/^\d{4}$/), href: webLink.optional() })).min(2).max(8),
          more: statement(200).optional(),
        })
        .optional(),
      /** What is on now: this season's dish, offer or opening. */
      season: z.strictObject({ label: words(40), title: statement(70), text: statement(200), price: statement(40).optional() }).optional(),
    })
    .optional(),
  /** The firm's own work in pictures, each with a line about it. Drawn only by directions that lead with images. */
  gallery: z
    .strictObject({ label: words(60), heading: statement(110), items: z.array(z.strictObject({ imageId: words(40), caption: statement(120) })).min(2).max(12) })
    .optional(),
  about: z.strictObject({
    slug: words(30),
    menuLabel: words(24),
    label: words(60),
    heading: statement(110),
    lead: statement(300),
    story: z.array(statement(800)).min(1).max(6),
    imageId: words(40).optional(),
    peopleLabel: words(60).optional(),
    people: z
      .array(
        z.strictObject({
          name: words(60),
          role: statement(70),
          imageId: words(40).optional(),
          consent: z.enum(["given", "invented_test_data"]),
          /** An expert's profile, as on a CV: their own words, education, positions of trust and languages. */
          profile: z
            .strictObject({
              bio: z.array(statement(800)).max(4),
              education: z.array(statement(200)).max(10),
              positions: z.array(statement(200)).max(16),
              languages: statement(160).optional(),
            })
            .optional(),
        }),
      )
      .max(12),
    seo,
  }),
  /** A page listing what the firm's people published or presented, for experts whose work is in print. */
  publications: z
    .strictObject({
      slug: words(30),
      menuLabel: words(24),
      label: words(60),
      heading: statement(110),
      lead: statement(300).optional(),
      groups: z.array(z.strictObject({ heading: words(80), items: z.array(z.strictObject({ text: statement(300), year: words(12).optional(), href: webLink.optional() })).min(1).max(120) })).min(1).max(8),
      seo,
    })
    .optional(),
  /** A restaurant's whole menu on its own page: groups (lunch, à la carte, drinks) of dishes with prices and diet markings. */
  menuPage: z
    .strictObject({
      slug: words(30),
      menuLabel: words(24),
      label: words(60),
      heading: statement(110),
      groups: z
        .array(
          z.strictObject({
            heading: words(80),
            text: statement(240).optional(),
            items: z.array(z.strictObject({ name: statement(80), text: statement(320).optional(), price: statement(50).optional(), diets: words(40).optional() })).min(1).max(40),
          }),
        )
        .min(1)
        .max(10),
      /** What the markings mean, and where to ask about allergens. */
      note: statement(600).optional(),
      seo,
    })
    .optional(),
  /** A portfolio: the projects page, and each project on its own page with its pictures, year, place and the firm's role. */
  projects: z
    .strictObject({
      slug: words(30),
      menuLabel: words(24),
      label: words(60),
      heading: statement(110),
      lead: statement(300).optional(),
      items: z
        .array(
          z.strictObject({
            slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(60),
            name: statement(80),
            year: words(12).optional(),
            place: words(80).optional(),
            role: statement(120).optional(),
            text: z.array(statement(800)).max(4),
            imageIds: z.array(words(40)).min(1).max(12),
            seo,
          }),
        )
        .min(1)
        .max(24),
      seo,
    })
    .optional(),
  /**
   * A shop: its products on a page, each on a page of its own, and the terms a consumer must be able to read
   * before buying. The site shows and links; the buyer pays on the shop platform's hosted checkout, in the
   * client's own account, where orders, stock, shipping and refunds are also kept (shop.ts).
   */
  shop: z
    .strictObject({
      slug: words(30),
      menuLabel: words(24),
      label: words(60),
      heading: statement(110),
      lead: statement(300).optional(),
      /** Where the buyer pays. "test" is the proof's stand-in, pages of the site itself; a client's site names its platform. */
      checkout: z.discriminatedUnion("platform", [
        z.strictObject({ platform: z.literal("test") }),
        z.strictObject({ platform: z.literal("shopify"), domain: z.string().max(120).regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/) }),
      ]),
      /** What delivery costs, in a line under every price: a price without it is not the whole price. */
      deliveryNote: statement(160),
      products: z
        .array(
          z.strictObject({
            slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(60),
            name: statement(80),
            text: statement(320),
            details: z.array(statement(800)).max(4),
            imageId: words(40).optional(),
            /** The VAT rate inside the price, in percent: 25.5, or 13.5 for food. */
            vatRate: z.union([z.literal(25.5), z.literal(13.5), z.literal(10), z.literal(0)]),
            /** Why the 14-day right of withdrawal does not cover this product (made to order, perishable), in the seller's words. Shown on its page. */
            noWithdrawal: statement(240).optional(),
            variants: z
              .array(
                z.strictObject({
                  /** The variant as the shop platform knows it. Public, and not a key. */
                  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(40),
                  /** What sets it apart: 250 g, 1 kg. Needed when a product has several. */
                  label: words(40).optional(),
                  /** In cents, VAT included: what a consumer pays. */
                  price: z.number().int().positive().max(10_000_000),
                  /** How much there is, for the price per kilo or litre. */
                  contents: z.strictObject({ amount: z.number().positive(), unit: z.enum(["g", "kg", "ml", "l"]) }).optional(),
                  soldOut: z.boolean().optional(),
                }),
              )
              .min(1)
              .max(12),
            seo,
          }),
        )
        .min(1)
        .max(200),
      /** The terms page: what a consumer is told before the contract. Legal text, to be checked for each client. */
      terms: z.strictObject({
        slug: words(30),
        menuLabel: words(24),
        heading: words(80),
        delivery: z.strictObject({ heading: words(80), paragraphs: z.array(statement(800)).min(1).max(8) }),
        withdrawal: z.strictObject({ heading: words(80), paragraphs: z.array(statement(800)).min(1).max(8) }),
        payment: z.strictObject({ heading: words(80), paragraphs: z.array(statement(800)).min(1).max(8) }),
        complaints: z.strictObject({ heading: words(80), paragraphs: z.array(statement(800)).min(1).max(8) }),
        seo,
      }),
    })
    .optional(),
  /**
   * Offers and news the firm's own people keep in the client app: a title, a short text, when it holds
   * ("Voimassa 2.–8.12.") and perhaps a photo. Shown on the home page while they hold. At most three.
   */
  offers: z
    .array(z.strictObject({ id: words(40), title: words(80), text: words(300).optional(), dates: words(60), imageId: words(40).optional() }))
    .min(1)
    .max(3)
    .optional(),
  /**
   * The lunch menu the place's own people keep in the client app: day by day, each day's dishes with their
   * diet marks and perhaps a price. Shown on the menu page when the site has one, otherwise on the home page,
   * each day until it is over.
   */
  lunch: z
    .strictObject({
      heading: words(60),
      days: z
        .array(
          z.strictObject({
            label: words(40),
            dishes: z.array(z.strictObject({ name: words(80), diets: words(40).optional(), price: words(20).optional() })).min(1).max(8),
          }),
        )
        .min(1)
        .max(14),
      /** What the diet marks on the list mean. */
      legend: words(200).optional(),
    })
    .optional(),
  contact: z.strictObject({ slug: words(30), menuLabel: words(24), heading: statement(110), text: statement(280), detailsLabel: words(40), seo }),
  form: z.strictObject({
    nameLabel: words(40),
    emailLabel: words(40),
    phoneLabel: words(40).optional(),
    messageLabel: words(60),
    send: words(36),
    whatHappensNext: statement(160),
    consent: statement(300),
  }),
  privacy: z.strictObject({ slug: words(30), menuLabel: words(24), heading: words(80), paragraphs: z.array(statement(800)).min(1).max(20), seo }),
  notFound: z.strictObject({ heading: words(80), text: words(200), back: words(40) }),
  menu: z.strictObject({ servicesLabel: words(24), questionsLabel: words(24) }),
  home: z.strictObject({ seo }),
}).refine((content) => [content.invented, content.concept, content.prototype, content.client].filter(Boolean).length === 1, { message: "A site must be exactly one of invented, a concept, a prototype, or a client's." });

export type SiteContent = z.infer<typeof siteContent>;
export type Asset = SiteContent["assets"][number];

/** The design choice, kept out of the content: which version, within a controlled range. */
export const siteDesign = z.strictObject({
  system: z.literal("services@0.1"),
  direction: z.enum(["editorial", "formal", "statement", "cafe", "atelier", "clinic"]),
  palette: z.enum(["pine", "oxblood", "signal", "harbor", "dry", "measure", "brick", "verdigris", "ember", "cobalt", "gold", "navy", "timber", "plum", "hazard", "slate", "forest", "indigo", "steel", "terracotta", "teal", "ochre", "sage", "mist", "moss"]),
  /** Only the statement direction takes a type choice: its condensed face is the default. */
  type: z.enum(["wide", "grotesk"]).optional(),
  /** One recurring idea from the firm's own trade. Optional, and it adds nothing to what the page says. */
  motif: z.enum(["pipe", "drain", "scale", "ripple", "courses"]).optional(),
  /**
   * The concept: how this firm's site differs from others in the same direction.
   * hero: the photo beside the words (split, the direction's own), behind them (full) or left out (type).
   * On a phone the café, atelier and clinic directions draw the photo above the words either way.
   * signature: which part of content.signature to draw; it must be there.
   * feel: how photos are treated. motion: calm (the direction's own) or lively (more movement).
   */
  hero: z.enum(["split", "full", "type"]).optional(),
  signature: z.enum(["year", "ownerLine", "everyday", "area", "numbers", "season", "books"]).optional(),
  feel: z.enum(["natural", "warm", "mono", "grain"]).optional(),
  motion: z.enum(["calm", "lively"]).optional(),
});

export type SignatureKind = NonNullable<SiteDesign["signature"]>;

export type SiteDesign = z.infer<typeof siteDesign>;

/**
 * A site in several languages is one `Site` per language, each built with this: which language is
 * the main one, and where the others keep the same pages, so every page can link to itself in them.
 */
export interface SiteLanguages {
  /** The site's main language. Its pages are at the site's top, each other language's under its code ("fi/"); the form's mail to the firm is written in it. */
  main: SiteContent["language"];
  /**
   * The site's other languages, in the order their links are shown. `pages` is where that language keeps each
   * page, by the page's key (index.tsx pageFolders): its folder under the language's own ("" for the front page).
   * A page it does not have, or `pages` left out, leads to its front page.
   */
  others: { language: SiteContent["language"]; pages?: Record<string, string> }[];
}

export interface Site {
  content: SiteContent;
  design: SiteDesign;
  /** Where a published client site's form posts: an https address on Studio OS. Default /api/contact. */
  formAction?: string;
  /**
   * The published site's public address ("https://example.com"). With it, each page of a site in several
   * languages names its other language versions for search engines (hreflang needs whole addresses).
   * Left out for previews, review links and prototypes, whose address is not the site's.
   */
  siteUrl?: string;
  /** Only for a site in several languages. Without it the site is built exactly as a site in one language always was. */
  languages?: SiteLanguages;
  /** Some language of the site shows the client's offers, so the shared stylesheet carries their rules even when this language shows none. */
  offers?: boolean;
  /** The same for the client's lunch menu. */
  lunch?: boolean;
}

/** Every string a visitor could read, with the keys that are not visible left out. */
export function visibleStrings(content: SiteContent): string[] {
  const hidden = new Set(["id", "src", "source", "sources", "licence", "client", "origin", "evidence", "by", "permission", "consent_status", "language", "imageId", "slug"]);
  const found: string[] = [];
  const walk = (value: unknown, key: string) => {
    if (typeof value === "string") {
      if (!hidden.has(key) && !(key === "consent" && (value === "given" || value === "invented_test_data"))) found.push(value);
    } else if (Array.isArray(value)) value.forEach((entry) => walk(entry, key));
    else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(v, k);
  };
  walk(content, "");
  return found;
}
