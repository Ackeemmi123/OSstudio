/**
 * Accessibility feedback from a client site's statement form. A site covered by the Act on the
 * Provision of Digital Services must answer such feedback within 14 days (Traficom,
 * saavutettavuusvaatimukset.fi). The association answers; Studio OS makes sure nobody forgets:
 * the feedback becomes a next step for the client, due a few days before the last day, so it
 * shows on Today and in the calendar feed with its reminder. It uses the next steps that exist,
 * so it needs no new table. Nothing here reads or writes the database.
 */
import { helsinkiDate } from "./followups";
import type { NewNextStep } from "./types";

/** Days the law gives for an answer. */
export const REPLY_DAYS = 14;
/** How many days before the last day the studio checks that the association has answered. */
export const CHECK_DAYS_BEFORE = 4;

const DAY = 24 * 60 * 60 * 1000;
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const finnishDate = (day: string) => day.split("-").map(Number).reverse().join(".");

/** The last day to answer feedback received at `receivedMs`: 14 days on, counted in Helsinki. YYYY-MM-DD. */
export function replyBy(receivedMs: number): string {
  return addDays(helsinkiDate(receivedMs), REPLY_DAYS);
}

/** Where an answer stands on `nowMs`: still in time, due within the check window, late, or answered. */
export function replyState(receivedMs: number, answeredMs: number | null, nowMs: number): "answered" | "answered_late" | "open" | "due_soon" | "overdue" {
  const last = replyBy(receivedMs);
  if (answeredMs !== null) return helsinkiDate(answeredMs) <= last ? "answered" : "answered_late";
  const today = helsinkiDate(nowMs);
  if (today > last) return "overdue";
  return today >= addDays(last, -CHECK_DAYS_BEFORE) ? "due_soon" : "open";
}

/**
 * The next step a piece of feedback becomes: check, a few days before the last day, that the
 * association has answered. The visitor's words are not copied into it: they stay in the email.
 */
export function feedbackNextStep(input: { clientId: string; siteName: string; receivedMs: number }): NewNextStep {
  const last = replyBy(input.receivedMs);
  return {
    clientId: input.clientId,
    title: `Accessibility feedback on ${input.siteName}: answered by ${finnishDate(last)}?`,
    note: [
      `Feedback came from the accessibility statement's form on ${finnishDate(helsinkiDate(input.receivedMs))}.`,
      `The law asks for an answer within ${REPLY_DAYS} days, so by ${finnishDate(last)}.`,
      "Check that the association has answered. If the feedback shows a fault in the site, fix it and update the statement.",
    ].join(" "),
    dueOn: addDays(last, -CHECK_DAYS_BEFORE),
    dueTime: null,
  };
}
