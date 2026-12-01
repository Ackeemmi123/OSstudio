/**
 * A deterministic stand-in for the website draft on public web pages, for
 * tests and the draft-from-website proof only. It uses no AI: it reads the
 * page text as the web reader writes it ("## " headings, "- " list items) and
 * proposes a company-design site whose every fact is a quote from that text,
 * so the same checks as a real answer apply (normalizeSiteDraft). Short
 * labels are marked generic. It shows that the chain works; how good the
 * words are is the real model's job.
 */
import { textSources, type SiteDraftInput, type SiteDraftModelOutput } from "@/lib/agents/site-draft";
import { guessIndustry, guessLanguage } from "@/lib/prospect/draft-from-website";
import type { SiteLocale } from "@/lib/site-spec/catalog";
import { FixtureModel } from "../fixture-model";
import { ModelError, type ModelAnswer } from "../model";

type Output = SiteDraftModelOutput;
type Section = Output["pages"][number]["sections"][number];
type Value = Output["siteName"];

const WORDS: Record<SiteLocale, { contact: string; about: string; privacy: string; privacyText: string; cta: string; ctaText: string; home: string; slugs: [string, string, string] }> = {
  fi: { contact: "Ota yhteyttä", about: "Meistä", privacy: "Tietosuoja", privacyText: "Tietosuojaseloste lisätään ennen julkaisua.", cta: "Ota yhteyttä", ctaText: "Kysy lisää, vastaamme mielellämme.", home: "Etusivu", slugs: ["meista", "yhteystiedot", "tietosuoja"] },
  sv: { contact: "Kontakta oss", about: "Om oss", privacy: "Integritet", privacyText: "Integritetspolicyn läggs till före publicering.", cta: "Kontakta oss", ctaText: "Fråga oss gärna, vi svarar.", home: "Hem", slugs: ["om-oss", "kontakt", "integritet"] },
  en: { contact: "Contact us", about: "About", privacy: "Privacy", privacyText: "The privacy notice is added before publishing.", cta: "Contact us", ctaText: "Ask us anything, we are glad to help.", home: "Home", slugs: ["about", "contact", "privacy"] },
};

const KINDS: [string, RegExp][] = [
  ["reasons", /miksi|varför|why/i],
  ["services", /palvelu|tuottee|valikoima|hinnasto|tjänst|service|products|prices/i],
  ["steps", /näin|miten|så går|hur|how|steg|step|start/i],
  ["faq", /kysyt|frågor|question|faq/i],
  ["about", /meistä|tarina|om oss|about/i],
  ["contact", /yhteys|kontakt|contact|aukiolo|öppet|opening/i],
];

interface Block {
  heading: string;
  lines: string[];
}

export class WebsiteFixtureModel extends FixtureModel {
  /** Every input the draft was asked with, for tests that check what the AI would have seen. */
  readonly seen: SiteDraftInput[] = [];

  async draftSite(input: SiteDraftInput, signal: AbortSignal): Promise<ModelAnswer> {
    if (signal.aborted) throw new ModelError("The request took too long and was stopped.", true, "nothing");
    this.seen.push(structuredClone(input));
    const sources = textSources(input);
    const characters = sources.reduce((sum, s) => sum + s.content.length, 0);
    const usage = { inputTokens: Math.ceil(characters / 4) + 3000, outputTokens: 6000, cacheReadTokens: 0, cacheWriteTokens: 0 };
    return { output: draft(input), usage, servedBy: this.model };
  }
}

function draft(input: SiteDraftInput): Output {
  const source = input.sources[0];
  const id = source?.id ?? "none";
  const all = input.sources.map((s) => s.content).join("\n");
  const locale = guessLanguage(all);
  const industry = guessIndustry(all);
  const w = WORDS[locale];
  const empty: Value = { text: "", refs: [], generic: false };
  const label = (text: string): Value => ({ text, refs: [], generic: true });
  const q = (text: string | undefined): Value => (text ? { text, refs: [{ sourceId: id, quote: text, page: null }], generic: false } : empty);
  const section = (kind: Section["kind"], variant: string, fields: Partial<Section>): Section => ({ kind, variant, eyebrow: empty, heading: empty, subheading: empty, body: empty, address: empty, hours: empty, items: [], button: null, ...fields });

  const lines = (source?.content ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const blocks: Block[] = [{ heading: "", lines: [] }];
  for (const line of lines) {
    if (line.startsWith("## ")) blocks.push({ heading: line.slice(3).trim(), lines: [] });
    else blocks.at(-1)!.lines.push(line);
  }
  const intro = blocks[0].lines.filter((l) => !/^https?:\/\//.test(l));
  const hero = blocks[1] ?? { heading: "", lines: [] };
  const find = (kind: string) => blocks.slice(2).find((b) => KINDS.find(([k]) => k === kind)![1].test(b.heading));
  const items = (block: Block | undefined) =>
    (block?.lines ?? []).filter((l) => l.startsWith("- ")).map((l) => {
      const [title, body, extra] = l.slice(2).split(/\s+[–—-]\s+/);
      return { title: q(title), body: q(body), extra: q(extra) };
    });
  const firstSentences = (text: string | undefined, max: number) => {
    if (!text || text.length <= max) return text;
    let out = "";
    for (const sentence of text.match(/[^.!?]+[.!?]+/g) ?? []) {
      if ((out + sentence).length > max) break;
      out += sentence;
    }
    return out.trim() || undefined;
  };

  const reasons = find("reasons");
  const services = find("services");
  const steps = find("steps");
  const faq = find("faq");
  const about = find("about");
  const contact = find("contact");
  const faqItems: Output["pages"][number]["sections"][number]["items"] = [];
  for (const [i, line] of (faq?.lines ?? []).entries()) {
    const answer = faq!.lines[i + 1];
    if (line.endsWith("?") && answer && !answer.endsWith("?")) faqItems.push({ title: q(line), body: q(answer), extra: empty });
  }
  const aboutLines = (about?.lines ?? []).filter((l) => !l.startsWith("- ") && l.length > 30);
  const address = contact?.lines.find((l) => /\d{5}/.test(l));
  const hours = contact?.lines.find((l) => /\b(?:ma|ti|ke|to|pe|la|su|mån|tis|ons|tor|fre|lör|sön|mon|tue|wed|thu|fri|sat|sun)\b/i.test(l) && /\d/.test(l));
  const yearLine = aboutLines.flatMap((l) => l.match(/[^.!?]*\b(?:19|20)\d{2}\b[^.!?]*[.!?]/g) ?? []).map((s) => s.trim()).find((s) => s.length <= 110);
  const year = yearLine?.match(/\b(?:19|20)\d{2}\b/)?.[0] ?? "";
  const description = intro[0];
  const eyebrow = intro.slice(1).find((l) => l.length <= 55) ?? intro.find((l) => l.length <= 55);
  const feel: Output["concept"]["feel"] = industry === "cafe_restaurant" ? "warm" : industry === "law_finance" ? "mono" : "natural";
  const motion: Output["concept"]["motion"] = industry === "cafe_restaurant" || industry === "trades" ? "lively" : "calm";

  return {
    industry,
    designSystem: "services@0.1",
    language: locale,
    siteName: label(input.client.name.slice(0, 60)),
    siteDescription: q(firstSentences(description, 160)),
    goal: q(firstSentences(hero.lines[0], 300)),
    tone: "Plain and concrete, in the firm's own words (test)",
    audiences: eyebrow ? [q(eyebrow)] : [],
    primaryCta: { label: label(w.contact), targetPageId: "contact" },
    colors: { primary: "", accent: "", basis: "" },
    contactFormFields: ["name", "email", "phone", "message"],
    styles: [],
    concept: { idea: "", hero: "type", signature: year ? "year" : "", feel, motion },
    signature: { label: label(w.about), heading: q(yearLine), text: empty, year, who: "", items: [] },
    formTexts: { submitLabel: empty, replyNote: empty },
    pages: [
      {
        id: "home",
        title: label(w.home),
        slug: "",
        nav: "main",
        seoDescription: q(firstSentences(description, 160)),
        sections: [
          section("hero", "centered", { eyebrow: q(eyebrow), heading: q(hero.heading), subheading: q(firstSentences(hero.lines[0], 270)), button: { label: label(w.contact), targetPageId: "contact" } }),
          section("features", "grid_3", { heading: q(reasons?.heading), items: items(reasons) }),
          section("services", "cards", { heading: q(services?.heading), items: items(services) }),
          section("features", "list", { heading: q(steps?.heading), items: items(steps) }),
          section("faq", "accordion", { heading: q(faq?.heading), items: faqItems }),
          section("cta", "card", { heading: label(w.cta), body: label(w.ctaText), button: { label: label(w.contact), targetPageId: "contact" } }),
        ],
      },
      {
        id: "about",
        title: label(w.about),
        slug: w.slugs[0],
        nav: "main",
        seoDescription: empty,
        sections: aboutLines.length ? [section("text", "single_column", { heading: q(about?.heading), body: { text: aboutLines.join("\n\n"), refs: aboutLines.map((l) => ({ sourceId: id, quote: l, page: null })), generic: false } })] : [],
      },
      {
        id: "contact",
        title: label(w.contact),
        slug: w.slugs[1],
        nav: "main",
        seoDescription: empty,
        sections: [section("contact", "form_and_details", { heading: contact?.heading ? q(contact.heading) : label(w.contact), address: q(address), hours: q(hours) })],
      },
      { id: "privacy", title: label(w.privacy), slug: w.slugs[2], nav: "footer", seoDescription: empty, sections: [section("text", "single_column", { heading: label(w.privacy), body: label(w.privacyText) })] },
    ],
    summary: `Test draft from ${input.sources.length} public web page source(s), by rules, not AI.`,
    questions: ["Which photos of the place and the work may the site use?", "Who works there, and may they be shown by name?"],
  };
}
