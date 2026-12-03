/**
 * What the client app's requests (app.ts) need from the database, the mail
 * service and the hosting. store.ts provides it through the service role;
 * tests provide their own.
 */
import type { ClientHours } from "@/lib/client-app/hours";
import type { ClientLunch } from "@/lib/client-app/lunch";
import type { ClientOffer, ProductNotes } from "@/lib/client-app/offers";
import type { TranslateOutcome, TranslationRequest } from "./translate";
import type { ClientPublishDeps } from "./publish";

/** What the app's screens show the signed-in user (public.client_app_state). */
export interface ClientAppState {
  user: { email: string; role: "owner" | "staff" };
  client: string;
  studio: string;
  studioEmail: string | null;
  site: {
    url: string;
    locale: "fi" | "sv" | "en";
    locales: ("fi" | "sv" | "en")[];
    specHours: Partial<Record<"fi" | "sv" | "en", string>> | null;
    /** What kind of business the site is for, as its spec says ("cafe_restaurant"). The lunch menu is for cafés and restaurants. */
    industry?: string | null;
    /** A shop on a platform the app can read (Shopify), by its address. */
    shop?: { domain: string } | null;
    /** The products the site sells, as the live spec lists them. Null or absent: the site has no shop. */
    products?: SpecProduct[] | null;
  } | null;
  publishingEnabled: boolean;
  /** A change is being published right now. */
  publishing: boolean;
  hours: ClientHours | null;
  /** The offers and product notes in the version the site shows. Absent from a database without part 2. */
  offers?: ClientOffer[];
  products?: ProductNotes;
  /** The lunch menu in the version the site shows. Null or absent: none (or a database without part 3). */
  lunch?: ClientLunch | null;
  /** What was last read from the client's shop, as stored (shopify.ts shopReadFrom reads it). */
  shopRead?: unknown;
  canUndo: boolean;
  /** `what`: which kinds of content the change changed ("hours", "offers", "products", "lunch"). */
  changes: { kind: "change" | "undo" | "refresh"; status: "published" | "failed"; at: string; by: string | null; what?: string[] }[];
  /** For the owner: the staff member, if there is one. */
  staff: { email: string } | null;
}

export interface CodeRequest {
  limited: boolean;
  /** Only when the address is a user's: what to e-mail. */
  code?: string;
  /** False: a code e-mailed earlier is still good, so nothing is sent now (this one is a spare that is not e-mailed). */
  mail?: boolean;
  email?: string;
  /** The main language of the client's published site, when it has one. */
  locale?: string | null;
  client?: string;
  studio?: string;
}

/** A product item of the spec, as far as the app reads it. */
export interface SpecProduct {
  id: string;
  title?: Partial<Record<"fi" | "sv" | "en", string>>;
  checkoutId?: string;
  variants?: { checkoutId?: string; label?: Partial<Record<"fi" | "sv" | "en", string>> }[];
}

export interface NewPhoto {
  bytes: Uint8Array;
  /** What the browser said the file is. The bytes decide. */
  declaredType: string;
  description: string;
  /** The confirmation as it was shown, and whether it was ticked. */
  consent: string;
  agreed: boolean;
}

export type PhotoRefusal = "signed_out" | "type" | "unreadable" | "too_large" | "dimensions" | "description" | "characters" | "consent" | "limit" | "failed";

/** The database is not ready for the client app (its migrations are not applied): treated like the app being off. */
export class ClientAppNotReady extends Error {}

export interface ClientAppStore {
  requestCode: (email: string) => Promise<CodeRequest>;
  signIn: (email: string, code: string) => Promise<{ token: string } | null>;
  signOut: (token: string) => Promise<void>;
  state: (token: string) => Promise<ClientAppState | null>;
  /**
   * `refused`: why the owner's request was not carried out. "taken": the client has a staff member already, or the
   * address is this client's own user; never that the address is somebody else's (that is answered like any invitation).
   * `mail`: false when nothing is to be sent to the address.
   */
  inviteStaff: (token: string, email: string) => Promise<{ ok: true; mail?: boolean } | { ok: false; refused: "signed_out" | "email" | "taken" | "limit" }>;
  removeStaff: (token: string) => Promise<boolean>;
  sendMail: (mail: { to: string; subject: string; text: string }) => Promise<boolean>;
  /** Translates the client's own text into the site's other languages, checked (translate.ts). */
  translate: (token: string, request: TranslationRequest) => Promise<TranslateOutcome>;
  /** Stores a photo the client chose, after checking its bytes, with its description and the client's confirmation. */
  addPhoto: (token: string, photo: NewPhoto) => Promise<{ ok: true; id: string } | { ok: false; reason: PhotoRefusal }>;
  /** One of the signed-in user's own client's photos, to show it in the app. Null: not theirs, or gone. */
  photo: (token: string, id: string) => Promise<{ body: Uint8Array; mimeType: string } | null>;
  /** Reads the client's shop from its public pages and keeps the read. False when it could not be read; the last read then stands. */
  readShop: (token: string, domain: string) => Promise<boolean>;
  /** What `publishClientContent` needs; null when the hosting is not set up. */
  publishing: () => ClientPublishDeps | null;
  /** The clients whose sites the nightly rebuild is to build again, as the database lists them. */
  refreshesDue: () => Promise<{ clientId: string; reason: string }[]>;
}

