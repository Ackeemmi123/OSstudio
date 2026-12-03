# Production: setup, gate and runbook (draft)

**Status on 29 Oct 2026: there is no production Studio OS.** Only staging
exists (Vercel project `studio-os-staging` and its own Supabase project; the
addresses are in the team's password manager, not in this public repository),
and it must hold test data only. The Axivo website's
production deployment does not forward to Studio OS. Nothing in this document
has been set up; it is the plan and the checklist for doing so.

Each item below is marked:

- **Verified (code)**: checked in this repository, with the test or file named.
- **Verified (staging)**: observed on the staging deployment (read-only), with the date.
- **Owner action**: needs a person with dashboard, legal or account access. Not verified by us.
- **Not built**: needs code.

## Environments

| | Local | Staging | Production |
| --- | --- | --- | --- |
| App | `npm run dev` / local stack | Vercel `studio-os-staging` (its staging domain) | Not created |
| Database | Docker Supabase | The staging Supabase project | Not created |
| Data | Invented | **Test data only** | Real clients |
| Inquiries from | `tests/fixtures/inquiries`, e2e tests | `npm run staging:inquiry`; Axivo **Preview** (if its variables are set) | Axivo production site (not connected) |
| AI | Test provider, no API calls | Real Anthropic key, person-started only, test data | Off at launch |
| Who may change it | Anyone | Owner; Claude reads only | Owner only, with a written change |

Rules: never point a staging key, URL or database at production or the
reverse; never copy production data to staging; production secrets are new
values, never the staging ones.

## Go-live gate

| # | Item | Status | Evidence / what to do |
| - | ---- | ------ | --------------------- |
| 1 | Separate production Supabase project, **EU region** | Owner action | Create; record the region. Apply all migrations with `supabase db push --dry-run` first (12 files, `20261027000100` … `20261030000100`). |
| 2 | Separate production Vercel project, EU function region | Owner action | New project; never reuse `studio-os-staging`. `vercel.json` pins every function to `dub1` (Dublin), next to the database in eu-west-1; check the project shows it under Settings › Functions. |
| 3 | Processor agreements (DPA): Supabase, Vercel, Resend, Microsoft 365, Anthropic if AI is used | Owner action | Accept/download each DPA; note transfer safeguards.  The competitor comparison sends Google PageSpeed Insights (USA) only public web addresses (competitors' sites and the client's published site, never a review link); no client material or personal data. Set `PAGESPEED_API_KEY` for a higher daily limit (optional). |
| 4 | Privacy notice names Studio OS processing (Supabase, Vercel; Anthropic if AI) and the retention periods | Owner action (adviser) | The privacy text drafted in the handoff contract (section 12, https://claude.ai/artifact/SS53XHpDBTYpWeWngFaK6M) still has open brackets; the published Axivo policy does not mention Studio OS. **Blocking.** |
| 5 | Backups on a plan that has them, and a documented **restore test** | Owner action | See [Restore test](#restore-test). Not done for staging either. |
| 6 | Access control: no public sign-up, owners named, two owners | Verified (staging) for sign-up off (staging:check 29 Oct); Owner action for production | `npm run staging:check` style check against production before launch. |
| 7 | Account recovery | Not built in the app | No password reset or invite flow. Recovery = dashboard (Authentication → Users → send recovery / set password). Needs two people with dashboard access. |
| 8 | Secret separation and rotation | Verified (code); Owner action for values | No secrets in git (scan 29 Oct: only CI canaries and test placeholders); CI fails if a server secret reaches the browser bundle (`scripts/check-bundle-secrets.mjs`). New production values for `SUPABASE_SERVICE_ROLE_KEY`, `INQUIRY_SIGNING_KEYS`, `INQUIRY_HASH_KEY`. Rotate every staging secret and bypass token that has been shared outside a password manager. |
| 9 | Monitoring and alert for failed inquiry delivery | Not built | Today a failed handoff alerts no one ([below](#inquiry-handoff-failure-fallback)). |
| 10 | Safe recovery path when the handoff fails | Not built (proposal ready) | Fallback patch for the Axivo site, not applied. |
| 11 | Retention jobs scheduled and checked | Verified (staging) by the owner 29 Oct (migrations applied, cron jobs listed); Verified (code) `tests/db/*retention*.test.ts` | Repeat the staging checks in production. |
| 12 | Deletion and access procedures | Written | [operations.md](operations.md#data-requests-access-correction-erasure); no export button. |
| 13 | Security headers | Verified (staging) 29 Oct: `frame-ancestors 'none'`, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, HSTS (Vercel). Pinned by `src/server/security-headers.test.ts` | Full CSP not set; [proposal](#content-security-policy-proposal). Not blocking for a small internal tool. |
| 14 | Founder-unavailability ownership | Owner action | [Below](#founder-unavailability). |
| 15 | AI on real client data | Off at launch (decision) | [Conditions](#ai-on-real-client-data). |
| 16 | Daily inquiry owner and backup named | Owner action | [operations.md](operations.md#roles). |

**Do not call production ready until items 1–11, 14 and 16 are done
and checked.** Items 6 and 11 must be checked on production itself, not only
on staging: sign-up off and two named owners, and both retention jobs listed
in `cron.job`. A green build or a passing staging test is not that check.

## Setup order (when approved)

1. Supabase production project (EU), backups on, sign-up disabled, email
   sign-in only, Site URL = production app URL.
2. `supabase db push --db-url <production> --dry-run` (expect the 12
   migrations), review, push. Check `cron.job` lists `inquiry-retention` and
   `client-retention`.
3. Vercel production project: `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. **No**
   `ANTHROPIC_API_KEY` at launch. **No** `INQUIRY_*` until step 7.
4. Create the owner accounts in the dashboard; sign in; create the studio.
5. `npm run staging:check` pointed at production (read-only) passes.
6. Restore test (below), documented.
7. Inquiries: new signing secret and hash key, `INQUIRY_*` on the production
   Studio OS; signed test with `npm run staging:inquiry` against the
   production URL **only with the owner's approval** (it writes a test row);
   then the Axivo production variables, after the privacy notice is live.

## Restore test

Once before launch, then after any change to the backup plan:

1. Note a known record (a test client's name and its number of tasks).
2. Supabase → Database → Backups: restore the latest backup **into a new
   project** (never over production).
3. Point a local checkout at the restored project (read-only) and confirm the
   record, the migration list and the cron jobs.
4. Write down the date, the backup's age, how long it took, and who did it.
5. After any real restore over production: run both retention jobs
   (`select private.run_inquiry_retention(false); select private.run_client_retention(false);`)
   so nothing anonymised earlier comes back.

## Founder unavailability

- Two people with owner role in Studio OS and admin access to Supabase,
  Vercel (both projects) and the Axivo DNS/email.
- Passwords and recovery codes in a shared password manager vault; 2FA on
  every dashboard.
- The backup person knows: the daily check ([operations.md](operations.md)),
  how to turn the website back to email-only (remove the three
  `STUDIO_OS_INQUIRY_*` variables in the Axivo project), and where the
  restore steps are.

## Inquiry handoff failure fallback

**Today:** with Studio OS configured, any answer except `202` gives the
visitor "not sent" and sends **no email**, and nobody is alerted (Axivo
`src/lib/contact/process.server.ts`). A Studio OS outage silently loses
inquiries unless visitors retry.

**Proposed (not applied; needs the owner's approval and a change to the Axivo
repository):** when forwarding fails on the Studio OS side, send the
notification email anyway, tell the visitor the message was sent only if that
email was accepted, and log `[contact] Fallback email sent (<reason>)` so a log
search or alert finds it. The email says how sure we are that Studio OS does
not have it:

| Forwarding result | Stored in Studio OS? | Email subject and line |
| --- | --- | --- |
| `not_configured` (503), `unauthorized` (401) | No: refused before anything is stored | "[Not in Studio OS]", "NOT recorded in Studio OS (<reason>). Enter this enquiry by hand." |
| `unavailable` (timeout, network error or 5xx, after the one retry) | **Maybe**: Studio OS may have stored it and the answer was lost | "[Unconfirmed in Studio OS]", "Studio OS did not confirm this enquiry (unavailable). It may already be recorded: search Studio OS for the sender's email before entering it by hand." |
| `invalid` (400/413), `conflict` (409), `rate_limited` (429) | No | No email; the visitor sees "not sent", as today |

### Timeouts and duplicates

The website keeps one submission id while the form is unchanged (a second
press of Send after a failure reuses it; editing the form makes a new one), and
Studio OS stores a submission id at most once. The server's one automatic
retry re-sends the same bytes.

| Scenario | Today | With the fallback |
| --- | --- | --- |
| 1st attempt stored, answer lost; retry gets `202 duplicate` | Visitor: sent. **No email** (duplicates are never emailed). In Studio OS. | Same |
| 1st attempt stored, answer lost; retry also times out | Visitor: not sent, no email. **In Studio OS anyway.** If the visitor presses Send again without editing, the form reuses the submission id and gets `202 duplicate` (sent, no email); if they edit first, it is a new submission, shown as a repeat with the first. | Visitor: sent. "Unconfirmed" email. In Studio OS. Risk: someone enters it by hand a second time. |
| Studio OS down, nothing stored | Visitor: not sent, no email. **Lost** unless the visitor retries. | Visitor: sent. "Unconfirmed" email. Not in Studio OS. |
| Key mismatch or missing config | Every enquiry: not sent, no email. **All lost.** | Every enquiry: "Not in Studio OS" email; log line on each. |
| Fallback email also fails | – | Visitor: not sent (as today). |
| Studio OS recovers later | Nothing re-sends; there is no queue. | Same. The email is the only copy. |

Safeguards against handling one enquiry twice:

1. **Search first.** Before entering any fallback email by hand, search
   Clients for the sender's email; open **New inquiries** too. If it is there,
   decide that inquiry and file the email.
2. **Enter by hand only as a client, never as an inquiry.** If the stored
   inquiry turns up afterwards, its review page lists the hand-made client
   under "Possible existing clients" (same email). Choose **Add to an existing
   client**: no second client, only the message is added.
3. **One owner per day** handles fallback emails, so two people do not enter
   the same one.
4. **Reply once.** Before replying, check the client's activity for an
   earlier reply note.
5. Every fallback is logged; review the log line count against the emails
   weekly.

The patch and its tests are in the project files:
`readiness/axivo-fallback-v2.patch` (with the "unconfirmed" wording; 127
tests, typecheck and lint pass in a scratch copy of Axivo commit `05777f4`).
`readiness/axivo-fallback.patch` is the first version and is superseded.
Neither is applied to the Axivo repository.

**Free alerting options** (owner decision; each is a new service account):
an uptime monitor that POSTs `{}` to `/api/inquiries` and expects `401`; or
Vercel log-based alerts on `Fallback email sent` / `Studio OS responded`
where the plan allows it.

## AI on real client data

AI stays **off for real client data at launch**: no `ANTHROPIC_API_KEY` in
production, no automatic triggers (none exist; every run is person-started),
monthly cap `STUDIO_AI_MONTHLY_BUDGET_USD` ([ai.md](ai.md)). Before turning it on:

1. Anthropic DPA accepted; processing region and transfer safeguards noted.
2. Anthropic named in the privacy notice with the purpose and legal basis.
3. Anthropic's API retention period checked against the 12-month inquiry and
   client retention promises.
4. A monthly budget cap set and the owner approves the cost.
5. A written rule for staff: what may be analysed, and that every proposal is
   reviewed by a person.

## Content-Security-Policy proposal

**Review links (/s/<token>) run sandboxed** (applied 3 Dec 2026). They get
`frame-ancestors 'self'; sandbox allow-scripts allow-forms allow-popups
allow-popups-to-escape-sandbox allow-downloads`. Without `allow-same-origin`
a draft has an opaque origin. Nothing in a design, or in a client's words,
can reach Studio OS's pages, its storage or a signed-in member's session on
the same address.
- The review bar's calls to `/api/site-reviews/<token>`, and the draft's own
  fonts, carry `Origin: null`. Those routes, and only they, answer that
  origin, with no credentials. The send route is not one of them.
- In the sandbox the review bar cannot remember a reviewer's name between
  pages, because `localStorage` is closed to it. It already caught that error.

For the rest of Studio OS the proposal below is not applied. Try it first as `Content-Security-Policy-Report-Only` on
staging, click through every page, then switch:

```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://<ref>.supabase.co wss://<ref>.supabase.co;
frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
```

`'unsafe-inline'` for scripts is needed by Next.js without nonces; a nonce
setup removes it later. Update `src/server/security-headers.test.ts` with the
change.

## Minimal go-live checklist

Verified by us (code and staging, 29 Oct 2026):
- [x] Signed inquiry endpoint, duplicates, conflicts, rate limits (unit and DB tests; staging 28 Oct)
- [x] Review, approval to client and onboarding (DB and browser tests; staging)
- [x] Workflow from inquiry to completed project (`tests/e2e/dry-run.spec.ts`, local stack)
- [x] Retention jobs (DB tests; staging checks by the owner)
- [x] No secrets in the repository; bundle secret check in CI
- [x] Baseline security headers on staging
- [x] Staging configuration (`npm run staging:check`, 29 Oct: all pass)

Owner actions before real clients:
- [ ] Production Supabase (EU) and Vercel projects, separate secrets
- [ ] DPAs accepted
- [ ] Privacy notice updated and published (adviser)
- [ ] Backups on and one restore test written down
- [ ] Two owners with dashboard access and 2FA; recovery tested
- [ ] Production checked: sign-up off, owners named, `inquiry-retention` and `client-retention` in `cron.job`
- [ ] Inquiry owner and backup named; daily check started
- [ ] Decision on the handoff fallback and alerting (patch ready)
- [ ] Staging secrets and bypass tokens rotated where they were shared outside a password manager
- [ ] Dry run completed ([dry-run.md](dry-run.md)) and its notes reviewed
