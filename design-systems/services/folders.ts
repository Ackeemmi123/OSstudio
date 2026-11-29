/**
 * Where a site keeps each of its pages, by the page's key: its folder, "" for the front page.
 * The key says what the page is and is the same in every language of a site ("about", "service:2"),
 * so a site in several languages can link each page to itself in the others (Site.languages).
 */
import type { SiteContent } from "./content";

export function pageFolders(content: SiteContent): Record<string, string> {
  return {
    home: "",
    about: `${content.about.slug}/`,
    ...(content.publications ? { publications: `${content.publications.slug}/` } : {}),
    ...(content.menuPage ? { menu: `${content.menuPage.slug}/` } : {}),
    ...(content.projects ? { projects: `${content.projects.slug}/` } : {}),
    ...Object.fromEntries((content.projects?.items ?? []).map((project, i) => [`project:${i}`, `${project.slug}/`])),
    ...Object.fromEntries(content.services.items.flatMap((service, i) => (service.page ? [[`service:${i}`, `${service.page.slug}/`]] : []))),
    contact: `${content.contact.slug}/`,
    privacy: `${content.privacy.slug}/`,
    sent: "sent/",
    "not-sent": "not-sent/",
  };
}
