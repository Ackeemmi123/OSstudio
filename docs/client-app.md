# Client app

The client's side of Studio OS: a small web app at `/app` where a client's own
people change everyday things on their published site without asking the
studio. This first slice does one thing all the way through: **opening
hours**.

The client signs in → changes the hours → the server checks them → the site is
built → the site is published → the client can undo.

It is **off by default**. See [Switching it on](#switching-it-on).

Code: `src/server/client-app/` (requests, screens, words, the publish),
`src/lib/client-app/` (the hours and their checks), `src/app/app/` and
`src/app/api/client-app/` (the two routes),
`src/components/clients/client-app.tsx` (Studio OS's side). Database:
the `supabase/migrations/20261203*_client_app_*.sql` files.

A red team attacked parts 1 and 2 and proved sixteen holes. They are closed;
what each fix does, and what is still open, is under
[Fixes after the red team](#fixes-after-the-red-team). The sections below
describe the app as it is with the fixes.

## What the client sees

Three screens, in Finnish, Swedish or English (the client chooses; the first
visit follows the phone's language):

| Screen | What is on it |
| ------ | ------------- |
| Sign-in | The e-mail address, then the six-digit code that was e-mailed. |
| Home | "Your site is up", today's hours and the week, a big **Opening hours** button, the latest changes with **Undo** on the newest published one, and for the owner a link to People. While a publish runs: its three steps, small, under the door sign. On an iPhone: how to add the app to the Home Screen. |
| Opening hours | One row per day: the day, a **Closed** switch and two time fields in quarter hours. **Tue–Fri same as Monday** under Monday. A **Closed today** button. Exceptions as a list in date order, each with **Remove** and its fields under **Change**; **Add an exception** with a first and last day, closed or other hours, and a note for the client's own use. **Publish the changes** in the bottom bar. |
| Publishing (`/app/publish`) | Where every publish answers: three steps (Tarkistetaan, Rakennetaan, Verkossa), "you can leave this page", then "Verkossa klo 14.32" with the site, Undo and, after an hours change, "Remember Google too". See [The publish journey](#the-publish-journey). |
| People (owner only) | Invite or remove the one staff member. |

Every screen is a plain HTML form, so it works without scripts. One small
script adds comfort only: it hides the times of a closed day, adds another
exception row, says the change is being checked while Publish is answered,
keeps the bottom bar's button off until something changed, does "same as
Monday" and the one-tap fixes at once, follows a running publish and keeps a
sent publish form on the phone until it is live (`publish-script.ts`). The app
has a web manifest and icons, so it can be put on the home screen.

**The bottom bar.** Every edit screen (opening hours, offers and lunch, both
steps; a product's preview; inviting a colleague) has its one main action in
a bar pinned to the bottom of the screen, white with a hairline on top, with
the iPhone's safe area under it (`env(safe-area-inset-bottom)`). It names what
happens ("Julkaise muutokset"; on the hours it counts the days and exceptions
changed, "Julkaise 2 muutosta"). The page keeps room for it, and a field
reached with the keyboard is scrolled clear of it. The button waits until
something on the form changed; a form that comes back with the person's own
changes, and a preview, do not wait. Without the script it is always on. On
a touch screen the bar steps aside while a field has the keyboard (iOS moves
fixed things about under the keyboard), and on a short screen (a phone on its
side) it is part of the page. The products list has no bar: each product has
its own actions. While a publish form is sent, the bar says the change is
being checked ("Tarkistetaan muutosta…"); the answer is the status screen (see
[The publish journey](#the-publish-journey)). Code: `actionBar` in `pages.ts`.

**Typing times.** The time fields are the phone's own (`type="time"`,
`step="900"`), which send "07:30". Where a field is plain text (a browser
without time fields) or a form is posted by hand, the server reads times as
people write them (`readTime` in `src/lib/client-app/hours.ts`): "7", "7.30",
"7:30", "7,30", "730", "klo 7", "7 pm", and a whole day in one field, "7-15".
Nothing read is published at once: the form comes back with the times as read
("Luimme: 7–15") and is published with the next press. What is not clear is
not guessed: "7.3" stays as typed, with 7.30 offered. `checkHours` stays
strict.

**One-tap fixes.** Under a mistake the page offers the likely fix as a
button: a closing time before the opening on the afternoon clock ("Tarkoititko
klo 15.00?"), a time with one minute digit, and an exception's dates the wrong
way round. The script applies it at once; without it the button posts the
form back fixed (`fix=tue_close=15:00`, only the form's own time and date
fields, only whole times and dates), and nothing is published.

**Same as Monday** copies Monday to Tuesday–Friday, not to the weekend: those
are the days that most often differ, so copying them would undo the rows most
likely to be right. The script hides it while Monday is closed. Without the
script the button posts the form back with the days filled.

An exception on the page carries the live one it started from
(`ex_was_N`), so a form that comes back can say what changed, keeps one marked
for removal ticked, and says "choose a date" when a live exception's first day
was cleared, instead of quietly removing it.

Accessibility (WCAG 2.1 AA is the aim): controls are at least 44 px, sizes are
in `rem` so enlarged text works, every field has a label, a mistake is
explained in words beside its field (not by colour alone), and nothing has a
time limit. The screens were checked with axe at phone width with no
findings; they have not been tried with a screen reader on a real phone.

## Signing in

- The client enters their e-mail and gets a six-digit code by e-mail (through
  Resend, as the sites' forms do). A code, not a link: on an iPhone a link
  opens in Safari, not in the app on the home screen.
- The code works for 10 minutes and for five wrong tries.
- **One e-mailed code at a time.** While it is still good, asking again
  sends nothing and uses nothing up; the page says a code was sent. So the
  code in the person's inbox works whoever else asks for one. There is no
  "send again": a new e-mail goes when the code has run out.
- **Five code e-mails an hour per address,** one per code. The
  hour's fifth code stays good until a new one may be sent (up to an hour),
  so the hour never ends with only dead codes in the inbox. With five tries
  a code, that is at most 25 guesses an hour.
- The answer is the same for an address that is not a user's. Requests for
  unknown addresses are counted by a hash of the address, so the limit is the
  same too, and no e-mail is sent.
- The link in the e-mail is the app's configured address
  (`CLIENT_APP_ORIGIN`), never the address the request came to.
- A session lasts 60 days on that device, in an `HttpOnly`, `SameSite=Lax`
  cookie for `/app` only.
- **Only hashes are stored:** of the code (salted with its row's id) and of
  the session token. No code is kept as written. A six-digit code has few
  possible values, so its hash is not a strong secret by itself; what
  protects a code is its lifetime and five tries.
- A request made while the e-mailed code is good is still answered, inside
  the server, with a code: a fresh spare one, kept as a second hash on the
  same row, not e-mailed, and replaced by the next request. It works, so the
  database never hands out a code that does not; wrong tries count once for
  both. It is there because the server's callers and the red team's test
  expect a code for a user's address. Dropping it is a small change if that
  expectation goes.
- Two roles. The **owner** does everything and invites or removes one
  **staff** member. Staff change the hours and can undo. See
  [People](#people).

Client users are **not** Supabase Auth users. Any Auth user may call
`create_studio`, and a client must never reach Studio OS's own functions. As
in the client portal, each database function the server calls for a client
takes the session token and finds the client itself; no request names a
client.

## People

The owner invites one staff member by e-mail, on the People screen. The
invitation is that person's first sign-in code.

- **An invitation tells the owner nothing about other clients.** An address
  signs in to one client. When the owner invites an address that already
  signs in to another client, the answer and the People screen are exactly
  what they are for a free address: "the invitation was sent", and one
  invited staff member who can be removed. The invitation is kept as a
  placeholder (`client_users.placeholder`) that is nobody's user: it never
  gets a code or a session, and nothing is e-mailed to the address. Studio
  OS's list of the client's users shows it the same way.
- **An invitation nobody has answered holds its address only loosely.** Until
  the invited person signs in for the first time, a studio that names the
  address as the owner of one of its clients gets it at once, and another
  client's staff invitation gets it after 14 days. The first inviter still
  sees their invitation, now as a placeholder. Once the person has signed in,
  the address is theirs.
- **A new invitation replaces one nobody has answered**, so the answer to
  "invite" never depends on what was invited before. A staff member who has
  signed in must be removed first.
- **Five invitations a day per client**, whatever the addresses, so inviting
  and removing in a loop cannot send code e-mails to any number of people.
- **Staff leave with the owner who invited them.** When the studio names a
  new owner or removes the owner, the staff member is removed and signed out
  too.

## Opening hours

- A week: per day, opening and closing time, or closed.
- Exceptions: one day or a range of dates, closed or with other hours, and an
  optional note of at most 60 characters.
- An exception disappears from the app by itself after its last day.

When a client has hours of their own, they win over the hours written as text
in the website spec. They are written in each language of the site, in the
style the sites already use:

| | Week | Exception |
| - | ---- | --------- |
| fi | `Ti–La 7–15`, `Su–Ma suljettu` | `Suljettu 24.–26.12.`, `31.12. avoinna 8–12` |
| sv | `Tis–Lör 7–15`, `Sön–Mån stängt` | `Stängt 24–26.12`, `31.12 öppet 8–12` |
| en | `Tue–Sat 7–15`, `Sun–Mon closed` | `Closed 24–26 Dec`, `31 Dec open 8–12` |

Days in a row with the same hours share a line. Exceptions that are not over
show as short lines near the hours, the nearest three.

- **Company design** (`design-systems/services`): the footer, the contact
  page, the menu page, the café's visit bar and card and the clinic's desk.
- **Association design** (`design-systems/association`): the contact section
  and the footer's contact column, in place of an `Öppettider: …` line.

A site built without client hours is byte for byte what it was before
(`src/server/site-builds/client-hours.test.ts` compares them).

## Content beside the spec

The client's content is never written into the website spec. Each change is a
new row in `client_content_versions` (`{"hours": {...}}`), and
`client_apps.live_version_id` says which one the site shows. At build time
`buildSite` takes the spec and, optionally, that content.

So the approved spec and the design never change through the app, the studio
can work on a draft of the spec at the same time, and a client's request can
only ever add rows for its own client.

Offers and products are not built. They fit as new keys beside `hours` in the
content, each with its own check in `private.client_content_problem`.

## The one way to publish

1. **Checks.** `checkHours` (`src/lib/client-app/hours.ts`) explains mistakes
   in words. The database repeats the checks in `start_client_change`: only
   the known fields, times that are times, closing after opening, real dates
   in order and at most a year ahead, at most 20 exceptions, a short note
   without `<`, `>` or control characters. It also checks the session, that
   publishing is on, that nothing else is being published for the client,
   that fewer than 20 publishes were started today, and that the client has
   exactly one live site. Only then does it open a publish.
2. **Build and hosting.** The server builds the site from the spec version
   that is live plus the new content, with the site's usual build checks, and
   deploys it into the site's own hosting project
   (`putOnHosting` in `src/server/publish/publish.ts`, shared with the
   studio's publish).
3. **Record.** `finish_client_publish` records the row in `site_publications`
   with `started_by = 'client'` and `content_version_id`, moves the client to
   the new version, and writes the log and an activity event. It takes only a
   publish that step 1 opened, once, and only a deployment in the site's own
   hosting project. It looks at the two switches again: when the studio
   turned the client's publishing, or the client app, off while the site was
   being built, nothing is recorded and the client is told publishing is off.

`start_client_change` takes the client's lock before it reads what is live,
so a change that arrives while another publish or an Undo is being recorded
waits, and is then built on the content after it.

The address the site's forms post to is the app's configured address
(`CLIENT_APP_ORIGIN`). Without one, nothing is published from the app.

If anything fails, the publish is closed with the reason
(`fail_client_publish`), the client is told in plain words, and the content
the app shows does not change. If the failure came after the deployment, the
server points the hosting back at the publication the database says is live.

### The publish journey

Step 1 (the checks, and the database opening the publish) runs in the
request, so every refusal (a mistake, "unchanged", "busy", the day's limit,
publishing off) still comes back at once as the same screen with everything
typed. Steps 2 and 3 run after the answer: `publishClientContent` takes
`input.rest`, and the request handler (`begin` in `app.ts`) hands the rest of
the same publish to `deps.later`, which is Next's `after()` in the route. It is
the same function and the same steps; there is no other way in. Google (the
hours, an offer's post) runs after that, only when the site is live.

The answer is a redirect to `/app/publish?from=…&t=…&after=…` (`publish-status.ts`):

- `from` says which request it was (where **Try again** sends it), `t` when
  Publish was pressed, and `after` the newest entry of the client's list once
  this publish was opened. At most one publish is open for a client, so the
  first of the client's own entries to finish after `after` is this one.
  Nothing in the link names a publish or a client: the screen reads only the
  signed-in user's own `client_app_state`, so a link shows its holder only
  their own publishes. Each value is checked; a bad one is ignored.
- While `publishing` is true: the steps, the current one in words
  ("käynnissä") as well as by its mark, "Voit poistua sivulta – julkaisu
  jatkuu", and a small script that asks `/app/publish/status` (JSON, only
  while the page is in view) every 2–3 seconds and swaps the block in place;
  a `role="status"` line says the change to a screen reader. Without the
  script the screen is right whenever it is opened.
- Live: "Verkossa klo 14.32" (with the date on another day), **Katso
  sivusto**, **Undo** when it is the latest change, Share's link for an offer,
  a product note or a lunch, and "Remember Google too" after an hours change
  when the app does not send the hours to Google itself.
- Failed: "Ei julkaistu", "Sivustollasi näkyy yhä aiempi versio", what to do,
  and **Try again**. A one-tap publish (closed today, Undo, sold out) sends the
  same again without a script. A typed one (hours, an offer, a product note,
  a lunch) is sent again from what the phone kept: the script keeps each sent
  publish form in `localStorage` until the change is live (or a day, or
  signing out). Without the script, the screen leads back to the form.
- Stopped: still open after 330 seconds (the route allows 300), or no longer
  open and never finished: "Julkaisu ei valmistunut", with no claim either
  way about the site.

Home shows a running publish under the door sign (the sign offers no action
and Undo is hidden meanwhile, as either would be refused as busy). When it
ends, Home opens again with `?after=` and says how it ended.

**Undo** goes back to the version that was live before the latest change, by
the same three steps. Both `client_apps.live_version_id` and the new
publication's `content_version_id` end on the old version. It is offered for
the latest change only.

**The studio's own publish** (`/api/site-publish`) reads the client's live
version and builds with it, so a new spec version does not put old hours
back. It says which version it was built with, and `record_site_publication`
records it **only while that is still what the client's site shows**. If the
client published or undid something during the build, the record is refused
(55006), the hosting is pointed back at what is live, and the site is built
again with the content that is live now; after three tries the studio is told
to try again in a moment. When the studio restores an earlier publication,
the client's content goes back to the version that publication was built
with.

**The log.** `client_changes` holds who, what, before, after and when, for
publishes, failures, invitations, removals and the switches. A trigger
refuses every update and delete; rows go only when the client is anonymised.

**The time from Publish to live** is measured on the server, from the request
arriving to the hosting answering "ready", and kept in
`client_publishes.duration_ms`, in the log, and in the server's log
(`[client-app] A client publish is live`). It has not been measured against
the real hosting yet.

## Studio OS's side

On a client's Overview, the **Client app** section (drawn only while the
switch is set on the server):

- An **owner** turns the client app on or off for the client and invites the
  client's owner by e-mail. The invitation is the first sign-in code, in the
  main language of the client's site. An owner can remove a user.
- **Owners and members** turn the client's publishing off at once, and on
  again. Signing in and looking still work.
- Everyone in the studio sees the client's users and the change log.
- A client publish appears in the client's activity ("The client changed the
  opening hours in the client app, and the site was published").

## Switching it on

Nothing here is on until all of these are done, in this order:

1. The owner approves and applies the migrations (below).
2. `CLIENT_APP_ENABLED=1` is set on the server. Unset, every address under
   `/app` and `/api/client-app` answers 404 and no Studio OS screen changes.
3. The server already has what the app also needs: the Supabase service role,
   `VERCEL_TOKEN` (and `VERCEL_TEAM_ID`), and `RESEND_API_KEY` with
   `FORM_FROM_ADDRESS` for the code e-mails. Without the mail settings no code
   can be sent, so nobody can sign in.
4. The server knows its own public address: `CLIENT_APP_ORIGIN`
   (`https://…`, the address alone), or on Vercel the project's production
   domain, which the platform sets itself (`VERCEL_PROJECT_PRODUCTION_URL`).
   It goes into the sign-in e-mails and into every site a client publishes
   (where the site's forms post), so it is never taken from a request. With
   neither set, e-mails carry the code but no link, and nothing is published
   from the app or by the nightly rebuild. `CLIENT_APP_ORIGIN` is not in the
   example env files yet: add it there when it is set.
5. For each client: a studio owner turns the client app on and invites the
   client's owner.

If the switch is set before the migrations are applied, the app still answers
404: it treats a database without its tables and functions as "off".

`CLIENT_APP_TEST_FOLDER` is for the end-to-end tests only. It writes code
e-mails and published sites to a folder, and works only with
`STUDIO_ALLOW_TEST_PROVIDER=1` against a local Supabase stack.

## Migrations

New files, applied nowhere. Apply them together and in order. `100` to `300`
are part 1; `400` to `700` are part 2; `800` to `1200` are the fixes after
the red team; `1300` on are part 3.

**The fixes are new files, not edits to `100`–`700`.** Either was allowed,
since none is applied anywhere. New files were chosen because they are right
whatever happens first: if `100`–`700` were applied before this branch is
merged, an edit to them would never run, and the holes would stay open
without anyone noticing. The cost is that a fixed function is written out
again in full; each says which lines were added.

| File | Adds |
| ---- | ---- |
| `20261203000100_client_app_sign_in.sql` | Tables `client_apps` (the switches per client), `client_users`, `client_login_codes`, `client_sessions`, `client_changes` (the append-only log). Functions for the studio (`set_client_app`, `invite_client_owner`, `remove_client_user`) and, for the server only, sign-in and staff (`request_client_login_code`, `client_sign_in`, `client_sign_out`, `client_invite_staff`, `client_remove_staff`). |
| `20261203000200_client_app_content.sql` | Tables `client_content_versions` and `client_publishes`; `client_apps.live_version_id`; two columns on `site_publications` (`started_by`, default `'studio'`, and `content_version_id`). The checks and the publish (`start_client_change`, `start_client_undo`, `finish_client_publish`, `fail_client_publish`), what the app shows (`client_app_state`), and `set_client_publishing`. Replaces `record_site_publication` (also stores the content version) and `restore_site_publication` (also moves the client's content back). |
| `20261203000300_client_app_retention.sql` | Replaces `private.anonymise_client`: anonymising a client also deletes its client-app users, sessions, codes, log and content. |
| `20261203000400_client_app_photos.sql` | The private bucket `client-photos` and the table `client_photos` (the file's measured type and size, the description, the confirmation as written, who gave it and when). `client_add_photo` and `client_photo`, for the server only. |
| `20261203000500_client_app_offers_products.sql` | The checks for `offers` and `products` (replaces `private.client_content_problem`, now with the client so a photo's owner is checked). Replaces `start_client_change` (a change keeps the other kinds; what has run out is dropped), `private.client_publish_context` (adds the photos and the shop read) and `client_app_state` (adds offers, product notes, the shop and what each change changed). Table `client_shop_reads` with `record_client_shop_read`. `client_begin_translation` (the request in the log, 40 a day) and `client_note_translation` (the note to the studio). |
| `20261203000600_client_app_photo_retention.sql` | Lets the storage purge take files from `client-photos`, and replaces `private.anonymise_client` again: anonymising a client also removes its photos (rows now, files by the purge) and its shop read. |
| `20261203000700_client_app_nightly_rebuild.sql` | Allows `client_publishes.kind = 'refresh'` and `site_publications.started_by = 'system'`. `client_refreshes_due` and `start_client_refresh`, for the server only. Replaces `private.client_publish_gate` (a rebuild is counted apart from the 20 a day), `start_client_undo` (looks past rebuilds) and `finish_client_publish` (records a rebuild as "system"; the activity line says what a client changed). |
| `20261203000800_client_app_publish_order.sql` | Replaces three functions, each with a few added lines. `record_site_publication`: takes the client's lock and records only while the content version it was built with is still live (55006). `start_client_change`: takes the client's lock before reading the live content. `finish_client_publish`: refuses when the client app or the client's publishing was turned off meanwhile (0A000). No table changes. |
| `20261203000900_client_app_code_limit.sql` | Columns `client_login_codes.code` (the code as written, while it is good), `mails`, `mailed_at`; `client_users.signed_in_at` and `placeholder`. Replaces `request_client_login_code` (one code at a time, five e-mails an hour, the fifth code lasts) and `client_sign_in` (clears a used or ended code, notes the first sign-in). |
| `20261203001000_client_app_people.sql` | The index `client_users_one_address` no longer counts placeholders. Replaces `private.add_client_user` (an unanswered staff invitation gives way), `client_invite_staff` (five a day; replaces an unanswered invitation), `invite_client_owner` and `remove_client_user` (staff leave with their owner). Adds `client_hold_staff_invitation`, for the server only, and two private helpers. |
| `20261203001100_client_app_translation_limit.sql` | Replaces `client_begin_translation`: 10 requests an hour per client, beside the 40 a day. |
| `20261203001300_client_app_lunch.sql` | No table changes. Adds `private.client_lunch_problem`. Replaces `private.client_content_problem` (knows `lunch`; a version may be 120 kB; content with nothing left in it is allowed), `private.client_content_tidy` (drops the days of lunch that are over), `private.client_content_changed`, `start_client_change` (a change may name `lunch`), `private.client_refresh_reason` (a passed day of lunch) and `client_app_state` (adds `lunch`). |
| `20261203001400_client_app_google.sql` | Table `client_google_connections` (one row per client: the encrypted refresh token, the location, how the last sending went, the posts made, the day's counts), closed to everyone. Functions for the server only: `client_google_connection`, `client_google_connect`, `client_google_choose`, `client_google_disconnect`, `client_google_use`, `client_google_note`. No existing table, function or row changes. |
| `20261203001200_client_app_codes_hashed_only.sql` | Drops `client_login_codes.code`, `mails` and `mailed_at` (added in `900`): no code is stored as written. Adds `spare_hash`. Replaces `request_client_login_code` and `client_sign_in` again. |

Existing rows of `site_publications` get `started_by = 'studio'` and no
content version. No other existing data changes.

`800` changes one function that exists today, `record_site_publication`. A
server whose client app is switched off sends no content version, and is
recorded exactly as before.

All new tables have row-level security on. Nobody has direct write access,
the service role included. Studio members read `client_apps`, `client_users`,
`client_changes`, `client_content_versions` and `client_publishes` of their
own studio; sessions and codes are readable by nobody.

## Tests

Part 2 adds: `src/server/site-builds/client-offers.test.ts` (both designs,
the unchanged build, a fixed clock for the last day and for "sold out
today", the checks, the Shopify read), `src/server/client-app/translate.test.ts`
(what a translation may add, the agent's checks, the check again at
publish), `src/server/client-app/screens.test.ts` (the script parses,
labels, escaping), `tests/db/client-app-offers.test.ts` (two clients kept
apart, the checks in the database, photos and their confirmation, the
limits, anonymising, and an offer with a photo through the request handler:
preview, publish, Share, a refused translation, Undo),
`tests/db/client-app-products.test.ts` (the Products screen and the shop
read) and `tests/db/client-app-refresh.test.ts` (the nightly rebuild).

The red team's attacks are kept as tests:
`tests/db/client-app-redteam.test.ts` and
`src/server/client-app/redteam.test.ts` (52 attacks; the 16 that got through
now pass). The fixes add `tests/db/client-app-fixes.test.ts` (invitations,
staff and their owner, the limits, a client's translations beside the
studio's runs), `src/server/client-app/fixes.test.ts` (the configured
address, a code that is not e-mailed twice), `src/lib/client-app/translation-meanings.test.ts`
(days, months and amounts), `src/lib/client-app/shopify.test.ts` (which
addresses are a shop's), and cases in `src/server/publish/publish.test.ts`
(a studio publish that a client's change crosses).

- Unit (`npx vitest run`): `src/lib/client-app/hours.test.ts` (checks,
  wording, and times as people type them, a table of cases),
  `src/server/client-app/hours-editor.test.ts` (the day rows, same as Monday,
  times read and said back, the one-tap fixes, exceptions in date order, the
  change count, and the bottom bar on every edit screen), `src/server/site-builds/client-hours.test.ts` (both designs),
  `src/server/client-app/publish.test.ts` (the order of a publish, every
  refusal, the hosting put back, and that one place calls the database's
  publish functions).
- Database (`npm run test:db`): `tests/db/client-app-sign-in.test.ts`
  (sign-in, sessions, two clients, Studio OS's functions),
  `tests/db/client-app-publish.test.ts` (the checks, one publish at a time,
  limits, Undo, the records, and the whole way through the app's own request
  handler), `tests/db/client-app-studio.test.ts` (Studio OS's side).
- End to end (`npm run test:e2e`): `tests/e2e/client-app.spec.ts`.

## Part 2: offers, products and sharing

Part 2 adds offers and news with photos, translation into the site's other
languages, a Share button, and for shop clients product notes, "sold out
today" and a read of their Shopify shop. **All of it is built,** with the nightly rebuild the owner added on 2.12.
What is not done is listed under "What is left of part 2": mainly the
browser end-to-end test, and trying it on a real phone and a real shop.

Code, beside part 1's: `src/lib/client-app/offers.ts` (offers and product
notes, their checks), `translation-check.ts` (what a translation may add),
`shopify.ts` (the read); `src/server/client-app/offers.ts` (the Offers
screen), `translate.ts`, `photos.ts`, `words-offers.ts`. Database:
migrations `20261203000400` to `700`.

### Offers and news

On **Offers** (`/app/offers`) the client sees the offers on the site now,
each with **Remove**, and a form for a new one: a title (80 characters), an
optional short text (300), a first and a last day, and an optional photo.
At most three offers that have not ended.

1. The client writes in one language: the app's own when the site has it,
   otherwise the site's main one. The form says which.
2. **Translate and preview** stores the photo, asks the translation agent
   for the site's other languages, and shows each translation beside the
   client's own text. Nothing is on the site yet.
3. **Publish** sends it through the one way to the site (below). After it,
   the screen offers **Share**.

Offers show on the home page of both designs under "Ajankohtaista" /
"Aktuellt" / "News and offers", each with its dates ("Voimassa 2.–8.12.").
Every build after an offer's last day leaves it out, and the next change
of any kind drops it from the content.

### Translation

The client's text goes through the existing translation agent
(`src/lib/agents/translate.ts`): the same request, with e-mail addresses and
phone numbers replaced by stand-ins, the same instructions, the same model
seam (`AgentModel.translateTexts`) and the same checks on the answer
(nothing empty, stand-ins kept, the length, no instruction in brackets). The
call is a run in the agents' ledger and inside the month's AI budget, like
every agent call. It is **not** one of the studio's own 30 runs an hour: the
studio's limit counts the runs its members ask for, and a client has its own
limit (below). The photo is never sent.

On top of that, the **invented-facts check**
(`src/lib/site-spec/invented-facts.ts`, used through
`translation-check.ts`): every name, number, e-mail address and web address
in a translation must be in the client's own text. A few equivalences are
allowed, each only when the client's text has the same thing: a few
holidays, places with a known name in both languages (Turku and Åbo), and a
name with or without a Finnish case ending.

**Days, months and amounts are read by what they mean**
(`src/lib/client-app/translation-meanings.ts`), not by a capital letter,
because Swedish and Finnish write them in lower case. A translation may say
a weekday, a month, a number, a dozen or a half only when the client's own
text says the same one:

- weekdays and months in any case and with their endings ("maanantaina",
  "tiistaisin", "på måndag", "söndagsbrunch", "joulukuussa", "i januari");
- numbers in words in the three languages, Finnish with its case endings and
  above ten too ("kahdenkymmenen", "viidelletoista"), Swedish compounds
  ("tjugofem"); "tusina", "dussin" and "dozen" are twelve;
- a number in words and the same number in digits are the same thing, but
  **digits are compared as written**: "40" is not "040", the start of a
  phone number;
- "puoli", "halv" and "half" only when the client's text has a half too.

**A language whose translation does not pass is left out:** the offer is
not shown in that language, the client is told on the preview, and the
studio gets a note in the client's activity with the reason in the change
log (`translation.left_out`).

The preview carries the translations to the publish in the form's hidden
fields, so **the publish runs the check again** on every offer
(`safeOffer` in `publishClientContent`) and drops what does not pass,
whatever the fields say.

Limits: 10 translation requests an hour and 40 a day per client. Each
request is written to the change log with who asked
(`translation.requested`).

What the check does not catch: a single unknown word with a capital at the
very start of a sentence is not treated as a name (a translation's first
word always differs); words for a day that are not a weekday ("tänään",
"i morgon", "arkisin"); loose amounts ("pari", "några", "double"); and a
translation that says something untrue without any name, day or number. It
only runs in tests with a stand-in for the model; it has not been tried on
real translations, so how often it refuses a good one is not known. The new
pass refuses more than before (every weekday, month and number word must be
the client's own), so that number will have gone up.

### Photos

A photo is uploaded with the offer. The server reads its bytes with the
same reader the studio's uploads go through (`inspectImage`): a well-formed
JPEG, PNG or WebP, at most 3 MB, 200 to 2560 pixels a side. The file name
and the type the browser declares are not trusted. That reader looks at a
file's outer structure, so the picture step then **reads the whole picture**
(`readablePicture`), and a file it cannot read is not stored: "The photo
could not be read, so it was not saved. Choose another photo, or save this
one again as a JPEG." The photo needs a short
description (160 characters), which becomes the alternative text and is
translated like the texts, and a tick: "I have the right to use this photo,
and the people in it agreed". **That sentence is stored as written, with
who ticked it and when** (`client_photos.consent`, `consented_by`,
`consented_at`, and the change log).

The page's script makes a phone's photo smaller before it is sent (at most
2000 pixels, JPEG), because the hosting takes about 4.5 MB per request.
Without scripts a large photo is refused in words. When the site is built
the photo becomes WebP at the site's widths, by the existing picture step.
**Nothing from the client app is published as uploaded:** if a build cannot
read a photo, it leaves the photo out with a warning and shows its place
without it. (The studio's own images are still copied as uploaded when the
picture step cannot read them; that is a studio member's own file.)

Files are in the private bucket `client-photos`. A photo is shown in the
app only to its own client's signed-in users (`/app/photo/<id>`). 30 photos
a day per client.

### Share

After an offer is published, the Offers screen shows **Share** with the
text and the site's link ready. On a phone whose browser has a share sheet
(`navigator.share`) the button opens it, with the photo when the browser
allows files. Otherwise, and beside it, **Copy the text** and the link.
Without scripts the text and the link are on the page to copy by hand.
There is no Instagram or Meta connection. **Not tried on a real phone:**
whether an iPhone's home-screen app shares the photo file, and what
Instagram does with the text.

### The one way to publish, with the new kinds

Still `start_client_change` → build → `finish_client_publish`. What changed:

- **A change names only the kind it changes** (`hours`, `offers` or
  `products`). The database keeps the other kinds from the version that is
  live, so changing the hours cannot lose an offer.
- **The database repeats the checks** on offers and product notes: only the
  known fields, real dates in order, not more than a year ahead, at most
  three offers, the lengths, no `<`, `>`, control or invisible characters,
  a description for every photo, "sold out" for today only, and **every
  photo must be the same client's**.
- **What has run out is dropped** from the new version: offers whose last
  day has passed, and "sold out" marks of earlier days.
- Undo works as before and puts back all kinds as they were.
- The studio's own publish (`/api/site-publish`) builds with the client's
  offers, photos and the last shop read too.

### Products and Shopify

For a client whose site has a shop, Home has **Products**
(`/app/products`). A client without a shop has no such screen (404).

- Each product the site sells is listed with **the shop's own price and
  stock, shown and never changed here**. The shop is read when the screen
  opens and again just before a publish (`readShopify`): its public
  product list (`https://<shop>/products.json`) and its currency
  (`/meta.json`), with GET requests and no key. Nothing in the app writes
  to a shop, and no request field for a price or stock is read.
- **Only a shop's public address is asked.** The address must be a public
  host name (`isShopDomain`): never an IP address, however it is written,
  and never a name inside a network (`.internal`, `.local` and the like). A
  redirect fails the read; it is not followed. Before the request the name
  is looked up, and the shop is read only when every address it has is a
  public one. So **the spec must name the shop's main domain**: a shop
  address that redirects to another is not read, and the last read stands.
- At build time the shop's price and "can be bought" win over the spec's
  for the variants the shop knows, matched by the variant number the buy
  links use. Prices are used only for a shop in euros, and only for the
  shop the spec names. `client_shop_reads` keeps the last read; when the
  shop cannot be read, the last read stands.
- **Sold out today** marks every size of the product sold out on the site
  for that day (`soldOutOn`), and **Back in stock** takes the mark away.
  Both publish at once. The mark ends at midnight in Finland: every build
  from then on leaves it out, and the nightly rebuild publishes the site
  without it the next morning.
- **The client's own short text and photo** for a product replace the
  product's first paragraph and picture on its page. They go through the
  same steps as an offer: photo with description and confirmation,
  translation with the checks, a look before publishing, then Share. A
  language without a safe translation keeps the product's original text.
  Leaving both empty takes the client's own away again.

**The Shopify fixtures are not recordings.** `shopify.fixtures.ts` is
written by hand in the shape of Shopify's public product JSON, with
invented TEST products. No development store exists yet, so the read has
never run against a live shop. Before it is relied on, check against a real
store: the field names, that `price` includes VAT as the site states, that
`/meta.json` gives the currency, and how a shop behind its own domain
answers.

### The nightly rebuild

The owner decided on 2.12 that a site is rebuilt by itself when a client's
dated content has passed. Before, "Suljettu 24.–26.12." stayed on the site
until someone pressed Publish.

- **When:** in the daily job (`/api/reminders/daily`, 05:00 UTC, so 7 or 8
  in the morning in Finland), behind `CLIENT_APP_ENABLED`. Unset, the job
  does nothing here.
- **Who:** only a client with the client app on and its publishing on, with
  exactly one live site. A client without the app is never listed and
  `start_client_refresh` refuses it.
- **What counts:** an opening-hours exception, an offer, or a "sold out
  today" mark whose last day is on or after the day the live site was built
  and before today (days in Finland). If nothing like that passed, the site
  is not touched, however old it is.
- **How:** the same checked way as a client's change. The database opens the
  publish (`start_client_refresh`), the server builds from the live spec
  version and the content through `publishClientContent`, and
  `finish_client_publish` records it with `started_by = 'system'` and a
  `site.refreshed` entry in the change log, plus a line in the client's
  activity. Ended offers and old "sold out" marks are dropped from the
  content; when only an hours exception passed, the content version stays
  the same and the build leaves the exception out.
- **Limits:** once a day per client. It does not count towards the client's
  20 changes a day, and those do not stop it. At most 50 clients a run, and
  a run stops starting new ones after 200 seconds.
- **If it fails:** the publish is closed with the reason (`publish.failed`
  in the log), the hosting is pointed back if the deployment got that far,
  and the live site stays. It is tried again on the next run, three times a
  day at most. Nobody is e-mailed about a failure.
- The client's Undo looks past a nightly rebuild to their own latest change.

Code: `src/server/client-app/refresh.ts`, `runClientRefresh` in `store.ts`,
migration `20261203000700`. Tests: `src/server/client-app/publish.test.ts`
and `tests/db/client-app-refresh.test.ts`, which moves the clock by making a
site look as if it was built some days ago.

Know this before switching it on: **any rebuild draws the site with the
design code the server has that day.** That is already true of every
client publish since part 1. With the nightly rebuild a site can be redrawn
without anyone pressing a button, so a change to a design system reaches
such a site the next time its dated content passes.

### What is left of part 2

1. **A real shop.** The Shopify read has only run against hand-written
   fixtures (above). Try it against a development store before a client
   relies on it.
2. **Run what could not be run where it was written** (a machine without
   Docker, so no local Supabase):
   - the end-to-end test of an offer in `tests/e2e/client-app.spec.ts` has
     never run; CI is its first run;
   - the database tests ran on a plain Postgres through a stand-in for
     supabase-js, which has no Storage rules, so "the photos' files are
     closed to everyone but the server" in
     `tests/db/client-app-offers.test.ts` has never passed anywhere yet;
   - the screens were not opened in a browser. A test parses the page's
     script and checks labels, but nobody has looked at the Offers and
     Products screens or run axe on them.
3. **People is still its own screen,** so a shop client's owner has six
   (sign-in, Home, Opening hours, Offers, Products, People). Fold it into
   Home to keep to five.
4. Not tried on a real phone: the photo made smaller in the browser, and
   Share.

## Part 3: the lunch menu and Google

Part 3 adds the lunch menu for cafés and restaurants, and the connection to
Google Business Profile: the opening hours to Google, an offer as a Google
post, and the reviews to read. **All of it is built.** The Google part sits
behind its own switch and **has never talked to Google**: no real Google
account exists yet, so it is tested against answers written by hand from
Google's documentation. See [Google Business Profile](#google-business-profile).

### The lunch menu

For a client whose site's spec says it is a café or restaurant
(`strategy.industry` is `cafe_restaurant`), Home has **Lunch menu**
(`/app/lunch`). Any other client has no such screen (404), unless a lunch is
already on its site.

1. **One field per day, one dish per line**, the way lunch lists are written:
   `Lohikeitto L, G 12,90`. The marks and the price are read off the end of
   the line (`parseDish` in `src/lib/client-app/lunch.ts`), in either order.
   Marks are `L`, `VL`, `G`, `M`, `VE`, `VEG`, in capital letters only. A
   price needs cents or a euro sign (`12,90`, `12 €`); a number alone stays in
   the name ("Pizza 4"), and so does a letter after a number ("Pihvi 200 G" is
   a weight, not "gluten-free").
2. **The days offered** are today to this week's Sunday, and from Friday on
   the whole of next week too. At most 8 dishes a day and 14 days.
3. **Translate and preview** shows how every line was read (name, marks,
   price) in the client's language and in each other language of the site.
   Nothing is on the site yet.
4. **Publish** sends it through the one way to the site. After it, the screen
   offers **Share** with today's lunch as text and the site's link.

Emptying every field and publishing takes the lunch off the site.

**Translation** goes through the same agent, checks and limits as offers.
Two things differ, because a lunch is a list and not one text:

- **Each dish stands or falls by itself** (`each` in `translate.ts`). A dish
  whose translation adds a name or a number is **shown in the client's own
  words in that language**; the rest of the list is translated. The client is
  told on the preview, and the studio gets the same note as for an offer.
  (An offer without a safe translation is left out of that language; a lunch
  list with a dish missing would be wrong, and the client's own words say
  nothing they did not write.)
- **Only new dishes are sent.** A dish that is on the list already keeps its
  translation, so changing Wednesday does not translate the week again, and
  a list that only loses dishes uses no translation request at all.

The publish runs the check again on every dish (`safeLunch`), whatever the
form's hidden field says.

**On the site** the lunch is drawn from today on, each day under its name
("Maanantai 7.12.", "Måndag 7.12", "Monday 7 Dec"), each dish with its marks
and price ("12,90 €"; in English "€12.90"), and under the list what the marks
that are used mean ("L = laktoositon, G = gluteeniton").

- **Company design:** at the top of the menu page when the site has one,
  otherwise on the home page after the offers.
- **Association design:** on the home page after the offers.

The lunch's styles are added to the stylesheet only when a lunch is shown.
**A site without a lunch builds byte for byte as before**
(`src/server/site-builds/client-lunch.test.ts` compares them, for a site
with and without a menu page).

**Each day drops off after its day.** Every build leaves out the days before
today (in Finland). The nightly rebuild counts a passed day of lunch as a
reason to rebuild (`client_refresh_reason` returns `lunch`), so Monday's
lunch is off the site on Tuesday morning, and the passed days are dropped
from the content. As with offers, between midnight and the morning run
yesterday's lunch is still on the site.

**The database repeats the checks** (`private.client_lunch_problem`): only
the known fields, real dates in order from today to 13 days ahead, one entry
per day, one to eight dishes, names of at most 80 characters without `<`, `>`
or invisible characters, known marks each once, a price that is a whole
number of cents up to 999,99 €.

Code: `src/lib/client-app/lunch.ts` (the lunch, its checks and wording),
`src/server/client-app/lunch.ts` (the screen), `words-lunch.ts`,
`design-systems/services/lunch-styles.ts`, `Lunch` in
`design-systems/services/pages.tsx`, `clientLunchHtml` in
`design-systems/association/index.ts`. Migration `20261203001300`.

Tests: `src/lib/client-app/lunch.test.ts` (reading a line, the checks, the
days, the wording), `src/server/site-builds/client-lunch.test.ts` (both
designs, the unchanged build, a fixed clock), `src/server/client-app/lunch.test.ts`
(the screen through the request handler), `tests/db/client-app-lunch.test.ts`
(two clients kept apart, the database's checks, the nightly rebuild, and a
week's lunch through the request handler: preview, publish, the site in both
languages, taking it away, Undo).

### Google Business Profile

Behind its own switch, `CLIENT_APP_GOOGLE_ENABLED`, off by default.

| The switch | What the app does |
| ---------- | ----------------- |
| Unset | Nothing of Google exists: no screen, no link, no request to Google, and the database is asked nothing about Google. Home still shows the old reminder "Remember Google too" after a publish. |
| Set, but the Google client id, secret or token key is missing | The owner has a **Google** screen that says "coming soon". Nothing else. |
| Set, with all three | Everything below. |

**Connecting** (`/app/google`, the owner only; staff have no such screen).
The owner presses **Connect Google**, is sent to Google, signs in with the
account of the business's profile and gives the one right the app asks for,
`https://www.googleapis.com/auth/business.manage`. Google has no narrower
right for a Business Profile. Back in the app:

- a profile with **one location** is chosen by itself;
- with **several**, the owner picks one from the list Google gives. Only a
  location Google lists for the connected account can be chosen, under the
  name Google gives it; a form's own value is never trusted.
- **Disconnect** deletes the stored token and tells Google to forget the
  access (`oauth2.googleapis.com/revoke`). What is on Google already stays.

**Hours to Google.** After a client (owner or staff) publishes opening
hours, "Closed today" or an Undo, the hours that are now live are sent to
the profile with `locations.patch`, naming only `regularHours` and
`specialHours` (`updateMask`). One way: nothing is read back.

- An exception of several days becomes **one special period per day**:
  Google allows a special period to end at most one day after it starts.
  Days that are over are left out. At most 400 special days are sent.
- **The app's exceptions replace every special hour on the profile**,
  including any the owner typed into Google. The Google screen says so.
- The exception's own note never goes to Google.
- **It comes after the website publish and is no part of it.** Whatever
  Google answers, or if it does not answer (ten seconds a request), the site
  is published and the client is told "published". The publish path
  (`publish.ts`) does not know Google exists.
- Home then shows **"Aukioloajat lähetetty Googleen ✓"** with the time, or
  "the hours did not reach Google; your site is updated" with a button
  **Send to Google again**. Why, in words: the connection has stopped
  working, Google did not allow it, did not find the location, did not accept
  the details, is busy, did not answer, or the day's limit is used.
- Each sending is **in the change log**: `google.hours_sent`, or
  `google.hours_failed` with Google's own short message.
- When Google refuses the refresh token itself (the owner took the access
  back), the connection is marked as not working, nothing more is sent, and
  Home tells everyone; the owner connects again.

**Offers to Google.** With Google connected, the offer's preview has a tick
**Publish on Google too**, not ticked by itself. Ticked, the offer is
published on the site as always and then created as a Google post
(`localPosts`, topic type `EVENT`): the title, the text (or the title again),
the first day from 00:00 to the last day at 23:59, the language, and a
"Learn more" button to the site. In the client's own words, never a
translation. **The photo is not sent.** The post is made after the answer,
once the site is live (see [The publish journey](#the-publish-journey)), so
its result is no longer a note on the page: the offer's row on the Offers
screen says "myös Googlessa" when the post was made, and says nothing when it
was not (the failure is in the log as `google.post_failed`). Telling the client
that a post did not go needs the database to hand the last post's result to
the app; that is not built.
Removing the offer from the site deletes the post the app made
(`google.post_removed`).

**Reviews** (`/app/reviews`, owner and staff, only with a location chosen):
the ten latest reviews with the reviewer's name as Google shows it, the
stars, the text, the date and whether the business has answered, the
profile's average and count, and a link **Answer on Google**. They are
fetched when the screen opens and **never stored or logged**: a review names
a person. The reviewer's picture is not shown. Replying from the app is not
built.

#### The token

- Google's **refresh token is encrypted on the server** before the database
  sees it (AES-256-GCM, key `CLIENT_APP_GOOGLE_TOKEN_KEY`), with the
  client's id as part of what is authenticated. **A row copied to another
  client does not open**, is never used to ask Google anything, and is
  marked as not working.
- **No access token is kept.** One is fetched for each use and dropped.
- **No token reaches a browser or the log.** Screens are drawn from a status
  that has no token in it; tests search every page, redirect and cookie of a
  whole connect-publish-disconnect run for the tokens, the secret, the code
  and the sealed value.
- The table `client_google_connections` is **closed to everyone, the service
  role and the studio's members included**. Only six functions reach it.
  Each takes the client user's session token and finds the client itself, as
  everywhere in the client app; none takes a client id. Connect, choose and
  disconnect are the owner's alone, in the database too.
- The `state` that goes to Google and back is signed for **the session it
  was made in** and ten minutes. Someone who starts connecting with their
  own Google account cannot finish it in an owner's session.
- The app's address in the redirect is the configured one
  (`CLIENT_APP_ORIGIN`), never the request's.
- Limits per client and day: 60 requests sent, 300 read.
- Anonymising a client removes the row (it goes with `client_apps`).
  **Google is not told then**; the access stays listed in the owner's Google
  account until they remove it, but nobody holds the token any more.
- **Changing `CLIENT_APP_GOOGLE_TOKEN_KEY` breaks every connection**: each
  owner must connect again.

#### Switching Google on

After the steps under [Switching it on](#switching-it-on):

1. Google grants the studio access to the Business Profile APIs (applied
   for; see `prereqs` below). Until then every request is refused by quota.
2. In the studio's Google Cloud project: an OAuth client of type "web
   application" with the redirect address
   `<CLIENT_APP_ORIGIN>/app/google/callback`, and the Business Profile APIs
   enabled.
3. The owner approves and applies migration `20261203001400`.
4. On the server: `CLIENT_APP_GOOGLE_ENABLED=1`,
   `CLIENT_APP_GOOGLE_CLIENT_ID`, `CLIENT_APP_GOOGLE_CLIENT_SECRET`, and
   `CLIENT_APP_GOOGLE_TOKEN_KEY` (32 random bytes, as 64 hex characters or as
   base64; `openssl rand -hex 32`). None is in the example env files yet.

If the switch is set before the migration is applied, the app works as
without Google.

#### Google's documentation, and what was not checked

Every request follows these pages, read on 3.12.2026:

| What | Page |
| ---- | ---- |
| OAuth for a web server (the two endpoints, `access_type=offline`, `prompt=consent`, `state`, revoke, `invalid_grant`) | https://developers.google.com/identity/protocols/oauth2/web-server |
| The accounts of the signed-in user | https://developers.google.com/my-business/reference/accountmanagement/rest/v1/accounts/list |
| An account's locations (`readMask` is required) | https://developers.google.com/my-business/reference/businessinformation/rest/v1/accounts.locations/list |
| `regularHours`, `specialHours`, `TimePeriod`, `SpecialHourPeriod` | https://developers.google.com/my-business/reference/businessinformation/rest/v1/accounts.locations |
| `locations.patch` and `updateMask` | https://developers.google.com/my-business/reference/businessinformation/rest/v1/locations/patch |
| `LocalPost`, its topic types, `LocalPostEvent`, `TimeInterval`, `CallToAction` | https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts |
| Creating a post | https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts/create |
| `Review`, `Reviewer`, `StarRating`, `ReviewReply` | https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews |
| Listing reviews (`pageSize` at most 50, `orderBy`) | https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews/list |
| Getting access to the APIs | https://developers.google.com/my-business/content/prereqs |

**The Google answers in the tests are not recordings.**
`src/server/client-app/google.fixtures.ts` is written by hand in the shapes
those pages document. Before a client relies on it, try against a real
profile. Not known until then:

- whether Google's sign-in lets outside users through for this right without
  a review of the consent screen (the research found a report that it did
  not);
- the lengths a post's title and text may have. The reference states none;
  the app cuts at 58 and 1500, the lengths Google's own editor has held to;
- whether an `EVENT` post that starts on an earlier day, or runs 00:00 to
  23:59, is accepted as written;
- what `regularHours` with no periods (a week with every day closed) does;
- the fields of `Date` and `DayOfWeek` are from the standard Google types
  the pages link to (`year`, `month`, `day`; `MONDAY` to `SUNDAY`), not
  written out on the pages read;
- the exact wording and status of Google's errors. The app maps by HTTP
  status (401, 403, 404, 400, 429) and reads `invalid_grant` from the token
  endpoint.

Code: `src/lib/client-app/google.ts` (what is said to Google, pure),
`src/server/client-app/google.ts` (the requests, the token, the state),
`google-pages.ts`, `words-google.ts`, `clientAppGoogle` in `store.ts`.
Migration `20261203001400`.

Tests: `src/lib/client-app/google.test.ts`,
`src/server/client-app/google.test.ts` (every request against the documented
shape; the token and the state; another client's row),
`google-app.test.ts` (the request handler: the switch off, "coming soon",
the owner alone, a publish whatever Google answers, no token in anything a
browser gets), `redteam-part3.test.ts` (part 3 attacked by its builder), and
`tests/db/client-app-google.test.ts` (the table closed to everyone, two
clients kept apart, owner only, the limits, the log, anonymising, and the
whole way through the request handler).

### The app's look (3 December)

The screens follow one design plan, made with the owner's frontend-design guide. Only the client app's own screens use it; Studio OS's interface is not changed.
- **Who and what for:** a café or shop owner on the phone at the counter, making today's reality true on the site in under a minute.
- **The one bold thing:** the door sign on Home. Today's state is large on a filled block, pine when open and ink when closed. It is never red, because a closed Monday is normal.
- **Everything else is quiet:** white paper, hairlines between the menu rows instead of three heavy buttons, and one filled button (pine) per screen.
- **Type:** the system's rounded face (`ui-rounded`, SF Pro Rounded on iPhone), with nothing downloaded, and tabular numbers.
- **No template tells:** no metadata joined with a middle dot on Home, and a drawn chevron instead of an arrow in the back link.
- **Left as it is:** the data lines in products and reviews keep their "·", which the tests read. (The lunch preview and the offers list no longer have one; see below.)

### Design v2: Home's state lines, offers, lunch and mistakes

From design plan v2 (`proof/out/kundapp-plan-2026-12-02/designplan-app-v2.md`): High item 5 and the medium items for offers, lunch and errors. Code: `home-menu.ts`, `words-home.ts`, `content-styles.ts` (its own style block beside the base styles), and changes in `offers.ts`, `lunch.ts`, `app.ts` and the words.

- **Home's menu rows say what is in them now**, on a quieter line under the name, read from the app's state only (`menuStates`). The link's name is the row's name and the line after a comma ("Aukioloajat, 2 poikkeusta").

  | Row | Nought | One | More |
  | --- | ------ | --- | ---- |
  | Opening hours: exceptions not over | Ei poikkeuksia | 1 poikkeus | 2 poikkeusta |
  | Offers and news: not ended, coming ones too, as the site shows them | Ei tarjouksia nyt | 1 näkyy nyt | 2 näkyy nyt |
  | Lunch menu: days from today on | Lista on tyhjä | 1 päivä listalla | 3 päivää listalla |
  | Products: marked sold out today; else none of its sizes can be bought in the shop's last read | Kaikki saatavilla (while the shop has not been read: Mitään ei ole merkitty loppuneeksi) | 1 loppu tänään (or 1 loppu Shopifyssa) | 2 loppu tänään |
  | People (owner only) | Vain sinä | Sinä ja 1 työntekijä | (one member of staff at most) |

  The opening-hours row counts exceptions instead of repeating the week or today: the door sign and the week card show both just above the menu.
- **Unfinished drafts are not shown on Home.** Nothing keeps a draft: the offers and lunch previews carry what was typed in the page's hidden fields, and the database keeps only published versions. Showing one would need storage this work did not add.
- **The offers and lunch previews are their own step.** The heading names it ("Tarkista ennen julkaisua"), the way back to the form with everything typed ("Muuta tekstiä", "Muuta listaa") sits where the back link is, and the one action, "Näyttää hyvältä, julkaise", is the last thing on the page: the bottom bar's button, with "Tarkistetaan muutosta…" said in the bar while the checks run; the answer is the status screen, like every publish (see [The publish journey](#the-publish-journey)). The edit step's action ("Käännä ja esikatsele", or "Tarkista ennen julkaisua" on a site in one language) is its bar's. An empty lunch list says what publishing does ("Poista lounaslista sivustolta"). An offer's first day is today and its fields come in the order title, text, dates, photo (as before). Share shows only for an offer that is in what the site shows.
- **Lunch: "Kopioi maanantain ruoat".** Each day after the first has a button that adds the day before's dishes. It never removes what is typed and adds each dish once. A small script does it at once and shows the button only while the day before has dishes; without the script the button posts the form to `/app/lunch/copy`, which does the same and focuses that day. Today's field has no such button: yesterday's lunch is usually gone from the content by the time the café writes today's (the nightly rebuild drops past days).
- **Lunch preview: the diet marks are chips** that say what each mark means in the app's language ("L laktoositon"), on the client's own list. Marks written in small letters, which `parseDish` leaves in the name ("Broileripasta l, g"), are named under the dish, with a one-tap fix ("Korjaa merkinnät isoiksi kirjaimiksi") that writes them in capitals and shows the preview again.
- **Mistakes say what happened and what to do**, never "invalid" and never "reload the page", next to the field they are about, and every screen keeps what was typed: the offer form (each mistake beside its field), a dish's mistake by its line ("Rivi 3: …"), a photo that was not saved (and why, so the person knows to pick it again), and the e-mail field on sign-in and People. Before an offer with a photo is sent, a missing description or confirmation is said with the photo still picked; without scripts the server's refusal says it. The opening hours' own mistakes are left to the hours editor's rework.
- **Tests:** `home-menu.test.ts`, `offers-step.test.ts`, `error-words.test.ts`, and new cases in `lunch.test.ts` and `src/lib/client-app/lunch.test.ts`.

### What is left of part 3

1. **Google has never been on the other end.** See the list above.
2. **A Google post has no photo.** The site's copy of the photo is WebP, and
   whether Google takes that is not known.
3. **Replying to a review from the app** waits, as the build base says.
4. **Studio OS does not show whether a client has connected Google**, other
   than as lines in the client app's change log (`google.connected` and so
   on).
5. **An Undo back to the spec's own hours** sends the week the site's text says (read as the hours form reads it). When that text cannot be read, nothing is sent, and Google keeps the hours it was last sent.
6. **An offer published again with the tick replaces its earlier post.** The earlier post is deleted first, then one new post is made. When Google will not delete the earlier one, no new post is made, so there is never more than one post per offer.
7. **A connection goes with the owner who made it.** When the studio names a new owner or removes the owner, a trigger on `client_users` deletes the connection, token included, and logs `google.disconnected` with the reason `owner_removed`. The new owner sees "not connected" and connects their own. The token is not revoked at Google from the database, which cannot open it; the former owner can take the access back in their Google account.
8. **Nobody has looked at these screens on a real phone.** They were looked
   at once in a desktop Chrome at phone width (the lunch on a café site, and
   the Lunch, Google, Reviews and Home screens), with no sideways scroll.
   axe was not run on them.
9. **The activity line in Studio OS says "their content"** for a lunch
   change, not "the lunch menu": `finish_client_publish` was left as it is.
10. **The end-to-end test covers the lunch** (a café writes today's dishes, sees the translation, publishes in both languages and undoes it), **but not Google**, which has no stand-in in the e2e stack.
11. **An owner of a café now has up to eight screens** (sign-in, Home,
    Opening hours, Offers, Lunch, Google, Reviews, People). The aim of five
    is further away.

## Fixes after the red team

The red team's report is its two test files; sixteen attacks got through.
All sixteen are closed. In the order they were ranked:

| # | The hole | The fix | Where |
| - | -------- | ------- | ----- |
| 1 | A studio publish that crossed a client's change put stale or undone content on the live site. | The record is refused unless the site was built with the content that is live; the server points the hosting back and builds again. | `record_site_publication` (migration `800`), `publishSite` in `src/server/publish/publish.ts`, `/api/site-publish` |
| 2 | A stranger who asked for five codes an hour kept the owner from signing in. | Asking sends nothing while the e-mailed code is good, so it uses nothing up. E-mails are limited, not requests. Only hashes are stored. | `request_client_login_code` (migrations `900`, then `1200`) |
| 3 | A change read the live content before it had the client's lock. | The lock comes first. | `start_client_change` (migration `800`) |
| 4 | The translation check missed weekdays, months, Finnish numbers with endings, a dozen, a half, and leading zeros. | Days, months and amounts are read by what they mean. | `src/lib/client-app/translation-meanings.ts`, `translation-check.ts` |
| 5 | A file that is not a picture, in a JPEG or PNG shell, was published as uploaded. | Refused at upload with its own message; left out at build. | `store.ts` `addPhoto`, `readablePicture` in `src/server/site-builds/images.ts`, `build.ts` |
| 6 | An open publish landed after the studio turned publishing or the app off. | The switches are looked at again when the publish is recorded. | `finish_client_publish` (migration `800`) |
| 7 | "Invite staff" told whether an address was another client's user, and could hold an address. | Such an invitation looks like any other and is nobody's user; an unanswered invitation gives way. | migration `1000`, `store.ts` `inviteStaff` |
| 8 | The Shopify read followed redirects and took IP addresses. | Public host names only, no redirects, and the name must lead to public addresses. | `src/lib/client-app/shopify.ts` |
| 9 | `/app?refused=constructor` crashed Home, Offers and Products. | The value is looked up among the known reasons' own names only. | `refusal` in `pages.ts` |

And four things the red team read but did not prove, each with a test now:

- The sign-in e-mail's link, and the address a published site's forms post
  to, come from configuration (`config.ts` `clientAppOrigin`), not from the
  request's Host header.
- A client's translations have their own limit and are not counted in the
  studio's 30 agent runs an hour (migration `1100`,
  `supabase-intake-store.ts` `runsSince`).
- Staff leave with the owner who invited them (migration `1000`).
- Five invitations a day per client (migration `1000`).

### Still open

1. **Wrong guesses can still close an address for an hour.** Asking no
   longer locks anyone out, but 25 wrong tries in an hour (five codes, five
   tries each) use up the hour's five e-mails, and the owner then gets no
   new code until the hour has passed. Each of those codes is also e-mailed
   to the owner. The red team's own passing test pins this ("gets 25 guesses
   an hour at one address and no more"), so it was left. Closing it needs
   codes that wrong tries cannot end (longer ones), or something that tells
   the owner's device from a stranger's.
2. **A stranger can make an address get five code e-mails an hour**, by
   asking every ten minutes. That is the same as before.
3. **A shop's name could change where it leads between the look-up and the
   request.** The check and the request each look the name up. Only the
   studio writes a shop's address, so a client cannot choose it.
4. **The spec still takes an IP address as a shop's address**
   (`SHOP_DOMAIN` in `src/lib/site-spec/schema.ts`, outside the client app).
   The read refuses it; the site's buy links would still use it.
5. **An unanswered staff invitation holds its address against another
   client's staff invitation for 14 days**, and against another studio's
   owner invitation not at all. An owner invitation from a studio holds its
   address until the studio removes it.
6. **Studio OS lists a placeholder like any staff member.** Marking it would
   tell the studio that the address signs in elsewhere.
7. **With the client app switched off on the server**, a studio publish
   draws no client content and records none, as before the fixes, while
   `client_apps.live_version_id` stays. The app and the site then disagree
   until the client publishes again.
8. **Nobody outside the tests has run the fixes.** The database tests ran on
   a plain Postgres through a stand-in for supabase-js; CI is their first
   run on a real Supabase stack. The end-to-end test was changed (the
   invitation's code is used to sign in; the photo is a real picture) and
   has not been run.

## Not built

- Everything listed under "What is left of part 2" and "Still open" above.
- Everything listed under "What is left of part 3".
- Instagram posting, push notifications, billing, native apps.
- **A site is rebuilt once a day, not at midnight.** Between midnight and the
  morning run, a line whose last day was yesterday is still on the site,
  and a product marked "sold out today" cannot be bought until the run.
- Review links and previews in Studio OS still show the spec's own hours, not
  the client's. Only publishing merges them.
- A "this is how it will look" preview before publishing.
- An e-mail to the studio when a client reaches a limit or a publish fails
  (both are in the change log).

## Choices made

Where the build base left a question open, the simplest answer for a café
owner was chosen:

- **English times are written `Tue–Sat 7–15`,** not `7 am–3 pm`: that is what
  the existing sites and the site-draft instructions use.
- **One opening and one closing time per day.** No lunch breaks, and no
  closing after midnight (closing must be later than opening on the same day).
- **The exception's note is not shown on the site.** It is written in one
  language and sites are in several; translating free text is out of scope.
- **A site shows at most three exceptions,** the nearest first, each on its
  own short line.
- **An exception may start at most a year ahead** and last at most a year, so
  its dates read clearly without a year. Two exceptions may not share a day.
- **One e-mail address belongs to one client.** Signing in then needs nothing
  but the address.
- **One owner and at most one staff member per client.** Inviting a new owner
  from Studio OS replaces the old one, who is signed out, and their staff
  member with them.
- **Undo is one step,** for the latest change only, and an Undo is not itself
  undone. To go further back the client changes the hours again.
- **Every started publish counts towards the 20 a day,** failed ones and
  Undo too.
- **The first time, the week is read from the site's own text** when it is in
  the usual form ("Ti–La 7–15"). If it cannot be read with certainty, the
  week starts closed and the client fills it in once.
- **"Closed today"** adds an exception for today and publishes at once.
- **A client with no live site, or with more than one, cannot publish** from
  the app. The app says the site is not published yet.
- **Turning the client app off for a client does not end its sessions for
  good:** they stop working at once and work again if it is turned back on
  within their 60 days. Removing a user ends that user's sessions for good.
- **A publish left open for ten minutes is treated as cut off** and closed,
  so a crashed request cannot block the client. A request, with the work
  after its answer, may run for five minutes at most (`maxDuration`); the
  status screen calls a publish still open after 330 seconds stopped.
- **The app's language is kept in a cookie** on the device, not in the
  database. Before a person has chosen, the code e-mail follows the language
  of the page they asked from; an invitation from Studio OS follows the main
  language of the client's site.
- **The app's screens are server-rendered HTML,** like the client portal,
  rather than React pages: the root layout belongs to Studio OS's signed-in
  shell.

### Part 2

Made so far, with the build. The ones marked "planned" are decided but not
built.

- **An offer is shown from the day it is published,** with its dates, even
  when its first day is later. A site is not rebuilt at midnight, so an
  offer hidden until its first day would never appear by itself.
- **At most three offers that have not ended,** coming ones included.
- **An offer's short text is optional;** the title alone is enough.
- **An offer or a product text is one paragraph:** no line breaks.
- **A language without a safe translation is left out for that offer,** not
  shown in the client's own language instead.
- **A photo's description is translated like the texts,** since it becomes
  the alternative text in each language.
- **A product note belongs to the spec's product,** by its id, and shows on
  every size of it. "Sold out today" marks the whole product.
- **The shop's price is shown only for a shop in euros,** and stock is
  shown whatever the currency.
- **Offers sit on the home page only,** after the first section and before
  the shop's products.
- **Pressing "Translate and preview" is the client's own request for AI
  translation,** recorded in the change log with who and when, instead of a
  separate tick. The form says that AI translates and that the photo is not
  sent. The owner may prefer a stored tick.
- **The client sees the translations but does not edit them.**
- **Weekdays, months, common holidays and places with an official name in
  both languages** do not count as invented when the client's text has the
  same one. Anything else new is refused, so some good translations will be
  left out.
- **An offer is published at once from the preview;** there is no saved
  draft. Leaving the preview loses the text but keeps the stored photo.
- **An offer cannot be edited, only removed and written again.**
- **The photo's confirmation is one tick for both things** (the right to
  use it, and the people in it), in the app's language, stored as shown.
- **A photo that is no longer used is kept** until the client is
  anonymised; there is no "delete photo".
- **Share gives the site's home page as the link,** and the client's own
  text, never a translation.
- **An empty change publishes only when something has run out.**
- **The nightly rebuild runs with the morning job,** not at midnight, and
  at most once a day per client.
- **A failed nightly rebuild is only logged;** nobody is e-mailed.
- **A site built before the content's date passed is the only trigger.** A
  shop's changed price or stock does not start a rebuild.
- **"Sold out today" publishes at once,** like "Closed today".
- **The shop is read when the Products screen opens and before a publish,**
  not every hour. A price changed in Shopify reaches the site at the next
  publish or nightly rebuild of that client, not by itself.
- **A product not found in the shop keeps the spec's price and stock,** and
  the screen says it was not found.
- **Share for a product gives the site's home page as the link,** not the
  product's own page.

### Part 3

- **Who has the Lunch screen is read from the site's spec:** its industry is
  "café or restaurant". There is no switch per client. A hotel or a shop with
  a lunch needs its spec to say café or restaurant, or a switch built later.
- **A lunch is written as lines of text,** one dish per line with the marks
  and the price at the end, not as a form with a row of fields per dish. It
  is how the lists are written already, and it pastes from anywhere.
- **Six diet marks, in capital letters only:** L, VL, G, M, VE, VEG. They are
  shown as written in every language, with their meaning under the list.
  Anything else stays part of the dish's name.
- **A price is per dish and optional.** There is no separate "lunch price":
  a buffet is a line of its own ("Lounasbuffet 13 €").
- **A dish without a safe translation is shown in the client's own words,**
  not left out.
- **The client sees the translations but does not edit them,** as for offers.
- **A lunch is edited in the language it was written in,** whatever the
  app's language is now.
- **The lunch is on the menu page when the site has one, and only there;**
  the home page then has no lunch block.
- **The form offers this week, and from Friday on next week too.** A lunch
  can be at most 13 days ahead.
- **A dish has a name only:** no description under it.
- **Share gives the first day's lunch that is not over,** and the site's
  home page as the link.
- **A Google post is an event, not an offer.** The screen is "offers and
  news", and the app cannot tell which a text is. An event fits both (a
  title, its days, a text, a button to the site); Google's offer type drops
  the button and reads wrong for news.
- **The tick for Google is not ticked by itself.** Posting on the business's
  public profile is a choice each time.
- **The hours go to Google without a tick**, every time they are published:
  that is what connecting is for.
- **The app's exceptions replace all special hours on the profile.** One
  way means the app is where hours are kept.
- **Sending to Google happens before the client sees "published"**, not
  afterwards in the background, so that Home can say how it went at once. It
  adds a few seconds to a publish, twenty at the very most.
- **Only the owner connects and disconnects; staff's publishes are sent
  too,** and staff may press "Send again".
- **One location per client.**
- **Nothing is sent to Google while the studio has turned the client's
  publishing off.**
- **Reviews are for the owner and staff alike.** They are public on Google.
- **"Answer on Google" opens business.google.com,** not the review itself:
  no documented address for one review's reply was found.
- **The reviewer's picture is not shown.** It is another site's file, and
  the app loads nothing from elsewhere.
