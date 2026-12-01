/**
 * Where a site keeps each of its pages, by the page's key: its folder, "" for the front page.
 * The key says what the page is and is the same in every language of a site ("about", "service:2"),
 * so a site in several languages can link each page to itself in the others (Site.languages).
 */
import type { SiteContent } from "./content";
import { QUANTITIES, testCheckoutFolder } from "./shop";

export function pageFolders(content: SiteContent): Record<string, string> {
  return {
    home: "",
    about: `${content.about.slug}/`,
    ...(content.publications ? { publications: `${content.publications.slug}/` } : {}),
    ...(content.menuPage ? { menu: `${content.menuPage.slug}/` } : {}),
    ...(content.projects ? { projects: `${content.projects.slug}/` } : {}),
    ...Object.fromEntries((content.projects?.items ?? []).map((project, i) => [`project:${i}`, `${project.slug}/`])),
    ...Object.fromEntries(content.services.items.flatMap((service, i) => (service.page ? [[`service:${i}`, `${service.page.slug}/`]] : []))),
    ...(content.shop
      ? {
          shop: `${content.shop.slug}/`,
          terms: `${content.shop.terms.slug}/`,
          ...Object.fromEntries(content.shop.products.map((product, i) => [`product:${i}`, `${product.slug}/`])),
          ...Object.fromEntries(content.shop.products.flatMap((product) => product.variants.flatMap((variant) => QUANTITIES.map((quantity) => [`checkout:${variant.id}:${quantity}`, testCheckoutFolder(variant.id, quantity)])))),
        }
      : {}),
    contact: `${content.contact.slug}/`,
    privacy: `${content.privacy.slug}/`,
    sent: "sent/",
    "not-sent": "not-sent/",
  };
}
