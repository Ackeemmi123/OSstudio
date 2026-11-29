/**
 * A site in several languages: which texts a language still lacks. Both design
 * systems build such a site only when every text of the main language is in
 * each of the others, and say which are not.
 */
import { SITE_LOCALES, type SiteLocale } from "./catalog";
import type { SiteSpec } from "./schema";

/**
 * Texts the site's main language has and another language lacks, as paths into the spec
 * ("pages.2.title"). A site in two languages is built only when every text is in both.
 */
export function missingTranslations(spec: SiteSpec, locale: SiteLocale): string[] {
  const main = spec.locales.default;
  const missing: string[] = [];
  const isText = (value: object) => {
    const keys = Object.keys(value);
    return keys.length > 0 && keys.every((key) => (SITE_LOCALES as readonly string[]).includes(key)) && Object.values(value).every((entry) => typeof entry === "string");
  };
  const walk = (value: unknown, path: string) => {
    if (Array.isArray(value)) return value.forEach((entry, i) => walk(entry, `${path}.${i}`));
    if (!value || typeof value !== "object") return;
    if (isText(value)) {
      const texts = value as Partial<Record<SiteLocale, string>>;
      if (texts[main]?.trim() && !texts[locale]?.trim()) missing.push(path.slice(1));
      return;
    }
    for (const [key, entry] of Object.entries(value)) if (key !== "locales") walk(entry, `${path}.${key}`);
  };
  walk(spec, "");
  return missing;
}

/** Why a site is not built while a language lacks texts: how many, the first few by path, and the two ways out. */
export function missingTranslationsMessage(spec: SiteSpec, locale: SiteLocale, missing: string[]): string {
  const main = spec.locales.default;
  const all = [main, ...spec.locales.available.filter((entry) => entry !== main)];
  return `The site is in ${all.join(" and ")}, but ${missing.length} ${missing.length === 1 ? "text has" : "texts have"} no ${locale} version yet (${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ", …" : ""}). Write them, or take ${locale} off the site's languages.`;
}
