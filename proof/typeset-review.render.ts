import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it, vi } from "vitest";
import type { Site } from "../design-systems/services/content";
import { SITES } from "./sites";
import { LANGUAGE_SITES, STRESS_SITES } from "./sites/stress";

/**
 * The review list for typographic care (design-systems/typeset.ts): every text the proof sites show
 * differently because of it, as a reader sees it and not as HTML.
 *
 *   npx vitest run -c vitest.proof.config.mts proof/typeset-review.render.ts
 *
 * Each site is built twice, once with the texts as they were written and once typeset, and the
 * visible texts of the two are compared one by one. Writes proof/out/typeset-review.md: how many
 * texts changed per site and per rule, and every change, before and after. It fails if a change
 * is anything but a space, hyphen, quote, apostrophe or three dots swapped for its typographic twin.
 *
 * Material that is not in the repository (a client's site) can be reviewed the same way:
 * TYPESET_REVIEW_MORE names a module that exports `services` (name → the site, one per language) and
 * `associations` (name → a website spec as Studio OS holds it), and TYPESET_REVIEW_OUT where to write the list.
 */
const here = path.dirname(fileURLToPath(import.meta.url));

type Language = "fi" | "sv" | "en";
interface Built {
  path: string;
  text: string;
}

/** An invented association in three languages, so the association design is in the list too. */
function association() {
  const t = (sv: string, fi: string, en: string) => ({ sv, fi, en });
  const same = (text: string) => ({ sv: text, fi: text, en: text });
  const seo = (title: ReturnType<typeof t>) => ({ title, description: t(`${title.sv}. Öppet mån-fre 10-16.`, `${title.fi}. Avoinna ma-pe 10-16.`, `${title.en}. Open Mon-Fri 10-16.`), noindex: false });
  return {
    specVersion: 1,
    locales: { available: ["sv", "fi", "en"], default: "sv" },
    strategy: { goal: { text: "Test." }, audiences: [], primaryCta: { label: t("Bli medlem", "Liity jäseneksi", "Join"), targetPageId: "join" }, tone: "" },
    brand: { colors: { primary: "#84091D", secondary: "#69726D", accent: "#682C14", background: "#F3F3F0", text: "#2A1A10", neutral: ["#5D625F"] }, typography: { heading: { family: "Courier New", weight: 700 }, body: { family: "system-ui", weight: 400 }, scale: "1.25" }, radius: "none", density: "regular" },
    assets: [{ id: "logo", kind: "logo", alt: t("Påhittade föreningens logotyp", "Keksityn yhdistyksen logo", "The invented society's logo"), origin: "client_supplied", description: "" }],
    pages: [
      { id: "home", slug: same(""), title: t("Hem", "Etusivu", "Home"), nav: "main", seo: seo(t("Påhittade föreningen", "Keksitty yhdistys", "The Invented Society")), sections: [
        { id: "hero-1", kind: "hero", variant: "split_image_right", heading: t("Påhittade föreningen", "Keksitty yhdistys", "The Invented Society"), subheading: t('Sedan 1987 för "alla som räknar" - över 1 200 medlemmer.', 'Vuodesta 1987 "kaikille, jotka laskevat" - yli 1 200 jäsentä.', 'Since 1987 for "everyone who counts" - over 1 200 members.'), mediaAssetId: "logo", buttons: [{ label: t("Bli medlem", "Liity jäseneksi", "Join"), targetPageId: "join" }] },
        { id: "cta-1", kind: "cta", variant: "banner", heading: t("Gå med", "Liity mukaan", "Join us"), body: t("Det kostar 5 € per år, 15 % rabatt för studerande...", "Jäsenyys maksaa 5 € vuodessa, opiskelijoille 15 % alennus...", "It costs 5 € a year, with 15 % off for students..."), button: { label: t("Bli medlem", "Liity jäseneksi", "Join"), targetPageId: "join" } },
      ] },
      { id: "events", slug: t("evenemang", "tapahtumat", "events"), title: t("Evenemang", "Tapahtumat", "Events"), nav: "main", seo: seo(t("Evenemang", "Tapahtumat", "Events")), sections: [
        { id: "text-1", kind: "text", variant: "single_column", heading: t("Evenemang", "Tapahtumat", "Events"), body: t("Allt vi gör 2025-2026.\n\n1. Anmäl dig senast kl. 16\n2. Kom i tid, 10-15 min före", "Kaikki tapahtumamme 2025-2026.\n\n1. Ilmoittaudu viimeistään klo 16\n2. Tule ajoissa, 10-15 min ennen", "Everything we do in 2025-2026.\n\n1. Sign up by 4 pm\n2. Come 10-15 min early") },
        { id: "list-1", kind: "features", variant: "list", heading: t("Kalender", "Kalenteri", "Calendar"), items: [
          { id: "e1", title: t("Vecka 51, december 2026 · Höstmöte", "Viikko 51, joulukuu 2026 · Syyskokous", "Week 51, December 2026 · Autumn meeting"), body: t("Kl. 18-20 i föreningens lokal, 120 m².", "Klo 18-20 yhdistyksen tilassa, 120 m².", "At 18-20 in the society's room, 120 m².") },
          { id: "e2", title: t("15.10.2026 · Spelkväll", "15.10.2026 · Peli-ilta", "15.10.2026 · Games night"), body: t("Kl. 17.30-21.00. Ta med 2-3 spel.", "Klo 17.30-21.00. Ota mukaan 2-3 peliä.", "17.30-21.00. Bring 2-3 games.") },
        ] },
      ] },
      { id: "join", slug: t("bli-medlem", "liity", "join"), title: t("Bli medlem", "Liity jäseneksi", "Join"), nav: "main", seo: seo(t("Bli medlem", "Liity jäseneksi", "Join")), sections: [
        { id: "contact-1", kind: "contact", variant: "form_and_details", heading: t("Bli medlem", "Liity jäseneksi", "Join"), body: t("Fyll i formuläret.\n\nAvgift: 5 €\nStödmedlem: 2 600 - 2 700 €\nKontor: mån-fre 10:00-16:00", "Täytä lomake.\n\nJäsenmaksu: 5 €\nKannatusjäsen: 2 600 - 2 700 €\nToimisto: ma-pe 10:00-16:00", "Fill in the form.\n\nFee: 5 €\nSupporting member: 2 600 - 2 700 €\nOffice: Mon-Fri 10:00-16:00"), formId: "member" },
      ] },
      { id: "contact", slug: t("kontakt", "yhteystiedot", "contact"), title: t("Kontakt", "Yhteystiedot", "Contact"), nav: "main", seo: seo(t("Kontakt", "Yhteystiedot", "Contact")), sections: [
        { id: "contact-2", kind: "contact", variant: "form_and_details", heading: t("Kontakta oss", "Ota yhteyttä", "Contact us"), body: t("Skriv till oss.\n\nE-post: info@example.org\nTelefon: +358 40 000 0000\nAdress: Exempelgatan 5-7 A 12, 00100 Helsingfors\nFO-nummer: 0000000-0\nGrundad: 2026-11-29\nWebb: https://example.org/2025-2026\nInstagram: @paahittad", "Kirjoita meille.\n\nSähköposti: info@example.org\nPuhelin: 040-000 0000\nOsoite: Esimerkkikatu 5-7 A 12, 00100 Helsinki\nY-tunnus: 0000000-0\nPerustettu: 2026-11-29\nVerkkosivu: https://example.org/2025-2026\nInstagram: @paahittad", "Write to us.\n\nEmail: info@example.org\nPhone: +358 40 000 0000\nAddress: Esimerkkikatu 5-7 A 12, 00100 Helsinki\nBusiness ID: 0000000-0\nFounded: 2026-11-29\nWeb: https://example.org/2025-2026\nInstagram: @paahittad"), formId: "msg" },
        { id: "faq-1", kind: "faq", variant: "accordion", heading: t("Frågor", "Kysymyksiä", "Questions"), items: [{ id: "q1", question: t("Vad kostar det?", "Mitä se maksaa?", "What does it cost?"), answer: t("5 € per år. Det är föreningens 'lilla avgift'.", "5 € vuodessa. Se on yhdistyksen 'pieni maksu'.", "5 € a year. It's the society's 'small fee'.") }] },
      ] },
    ],
    forms: [
      { id: "member", purpose: "contact", fields: ["name", "email", "phone"], consentText: t("Jag betalar avgiften, 5 €.", "Maksan jäsenmaksun, 5 €.", "I'll pay the fee, 5 €."), recipient: "client_contact" },
      { id: "msg", purpose: "contact", fields: ["name", "email", "message"], consentText: same(""), recipient: "client_contact" },
    ],
    integrations: { analytics: { enabled: false }, maps: { enabled: false }, booking: { enabled: false }, newsletter: { enabled: false }, store: { enabled: false } },
    seo: { siteName: t("Påhittade föreningen", "Keksitty yhdistys", "The Invented Society"), defaultDescription: t("En påhittad förening för tester, sedan 1987.", "Keksitty yhdistys testejä varten, vuodesta 1987.", "An invented society for tests, since 1987."), structuredData: "Organization" },
    accessibility: { target: "WCAG 2.2 AA" },
  };
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#x27;": "'", "&#39;": "'" };
const decode = (text: string) => text.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (entity) => ENTITIES[entity]);

/** What a visitor, a screen reader or a search result shows of a page, piece by piece, in the order of the page. */
function visibleTexts(html: string): string[] {
  const found: string[] = [];
  const page = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "");
  for (const [, tag, attributes, text] of page.matchAll(/<([a-z0-9]+)\b([^>]*)>|([^<]+)/gi)) {
    if (text !== undefined) {
      const trimmed = decode(text).replace(/^[ \n\t]+|[ \n\t]+$/g, "");
      if (trimmed) found.push(trimmed);
      continue;
    }
    for (const [, name, value] of (attributes ?? "").matchAll(/\b(alt|aria-label|content|placeholder|title)="([^"]*)"/g)) {
      if (name === "content" && !(tag === "meta" && /name="description"/.test(attributes))) continue;
      if (value.trim()) found.push(decode(value));
    }
  }
  return found;
}

const NBSP = String.fromCharCode(0xa0);
const RULES = {
  "no-break space": (text: string) => text.split(NBSP).length - 1,
  "en dash": (text: string) => text.split("–").length - 1,
  "quotation marks": (text: string) => (text.match(/[“”]/g) ?? []).length,
  apostrophe: (text: string) => (text.match(/[‘’]/g) ?? []).length,
  ellipsis: (text: string) => text.split("…").length - 1,
} as const;
type Rule = keyof typeof RULES;
const RULE_NAMES = Object.keys(RULES) as Rule[];

/** A text with every typographic character put back to what a keyboard types, and the spaces a range may lose taken out. */
const plain = (text: string) => text.replaceAll(NBSP, " ").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replaceAll("…", "...").replaceAll("–", "-").replace(/(?<=[\p{L}\d.]) ?- ?(?=[\p{L}\d])/gu, "-");

interface Change {
  site: string;
  language: Language;
  before: string;
  after: string;
  rules: Partial<Record<Rule, number>>;
}

function compare(site: string, written: Built[], set: Built[]): Change[] {
  const changes = new Map<string, Change>();
  expect(set.map((file) => file.path), site).toEqual(written.map((file) => file.path));
  for (const [i, file] of set.entries()) {
    if (!file.path.endsWith(".html")) continue;
    const language = (/<html lang="(fi|sv|en)"/.exec(file.text)?.[1] ?? "en") as Language;
    const before = visibleTexts(written[i].text);
    const after = visibleTexts(file.text);
    expect(after.length, `${site} ${file.path}`).toBe(before.length);
    for (const [n, text] of after.entries()) {
      if (text === before[n]) continue;
      // Only the typographic twins of what was written: no other character may differ.
      expect(plain(text), `${site} ${file.path}`).toBe(plain(before[n]));
      const rules: Change["rules"] = {};
      for (const rule of RULE_NAMES) {
        const added = RULES[rule](text) - RULES[rule](before[n]);
        if (added > 0) rules[rule] = added;
      }
      expect(Object.keys(rules).length, `${site}: ${before[n]} → ${text}`).toBeGreaterThan(0);
      changes.set(`${language}\n${before[n]}`, { site, language, before: before[n], after: text, rules });
    }
  }
  return [...changes.values()];
}

/** A change with its surroundings cut away, and the no-break space made visible as ⍽. */
function excerpt(change: Change): [string, string] {
  const show = (text: string) => text.replaceAll(NBSP, "⍽").replace(/\n/g, " ⏎ ");
  if (change.before.length <= 110) return [show(change.before), show(change.after)];
  let start = 0;
  while (start < change.before.length && change.before[start] === change.after[start]) start += 1;
  let end = 0;
  while (end < change.before.length - start && change.before[change.before.length - 1 - end] === change.after[change.after.length - 1 - end]) end += 1;
  const from = Math.max(0, start - 30);
  const cut = (text: string) => {
    const to = Math.min(text.length, Math.max(text.length - end + 30, from + 60));
    const piece = text.slice(from, Math.min(to, from + 150));
    return `${from ? "…" : ""}${show(piece)}${from + piece.length < text.length ? "…" : ""}`;
  };
  return [cut(change.before), cut(change.after)];
}

it("lists every text the proof sites show differently once typeset", async () => {
  // Each site as written: the same build with typeset doing nothing.
  vi.resetModules();
  vi.doMock("../design-systems/typeset", () => ({ typeset: (text: string) => text, typesetStrings: <T,>(value: T) => value }));
  const asWritten = { services: (await import("../design-systems/services")).build, association: (await import("../design-systems/association")).build };
  vi.doUnmock("../design-systems/typeset");
  vi.resetModules();
  const typeset = { services: (await import("../design-systems/services")).build, association: (await import("../design-systems/association")).build };

  const proof: [string, Site[]][] = [
    ...Object.entries(SITES).map(([name, { site }]) => [name, [site]] as [string, Site[]]),
    ...Object.entries(STRESS_SITES).map(([name, site]) => [`stress-${name}`, [site]] as [string, Site[]]),
    ...Object.entries(LANGUAGE_SITES).map(([name, sites]) => [`stress-${name}`, sites] as [string, Site[]]),
  ];
  const more: { services?: Record<string, Site[]>; associations?: Record<string, unknown> } = process.env.TYPESET_REVIEW_MORE ? await import(/* @vite-ignore */ process.env.TYPESET_REVIEW_MORE) : {};
  const services = [...proof, ...Object.entries(more.services ?? {})];
  const perSite: { site: string; texts: number; changes: Change[] }[] = [];
  const texts = (files: Built[]) => new Set(files.filter((file) => file.path.endsWith(".html")).flatMap((file) => visibleTexts(file.text))).size;
  for (const [name, sites] of services) {
    const written = sites.flatMap((site) => asWritten.services(site));
    perSite.push({ site: name, texts: texts(written), changes: compare(name, written, sites.flatMap((site) => typeset.services(site))) });
  }
  // Without the files behind the pictures: a picture is drawn as a box that says what it shows.
  const options = { files: {}, status: "prototype" as const, missingImages: "box" as const, today: new Date(Date.UTC(2026, 10, 16)) };
  for (const [name, spec] of [["association (invented, sv/fi/en)", association()] as [string, unknown], ...Object.entries(more.associations ?? {})]) {
    const written = asWritten.association(spec, options);
    perSite.push({ site: name, texts: texts(written), changes: compare(name, written, typeset.association(spec, options)) });
  }

  const all = perSite.flatMap((entry) => entry.changes);
  // Set once is set: typesetting a page's text again changes nothing.
  const { typeset: again } = await import("../design-systems/typeset");
  for (const change of all) expect(again(change.after, change.language), change.after).toBe(change.after);
  const count = (changes: Change[], rule: Rule) => changes.reduce((sum, change) => sum + (change.rules[rule] ?? 0), 0);
  const lines = [
    "# Typographic care: what the proof sites show differently",
    "",
    "Each site built with its texts as written and again typeset (design-systems/typeset.ts), and the visible texts compared one by one:",
    "text on the page, image descriptions, labels for screen readers, the page title and its description. A text shown on several pages counts once.",
    "In the columns, the number of characters each rule changed. ⍽ is a no-break space.",
    "",
    `| Site | Texts | Changed | ${RULE_NAMES.join(" | ")} |`,
    `|---|---:|---:|${RULE_NAMES.map(() => "---:").join("|")}|`,
    ...perSite.map((entry) => `| ${entry.site} | ${entry.texts} | ${entry.changes.length} | ${RULE_NAMES.map((rule) => count(entry.changes, rule)).join(" | ")} |`),
    `| **All** | ${perSite.reduce((sum, entry) => sum + entry.texts, 0)} | ${all.length} | ${RULE_NAMES.map((rule) => count(all, rule)).join(" | ")} |`,
    "",
    "| Language | Changed | " + RULE_NAMES.join(" | ") + " |",
    `|---|---:|${RULE_NAMES.map(() => "---:").join("|")}|`,
    ...(["fi", "sv", "en"] as const).map((language) => {
      const changes = all.filter((change) => change.language === language);
      return `| ${language} | ${changes.length} | ${RULE_NAMES.map((rule) => count(changes, rule)).join(" | ")} |`;
    }),
    "",
  ];
  for (const language of ["fi", "sv", "en"] as const) {
    lines.push(`## Every change: ${language}`, "");
    const seen = new Set<string>();
    for (const change of all.filter((entry) => entry.language === language)) {
      const [before, after] = excerpt(change);
      if (seen.has(before)) continue;
      seen.add(before);
      lines.push(`- ${before}`, `  → ${after}  _(${change.site}: ${Object.keys(change.rules).join(", ")})_`);
    }
    lines.push("");
  }
  const out = process.env.TYPESET_REVIEW_OUT ?? path.join(here, "out", "typeset-review.md");
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, lines.join("\n"));
  expect(all.length).toBeGreaterThan(0);
}, 120_000);
