# Website Factory: first end-to-end proof

Can a brief become a complete private website Axivo would be proud to sell? The
plan and its gates are in the proposal:
https://claude.ai/artifact/2mwGmAdLm9yAVezxn4unq4

It runs from files. It has no database, no Studio OS screens, and nothing here
is published. Every business, person and quote is invented, and each page says so.

    npm run proof:build        # writes each site to proof/out
    npm run proof:test         # content contract and design system tests
    npm run proof:qa           # QA in a real browser, with reports in proof/out/reports
    npm run proof:qa:planted   # checks that QA catches planted defects

    npm run proof:preview      # packs the firms' sites for a private link, with forms off

To look at a site: `python3 -m http.server 3210 --directory proof/out`

## What is here

- `design-systems/services`: the design system. One content file in, one static
  site out, with no scripts. It imports nothing from Studio OS.
- `design-systems/services/statement.tsx`: the home page of the bold, type-led
  direction, with its own order and composition. A site can add one motif from
  its trade, such as `pipe`, which draws the pipe and rising water.
- `proof/sites`: six invented firms, one for each direction of the company design
  (an accountant, a law firm, a plumber, a bakery café, an interior studio and a
  physiotherapy clinic), written by hand, and awkward stress cases. Each firm has
  more photos than its direction's least (`pictures.test.ts`). `briefs.ts` holds the
  briefs AI drafting will later start from.
- `proof/sites/association.ts`: an invented allotment society, as a website spec,
  for the association design. `npm run proof:build` writes it to `proof/out/koivuranta`.
- `proof/sites/kajo.ts`: an invented coffee roastery with a shop, for the company design's shop pages
  (`design-systems/services/shop.ts`). `npm run proof:build` writes it to `proof/out/kajo`. Its buy links lead to
  the test checkout, pages of the site itself; a client's shop links the shop platform's hosted checkout instead.
  Its pictures are drawn and in its own folder, so serve the folder itself:
  `node proof/shop/serve.mjs proof/out/kajo 3391`, then `node proof/shop/measure.mjs` for screenshots, axe and
  page weight in `proof/out/reports/kajo` (`LIGHTHOUSE=1` adds Lighthouse, from `signature/node_modules`).
- `proof/qa`: the QA runner and the planted defects.
- `proof/outreach`: the reusable outreach template, one A4 sheet and one email per
  firm. Firm details and concepts stay in git-ignored `proof/concepts`.
- `proof/publish`: a client site's working contact form and the step that packs it
  for hosting. It refuses test sites and concepts, and it publishes nothing itself.
- `proof/baseline.md`: what the proof is measured against. Still to be answered.

## Known limits of this stage

- Test sites and concepts have no working form. A client site gets one from `proof/publish`,
  which needs a Resend key and has not yet sent a real message.
- Photos are Unsplash stock loaded by address, for internal review only. A real
  site needs the client's own, in the site's folder, with an image step to size them.
- Lighthouse and hosted checks wait for private hosting (step 6).
- The Swedish copy has not been read by a native speaker. The owner has read the Finnish
  of the law firm; the café's and the association's Finnish is new and not yet read.
- The clinic's booking button leads to a `.example` address, which belongs to nobody.
  QA lets a link to `.example` pass, and nothing else from outside.
- Motion is checked in Chrome only: that it hides no words and stops when a
  visitor asks their device for reduced motion. Whether it feels right is a person's call.
- QA uses the machine's own Chrome, and does not yet run in CI.
- QA counts the lines of the home headline at 390 px and warns over three. It fails
  nothing yet: several of these sites run longer, and shortening them is the owner's call.
- A page's full weight is not measured. The photos here are stock loaded from outside,
  so the figure would say nothing about a client's site; QA reports the weight without photos.
