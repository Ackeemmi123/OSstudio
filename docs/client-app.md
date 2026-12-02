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
the three `supabase/migrations/20261203*_client_app_*.sql` files.

## What the client sees

Three screens, in Finnish, Swedish or English (the client chooses; the first
visit follows the phone's language):

| Screen | What is on it |
| ------ | ------------- |
| Sign-in | The e-mail address, then the six-digit code that was e-mailed. |
| Home | "Your site is up", today's hours and the week, a big **Opening hours** button, the latest changes with **Undo** on the newest, and for the owner a link to People. After a publish: "Remember Google too", with a link. On an iPhone: how to add the app to the Home Screen. |
| Opening hours | One row per day (closed, or opens and closes), a **Closed today** button, exceptions with dates (closed or other hours, with a note for the client's own use), and **Publish**. |
| People (owner only) | Invite or remove the one staff member. |

Every screen is a plain HTML form, so it works without scripts. One small
script adds comfort only: it hides the times of a closed day, adds another
exception row and says that publishing takes about a minute. The app has a
web manifest and icons, so it can be put on the home screen.

Accessibility (WCAG 2.1 AA is the aim): controls are at least 44 px, sizes are
in `rem` so enlarged text works, every field has a label, a mistake is
explained in words beside its field (not by colour alone), and nothing has a
time limit. The screens were checked with axe at phone width with no
findings; they have not been tried with a screen reader on a real phone.

## Signing in

- The client enters their e-mail and gets a six-digit code by e-mail (through
  Resend, as the sites' forms do). A code, not a link: on an iPhone a link
  opens in Safari, not in the app on the home screen.
- The code works for 10 minutes and for five wrong tries. Only the newest code
  for an address works. Five codes an hour per address.
- The answer is the same for an address that is not a user's. Requests for
  unknown addresses are counted by a hash of the address, so the limit is the
  same too, and no e-mail is sent.
- A session lasts 60 days on that device, in an `HttpOnly`, `SameSite=Lax`
  cookie for `/app` only.
- Only hashes are stored: of the code (salted with its row's id) and of the
  session token. A six-digit code has few possible values, so its hash is not
  a strong secret by itself; what protects a code is its ten minutes and five
  tries.
- Two roles. The **owner** does everything and invites or removes one
  **staff** member. Staff change the hours and can undo.

Client users are **not** Supabase Auth users. Any Auth user may call
`create_studio`, and a client must never reach Studio OS's own functions. As
in the client portal, each database function the server calls for a client
takes the session token and finds the client itself; no request names a
client.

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
   hosting project.

If anything fails, the publish is closed with the reason
(`fail_client_publish`), the client is told in plain words, and the content
the app shows does not change. If the failure came after the deployment, the
server points the hosting back at the publication the database says is live.

**Undo** goes back to the version that was live before the latest change, by
the same three steps. Both `client_apps.live_version_id` and the new
publication's `content_version_id` end on the old version. It is offered for
the latest change only.

**The studio's own publish** (`/api/site-publish`) reads the client's live
version and builds with it, so a new spec version does not put old hours
back. When the studio restores an earlier publication, the client's content
goes back to the version that publication was built with.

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

1. The owner approves and applies the three migrations (below).
2. `CLIENT_APP_ENABLED=1` is set on the server. Unset, every address under
   `/app` and `/api/client-app` answers 404 and no Studio OS screen changes.
3. The server already has what the app also needs: the Supabase service role,
   `VERCEL_TOKEN` (and `VERCEL_TEAM_ID`), and `RESEND_API_KEY` with
   `FORM_FROM_ADDRESS` for the code e-mails. Without the mail settings no code
   can be sent, so nobody can sign in.
4. For each client: a studio owner turns the client app on and invites the
   client's owner.

If the switch is set before the migrations are applied, the app still answers
404: it treats a database without its tables and functions as "off".

`CLIENT_APP_TEST_FOLDER` is for the end-to-end tests only. It writes code
e-mails and published sites to a folder, and works only with
`STUDIO_ALLOW_TEST_PROVIDER=1` against a local Supabase stack.

## Migrations

New files, applied nowhere. Apply them together and in order.

| File | Adds |
| ---- | ---- |
| `20261203000100_client_app_sign_in.sql` | Tables `client_apps` (the switches per client), `client_users`, `client_login_codes`, `client_sessions`, `client_changes` (the append-only log). Functions for the studio (`set_client_app`, `invite_client_owner`, `remove_client_user`) and, for the server only, sign-in and staff (`request_client_login_code`, `client_sign_in`, `client_sign_out`, `client_invite_staff`, `client_remove_staff`). |
| `20261203000200_client_app_content.sql` | Tables `client_content_versions` and `client_publishes`; `client_apps.live_version_id`; two columns on `site_publications` (`started_by`, default `'studio'`, and `content_version_id`). The checks and the publish (`start_client_change`, `start_client_undo`, `finish_client_publish`, `fail_client_publish`), what the app shows (`client_app_state`), and `set_client_publishing`. Replaces `record_site_publication` (also stores the content version) and `restore_site_publication` (also moves the client's content back). |
| `20261203000300_client_app_retention.sql` | Replaces `private.anonymise_client`: anonymising a client also deletes its client-app users, sessions, codes, log and content. |

Existing rows of `site_publications` get `started_by = 'studio'` and no
content version. No other existing data changes.

All new tables have row-level security on. Nobody has direct write access,
the service role included. Studio members read `client_apps`, `client_users`,
`client_changes`, `client_content_versions` and `client_publishes` of their
own studio; sessions and codes are readable by nobody.

## Tests

- Unit (`npx vitest run`): `src/lib/client-app/hours.test.ts` (checks and
  wording), `src/server/site-builds/client-hours.test.ts` (both designs),
  `src/server/client-app/publish.test.ts` (the order of a publish, every
  refusal, the hosting put back, and that one place calls the database's
  publish functions).
- Database (`npm run test:db`): `tests/db/client-app-sign-in.test.ts`
  (sign-in, sessions, two clients, Studio OS's functions),
  `tests/db/client-app-publish.test.ts` (the checks, one publish at a time,
  limits, Undo, the records, and the whole way through the app's own request
  handler), `tests/db/client-app-studio.test.ts` (Studio OS's side).
- End to end (`npm run test:e2e`): `tests/e2e/client-app.spec.ts`.

## Part 2: offers, products and sharing (in progress)

Part 2 adds offers and news, the client's own photo and text for shop
products, "sold out today", a Shopify read and a Share button. **Only its
first milestone is built: what a site build draws.** Nothing in the app can
reach it yet, so a client still publishes opening hours and nothing else.

### What is built

Code: `src/lib/client-app/offers.ts` (offers, product notes, their checks),
`src/lib/client-app/shopify.ts` (the read), and the drawing in
`src/lib/site-spec/to-services.ts`, `src/server/site-builds/build.ts`,
`design-systems/services` and `design-systems/association`.

- **The content's shape.** Beside `hours`, a content version may hold
  `offers` (a list) and `products` (notes by the spec's product id). An
  offer has an id, a first and a last day, the language the client wrote in,
  and its words per language: a title, an optional short text, and the
  photo's description when it has a photo. A language whose translation did
  not pass the checks is simply absent, and the offer is not shown in it.
- **The checks in the app's own code** (`checkOffers`, `checkProducts`):
  only the known fields, a last day not before the first, not ended, at most
  a year ahead, at most 3 offers, a title of at most 80 characters, a text
  of at most 300, a photo description of at most 160, no `<`, `>`, control
  or invisible characters, a description for every photo, and a "sold out"
  mark for today only. **The database does not repeat them yet**, so they
  are not yet a gate.
- **Offers on the home page, in both designs,** under "Ajankohtaista" /
  "Aktuellt" / "News and offers", each with its dates ("Voimassa 2.–8.12.",
  "Gäller 2–8.12", "Valid 2–8 Dec"). An offer is left out by every build
  after its last day, in Finnish time.
- **Product notes in the company design's shop pages:** the client's short
  text in place of the product's first paragraph, their photo in place of
  its picture, and every size "sold out" on the day of the mark only.
- **The Shopify read.** `readShopify` fetches the shop's public product list
  (`https://<shop>/products.json`) and its currency
  (`https://<shop>/meta.json`), with no key and with GET requests only. At
  build time the shop's price and "can be bought" win over the spec's for
  the variants the list knows, matched by the variant number the buy links
  already use. Prices are used only when the shop says its currency is EUR,
  and only when the read is of the shop the spec names.
- **The client's photos in a build.** A build takes them through
  `BuildDeps.clientPhotos` and turns them into WebP at the site's widths
  with the existing picture step. Nothing provides them yet.
- **A site without offers or product notes is byte for byte what it was.**
  The offers' styles are added to a stylesheet only when the site shows
  offers.

Tests: `src/server/site-builds/client-offers.test.ts` (both designs, the
unchanged build, a fixed clock for the last day and for "sold out today",
markup in a title, the checks, the read).

**The Shopify fixtures are not recordings.** `shopify.fixtures.ts` is
written by hand in the shape of Shopify's public product JSON, with invented
TEST products. No development store exists yet, so the read has never run
against a live shop. Before it is relied on, check against a real store: the
field names, that `price` includes VAT as the site states, that
`/meta.json` gives the currency, and how a shop behind a custom domain
answers.

### What is left of part 2

In the order to build it. Offers come first, then Share; products after.

1. **Migrations, numbered from `20261203000400`** (none exists yet):
   - `client_photos` and a private bucket for them: the file's measured
     type and size, the description, and the consent ("I have the right to
     use this photo, and the people in it agreed") stored as written, with
     who and when. Functions that take the session token, as in part 1.
   - Replace `private.client_content_problem` so the database repeats the
     checks on `offers` and `products`, and checks that every photo id is
     the same client's.
   - Replace `start_client_change` so a change to one kind of content keeps
     the others (today it accepts exactly `{"hours": …}`), and drops ended
     offers and old "sold out" marks.
   - `client_publish_context` and `client_app_state` hand out the offers,
     the notes, the photos and the last shop read; a table for that read.
   - A note to the studio when a language was left out, and a daily limit
     on translation requests.
   - Anonymising a client also removes its photos (through
     `storage_purge_queue`) and its shop read.
2. **The publish path** (`src/server/client-app/publish.ts`): new request
   kinds for offers and products through the same `publishClientContent`;
   the store provides `clientPhotos` to the build; the studio's own publish
   (`/api/site-publish`) passes the photos and the shop read too.
3. **Translation:** call `AgentModel.translateTexts` with the existing
   prompt, within the monthly AI budget and the run ledger; keep the
   existing checks (stand-ins, length, brackets) and add the invented-facts
   check (`src/lib/site-spec/invented-facts.ts`) of each translation against
   the client's own text. Run the check again at publish, since the preview
   step carries the translations in the form. See "Choices made".
4. **Photo upload:** type and size checked from the bytes
   (`inspectImage`), at most 3 MB stored; the comfort script makes a phone
   photo smaller before it is sent, because the hosting takes about 4.5 MB
   per request.
5. **Screens:** Offers (the list, the form, the translations before
   publishing), Products for shop clients, the buttons on Home, and the
   Share button with its "copy text" fallback. Fold People into Home to stay
   at five screens.
6. **Tests:** isolation for the new tables, the checks in the database, a
   translation that adds a name, number or address, and the end-to-end walk.

## Not built

- Everything listed under "What is left of part 2" above.
- Google Business Profile sync, Instagram posting, lunch menus, reviews, push
  notifications, billing, native apps.
- **A site does not rebuild itself when an offer ends or a "sold out today"
  mark runs out.** As with exceptions (next point), every later build leaves
  them out, but the published site keeps showing them until the next
  publish. A sold-out product then cannot be bought from the site the next
  morning until someone publishes. The plan is a reminder on Home with one
  button that publishes again; a nightly rebuild is the owner's decision.
- **A site does not rebuild itself when an exception ends.** The app stops
  showing an exception after its last day, and every later build leaves it
  out, but a published site is static: its line ("Suljettu 24.–26.12.") stays
  until the next publish by the client or the studio. The line always carries
  its dates. A nightly rebuild would fix it, and is a decision for the owner,
  since it would publish client sites without anyone pressing a button.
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
  from Studio OS replaces the old one, who is signed out.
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
  so a crashed request cannot block the client. A request may run for five
  minutes at most.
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
- Planned: **pressing "Translate and preview" is the client's own request
  for AI translation,** recorded in the change log with who and when,
  instead of a separate tick. The owner may prefer a stored tick.
- Planned: **the client sees the translations but does not edit them.**
- Planned: **weekdays, months, common holidays and places with an official
  name in both languages** (Turku and Åbo) do not count as invented when the
  client's text has the same one in its own language. Anything else new is
  refused, so some good translations will be left out.
