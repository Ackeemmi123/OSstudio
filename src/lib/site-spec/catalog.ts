/**
 * The section kinds a SiteSpec can use, with their layout variants and
 * labels. The catalogue is platform-neutral: a renderer maps each kind and
 * variant to its own templates or components, and says which ones it
 * supports. Adding a kind or variant here is a change to SiteSpec v1's
 * vocabulary, so keep ids stable.
 */

export const SITE_LOCALES = ["en", "sv", "fi"] as const;

/**
 * What draws and builds the site. "template" is Studio OS's own preview
 * template; the others are design systems in design-systems/, by name and
 * version. Absent from a spec: the template.
 */
export const DESIGN_SYSTEMS = ["template", "association@0.1", "services@0.1"] as const;
export type DesignSystem = (typeof DESIGN_SYSTEMS)[number];
export const DESIGN_SYSTEM_LABELS: Record<DesignSystem, string> = { template: "Studio OS template", "association@0.1": "Association (association@0.1)", "services@0.1": "Company (services@0.1)" };

/** The company design's style choices (design-systems/services/content.ts siteDesign; a test keeps them equal). */
export const SERVICES_DIRECTIONS = ["editorial", "formal", "statement", "cafe", "atelier", "clinic"] as const;
export const SERVICES_PALETTES = ["pine", "oxblood", "signal", "harbor", "dry", "measure", "brick", "verdigris", "ember", "cobalt", "gold", "navy", "timber", "plum", "hazard", "slate", "forest", "indigo", "steel", "terracotta", "teal", "ochre", "sage", "mist", "moss"] as const;
export const SERVICES_TYPES = ["wide", "grotesk"] as const;
export const SERVICES_MOTIFS = ["pipe", "drain", "scale", "ripple", "courses"] as const;
/** The concept: what sets one firm's company-design site apart from another's in the same direction. */
export const SERVICES_HEROES = ["split", "full", "type"] as const;
export const SERVICES_SIGNATURES = ["year", "ownerLine", "everyday", "area", "numbers", "season", "books"] as const;
export const SERVICES_FEELS = ["natural", "warm", "mono", "grain"] as const;
export const SERVICES_MOTIONS = ["calm", "lively"] as const;
export const SERVICES_HERO_LABELS: Record<(typeof SERVICES_HEROES)[number], string> = { split: "Photo beside the words", full: "Photo behind the words", type: "Words only" };
export const SERVICES_SIGNATURE_LABELS: Record<(typeof SERVICES_SIGNATURES)[number], string> = {
  year: "The founding year",
  ownerLine: "The owner's own line",
  everyday: "An ordinary day in photos",
  area: "Where they work",
  numbers: "Confirmed numbers",
  season: "What is on now",
  books: "Books they wrote",
};
export const SERVICES_FEEL_LABELS: Record<(typeof SERVICES_FEELS)[number], string> = { natural: "Natural", warm: "Warm", mono: "Black and white", grain: "Film grain" };
export const SERVICES_MOTION_LABELS: Record<(typeof SERVICES_MOTIONS)[number], string> = { calm: "Calm", lively: "Lively" };
/**
 * Axivo Signature motion (signature/layer): the preset each direction gets. A copy of the
 * layer's DIRECTION_PRESETS, kept here so the editor never loads the layer's files; a test
 * keeps the two equal.
 */
export const SIGNATURE_PRESETS: Record<(typeof SERVICES_DIRECTIONS)[number], "calm" | "warm" | "editorial" | "bold"> = {
  editorial: "editorial",
  formal: "calm",
  statement: "bold",
  cafe: "warm",
  atelier: "editorial",
  clinic: "calm",
};
/** The preset an association site gets: a copy of the layer's ASSOCIATION_PRESET, kept equal by the same test. */
export const ASSOCIATION_SIGNATURE_PRESET: (typeof SIGNATURE_PRESETS)[keyof typeof SIGNATURE_PRESETS] = "calm";
export const SIGNATURE_PRESET_LABELS: Record<(typeof SIGNATURE_PRESETS)[keyof typeof SIGNATURE_PRESETS], string> = {
  calm: "calm: lines fade up quietly and pictures fade in",
  warm: "warm: words settle one by one, and the order button follows",
  editorial: "editorial: headlines rise out of masks and pictures are unveiled",
  bold: "bold: quick masked words and pictures wiped in",
};
export const SERVICES_DIRECTION_LABELS: Record<(typeof SERVICES_DIRECTIONS)[number], string> = {
  editorial: "Editorial: a story, warm and calm",
  formal: "Formal: established and serious",
  statement: "Statement: direct and bold",
  cafe: "Café: a warm room, opening hours and a menu card",
  atelier: "Atelier: light and quiet, led by a gallery of the work",
  clinic: "Clinic: a calm reception, a price list with times and the way to book at hand",
};
/** What each palette looks like, for people choosing and for the AI draft's style proposals. */
export const SERVICES_PALETTE_NOTES: Record<(typeof SERVICES_PALETTES)[number], string> = {
  pine: "deep pine green on warm paper, copper accent; calm and natural",
  oxblood: "deep wine red on cream; formal and traditional",
  signal: "near-black with a lime-green action colour; sharp and modern",
  harbor: "dark sea teal with an orange action colour; coastal and energetic",
  dry: "dark navy with a sky-blue action colour; clean and technical",
  measure: "near-black with a mint action colour; precise and modern",
  brick: "brick red on warm paper; solid, warm, building trades",
  verdigris: "patina green with a copper accent; crafted and grounded",
  ember: "deep red with a bright yellow action colour; urgent and bold",
  cobalt: "cobalt blue with light blue; trustworthy and fresh",
  gold: "black with a gold action colour; premium and confident",
  navy: "navy with a warm gold accent; established and serious",
  timber: "olive wood green on warm paper, amber accent; joinery and wood",
  plum: "dark plum with a pink action colour; personal and warm",
  hazard: "black with safety yellow; industrial and direct",
  slate: "blue-grey with a rust accent; quiet and professional",
  forest: "forest green with gold; outdoors, gardens, steady",
  indigo: "indigo with an orange action colour; creative and lively",
  steel: "graphite with a lime-green action colour; mechanical and technical",
  terracotta: "terracotta red on warm paper; Mediterranean, homely",
  teal: "dark teal with a bright aqua action colour; clean, water, health",
  ochre: "ochre earth tones on warm paper; rustic and handmade",
  sage: "light sage green throughout, deep green text and buttons; light, calm and natural",
  mist: "light blue-grey throughout, deep blue text and buttons; light, clear and trustworthy",
  moss: "soft mid green, a shade deeper than sage, with deep green text and buttons; calm and grounded",
};
/** The trade each motif comes from. */
export const SERVICES_MOTIF_NOTES: Record<(typeof SERVICES_MOTIFS)[number], string> = {
  pipe: "pipes: plumbing, heating",
  drain: "drainage and flowing water",
  scale: "a scale: law, accounting, measuring",
  ripple: "calm concentric rings: advice, water, care",
  courses: "brick or stone courses: masonry, building, renovation",
};
export type SiteLocale = (typeof SITE_LOCALES)[number];

export const SITE_LOCALE_LABELS: Record<SiteLocale, string> = { en: "English", sv: "Swedish", fi: "Finnish" };

export const SECTION_VARIANTS = {
  hero: ["centered", "split_image_right", "split_image_left", "full_bleed_image"],
  text: ["single_column", "two_column"],
  text_media: ["image_right", "image_left"],
  features: ["grid_3", "grid_4", "list"],
  services: ["cards", "list", "detailed", "simple"],
  products: ["grid_3", "grid_4"],
  testimonials: ["quotes", "carousel"],
  gallery: ["grid", "masonry"],
  team: ["grid", "list"],
  faq: ["accordion", "two_column"],
  cta: ["banner", "card"],
  contact: ["form_and_details", "form_only", "details_only"],
  map: ["wide", "inset"],
} as const;

export type SectionKind = keyof typeof SECTION_VARIANTS;
export const SECTION_KINDS = Object.keys(SECTION_VARIANTS) as SectionKind[];

export const SECTION_LABELS: Record<SectionKind, { label: string; description: string }> = {
  hero: { label: "Hero", description: "The opening of a page: a heading, a short line and up to two buttons." },
  text: { label: "Text", description: "A heading and body text." },
  text_media: { label: "Text and image", description: "Body text beside one image." },
  features: { label: "Features", description: "Short points, each with a title and a sentence." },
  services: { label: "Services", description: "What the business offers, one item per service." },
  products: { label: "Products", description: "What a shop sells, shown on the page. The shop platform keeps the live catalogue." },
  testimonials: { label: "Testimonials", description: "Quotes from customers, with their permission." },
  gallery: { label: "Gallery", description: "A set of images." },
  team: { label: "Team", description: "People, with their role. Only with each person's consent." },
  faq: { label: "Questions and answers", description: "Frequently asked questions." },
  cta: { label: "Call to action", description: "A heading and one button." },
  contact: { label: "Contact", description: "A form and the business's contact details." },
  map: { label: "Map", description: "Where the business is." },
};

export const VARIANT_LABELS: Record<string, string> = {
  centered: "Centered",
  split_image_right: "Image on the right",
  split_image_left: "Image on the left",
  full_bleed_image: "Full-width image",
  single_column: "One column",
  two_column: "Two columns",
  image_right: "Image on the right",
  image_left: "Image on the left",
  grid_3: "Grid of three",
  grid_4: "Grid of four",
  list: "List",
  cards: "Cards",
  detailed: "Detailed",
  simple: "Simple list",
  quotes: "Quotes",
  carousel: "Carousel",
  grid: "Grid",
  masonry: "Masonry",
  accordion: "Accordion",
  banner: "Banner",
  card: "Card",
  form_and_details: "Form and details",
  form_only: "Form only",
  details_only: "Details only",
  wide: "Wide",
  inset: "Inset",
};

/** Fields a website form may ask for. Fixed, so no form collects more than the studio planned. */
export const FORM_FIELDS = ["name", "email", "phone", "company", "date", "message"] as const;
export type FormField = (typeof FORM_FIELDS)[number];

export const FORM_PURPOSES = ["contact", "quote", "booking_request"] as const;
export const STRUCTURED_DATA_TYPES = ["none", "Organization", "LocalBusiness", "Store"] as const;
export const INTEGRATIONS = ["analytics", "maps", "booking", "newsletter", "store"] as const;
export const ASSET_KINDS = ["logo", "photo", "illustration", "icon"] as const;
export const ASSET_ORIGINS = ["client_supplied", "studio_photo", "licensed", "placeholder"] as const;
export const TYPE_SCALES = ["1.125", "1.2", "1.25", "1.333"] as const;
export const RADII = ["none", "soft", "round"] as const;
export const DENSITIES = ["compact", "regular", "airy"] as const;
export const NAV_PLACEMENTS = ["main", "footer", "none"] as const;
export const MOBILE_BEHAVIOURS = ["stack", "reverse", "hide"] as const;

/** The accessibility level every SiteSpec v1 website is built and checked against. */
export const ACCESSIBILITY_TARGET = "WCAG 2.2 AA";

/** Limits that keep a spec reviewable by a person. */
export const SPEC_LIMITS = {
  pages: 30,
  sectionsPerPage: 20,
  assets: 100,
  forms: 5,
  audiences: 5,
  neutralColors: 6,
  /** Serialized size, in bytes. The database checks the same limit. */
  bytes: 512 * 1024,
} as const;

/**
 * What a person fills in for each section kind, in order. Drives the editor;
 * the schema in schema.ts defines the same fields.
 */
export type SectionFieldType = "text" | "longText" | "url" | "buttons" | "button" | "image" | "images" | "form" | "items";
/** `vatRate` and `variants`: a product's VAT rate and its sizes with their prices, for a product the shop sells. */
export type ItemFieldType = "text" | "longText" | "plain" | "image" | "document" | "consent" | "vatRate" | "variants";

export interface SectionFieldDefinition {
  key: string;
  label: string;
  type: SectionFieldType;
  /** For buttons: the most a section may have. */
  max?: number;
  /** Optional fields shown together, folded away until needed. */
  group?: string;
  hint?: string;
}

export interface ItemFieldDefinition {
  key: string;
  label: string;
  type: ItemFieldType;
  /** Optional fields shown together, folded away until needed. */
  group?: string;
  hint?: string;
  /**
   * For the products a shop sells (Site settings › Shop): "selling" fields are shown only there;
   * "notSelling" ones only elsewhere, or while they still hold something to clear.
   */
  shop?: "selling" | "notSelling";
}

const HEADING: SectionFieldDefinition = { key: "heading", label: "Heading", type: "text" };
const EYEBROW: SectionFieldDefinition = { key: "eyebrow", label: "Small line above the heading", type: "text" };

export const SECTION_FIELDS: Record<SectionKind, SectionFieldDefinition[]> = {
  hero: [EYEBROW, HEADING, { key: "emphasis", label: "End of the heading to set apart", type: "text" }, { key: "subheading", label: "Short line under the heading", type: "longText" }, { key: "mediaAssetId", label: "Image", type: "image" }, { key: "buttons", label: "Buttons", type: "buttons", max: 2 }, { key: "reassurance", label: "Reassurance under the buttons", type: "longText" }],
  text: [EYEBROW, HEADING, { key: "body", label: "Text", type: "longText" }],
  text_media: [EYEBROW, HEADING, { key: "body", label: "Text", type: "longText" }, { key: "mediaAssetId", label: "Image", type: "image" }, { key: "buttons", label: "Button", type: "buttons", max: 1 }],
  features: [EYEBROW, HEADING, { key: "items", label: "Features", type: "items" }],
  services: [EYEBROW, HEADING, { key: "items", label: "Services", type: "items" }],
  products: [EYEBROW, HEADING, { key: "items", label: "Products", type: "items" }],
  testimonials: [EYEBROW, HEADING, { key: "mediaAssetId", label: "Image beside the quotes", type: "image" }, { key: "items", label: "Quotes", type: "items" }],
  gallery: [
    EYEBROW,
    HEADING,
    { key: "assetIds", label: "Images", type: "images" },
    { key: "slug", label: "Project page address", type: "text", group: "Project", hint: "On a page whose address says projects (projektit, kohteet, projekt, portfolio), each gallery is one project with its own page. The heading is its name; the first image is its cover." },
    { key: "year", label: "Year", type: "text", group: "Project" },
    { key: "place", label: "Place", type: "text", group: "Project" },
    { key: "role", label: "Our role", type: "text", group: "Project" },
    { key: "body", label: "About the project (a blank line between paragraphs)", type: "longText", group: "Project" },
  ],
  team: [EYEBROW, HEADING, { key: "items", label: "People", type: "items" }],
  faq: [EYEBROW, HEADING, { key: "items", label: "Questions", type: "items" }],
  cta: [EYEBROW, HEADING, { key: "body", label: "Text", type: "longText" }, { key: "button", label: "Button", type: "button" }],
  contact: [EYEBROW, HEADING, { key: "body", label: "Text", type: "longText" }, { key: "address", label: "Address", type: "text" }, { key: "hours", label: "Opening hours, one line per day or days (like Mon–Fri 11–22)", type: "longText" }, { key: "bookingUrl", label: "Booking address (https), if guests book online", type: "url" }, { key: "formId", label: "Form", type: "form" }],
  map: [EYEBROW, HEADING],
};

export const ITEM_FIELDS: Partial<Record<SectionKind, ItemFieldDefinition[]>> = {
  features: [{ key: "title", label: "Title", type: "text" }, { key: "body", label: "Text", type: "longText" }, { key: "documentFileId", label: "Document to download (PDF)", type: "document" }],
  services: [
    { key: "title", label: "Service", type: "text" },
    { key: "body", label: "Description", type: "longText" },
    { key: "price", label: "Price (only if the client confirmed it)", type: "text" },
    { key: "duration", label: "How long it takes (like 60 min)", type: "text", group: "Treatment", hint: "For a clinic, salon or studio: the length as the place writes it, shown beside the price." },
    { key: "diets", label: "Diet markings (like L, G, VEG)", type: "text", group: "Menu", hint: "For a menu: the markings as the restaurant writes them. Explain them in a text section on the menu page." },
    { key: "slug", label: "Page address", type: "text", group: "Own page", hint: "Lower-case letters, digits and hyphens, like patents. With an address, the company design gives this service its own page." },
    { key: "whoFor", label: "Who it is for", type: "longText", group: "Own page" },
    { key: "matters", label: "Typical matters, one per line", type: "longText", group: "Own page" },
  ],
  products: [
    { key: "title", label: "Product", type: "text" },
    { key: "body", label: "Description", type: "longText" },
    { key: "price", label: "Price (only if the client confirmed it)", type: "text", shop: "notSelling", hint: "The shop shows the prices in euros below, not this text. Clear it." },
    { key: "assetId", label: "Photo", type: "image" },
    { key: "slug", label: "Page address", type: "text", shop: "selling", hint: "Lower-case letters, digits and hyphens, like aamu. Empty: made from the product's name." },
    { key: "vatRate", label: "VAT rate", type: "vatRate", shop: "selling" },
    { key: "variants", label: "Sizes and prices", type: "variants", shop: "selling" },
    {
      key: "noWithdrawal",
      label: "No right of withdrawal, because…",
      type: "longText",
      shop: "selling",
      hint: "Only when the law allows it, such as a product made to order or one that spoils quickly. Shown on the product's page. Empty: the 14-day right applies.",
    },
  ],
  testimonials: [{ key: "quote", label: "Quote", type: "longText" }, { key: "author", label: "Who said it", type: "plain" }, { key: "consent", label: "They agreed, in writing, to be quoted on the site", type: "consent" }],
  team: [
    { key: "name", label: "Name", type: "plain" },
    { key: "role", label: "Role", type: "text" },
    { key: "assetId", label: "Photo", type: "image" },
    { key: "consent", label: "They agreed, in writing, to be shown by name (and photo)", type: "consent" },
    { key: "bio", label: "About them, in their own words (a blank line between paragraphs)", type: "longText", group: "Profile", hint: "With a profile, the company design shows this person beside their own words and record on the About page. Copy titles and years exactly from their CV." },
    { key: "education", label: "Education, one per line", type: "longText", group: "Profile" },
    { key: "positions", label: "Positions of trust, one per line", type: "longText", group: "Profile" },
    { key: "languages", label: "Languages", type: "text", group: "Profile" },
  ],
  faq: [{ key: "question", label: "Question", type: "text" }, { key: "answer", label: "Answer", type: "longText" }],
};

export const ITEM_LIMITS: Partial<Record<SectionKind, number>> = { features: 12, services: 24, products: 24, testimonials: 12, team: 24, faq: 30 };

export const FORM_FIELD_LABELS: Record<FormField, string> = { name: "Name", email: "Email", phone: "Phone", company: "Company", date: "Date", message: "Message" };
export const FORM_PURPOSE_LABELS: Record<(typeof FORM_PURPOSES)[number], string> = { contact: "Contact", quote: "Quote request", booking_request: "Booking request" };
export const INTEGRATION_LABELS: Record<(typeof INTEGRATIONS)[number], string> = { analytics: "Analytics (with consent)", maps: "Map", booking: "Booking", newsletter: "Newsletter", store: "Online store" };
export const NAV_LABELS: Record<(typeof NAV_PLACEMENTS)[number], string> = { main: "Main menu", footer: "Footer", none: "Not in a menu" };
export const MOBILE_LABELS: Record<(typeof MOBILE_BEHAVIOURS)[number], string> = { stack: "Stack", reverse: "Stack, image first", hide: "Hide on phones" };
