/**
 * The accessibility statement ("saavutettavuusseloste", "tillgänglighetsutlåtande") of an
 * association's site, written from the site's own facts in each of its languages.
 *
 * A site covered by the Act on the Provision of Digital Services (306/2019) must meet WCAG 2.1
 * levels A and AA, publish a statement and answer accessibility feedback within 14 days. What a
 * statement holds follows Traficom (saavutettavuusvaatimukset.fi, "Information about the
 * accessibility statement", read 1.12.2026): how well the site meets the requirements; what is not
 * accessible and why; when the statement was made and updated, and whether the assessment was
 * the provider's own or an outside expert's; how to give feedback and who handles it; how to
 * contact Traficom. The supervisor's details are Traficom's own, as its statement tool page gives
 * them for a statement (last updated there 24.8.2026). A lawyer has not read these texts.
 */

export type Locale = "fi" | "sv" | "en";
type Text = Partial<Record<Locale, string>>;

/** A check done on the site, as the statement names it. */
export type AccessibilityCheck = "automated" | "keyboard" | "reflow" | "screenreader" | "content";

export interface AccessibilityFacts {
  /** The organisation that provides the site, as registered, in each language of the site ("Koivurannan puutarhayhdistys ry"). */
  organisation: Text;
  /** Who reads and answers the feedback, in each language ("the board"). Without it, the organisation. */
  handledBy?: Text;
  /** Where feedback can be sent besides the form: an address the organisation reads. */
  feedbackEmail: string;
  /** YYYY-MM-DD. When the statement was first made, and when the site was last assessed (the statement is updated with it). */
  prepared: string;
  assessed: string;
  /** Whose assessment it is: the provider's own (with the studio that built the site), or an outside expert's. */
  method: "self" | "external";
  /** How far the site meets WCAG 2.1 A and AA: fully, partly, or not. */
  compliance: "full" | "partial" | "none";
  /** What was checked. `automated` needs `audit`. */
  checks: AccessibilityCheck[];
  /** The automated audit's result, as proof/qa/accessibility.mjs reports it. */
  audit?: { tool: string; pages: number; widths: number[]; failures: number };
  /** Content that does not meet the requirements: what, why, and how to get it otherwise. Empty when none is known. */
  exceptions: { what: Text; why: Text; instead?: Text }[];
}

/** Where the statement is, under each language's root. */
export const STATEMENT_SLUG: Record<Locale, string> = { fi: "saavutettavuusseloste", sv: "tillganglighetsutlatande", en: "accessibility-statement" };

/** The supervisory authority's details for a statement, in each language, exactly as Traficom gives them (its "(at)" written as @). */
export const SUPERVISOR: Record<Locale, { name: string; unit: string; web: string; email: string; phone: string }> = {
  fi: { name: "Liikenne- ja viestintävirasto Traficom", unit: "Saavutettavuusvalvonta", web: "www.saavutettavuusvaatimukset.fi", email: "saavutettavuus@traficom.fi", phone: "puhelinnumero vaihde 029 534 5000" },
  sv: { name: "Transport- och kommunikationsverket Traficom", unit: "Tillgänglighetstillsyn", web: "www.tillganglighetskrav.fi", email: "tillganglighet@traficom.fi", phone: "telefonnummer växeln 029 534 5000" },
  en: { name: "Finnish Transport and Communications Agency Traficom", unit: "Digital Accessibility Supervision", web: "www.webaccessibility.fi", email: "saavutettavuus@traficom.fi", phone: "telephone switchboard 029 534 5000" },
};

/** How many days the law gives for answering feedback. */
export const REPLY_DAYS = 14;

interface Words {
  title: string;
  /** The link in every page's footer. */
  link: string;
  description: (site: string) => string;
  about: (address: string, organisation: string) => string;
  law: string;
  stateHeading: string;
  state: Record<AccessibilityFacts["compliance"], string>;
  gapsHeading: string;
  noGaps: string;
  why: string;
  instead: string;
  howHeading: string;
  made: (prepared: string, assessed: string) => string;
  method: Record<AccessibilityFacts["method"], string>;
  checks: Record<Exclude<AccessibilityCheck, "automated">, string>;
  automated: (tool: string, pages: number, widths: string, failures: number) => string;
  and: string;
  feedbackHeading: string;
  feedback: string;
  handled: (who: string, email: string) => string;
  supervisorHeading: string;
  supervisor: string;
}

const WORDS: Record<Locale, Words> = {
  fi: {
    title: "Saavutettavuusseloste",
    link: "Saavutettavuusseloste",
    description: (site) => `Sivuston ${site} saavutettavuusseloste: saavutettavuuden tila, puutteet ja palautteen antaminen.`,
    about: (address, organisation) => `Tämä seloste koskee verkkosivustoa ${address}. Sivustosta vastaa ${organisation}.`,
    law: "Saavutettavuusvaatimukset perustuvat lakiin digitaalisten palvelujen tarjoamisesta (306/2019).",
    stateHeading: "Saavutettavuuden tila",
    state: {
      full: "Sivusto täyttää WCAG 2.1 -ohjeiden A- ja AA-tason saavutettavuusvaatimukset.",
      partial: "Sivusto täyttää WCAG 2.1 -ohjeiden A- ja AA-tason saavutettavuusvaatimukset osittain. Puutteet on kerrottu alla.",
      none: "Sivusto ei täytä WCAG 2.1 -ohjeiden A- ja AA-tason saavutettavuusvaatimuksia. Puutteet on kerrottu alla.",
    },
    gapsHeading: "Sisältö, joka ei ole saavutettavaa",
    noGaps: "Emme ole löytäneet sivustolta sisältöä, joka ei olisi saavutettavaa.",
    why: "Syy:",
    instead: "Näin saat tiedon muuten:",
    howHeading: "Näin saavutettavuus arvioitiin",
    made: (prepared, assessed) => (prepared === assessed ? `Seloste on laadittu ${prepared}.` : `Seloste on laadittu ${prepared} ja päivitetty ${assessed}.`) + ` Sivuston saavutettavuus arvioitiin viimeksi ${assessed}.`,
    method: { self: "Arvio on tehty itsearviona.", external: "Arvion on tehnyt ulkopuolinen asiantuntija." },
    checks: {
      keyboard: "Jokainen sivu käytiin läpi pelkällä näppäimistöllä: kaikkiin linkkeihin, painikkeisiin ja kenttiin pääsee, ja kohdistus näkyy jokaisessa.",
      reflow: "Sivut toimivat 320 pikselin levyisellä näytöllä ilman vaakavieritystä.",
      screenreader: "Sivut käytiin läpi ruudunlukijalla.",
      content: "Kuvien tekstivastineet, otsikot ja linkkien tekstit tarkistettiin käsin.",
    },
    automated: (tool, pages, widths, failures) => `Automaattinen tarkistus (${tool}) kaikilla ${pages} sivulla, näytön leveyksillä ${widths} pikseliä: ${failures ? (failures === 1 ? "1 virhe" : `${failures} virhettä`) : "ei virheitä"}.`,
    and: "ja",
    feedbackHeading: "Anna palautetta saavutettavuudesta",
    feedback: `Huomasitko sivustolla saavutettavuuspuutteen? Kerro siitä meille. Vastaamme ${REPLY_DAYS} päivän kuluessa.`,
    handled: (who, email) => `Palautteen käsittelee ${who}. Voit käyttää lomaketta tai lähettää sähköpostia osoitteeseen ${email}.`,
    supervisorHeading: "Valvontaviranomainen",
    supervisor: "Jos huomaat sivustolla saavutettavuusongelmia, anna ensin palautetta meille. Jos et ole tyytyväinen vastaukseen tai et saa vastausta kahden viikon kuluessa, voit tehdä ilmoituksen Liikenne- ja viestintävirasto Traficomille. Traficomin sivuilla kerrotaan, miten ilmoituksen voi tehdä ja miten asia käsitellään.",
  },
  sv: {
    title: "Tillgänglighetsutlåtande",
    link: "Tillgänglighetsutlåtande",
    description: (site) => `Tillgänglighetsutlåtande för ${site}: hur tillgänglig webbplatsen är, vad som brister och hur du ger respons.`,
    about: (address, organisation) => `Det här utlåtandet gäller webbplatsen ${address}. ${organisation} ansvarar för webbplatsen.`,
    law: "Kraven på tillgänglighet finns i lagen om tillhandahållande av digitala tjänster (306/2019).",
    stateHeading: "Webbplatsens tillgänglighet",
    state: {
      full: "Webbplatsen uppfyller tillgänglighetskraven på nivå A och AA i WCAG 2.1.",
      partial: "Webbplatsen uppfyller delvis tillgänglighetskraven på nivå A och AA i WCAG 2.1. Bristerna beskrivs nedan.",
      none: "Webbplatsen uppfyller inte tillgänglighetskraven på nivå A och AA i WCAG 2.1. Bristerna beskrivs nedan.",
    },
    gapsHeading: "Innehåll som inte är tillgängligt",
    noGaps: "Vi har inte hittat innehåll på webbplatsen som inte är tillgängligt.",
    why: "Orsak:",
    instead: "Så får du informationen på annat sätt:",
    howHeading: "Så bedömdes tillgängligheten",
    made: (prepared, assessed) => (prepared === assessed ? `Utlåtandet utarbetades ${prepared}.` : `Utlåtandet utarbetades ${prepared} och uppdaterades ${assessed}.`) + ` Webbplatsens tillgänglighet bedömdes senast ${assessed}.`,
    method: { self: "Bedömningen är en självbedömning.", external: "Bedömningen har gjorts av en extern expert." },
    checks: {
      keyboard: "Varje sida gicks igenom med enbart tangentbord: alla länkar, knappar och fält går att nå, och fokus syns på vart och ett.",
      reflow: "Sidorna fungerar på en skärm som är 320 pixlar bred utan vågrät rullning.",
      screenreader: "Sidorna gicks igenom med skärmläsare.",
      content: "Bildernas textalternativ, rubrikerna och länktexterna granskades för hand.",
    },
    automated: (tool, pages, widths, failures) => `Automatisk kontroll (${tool}) på alla ${pages} sidor, i skärmbredderna ${widths} pixlar: ${failures ? `${failures} fel` : "inga fel"}.`,
    and: "och",
    feedbackHeading: "Ge respons om tillgängligheten",
    feedback: `Har du märkt en brist i tillgängligheten på webbplatsen? Berätta det för oss. Vi svarar inom ${REPLY_DAYS} dagar.`,
    handled: (who, email) => `Responsen behandlas av ${who}. Du kan använda formuläret eller skicka e-post till ${email}.`,
    supervisorHeading: "Tillsynsmyndighet",
    supervisor: "Om du märker problem med tillgängligheten på webbplatsen, ge först respons till oss. Om du inte är nöjd med svaret eller inte får något svar inom två veckor, kan du anmäla saken till Transport- och kommunikationsverket Traficom. På Traficoms webbplats står det hur du gör en anmälan och hur ärendet behandlas.",
  },
  en: {
    title: "Accessibility statement",
    link: "Accessibility statement",
    description: (site) => `The accessibility statement of ${site}: how accessible the site is, what falls short and how to give feedback.`,
    about: (address, organisation) => `This statement applies to the website ${address}. ${organisation} is responsible for the site.`,
    law: "The accessibility requirements come from the Act on the Provision of Digital Services (306/2019).",
    stateHeading: "How accessible the site is",
    state: {
      full: "The site fully meets the accessibility requirements of WCAG 2.1 levels A and AA.",
      partial: "The site partly meets the accessibility requirements of WCAG 2.1 levels A and AA. What falls short is listed below.",
      none: "The site does not meet the accessibility requirements of WCAG 2.1 levels A and AA. What falls short is listed below.",
    },
    gapsHeading: "Content that is not accessible",
    noGaps: "We have not found content on the site that is not accessible.",
    why: "Why:",
    instead: "How to get it otherwise:",
    howHeading: "How accessibility was assessed",
    made: (prepared, assessed) => (prepared === assessed ? `This statement was prepared on ${prepared}.` : `This statement was prepared on ${prepared} and updated on ${assessed}.`) + ` The site was last assessed on ${assessed}.`,
    method: { self: "The assessment is a self-assessment.", external: "The assessment was made by an outside expert." },
    checks: {
      keyboard: "Every page was gone through with a keyboard alone: every link, button and field can be reached, and focus shows on each.",
      reflow: "The pages work on a screen 320 pixels wide without scrolling sideways.",
      screenreader: "The pages were gone through with a screen reader.",
      content: "Text alternatives of pictures, headings and link texts were checked by hand.",
    },
    automated: (tool, pages, widths, failures) => `An automated check (${tool}) of all ${pages} pages, at screen widths of ${widths} pixels: ${failures ? (failures === 1 ? "1 failure" : `${failures} failures`) : "no failures"}.`,
    and: "and",
    feedbackHeading: "Give feedback on accessibility",
    feedback: `Did you notice something on the site that is not accessible? Tell us. We reply within ${REPLY_DAYS} days.`,
    handled: (who, email) => `Feedback is handled by ${who}. You can use the form or email ${email}.`,
    supervisorHeading: "Supervisory authority",
    supervisor: "If you notice accessibility problems on the site, first give feedback to us. If you are not happy with the reply, or get no reply within two weeks, you can report it to the Finnish Transport and Communications Agency Traficom. Traficom's website explains how to report and how the case is handled.",
  },
};

export const statementWords = (locale: Locale) => WORDS[locale];

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const EMAIL = /^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>]+$/;

/** "2026-12-01" as "1.12.2026", as dates are written in Finland in all three languages. */
export function finnishDate(day: string): string {
  const match = day.match(ISO_DAY);
  if (!match) throw new Error(`Not a date: ${day}`);
  return `${Number(match[3])}.${Number(match[2])}.${match[1]}`;
}

/** Today's date in Finland, YYYY-MM-DD: a statement cannot be assessed on a later day. */
function helsinkiToday(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Refuses facts that would make a statement wrong: a missing language, a bad date or address, or "fully" with known failures. */
export function checkFacts(facts: AccessibilityFacts, locales: readonly Locale[], today: string = helsinkiToday()): void {
  for (const locale of locales) if (!facts.organisation[locale]?.trim()) throw new Error(`The accessibility statement needs the organisation's name in ${locale}.`);
  for (const day of [facts.prepared, facts.assessed]) {
    const match = day.match(ISO_DAY);
    const parsed = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null;
    if (!parsed || parsed.toISOString().slice(0, 10) !== day) throw new Error(`The accessibility statement has a date that is not a day: ${day}`);
  }
  if (facts.assessed < facts.prepared) throw new Error("The site cannot be assessed before the statement was first made.");
  if (facts.assessed > today) throw new Error(`The site cannot be stated as assessed on a day that has not come yet: ${facts.assessed}`);
  if (!EMAIL.test(facts.feedbackEmail)) throw new Error(`The accessibility statement needs an address for feedback: ${facts.feedbackEmail}`);
  if (facts.checks.includes("automated") !== !!facts.audit) throw new Error("An automated check in the accessibility statement needs its audit result, and an audit result needs the check.");
  if (facts.audit) {
    // A result that is not a count (NaN, below zero, no pages) would let "fully" through and print nonsense.
    const { pages, failures, widths } = facts.audit;
    if (!Number.isInteger(pages) || pages < 1) throw new Error("An automated check in the accessibility statement must have checked at least one page.");
    if (!Number.isInteger(failures) || failures < 0) throw new Error("An automated check's failures must be a whole number, zero or more.");
    if (!widths.length || widths.some((width) => !Number.isInteger(width) || width < 1)) throw new Error("An automated check must name the screen widths it ran at.");
  }
  if (facts.compliance === "full" && (facts.exceptions.length || (facts.audit?.failures ?? 0) > 0)) {
    throw new Error("A site with known failures or exceptions cannot be stated to meet the requirements fully.");
  }
  // Tools find only part of what WCAG asks; "fully" needs a person's checks too.
  const byPerson: AccessibilityCheck[] = ["keyboard", "content", "screenreader"];
  if (facts.compliance === "full" && !byPerson.every((check) => facts.checks.includes(check))) {
    throw new Error(`A site can be stated to meet the requirements fully only after these checks: ${byPerson.join(", ")}.`);
  }
  if (facts.compliance !== "full" && !facts.exceptions.length) throw new Error("A site that meets the requirements only partly or not at all must say what falls short.");
  for (const exception of facts.exceptions) for (const locale of locales) {
    if (!exception.what[locale]?.trim() || !exception.why[locale]?.trim()) throw new Error(`An exception in the accessibility statement has no ${locale} text.`);
  }
}

/** A list in words: "320, 390 ja 1280". */
function listed(values: (string | number)[], and: string): string {
  return values.length < 2 ? values.join("") : `${values.slice(0, -1).join(", ")} ${and} ${values[values.length - 1]}`;
}

/**
 * The statement's sections, as HTML for the page's main element. `escape` and `mail` come from the
 * design (its escaping and its address links); `form` is the feedback form, drawn by the design.
 */
export function statementSections(
  facts: AccessibilityFacts,
  locale: Locale,
  { address, escape, form }: { address: string; escape: (value: string) => string; form: string },
): string {
  const w = WORDS[locale];
  const organisation = facts.organisation[locale]!.trim();
  const mail = (email: string) => `<a href="mailto:${escape(email)}">${escape(email)}</a>`;
  const checks = facts.checks.map((check) => {
    if (check === "automated") {
      const audit = facts.audit!;
      return w.automated(audit.tool, audit.pages, listed(audit.widths, w.and), audit.failures);
    }
    return w.checks[check];
  });
  const gaps = facts.exceptions.length
    ? `<ul>${facts.exceptions.map((exception) => `<li><strong>${escape(exception.what[locale]!)}</strong> ${w.why} ${escape(exception.why[locale]!)}${exception.instead?.[locale] ? ` ${w.instead} ${escape(exception.instead[locale]!)}` : ""}</li>`).join("")}</ul>`
    : `<p>${w.noGaps}</p>`;
  const supervisor = SUPERVISOR[locale];
  const who = facts.handledBy?.[locale]?.trim() || organisation;
  const handled = escape(w.handled(who, "\u0000")).replace("\u0000", mail(facts.feedbackEmail));
  return [
    `<section class="pagehead"><div class="wrap narrow"><h1>${w.title}</h1><div class="prose prose--lead"><p>${escape(w.about(address, organisation))}</p><p>${w.law}</p></div></div></section>`,
    `<section class="sec"><div class="wrap narrow prose"><h2>${w.stateHeading}</h2><p>${w.state[facts.compliance]}</p></div></section>`,
    `<section class="sec"><div class="wrap narrow prose"><h2>${w.gapsHeading}</h2>${gaps}</div></section>`,
    `<section class="sec"><div class="wrap narrow prose"><h2>${w.howHeading}</h2><p>${w.made(finnishDate(facts.prepared), finnishDate(facts.assessed))} ${w.method[facts.method]}</p>${checks.length ? `<ul>${checks.map((check) => `<li>${escape(check)}</li>`).join("")}</ul>` : ""}</div></section>`,
    `<section class="sec" id="palaute"><div class="wrap narrow"><h2>${w.feedbackHeading}</h2><div class="prose"><p>${w.feedback}</p><p>${handled}</p></div>${form}</div></section>`,
    `<section class="sec"><div class="wrap narrow prose"><h2>${w.supervisorHeading}</h2><p>${w.supervisor}</p><p class="supervisor">${escape(supervisor.name)}<br>${escape(supervisor.unit)}<br><a href="https://${supervisor.web}/">${supervisor.web}</a><br>${mail(supervisor.email)}<br>${escape(supervisor.phone)}</p></div></section>`,
  ].join("");
}
