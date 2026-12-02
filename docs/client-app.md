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

1. The owner approves and applies the migrations (below).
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

New files, applied nowhere. Apply them together and in order. `100` to `300` are part 1; `400` to `700` are part 2.

| File | Adds |
| ---- | ---- |
| `20261203000100_client_app_sign_in.sql` | Tables `client_apps` (the switches per client), `client_users`, `client_login_codes`, `client_sessions`, `client_changes` (the append-only log). Functions for the studio (`set_client_app`, `invite_client_owner`, `remove_client_user`) and, for the server only, sign-in and staff (`request_client_login_code`, `client_sign_in`, `client_sign_out`, `client_invite_staff`, `client_remove_staff`). |
| `20261203000200_client_app_content.sql` | Tables `client_content_versions` and `client_publishes`; `client_apps.live_version_id`; two columns on `site_publications` (`started_by`, default `'studio'`, and `content_version_id`). The checks and the publish (`start_client_change`, `start_client_undo`, `finish_client_publish`, `fail_client_publish`), what the app shows (`client_app_state`), and `set_client_publishing`. Replaces `record_site_publication` (also stores the content version) and `restore_site_publication` (also moves the client's content back). |
| `20261203000300_client_app_retention.sql` | Replaces `private.anonymise_client`: anonymising a client also deletes its client-app users, sessions, codes, log and content. |
| `20261203000400_client_app_photos.sql` | The private bucket `client-photos` and the table `client_photos` (the file's measured type and size, the description, the confirmation as written, who gave it and when). `client_add_photo` and `client_photo`, for the server only. |
| `20261203000500_client_app_offers_products.sql` | The checks for `offers` and `products` (replaces `private.client_content_problem`, now with the client so a photo's owner is checked). Replaces `start_client_change` (a change keeps the other kinds; what has run out is dropped), `private.client_publish_context` (adds the photos and the shop read) and `client_app_state` (adds offers, product notes, the shop and what each change changed). Table `client_shop_reads` with `record_client_shop_read`. `client_begin_translation` (the request in the log, 40 a day) and `client_note_translation` (the note to the studio). |
| `20261203000600_client_app_photo_retention.sql` | Lets the storage purge take files from `client-photos`, and replaces `private.anonymise_client` again: anonymising a client also removes its photos (rows now, files by the purge) and its shop read. |
| `20261203000700_client_app_nightly_rebuild.sql` | Allows `client_publishes.kind = 'refresh'` and `site_publications.started_by = 'system'`. `client_refreshes_due` and `start_client_refresh`, for the server only. Replaces `private.client_publish_gate` (a rebuild is counted apart from the 20 a day), `start_client_undo` (looks past rebuilds) and `finish_client_publish` (records a rebuild as "system"; the activity line says what a client changed). |

Existing rows of `site_publications` get `started_by = 'studio'` and no
content version. No other existing data changes.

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
call is a run in the agents' ledger, inside the studio's hourly limit and
the month's AI budget, like every agent call. The photo is never sent.

On top of that, the **invented-facts check**
(`src/lib/site-spec/invented-facts.ts`, used through
`translation-check.ts`): every name, number, e-mail address and web address
in a translation must be in the client's own text. A few equivalences are
allowed, each only when the client's text has the same thing: a number in
words or digits, weekdays, months and a few holidays, places with a known
name in both languages (Turku and Åbo), and a name with or without a Finnish
case ending.

**A language whose translation does not pass is left out:** the offer is
not shown in that language, the client is told on the preview, and the
studio gets a note in the client's activity with the reason in the change
log (`translation.left_out`).

The preview carries the translations to the publish in the form's hidden
fields, so **the publish runs the check again** on every offer
(`safeOffer` in `publishClientContent`) and drops what does not pass,
whatever the fields say.

Limits: 40 translation requests a day per client. Each request is written
to the change log with who asked (`translation.requested`).

What the check does not catch: a single unknown word with a capital at the
very start of a sentence is not treated as a name (a translation's first
word always differs), and a translation that says something untrue without
any name or number. It only runs in tests with a stand-in for the model; it
has not been tried on real translations, so how often it refuses a good
one is not known.

### Photos

A photo is uploaded with the offer. The server reads its bytes with the
same reader the studio's uploads go through (`inspectImage`): a well-formed
JPEG, PNG or WebP, at most 3 MB, 200 to 2560 pixels a side. The file name
and the type the browser declares are not trusted. It needs a short
description (160 characters), which becomes the alternative text and is
translated like the texts, and a tick: "I have the right to use this photo,
and the people in it agreed". **That sentence is stored as written, with
who ticked it and when** (`client_photos.consent`, `consented_by`,
`consented_at`, and the change log).

The page's script makes a phone's photo smaller before it is sent (at most
2000 pixels, JPEG), because the hosting takes about 4.5 MB per request.
Without scripts a large photo is refused in words. When the site is built
the photo becomes WebP at the site's widths, by the existing picture step.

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

## Not built

- Everything listed under "What is left of part 2" above.
- Google Business Profile sync, Instagram posting, lunch menus, reviews, push
  notifications, billing, native apps.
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
