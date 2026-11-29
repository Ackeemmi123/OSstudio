/**
 * Moving between a site's pages, for both design systems. Two things, neither
 * of them JavaScript:
 *
 * - The stylesheets ask the browser for a short cross-fade between pages
 *   (`@view-transition`), written in each design's own styles.
 * - Every page's head carries the speculation rules below: a block of JSON the
 *   browser reads as data. It lets the browser get a page of the same site
 *   ready while a visitor hovers or presses its link, so the page is there at once.
 *
 * A browser that knows neither shows the pages exactly as before.
 */

/** Links to files are never got ready: a document or a picture is not a page. */
const FILES = ["pdf", "zip", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "ics", "vcf", "csv", "txt", "jpg", "jpeg", "png", "webp", "avif", "svg", "mp3", "mp4"];

/**
 * The site's own links: any address on the page's own origin ("/*" is read against the page's address, so it
 * holds wherever the site is served from, also under a private link's prefix), except files, links marked
 * `nofollow`, and links to a place on the same page.
 */
export const SPECULATION_RULES = {
  prerender: [
    {
      where: {
        and: [
          { href_matches: "/*" },
          { not: { href_matches: `/*.(${FILES.join("|")})` } },
          { not: { selector_matches: "[rel~=nofollow]" } },
          { not: { selector_matches: "[href^='#']" } },
        ],
      },
      eagerness: "moderate",
    },
  ],
};

/** The one line a page's head gets. A data block: browsers do not run it, and one that does not know it skips it. */
export const SPECULATION_TAG = `<script type="speculationrules">${JSON.stringify(SPECULATION_RULES)}</script>`;

/** A page without the block, for Studio OS's preview frame, which holds no script element of any kind. */
export function withoutSpeculationRules(html: string): string {
  return html.replace(`${SPECULATION_TAG}\n`, "");
}

/** The names the designs give the parts of a page that stay still while the rest fades. Each may be on a page once. */
export const TRANSITION_NAMES = ["site-header", "site-footer", "site-bar"] as const;
