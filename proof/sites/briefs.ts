/**
 * Invented briefs, in the same shape as Studio OS's client brief, so a later
 * connection stays simple. Every business, person and fact here is made up. AI
 * drafting (step 4, not yet approved) refuses anything without `invented: true`.
 */
import type { ContextFieldKey } from "@/lib/domain/types";

export interface Brief {
  invented: true;
  clientName: string;
  language: "en" | "sv" | "fi";
  context: Partial<Record<ContextFieldKey, string>>;
  /** What the client has confirmed. A claim that is not here cannot reach a page unconfirmed. */
  confirmedFacts: string[];
  photos: "good" | "none_usable";
}

export const briefs = {
  lindqvist: {
    invented: true,
    clientName: "Lindqvist Accounting",
    language: "en",
    photos: "good",
    context: {
      industry: "Accounting",
      offering: "Bookkeeping, payroll and year-end accounts for small companies. Fixed monthly prices and one named accountant for each client.",
      goal: "Win more small-business clients in Helsinki",
      targetAudience: "Owners of small companies who find accounting stressful and want a dependable accountant",
      challenges: "Owners worry that changing accountant is complicated",
      designPreferences: "Calm and trustworthy, not corporate",
    },
    confirmedFacts: ["Founded in 2009 by Anna Lindqvist", "About a hundred clients", "Reply within one working day", "Proposal within two days", "From €190 a month for bookkeeping", "From €25 a person for payroll", "From €900 a year for year-end accounts", "Authorised accountant (KLT)"],
  },
  kivela: {
    invented: true,
    clientName: "Asianajotoimisto Kivelä",
    language: "fi",
    photos: "good",
    context: {
      industry: "Asianajotoimisto",
      offering: "Sukupolvenvaihdokset, yrityskaupat ja osakassopimukset perheyrityksille Pirkanmaalla.",
      goal: "Saada lisää perheyritysasiakkaita, joilla on omistajanvaihdos edessä",
      targetAudience: "Perheyritysten omistajat, jotka harkitsevat sukupolvenvaihdosta tai yrityskauppaa",
      challenges: "Asiakkaat pelkäävät hintaa ja lakikieltä",
      designPreferences: "Arvokas ja rauhallinen, ei kylmä",
    },
    confirmedFacts: ["Perustettu 1998", "Ensimmäinen keskustelu on maksuton", "Vastaus yhden työpäivän kuluessa", "Kirjallinen arvio viikon kuluessa", "Suomen Asianajajaliiton jäsen"],
  },
  norrsken: {
    invented: true,
    clientName: "Norrsken VVS",
    language: "sv",
    photos: "good",
    context: {
      industry: "VVS och rörmokeri",
      offering: "Akuta läckor, stopp i avlopp, varmvattenberedare och badrumsrör i Vasaregionen.",
      goal: "Fler samtal om akuta fel",
      targetAudience: "Husägare i Vasa med ett akut problem, ofta på mobilen",
      challenges: "Kunderna vill veta priset innan någon åker ut",
      designPreferences: "Tydligt och rakt på sak",
    },
    confirmedFacts: ["Startat 2014", "Inom två timmar i Vasa vid akuta fel", "Jour efter klockan 16 kostar 150 € extra", "Från 95 € i timmen", "Från 180 € för stopp", "Från 420 € plus beredare", "Behörig VVS-installatör"],
  },
  kuura: {
    invented: true,
    clientName: "Leipomokahvila Kuura",
    language: "fi",
    photos: "good",
    context: {
      industry: "Leipomo ja kahvila",
      offering: "Juurileipä, pullat ja piirakat joka aamu, lounaskeitto arkisin, kahvi paikalliselta paahtimolta. Tilausleivät ja kakut juhliin.",
      goal: "Lisää aamu- ja lounasasiakkaita sekä tilauksia juhliin",
      targetAudience: "Keskustassa työskentelevät ja asuvat, jotka hakevat aamulla leivän tai tulevat lounaalle",
      challenges: "Aukioloajat ja päivän lista pitää löytää puhelimella heti",
      designPreferences: "Lämmin ja mutkaton, ei ketjukahvilan näköinen",
    },
    confirmedFacts: ["Perustettu 2017", "Auki tiistaista perjantaihin 7–17 ja lauantaisin 8–15", "Lounaskeitto kello 11–14", "Tilaukset viimeistään kaksi päivää ennen", "Kolmekymmentä asiakaspaikkaa", "Noin sata leipää päivässä", "Suomen Leipuriliiton jäsen"],
  },
  "wikar-holm": {
    invented: true,
    clientName: "Wikar & Holm",
    language: "sv",
    photos: "good",
    context: {
      industry: "Inredningsarkitektur",
      offering: "Planlösning, fast inredning, material och belysning för hem och sommarvillor i Nyland. Rådgivning, inredningsplan eller helhetsprojekt.",
      goal: "Fler förfrågningar om helhetsprojekt",
      targetAudience: "Familjer som renoverar en lägenhet, ett hus eller en sommarvilla och vill ha en plan innan bygget börjar",
      challenges: "Kunderna är osäkra på vad en inredningsarkitekt kostar och gör",
      designPreferences: "Lugnt och ljust, bilderna ska bära sidan",
    },
    confirmedFacts: ["Grundat 2016", "Första mötet är kostnadsfritt", "Skiss och budget inom tre veckor", "Rådgivning hemma 290 €", "Inredningsplan från 1 800 €", "Sex till åtta projekt om året", "Svar inom två vardagar", "Medlemmar i Inredningsarkitekterna SIO"],
  },
  linden: {
    invented: true,
    clientName: "Linden Physiotherapy",
    language: "en",
    photos: "good",
    context: {
      industry: "Physiotherapy",
      offering: "Physiotherapy for back, neck and shoulder pain, sports injuries and recovery after surgery. One therapist for each patient and a written plan after the first visit.",
      goal: "More first visits booked online",
      targetAudience: "Working adults in Helsinki with pain or an injury, often booking from a phone, many of them English-speaking",
      challenges: "People do not know whether they need a referral or how many visits it will take",
      designPreferences: "Calm and clear, not clinical",
    },
    confirmedFacts: ["Opened in 2015", "First visit 60 minutes, €89", "Follow-up visit 45 minutes, €72", "Exercise session 30 minutes, €45", "No referral needed", "Free cancellation up to 24 hours before", "Reply within one working day", "Physiotherapists registered with Valvira"],
  },
} satisfies Record<string, Brief>;
