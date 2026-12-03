/**
 * The services design system: one content file in, one complete static site
 * out. It has no database, no network and no connection to Studio OS, and the
 * pages it writes run no scripts (the head's speculation rules are data, see ../navigation).
 */
import { createElement, type ReactElement } from "react";
import { siteContent, siteDesign, type Site, type SiteContent } from "./content";
import { AtelierHome } from "./atelier";
import { CafeHome } from "./cafe";
import { ClinicHome } from "./clinic";
import { EditorialHome } from "./editorial";
import { pageFolders } from "./folders";
import { FormalHome } from "./formal";
import { AboutPage, CHROME, ContactPage, FormResultPage, MenuPage, NotFoundPage, PrivacyPage, ProjectPage, ProjectsPage, PublicationsPage, ServicePage, persistentAction, type PageContext } from "./pages";
import { StatementHome } from "./statement";
import { QUANTITIES, checkShop } from "./shop";
import { ProductPage, ShopPage, TermsPage, TestCheckoutPage } from "./shop-pages";
import { LUNCH_STYLES } from "./lunch-styles";
import { OFFER_STYLES } from "./offer-styles";
import { SHOP_STYLES } from "./shop-styles";
import { renderStatic } from "./render";
import { LANGUAGE_STYLES, STYLES } from "./styles";
import { SPECULATION_TAG } from "../navigation";
import { typeset, typesetStrings } from "../typeset";

export const FONT_FILES = ["fraunces-display-normal.woff2", "fraunces-display-italic.woff2", "instrument-sans-latin-wght-normal.woff2", "bodoni-moda-latin-wght-normal.woff2", "bodoni-moda-latin-wght-italic.woff2", "hanken-grotesk-latin-wght-normal.woff2", "big-shoulders-display-latin-wght-normal.woff2", "archivo-latin-wdth-normal.woff2", "young-serif-latin-normal.woff2", "figtree-latin-wght-normal.woff2", "cormorant-garamond-latin-wght-normal.woff2", "cormorant-garamond-latin-wght-italic.woff2", "work-sans-latin-wght-normal.woff2", "LICENSE-fraunces.txt", "LICENSE-instrument-sans.txt", "LICENSE-bodoni-moda.txt", "LICENSE-hanken-grotesk.txt", "LICENSE-big-shoulders-display.txt", "LICENSE-archivo.txt", "LICENSE-young-serif.txt", "LICENSE-figtree.txt", "LICENSE-cormorant-garamond.txt", "LICENSE-work-sans.txt"];

const HOMES = { editorial: EditorialHome, formal: FormalHome, statement: StatementHome, cafe: CafeHome, atelier: AtelierHome, clinic: ClinicHome };

export { pageFolders };

export interface BuiltFile {
  path: string;
  text: string;
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

type Render = (node: ReactElement) => string;

/** A site's public address without its last slash, or "" when it is not a plain https address. */
function originOf(siteUrl: string | undefined): string {
  const origin = (siteUrl ?? "").trim().replace(/\/+$/, "");
  return /^https:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d+)?$/i.test(origin) ? origin : "";
}

/** `top` is the way from the page to the site's top, where the stylesheet is: the page's own `root`, unless its language has a folder of its own. */
function document(site: Site, top: string, seo: SiteContent["home"]["seo"], body: ReactElement, render: Render, alternates: string[] = []): string {
  const { content, design } = site;
  return [
    "<!doctype html>",
    `<html lang="${content.language}">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    ...(content.client ? [] : ['<meta name="robots" content="noindex,nofollow">']),
    `<title>${escapeHtml(seo.title)}</title>`,
    `<meta name="description" content="${escapeHtml(seo.description)}">`,
    `<link rel="stylesheet" href="${top}site.css">`,
    ...alternates,
    `<meta name="generator" content="${design.system}">`,
    SPECULATION_TAG,
    "</head>",
    `<body class="d-${design.direction} p-${design.palette}${design.motif ? ` m-${design.motif}` : ""}${design.type ? ` t-${design.type}` : ""}${design.feel ? ` f-${design.feel}` : ""}${design.motion === "lively" ? " mo-lively" : ""}${{ "call-bar": " has-call-bar", "book-bar": " has-book-bar", header: " has-top-action" }[persistentAction(content, design)]}">${render(body)}</body>`,
    "</html>",
  ].join("\n");
}

/** What the types cannot say: a picture must exist, and a headline must really end with its turn. */
function checkReferences(content: SiteContent, design: Site["design"]) {
  const ids = new Set(content.assets.map((asset) => asset.id));
  const used = [
    content.promise.imageId,
    content.proof.imageId,
    content.about.imageId,
    ...(content.shop?.products ?? []).map((product) => product.imageId),
    ...(content.offers ?? []).map((offer) => offer.imageId),
    ...content.about.people.map((person) => person.imageId),
    ...(content.projects?.items ?? []).flatMap((project) => project.imageIds),
    ...(content.gallery?.items ?? []).map((item) => item.imageId),
    content.signature?.ownerLine?.imageId,
    ...(content.signature?.everyday?.items ?? []).map((item) => item.imageId),
  ];
  for (const id of used) {
    if (id && !ids.has(id)) throw new Error(`No image called ${id}.`);
  }
  const { headline, turn } = content.promise;
  if (turn && !headline.text.endsWith(turn)) throw new Error(`The headline does not end with: ${turn}`);
  if (design.signature && !content.signature?.[design.signature]) throw new Error(`The design draws the signature part ${design.signature}, but the content has none.`);
  const taken = ["sent", "not-sent", content.about.slug, content.contact.slug, content.privacy.slug, ...(content.publications ? [content.publications.slug] : []), ...(content.menuPage ? [content.menuPage.slug] : []), ...(content.projects ? [content.projects.slug] : []), ...(content.shop ? [content.shop.slug, content.shop.terms.slug] : [])];
  if (content.promise.action.by === "shop" && !content.shop) throw new Error("The main action leads to the shop, but there is none.");
  if (content.promise.action.by === "booking" && !content.business.booking) throw new Error("The main action books a table, but there is no booking address.");
  for (const slug of [...content.services.items.flatMap((service) => (service.page ? [service.page.slug] : [])), ...(content.projects?.items ?? []).map((project) => project.slug), ...(content.shop?.products ?? []).map((product) => product.slug)]) {
    if (taken.includes(slug)) throw new Error(`Two pages have the address ${slug}.`);
    taken.push(slug);
  }
  checkShop(content);
  if (content.client) checkClientSite(content);
}

/** A real client's site may not carry anything left over from a test: no stock photos, nothing without permission. */
function checkClientSite(content: SiteContent) {
  const stock = content.assets.find((asset) => asset.src.startsWith("https://images.unsplash.com/"));
  if (stock) throw new Error(`A client's site cannot use the stock photo ${stock.id}.`);
  const quote = content.proof.quotes.find((item) => item.permission !== "given");
  if (quote) throw new Error(`No permission to use the quote from ${quote.who}.`);
  const person = content.about.people.find((item) => item.consent !== "given");
  if (person) throw new Error(`No consent to show ${person.name}.`);
  const owner = content.signature?.ownerLine;
  if (owner && owner.consent !== "given") throw new Error(`No consent to quote ${owner.who}.`);
  const unconfirmed = content.signature?.numbers?.items.find((item) => item.text.origin !== "client_confirmed");
  if (unconfirmed) throw new Error(`The number ${unconfirmed.value} is not confirmed by the client.`);
}

/**
 * What in the content is not prose and is drawn exactly as written: the firm's own name and details, people's
 * and places' names, the addresses of pages, pictures and links, and what never reaches a page. Everything else
 * a visitor reads is typeset (../typeset.ts). A key counts for the strings under it: a service's `name` and the
 * form's `consent` are sentences with a `text`, and are typeset.
 */
const NOT_PROSE = new Set([
  ...["language", "approvedBy", "approvedOn", "preparedBy", "madeBy", "sources"],
  ...["name", "legalName", "businessId", "address", "phone", "email", "who"],
  ...["id", "src", "source", "licence", "imageId", "imageIds", "slug", "href", "domain", "platform", "unit"],
  ...["origin", "evidence", "by", "permission", "consent", "dates"],
]);

/** The content as it is set on the pages. */
function typesetContent(content: SiteContent): SiteContent {
  const set = typesetStrings(content, content.language, NOT_PROSE);
  // The turn is how the headline ends, so it is set as the headline's own ending is; a turn that no longer fits is not drawn apart.
  const turn = content.promise.turn === undefined ? undefined : typeset(content.promise.turn, content.language);
  if (turn !== undefined && !set.promise.headline.text.endsWith(turn)) delete set.promise.turn;
  return set;
}

interface PageEntry {
  /** What the page is, the same in every language of a site: "about", "service:2". */
  key: string;
  folder: string;
  page: PageContext["page"];
  seo: SiteContent["home"]["seo"];
  /** Which service, project or product, on its own page. */
  index?: number;
  /** On the test checkout: which variant of the product, and how many. */
  line?: { variant: number; quantity: number };
}

/** A site's pages under its own folder, in the order they are written. The front page and 404 are apart: each direction draws its own front page. */
function pagesOf(content: SiteContent): PageEntry[] {
  const chrome = CHROME[content.language];
  const folders = pageFolders(content);
  const entry = (key: string, page: PageContext["page"], seo: PageEntry["seo"], index?: number): PageEntry => ({ key, folder: folders[key], page, seo, ...(index === undefined ? {} : { index }) });
  return [
    entry("home", "home", content.home.seo),
    entry("about", "about", content.about.seo),
    ...(content.publications ? [entry("publications", "publications", content.publications.seo)] : []),
    ...(content.menuPage ? [entry("menu", "menu", content.menuPage.seo)] : []),
    ...(content.projects ? [entry("projects", "projects", content.projects.seo)] : []),
    ...(content.projects?.items ?? []).map((project, i) => entry(`project:${i}`, "project", project.seo, i)),
    ...content.services.items.flatMap((service, i) => (service.page ? [entry(`service:${i}`, "service", service.page.seo, i)] : [])),
    ...shopPages(content, entry),
    entry("contact", "contact", content.contact.seo),
    entry("privacy", "privacy", content.privacy.seo),
    entry("sent", "notFound", { title: chrome.sent, description: chrome.sent }),
    entry("not-sent", "notFound", { title: chrome.notSent, description: chrome.notSent }),
  ];
}

/** A shop's pages: the products, each product, the terms, and for a test site one stand-in checkout page for each link that buys. */
function shopPages(content: SiteContent, entry: (key: string, page: PageContext["page"], seo: PageEntry["seo"], index?: number) => PageEntry): PageEntry[] {
  const { shop } = content;
  if (!shop) return [];
  const hidden = { title: shop.menuLabel, description: shop.menuLabel };
  return [
    entry("shop", "shop", { title: `${shop.menuLabel} | ${content.business.name}`, description: (shop.lead ?? shop.heading).text.slice(0, 160) }),
    ...shop.products.map((product, i) => entry(`product:${i}`, "product", product.seo, i)),
    entry("terms", "terms", shop.terms.seo),
    ...(shop.checkout.platform === "test"
      ? shop.products.flatMap((product, i) => product.variants.flatMap((variant, v) => (variant.soldOut ? [] : QUANTITIES.map((quantity) => ({ ...entry(`checkout:${variant.id}:${quantity}`, "checkout", hidden, i), line: { variant: v, quantity } })))))
      : []),
  ];
}

/** The stylesheet every page of the site links: the same for every site in one language, with the language link's rules for a site in several. */
export function stylesheet(site: Pick<Site, "languages" | "offers" | "lunch"> & { content?: Pick<SiteContent, "shop" | "offers" | "lunch"> }): string {
  return (site.languages ? STYLES + LANGUAGE_STYLES : STYLES) + (site.content?.shop ? SHOP_STYLES : "") + (site.content?.offers || site.offers ? OFFER_STYLES : "") + (site.content?.lunch || site.lunch ? LUNCH_STYLES : "");
}

/**
 * Every page as a file. Fonts are copied by whoever writes the files out.
 *
 * A site in several languages is built once for each (`site.languages`): the main language's files are
 * where a site in one language has them, with the stylesheet, 404 page and robots.txt; another language's
 * pages are under its code ("fi/om-oss/index.html"), and it shares the main language's stylesheet.
 *
 * `render` is for tests that compare the output with React's own server renderer.
 */
export function build(site: Site, render: Render = renderStatic): BuiltFile[] {
  const written = siteContent.parse(site.content);
  siteDesign.parse(site.design);
  checkReferences(written, site.design);
  const content = typesetContent(written);
  const parsed = { ...site, content };
  const { languages } = site;
  const folderOf = (language: SiteContent["language"]) => (languages && language !== languages.main ? `${language}/` : "");
  const folder = folderOf(content.language);
  const entries = pagesOf(content);
  if (languages) {
    const codes = languages.others.map((other) => other.language);
    if (codes.includes(content.language) || new Set(codes).size !== codes.length) throw new Error("A site's other languages are each listed once, without the language of the pages being built.");
    // Another language's folder is named by its code, so no page of the main language can have that address.
    const taken = entries.find((entry) => !folder && codes.some((code) => entry.folder === `${code}/`));
    if (taken) throw new Error(`The page address ${taken.folder.slice(0, -1)} is where the site's ${taken.folder.slice(0, -1)} version lives. Give the page another address.`);
  }
  // From a page to the site's top: its own root, or one folder further up from inside a language's folder.
  const top = (root: string) => (folder ? (root === "./" ? "../" : `${root}../`) : root);
  const context = (entry: Pick<PageEntry, "key" | "page" | "index" | "line">, root: string): PageContext => ({
    content,
    design: site.design,
    root,
    page: entry.page,
    formAction: site.formAction,
    ...(entry.index === undefined ? {} : entry.page === "project" ? { project: entry.index } : entry.page === "product" || entry.page === "checkout" ? { product: entry.index } : { service: entry.index }),
    ...(entry.line ? { line: entry.line } : {}),
    ...(languages ? { mainLanguage: languages.main, languages: languages.others.map((other) => ({ language: other.language, href: `${top(root)}${folderOf(other.language)}${other.pages?.[entry.key] ?? ""}` })) } : {}),
  });
  // For search engines: the page's address in each language that has it, and the main language's as the one for everyone else.
  // Only when the site's public address is known; the addresses are the ones the language links use. The pages after a form have none.
  const origin = languages ? originOf(site.siteUrl) : "";
  const alternates = (entry: PageEntry): string[] => {
    if (!languages || !origin || entry.page === "notFound") return [];
    const versions = [
      { language: content.language, path: `${folder}${entry.folder}` },
      ...languages.others.flatMap((other) => (other.pages?.[entry.key] === undefined ? [] : [{ language: other.language, path: `${folderOf(other.language)}${other.pages[entry.key]}` }])),
    ].sort((a, b) => Number(b.language === languages.main) - Number(a.language === languages.main));
    if (versions.length < 2) return [];
    const link = (code: string, path: string) => `<link rel="alternate" hreflang="${code}" href="${escapeHtml(`${origin}/${path}`)}">`;
    return [...versions.map((version) => link(version.language, version.path)), ...versions.filter((version) => version.language === languages.main).map((version) => link("x-default", version.path))];
  };
  const body = (entry: PageEntry, root: string): ReactElement => {
    const page = context(entry, root);
    switch (entry.key.split(":")[0]) {
      case "home":
        return createElement(HOMES[site.design.direction], { context: page });
      case "about":
        return <AboutPage context={page} />;
      case "publications":
        return <PublicationsPage context={page} />;
      case "menu":
        return <MenuPage context={page} />;
      case "projects":
        return <ProjectsPage context={page} />;
      case "project":
        return <ProjectPage context={page} />;
      case "service":
        return <ServicePage context={page} />;
      case "shop":
        return <ShopPage context={page} />;
      case "product":
        return <ProductPage context={page} />;
      case "terms":
        return <TermsPage context={page} />;
      case "checkout":
        return <TestCheckoutPage context={page} />;
      case "contact":
        return <ContactPage context={page} />;
      case "privacy":
        return <PrivacyPage context={page} />;
      default:
        return <FormResultPage context={page} sent={entry.key === "sent"} />;
    }
  };
  const pages = entries.map((entry) => {
    const root = entry.folder ? "../" : "./";
    return { path: `${folder}${entry.folder}index.html`, text: document(parsed, top(root), entry.seo, body(entry, root), render, alternates(entry)) };
  });
  // One language's pages, for the folder its code names: the stylesheet, 404 page and robots.txt are the main language's.
  if (folder) return pages;
  return [
    { path: "site.css", text: stylesheet(site) },
    ...pages,
    { path: "404.html", text: document(parsed, "./", { title: content.notFound.heading, description: content.notFound.text }, <NotFoundPage context={context({ key: "404", page: "notFound" }, "./")} />, render) },
    ...(content.client ? [] : [{ path: "robots.txt", text: "User-agent: *\nDisallow: /\n" }]),
  ];
}
