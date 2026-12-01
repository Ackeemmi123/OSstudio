import type { Locale, ProofRun, Vitals } from "./types";
import { allGood } from "./vitals";

/**
 * A site's proof card: measured speed and accessibility, dated, in the site's
 * language. The same facts go into the monthly report and onto a reference
 * page. It claims only what was measured: "0 automated errors" is what axe
 * finds, not a promise that a person would find none.
 */
export interface ProofCard {
  locale: Locale;
  site: string;
  measuredAt: string;
  pages: number;
  widths: number[];
  axeVersion: string;
  accessibilityErrors: number;
  speed: Vitals;
  weightKb: number;
  /** Share of the month's daily checks the site answered, when there were any. */
  uptime: { ok: number; all: number } | null;
}

export function proofCard(run: ProofRun, site: string, locale: Locale, opts: { field?: Vitals | null; uptime?: ProofCard["uptime"] } = {}): ProofCard {
  return {
    locale,
    site: site.replace(/^https?:\/\//, "").replace(/\/$/, ""),
    measuredAt: run.measuredAt.slice(0, 10),
    pages: run.pages,
    widths: run.widths,
    axeVersion: run.axe.version,
    accessibilityErrors: run.axe.violations,
    // Real visitors' figures win over the lab's when Google has them.
    speed: opts.field ?? run.lab,
    weightKb: Math.round(run.lab.transferBytes / 1000),
    uptime: opts.uptime ?? null,
  };
}

const MONTHS: Record<Locale, string[]> = {
  fi: [],
  sv: ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

export function dated(day: string, locale: Locale): string {
  const [y, m, d] = day.split("-").map(Number);
  return locale === "fi" ? `${d}.${m}.${y}` : `${d} ${MONTHS[locale][m - 1]} ${y}`;
}

const decimal = (value: number, digits: number, locale: Locale) => (locale === "en" ? value.toFixed(digits) : value.toFixed(digits).replace(".", ","));

const WORDS = {
  fi: {
    title: "Mitattu laatu",
    a11y: (n: number, pages: number) => (n === 0 ? `Saavutettavuus: 0 automaattisesti löydettyä virhettä ${pages} sivulla` : `Saavutettavuus: ${n} automaattisesti löydettyä virhettä ${pages} sivulla`),
    lcp: (s: string) => `pääsisältö näkyy puhelimella ${s} sekunnissa`,
    cls: (v: string) => `sivu ei hypi latautuessaan (CLS ${v})`,
    field: "todelliset kävijät, Googlen Chrome-tiedot, 28 päivää",
    lab: "mittaus puhelinprofiililla, hidas 4G",
    good: "Kaikki Googlen hyvän rajoissa",
    weight: (kb: number) => `Etusivun koko ${kb} kt`,
    uptime: (ok: number, all: number) => `Toiminnassa ${ok}/${all} päivittäisessä tarkistuksessa`,
    measured: (date: string, tool: string) => `Mitattu ${date} (${tool})`,
  },
  sv: {
    title: "Uppmätt kvalitet",
    a11y: (n: number, pages: number) => (n === 0 ? `Tillgänglighet: 0 automatiskt upptäckta fel på ${pages} sidor` : `Tillgänglighet: ${n} automatiskt upptäckta fel på ${pages} sidor`),
    lcp: (s: string) => `huvudinnehållet syns på mobil efter ${s} sekunder`,
    cls: (v: string) => `sidan hoppar inte medan den laddas (CLS ${v})`,
    field: "riktiga besökare, Googles Chrome-data, 28 dagar",
    lab: "mätt med mobilprofil över långsam 4G",
    good: "Allt inom Googles gräns för bra",
    weight: (kb: number) => `Startsidan väger ${kb} kB`,
    uptime: (ok: number, all: number) => `Uppe vid ${ok} av ${all} dagliga kontroller`,
    measured: (date: string, tool: string) => `Mätt ${date} (${tool})`,
  },
  en: {
    title: "Measured quality",
    a11y: (n: number, pages: number) => `Accessibility: ${n} automatically detected error${n === 1 ? "" : "s"} on ${pages} pages`,
    lcp: (s: string) => `main content visible on a phone in ${s} seconds`,
    cls: (v: string) => `the page does not jump while loading (CLS ${v})`,
    field: "real visitors, Google's Chrome data, 28 days",
    lab: "measured with a phone profile over slow 4G",
    good: "All within Google's limits for good",
    weight: (kb: number) => `Home page weighs ${kb} KB`,
    uptime: (ok: number, all: number) => `Up in ${ok} of ${all} daily checks`,
    measured: (date: string, tool: string) => `Measured ${date} (${tool})`,
  },
} as const;

/** The card's lines, in the site's language. Leaves out what was not measured. */
export function proofLines(card: ProofCard): string[] {
  const w = WORDS[card.locale];
  const speed = [card.speed.lcpMs !== null ? w.lcp(decimal(card.speed.lcpMs / 1000, 1, card.locale)) : "", card.speed.cls !== null ? w.cls(decimal(card.speed.cls, 2, card.locale)) : ""].filter(Boolean);
  const source = card.speed.source === "lab" ? w.lab : w.field;
  return [
    w.a11y(card.accessibilityErrors, card.pages),
    speed.length ? `${speed.join(", ")} (${source})` : "",
    allGood(card.speed) ? w.good : "",
    w.weight(card.weightKb),
    card.uptime ? w.uptime(card.uptime.ok, card.uptime.all) : "",
    w.measured(dated(card.measuredAt, card.locale), `axe ${card.axeVersion}`),
  ].filter(Boolean);
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The card as a self-contained HTML section for a reference page or the client's portal: no scripts, no outside files. */
export function proofCardHtml(card: ProofCard): string {
  const [first, ...rest] = proofLines(card);
  return `<section class="proof-card" lang="${card.locale}" style="font:15px/1.5 system-ui,sans-serif;border:1px solid #d9d6cf;border-radius:10px;padding:16px 18px;max-width:30rem;background:#fff;color:#1d1d1b">
<h2 style="font-size:16px;margin:0 0 2px">${WORDS[card.locale].title}: ${escape(card.site)}</h2>
<p style="margin:0 0 10px;font-size:26px;font-weight:600">${card.accessibilityErrors === 0 ? "0" : String(card.accessibilityErrors)} <span style="font-size:14px;font-weight:400">${escape(first.replace(/^[^:]+: \d+ /, ""))}</span></p>
<ul style="margin:0;padding-left:18px">${rest.map((line) => `<li>${escape(line)}</li>`).join("")}</ul>
</section>`;
}
