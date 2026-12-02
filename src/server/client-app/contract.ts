/**
 * What the client app's requests (app.ts) need from the database, the mail
 * service and the hosting. store.ts provides it through the service role;
 * tests provide their own.
 */
import type { ClientHours } from "@/lib/client-app/hours";
import type { ClientPublishDeps } from "./publish";

/** What the app's screens show the signed-in user (public.client_app_state). */
export interface ClientAppState {
  user: { email: string; role: "owner" | "staff" };
  client: string;
  studio: string;
  studioEmail: string | null;
  site: { url: string; locale: "fi" | "sv" | "en"; locales: ("fi" | "sv" | "en")[]; specHours: Partial<Record<"fi" | "sv" | "en", string>> | null } | null;
  publishingEnabled: boolean;
  /** A change is being published right now. */
  publishing: boolean;
  hours: ClientHours | null;
  canUndo: boolean;
  changes: { kind: "change" | "undo"; status: "published" | "failed"; at: string; by: string | null }[];
  /** For the owner: the staff member, if there is one. */
  staff: { email: string } | null;
}

export interface CodeRequest {
  limited: boolean;
  /** Only when the address is a user's: what to e-mail. */
  code?: string;
  email?: string;
  /** The main language of the client's published site, when it has one. */
  locale?: string | null;
  client?: string;
  studio?: string;
}

/** The database is not ready for the client app (its migrations are not applied): treated like the app being off. */
export class ClientAppNotReady extends Error {}

export interface ClientAppStore {
  requestCode: (email: string) => Promise<CodeRequest>;
  signIn: (email: string, code: string) => Promise<{ token: string } | null>;
  signOut: (token: string) => Promise<void>;
  state: (token: string) => Promise<ClientAppState | null>;
  /** `refused`: why the owner's request was not carried out. */
  inviteStaff: (token: string, email: string) => Promise<{ ok: true } | { ok: false; refused: "signed_out" | "email" | "taken" }>;
  removeStaff: (token: string) => Promise<boolean>;
  sendMail: (mail: { to: string; subject: string; text: string }) => Promise<boolean>;
  /** What `publishClientContent` needs; null when the hosting is not set up. */
  publishing: () => ClientPublishDeps | null;
}

