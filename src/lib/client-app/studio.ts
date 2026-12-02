/**
 * Studio OS's side of the client app, for one client: what the client's
 * page shows a studio member, and what they can ask for there.
 */
import { weekLines, type ClientContent } from "./hours";

export interface StudioClientApp {
  enabled: boolean;
  publishingEnabled: boolean;
  users: { id: string; email: string; role: "owner" | "staff" }[];
  /** The change log, newest first. */
  changes: { id: number; at: string; by: string; action: string; before: unknown; after: unknown; detail: Record<string, unknown> }[];
}

export type StudioClientAppAction =
  | { action: "switch"; enabled: boolean }
  | { action: "publishing"; enabled: boolean }
  | { action: "invite"; email: string }
  | { action: "remove"; userId: string };

const ACTIONS: Record<string, string> = {
  "app.switched": "Client app",
  "publishing.switched": "Publishing",
  "user.invited": "Invited",
  "user.removed": "Removed",
  "content.published": "Published new opening hours",
  "change.undone": "Undid the latest change",
  "publish.failed": "A publish failed",
};

/** A client's hours in one line, for the log: "Tue–Sat 7–15 · Sun–Mon closed · 2 exceptions". */
function contentText(value: unknown): string {
  const hours = (value as ClientContent | null)?.hours;
  if (!hours) return "the website spec's own hours";
  const week = weekLines(hours.week, "en").map((line) => `${line.days} ${line.time}`).join(" · ");
  return hours.exceptions.length ? `${week} · ${hours.exceptions.length} ${hours.exceptions.length === 1 ? "exception" : "exceptions"}` : week;
}

/** One line of the change log in plain words: what happened, and what it was before and after. */
export function changeText(change: StudioClientApp["changes"][number]): string {
  const what = ACTIONS[change.action] ?? change.action;
  const onOff = (value: unknown) => (value === true ? "on" : "off");
  switch (change.action) {
    case "app.switched":
    case "publishing.switched":
      return `${what} turned ${onOff(change.after)} (was ${onOff(change.before)})`;
    case "user.invited":
    case "user.removed": {
      const user = (change.after ?? change.before ?? {}) as { email?: string; role?: string };
      return `${what} ${user.email ?? "a user"} (${user.role ?? "user"})`;
    }
    case "content.published":
    case "change.undone": {
      const seconds = typeof change.detail.ms === "number" ? ` Live after ${Math.round(change.detail.ms / 1000)} s.` : "";
      return `${what}: ${contentText(change.after)}. Before: ${contentText(change.before)}.${seconds}`;
    }
    case "publish.failed":
      return `${what}: ${String(change.detail.reason ?? "no reason recorded")}`;
    default:
      return what;
  }
}
