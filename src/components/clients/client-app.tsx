"use client";

import { useCallback, useEffect, useState } from "react";
import { useIsOwner, useStudio, useStudioStore } from "@/components/providers/studio-provider";
import { useStudioAction } from "@/components/providers/use-studio-action";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/ui/surface";
import { useToast } from "@/components/ui/toast";
import { changeText, type StudioClientApp, type StudioClientAppAction } from "@/lib/client-app/studio";
import type { Client } from "@/lib/domain/types";

const WHEN = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * The client app for this client: the client's own people sign in at /app
 * and change their opening hours themselves. Here a studio owner turns it on
 * and invites the client's owner, owners and members can stop the client's
 * publishing at once, and everyone sees the log of what was changed.
 *
 * Nothing is drawn while the client app is switched off on the server
 * (CLIENT_APP_ENABLED), so Studio OS looks as it always did.
 */
export function ClientAppSection({ client }: { client: Client }) {
  const store = useStudioStore();
  const state = useStudio();
  const isOwner = useIsOwner();
  const toast = useToast();
  const { run, pending, canEdit } = useStudioAction();
  const server = state.status === "ready" && state.info.kind === "supabase";
  // undefined: not known yet. null: switched off on the server.
  const [app, setApp] = useState<StudioClientApp | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(
    () => store.read((r) => (r.clientApp ? r.clientApp(client.id) : Promise.resolve(null))).then(setApp, () => setApp(null)),
    [store, client.id],
  );
  useEffect(() => {
    if (server) void load();
  }, [server, load]);

  if (!server || !app) return null;

  async function change(action: StudioClientAppAction, failure: string) {
    const done = await run((r) => r.changeClientApp!(client.id, action), failure);
    if (done) await load();
    return done;
  }
  async function invite() {
    const done = await change({ action: "invite", email }, "The invitation was not sent.");
    if (!done) return;
    setEmail("");
    if (done.mailed) toast.success("Invited. Their sign-in code is on its way by e-mail.");
    else toast.error("The user was added, but no e-mail went out. Ask them to open the app's address and request a code.");
  }

  const owner = app.users.find((user) => user.role === "owner");
  const changes = showAll ? app.changes : app.changes.slice(0, 5);
  const address = typeof window === "undefined" ? "/app" : `${window.location.origin}/app`;

  return (
    <Section id="client-app" title="Client app">
      <div className="flex flex-col gap-3 rounded-[var(--radius-surface)] border border-line bg-surface px-4 py-3.5 text-[13.5px]" data-testid="client-app">
        <p className="text-ink-muted">The client&rsquo;s own people sign in with a code sent to their e-mail and change their opening hours themselves. Each change is checked, built and published, and they can undo it.</p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-ink" data-testid="client-app-status">
            {app.enabled ? "The client app is on for this client." : "The client app is off for this client."}
          </span>
          {isOwner ? (
            <Button
              size="xs"
              variant={app.enabled ? "ghost" : "primary"}
              disabled={pending}
              onClick={() => {
                if (app.enabled && !window.confirm("Turn the client app off? The client's people can no longer sign in or publish.")) return;
                void change({ action: "switch", enabled: !app.enabled }, "The client app was not switched.");
              }}
            >
              {app.enabled ? "Turn off" : "Turn on"}
            </Button>
          ) : null}
        </div>
        {app.enabled ? (
          <>
            <p className="text-ink-muted">
              The app&rsquo;s address: <code className="text-[12.5px] text-ink">{address}</code>
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <span className={app.publishingEnabled ? "text-ink" : "font-medium text-critical"} data-testid="client-app-publishing">
                {app.publishingEnabled ? "The client can publish." : "The client's publishing is turned off."}
              </span>
              {canEdit ? (
                <Button size="xs" variant="ghost" disabled={pending} onClick={() => void change({ action: "publishing", enabled: !app.publishingEnabled }, "Publishing was not switched.")}>
                  {app.publishingEnabled ? "Turn publishing off" : "Turn publishing on"}
                </Button>
              ) : null}
            </div>
            <ul className="flex flex-col gap-1.5" aria-label="The client's users">
              {app.users.length === 0 ? <li className="text-ink-subtle">Nobody is invited yet.</li> : null}
              {app.users.map((user) => (
                <li key={user.id} className="flex flex-wrap items-center gap-3">
                  <span className="text-ink">
                    {user.email} <span className="text-ink-subtle">· {user.role === "owner" ? "owner" : "staff"}</span>
                  </span>
                  {isOwner ? (
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => {
                        if (window.confirm(`Remove ${user.email}? They are signed out everywhere.`)) void change({ action: "remove", userId: user.id }, "The user was not removed.");
                      }}
                    >
                      Remove
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            {isOwner ? (
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void invite();
                }}
              >
                <label className="flex flex-col gap-1 text-[12.5px] text-ink-muted">
                  {owner ? "Replace the client's owner (e-mail)" : "The client's owner (e-mail)"}
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder={client.email ?? "name@example.fi"}
                    className="h-8 w-64 max-w-full rounded-[var(--radius-control)] border border-line-strong bg-surface px-2 text-[13.5px] text-ink"
                  />
                </label>
                <Button size="xs" variant="primary" type="submit" disabled={pending || !email.trim()}>
                  Invite by e-mail
                </Button>
              </form>
            ) : null}
          </>
        ) : null}
        {app.changes.length ? (
          <div className="flex flex-col gap-1.5 border-t border-line pt-3">
            <h3 className="text-[12.5px] font-medium text-ink-muted">Change log</h3>
            <ol className="flex flex-col gap-1.5" data-testid="client-app-log">
              {changes.map((entry) => (
                <li key={entry.id} className="text-ink">
                  <span className="text-ink-subtle">
                    {WHEN.format(new Date(entry.at))} · {entry.by}:
                  </span>{" "}
                  {changeText(entry)}
                </li>
              ))}
            </ol>
            {app.changes.length > 5 ? (
              <div>
                <Button size="xs" variant="ghost" onClick={() => setShowAll(!showAll)}>
                  {showAll ? "Show fewer" : `Show all ${app.changes.length}`}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Section>
  );
}
