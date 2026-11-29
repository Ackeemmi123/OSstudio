import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { typeset, typesetStrings, type TypesetLanguage } from "./typeset";

/** In these tests "_" stands for a no-break space (U+00A0), so it can be seen. Every example is invented. */
const NBSP = String.fromCharCode(0xa0);
const shown = (text: string) => text.replaceAll(NBSP, "_");
const set = (text: string, lang: TypesetLanguage) => shown(typeset(text, lang));

type Case = [before: string, after: string];

function cases(lang: TypesetLanguage, list: Case[]) {
  for (const [before, after] of list) {
    it(`${lang}: ${before}`, () => {
      expect(set(before, lang)).toBe(after);
    });
  }
}

function unchanged(lang: TypesetLanguage, list: string[]) {
  for (const text of list) {
    it(`${lang}, left alone: ${text}`, () => {
      expect(typeset(text, lang)).toBe(text);
    });
  }
}

const FI: Case[] = [
  // A figure and its unit or sign.
  ["Tuntihinta on 85 € ja alennus 15 %.", "Tuntihinta on 85_€ ja alennus 15_%."],
  ["Kesto 2 h tai 30 min, matka 5 km.", "Kesto 2_h tai 30_min, matka 5_km."],
  ["Tila on 120 m² ja katto 3 m korkea.", "Tila on 120_m² ja katto 3_m korkea."],
  ["Paino 12 kg, pituus 40 cm, 6 kpl.", "Paino 12_kg, pituus 40_cm, 6_kpl."],
  ["15 %:n säästöt ja 5 km:n matka.", "15_%:n säästöt ja 5_km:n matka."],
  ["Lounas 12,90 € arkisin.", "Lounas 12,90_€ arkisin."],
  ["Pykälä § 12 ja 5 §.", "Pykälä §_12 ja 5_§."],
  // Numbers in groups.
  ["Yli 1 200 asiakasta ja 23 500 asukasta.", "Yli 1_200 asiakasta ja 23_500 asukasta."],
  ["Hinta 1 000 € tai 2 429 500 kpl.", "Hinta 1_000_€ tai 2_429_500_kpl."],
  ["Laina 1 234,50 € kuussa.", "Laina 1_234,50_€ kuussa."],
  // After klo.
  ["Avaamme klo 9 ja suljemme klo 17.30.", "Avaamme klo_9 ja suljemme klo_17.30."],
  // Ranges.
  ["Avoinna ma-pe 7-15.", "Avoinna ma–pe 7–15."],
  ["Avoinna ma-pe klo 7.30-16.00, la 10-14.", "Avoinna ma–pe klo_7.30–16.00, la 10–14."],
  ["Auki 10:00-18:00.", "Auki 10:00–18:00."],
  ["Auki klo 9.15-12 ja 20-2.", "Auki klo_9.15–12 ja 20-2."],
  ["Yövuoro klo 22-6.", "Yövuoro klo_22–6."],
  ["Auki ma - pe klo 8 - 16.", "Auki ma–pe klo_8–16."],
  ["Auki 08-16.", "Auki 08–16."],
  ["Toiminut vuosina 2011-2026.", "Toiminut vuosina 2011–2026."],
  ["Toiminut 2011 - 2026.", "Toiminut 2011–2026."],
  ["Toiminut 2011 – 2026.", "Toiminut 2011–2026."],
  ["Auki 7.30 – 16.00.", "Auki 7.30–16.00."],
  ["Ryhmässä 4-6 henkilöä, alennus 10-15 %.", "Ryhmässä 4–6 henkilöä, alennus 10–15_%."],
  ["20-29-vuotiaat ja 1950-1990-luvuilla.", "20–29-vuotiaat ja 1950–1990-luvuilla."],
  ["Suljettu 1.-4.1. ja 1.3.-22.4.2026.", "Suljettu 1.–4.1. ja 1.3.–22.4.2026."],
  ["Kesto 2,5-3,5 h.", "Kesto 2,5–3,5_h."],
  ["Hinta 100-200 € henkilöltä.", "Hinta 100–200_€ henkilöltä."],
  ["Artikkeli, s. 123-145.", "Artikkeli, s. 123–145."],
  ["Lakimies 3-4/2019.", "Lakimies 3–4/2019."],
  // "s." before a figure is a page, not seconds; after one it is the number of pages.
  ["Lakimies 7-8/2015 s. 1023-1045.", "Lakimies 7–8/2015 s. 1023–1045."],
  ["Teos, 3. painos, 512 s.", "Teos, 3. painos, 512_s."],
  // Where Finnish differs from Swedish: the dash between figures in groups keeps its spaces.
  ["Hinta 2 600-2 700 euroa.", "Hinta 2_600–2_700 euroa."],
  ["Hinta 2 600 - 2 700 €.", "Hinta 2_600 – 2_700_€."],
  ["Noin 900 - 1 200 kävijää.", "Noin 900 – 1_200 kävijää."],
  // Quotes, apostrophes, ellipsis.
  ['Hän sanoi "kiitos" ja lähti.', "Hän sanoi ”kiitos” ja lähti."],
  ['"Paras lounas kaupungissa", sanoo asiakas.', "”Paras lounas kaupungissa”, sanoo asiakas."],
  ["Vaa'an lukema ja 'niin sanottu' sana.", "Vaa’an lukema ja ’niin sanottu’ sana."],
  ["Odota hetki...", "Odota hetki…"],
];

const SV: Case[] = [
  ["Priset är 85 € och rabatten 15 %.", "Priset är 85_€ och rabatten 15_%."],
  ["Alkoholhalten är 3,8 %.", "Alkoholhalten är 3,8_%."],
  ["Det tar 2 h eller 30 min, 5 km bort.", "Det tar 2_h eller 30_min, 5_km bort."],
  ["Lokalen är 120 m², avgiften 250 kr och 6 st.", "Lokalen är 120_m², avgiften 250_kr och 6_st."],
  ["Över 1 200 kunder och 512 419 invånare.", "Över 1_200 kunder och 512_419 invånare."],
  ["Beloppet är 1 234,50 kr.", "Beloppet är 1_234,50_kr."],
  ["Vi öppnar kl. 9 och stänger kl 17.30.", "Vi öppnar kl._9 och stänger kl_17.30."],
  ["Enligt 5 § och § 12.", "Enligt 5_§ och §_12."],
  ["Öppet mån-fre 7-15.", "Öppet mån–fre 7–15."],
  ["Öppet må-fr kl. 8.00-9.00, lö 10-14.", "Öppet må–fr kl._8.00–9.00, lö 10–14."],
  ["Öppet måndag-fredag 10:00-18:00.", "Öppet måndag–fredag 10:00–18:00."],
  ["Verksam 2000-2020.", "Verksam 2000–2020."],
  ["Se s. 3-5 och 300-400 deltagare.", "Se s. 3–5 och 300–400 deltagare."],
  ["Stängt 1.-4.1. och 1-15 juli.", "Stängt 1.–4.1. och 1–15 juli."],
  ["Kursen hålls 12-14.3.2026 kl. 9.00-16.30.", "Kursen hålls 12–14.3.2026 kl._9.00–16.30."],
  // Where Swedish differs from Finnish: no spaces, also between figures in groups.
  ["Priset är 2 600-2 700 euro.", "Priset är 2_600–2_700 euro."],
  ["Priset är 2 600 - 2 700 €.", "Priset är 2_600–2_700_€."],
  ['Hon sa "tack" och gick.', "Hon sa ”tack” och gick."],
  ["Mötet hålls i Stor...", "Mötet hålls i Stor…"],
  ["Marais' musik och 'kunskapshöjande verksamhet'.", "Marais’ musik och ’kunskapshöjande verksamhet’."],
];

const EN: Case[] = [
  ["It costs 85 € and takes 30 min.", "It costs 85_€ and takes 30_min."],
  ["The room is 120 m² and 5 km away.", "The room is 120_m² and 5_km away."],
  ["Doors open at 10 am and close at 6 pm.", "Doors open at 10_am and close at 6_pm."],
  ["Open Mon-Fri 7-15.", "Open Mon–Fri 7–15."],
  ["Open Monday-Friday 10:00-18:00.", "Open Monday–Friday 10:00–18:00."],
  ["In practice 2011-2026.", "In practice 2011–2026."],
  ["See pp. 123-145.", "See pp. 123–145."],
  ['She said "thank you" and left.', "She said “thank you” and left."],
  ['"Best lunch in town," says a guest.', "“Best lunch in town,” says a guest."],
  ["It's the client's choice, isn't it?", "It’s the client’s choice, isn’t it?"],
  ["The so-called 'quick fix' of the '90s.", "The so-called ‘quick fix’ of the ’90s."],
  ["Wait for it...", "Wait for it…"],
  ["Rock 'n' roll.", "Rock ’n’ roll."],
  ["Call +358 9 1234 567 (9 am-5 pm).", "Call +358 9 1234 567 (9_am-5_pm)."],
  ["Over 1 200 clients.", "Over 1_200 clients."],
];

/** Not prose, or not a range: nothing may change, in any language. */
const NEVER = [
  // Phone numbers.
  "Soita 040-123 4567 tai 040 123 4567.",
  "Puh. +358 40 123 4567",
  "Ring 08-713 10 00 eller 0480-897 00.",
  "Tfn +46 8 763 42 52 och 073-987 65 43.",
  "Vaihde (09) 123 4567, tel. 123-4567.",
  "Call +358 400 123 456.",
  "tfn 02-123 45 67",
  "Soita +358 (0)40 123 4567 tai +358401234567.",
  // Dates in ISO form, and a year with a month.
  "Päivitetty 2026-11-29.",
  "Updated 2026-11-29T10:00 and again 2026-12.",
  // Business IDs, personal and organisation numbers, bank accounts.
  "Y-tunnus 1234567-8",
  "FO-nummer 7654321-0, organisationsnummer 556677-8899.",
  "Henkilötunnus 010190-123A.",
  "IBAN FI12 3456 7890 1234 56",
  "Konto 200620-112467 och bankgiro 123-4567.",
  // Postal codes and addresses.
  "Esimerkkikatu 5 A 12, 00100 Helsinki",
  "PL 12, 20100 Turku ja 33100 Tampere",
  "Käyntiosoite: Esimerkkikatu 5-7 A 12, 00100 Helsinki",
  "Besök oss på Exempelgatan 12-14 eller Provvägen 3-5 B.",
  "Visit us at 10-12 Example Street or Example Road 3-5.",
  "Kontor: Exempelgränd 2-4, 114 55 Stockholm",
  // Codes.
  "Tuote ABC-123 ja A4-12, sarja 12-34-56.",
  "ISBN 978-952-00-0000-0",
  "Tuotenumero 123-456 ja malli 737-800.",
  "Art.nr 100-200",
  "Standardi SFS-EN 1090-2 ja ISO 9001.",
  // Web and e-mail addresses.
  "Katso https://example.com/hinnat-2020-2026?a=1-2 tai www.example.fi/ajat-7-15.",
  "Kirjoita info@example-7-15.fi tai myynti.2020-2026@example.org.",
  "Sivulla example.fi/tarjous-10-20 ja Instagram @esimerkki.2011-2026",
  // A dash in a sentence, a score, a compound: not a range.
  "Perustettu 2011 - 15 vuotta sitten.",
  "Perustettu 2011 – 15 vuotta sitten.",
  "Vaihe 1 - 2 viikkoa suunnittelua.",
  "Voitto 3-2 ja tasapeli 2-2.",
  "Lämpötila oli 5 -10 astetta.",
  "Avoinna 24-7, COVID-19 ja 10-vuotias.",
  "Vuosina 2019-20 ja kaudella 2025/26.",
  // Dates that are not ranges.
  "Kokous 15.10.2026 klo\u00a018.",
  "Vecka 51, december 2026",
  // Marks that are not quotes or apostrophes.
  'Näyttö 27" ja ruuvi 5\' pitkä.',
  "Täytä tähän: .....",
  // Four figures are not a group, and a year is not an amount.
  "Vuonna 2026 meillä oli 1200 asiakasta.",
  "Den 3 maj 2026 1 200 deltagare.",
  // No unit: a word that only starts like one, a letter that is part of an address.
  "Meitä on 5 henkilöä ja 3 miestä.",
  "Kerros 2 B ja 12 metriä.",
];

/** Already set as it should be. */
const ALREADY: Record<TypesetLanguage, string[]> = {
  fi: ["Avoinna ma–pe klo\u00a07.30–16.00.", "Hän sanoi ”kiitos”.", "Hinta 2\u00a0600 – 2\u00a0700\u00a0€.", "Hinta 23 500–24 700 euroa.".replace(/ (?=\d)/g, "\u00a0"), "Vaa’an lukema… ja 15\u00a0%.", "Toiminut vuosina 2011–2026."],
  sv: ["Öppet mån–fre kl.\u00a08.00–9.00.", "Hon sa ”tack”.", "Priset är 2\u00a0600–2\u00a0700\u00a0€.", "Undersökningen genomfördes 1 januari–30 juni 2013.", "Alkoholhalten är 3,8\u00a0%."],
  en: ["Open Mon–Fri 7–15.", "She said “thank you”.", "It’s 85\u00a0€… or less.", "In practice 2011–2026."],
};

describe("typeset: what changes", () => {
  cases("fi", FI);
  cases("sv", SV);
  cases("en", EN);
});

describe("typeset: what never changes", () => {
  for (const lang of ["fi", "sv", "en"] as const) unchanged(lang, NEVER);
  for (const lang of ["fi", "sv", "en"] as const) unchanged(lang, ALREADY[lang]);

  it("keeps what is not prose inside a sentence that is otherwise typeset", () => {
    expect(set('Soita 040-123 4567 ma-pe klo 8-16 tai kirjoita info@example.fi, "heti".', "fi")).toBe("Soita 040-123 4567 ma–pe klo_8–16 tai kirjoita info@example.fi, ”heti”.");
    expect(set("Ring +46 8 763 42 52, mån-fre kl. 9-17, 250 kr. Se www.example.se/pris-1-2.", "sv")).toBe("Ring +46 8 763 42 52, mån–fre kl._9–17, 250_kr. Se www.example.se/pris-1-2.");
    expect(set("Y-tunnus 1234567-8, perustettu 2011, avoinna 2011-2026, 2026-11-29.", "fi")).toBe("Y-tunnus 1234567-8, perustettu 2011, avoinna 2011–2026, 2026-11-29.");
  });

  it("keeps the lines of a text, and the marks a page is read by", () => {
    expect(set("Avgift: 5 €\nE-post: info@example.org\nTelefon: +358 40 123 4567\nÖppet: mån-fre 10-18", "sv")).toBe("Avgift: 5_€\nE-post: info@example.org\nTelefon: +358 40 123 4567\nÖppet: mån–fre 10–18");
    expect(set("15.10.2026 · Spelkväll kl. 18-21", "sv")).toBe("15.10.2026 · Spelkväll kl._18–21");
    expect(set("1. Första steget\n2. Andra steget 10-15 min", "sv")).toBe("1. Första steget\n2. Andra steget 10–15_min");
  });
});

describe("typeset: what always holds", () => {
  const all: [TypesetLanguage, string][] = [
    ...FI.map(([before]) => ["fi", before] as [TypesetLanguage, string]),
    ...SV.map(([before]) => ["sv", before] as [TypesetLanguage, string]),
    ...EN.map(([before]) => ["en", before] as [TypesetLanguage, string]),
    ...(["fi", "sv", "en"] as const).flatMap((lang) => NEVER.map((text) => [lang, text] as [TypesetLanguage, string])),
  ];

  it("gives the same text when run twice", () => {
    for (const [lang, text] of all) {
      const once = typeset(text, lang);
      expect(shown(typeset(once, lang)), text).toBe(shown(once));
    }
  });

  it("never makes a text longer, and changes no letter or figure", () => {
    const bare = (text: string) => text.replace(/[^\p{L}\d]/gu, "");
    for (const [lang, text] of all) {
      const once = typeset(text, lang);
      expect(once.length, text).toBeLessThanOrEqual(text.length);
      expect(bare(once), text).toBe(bare(text));
    }
  });

  it("uses the same quotation mark at both ends in Finnish and Swedish, and two in English", () => {
    expect(typeset('"a"', "fi")).toBe("”a”");
    expect(typeset('"a"', "sv")).toBe("”a”");
    expect(typeset('"a"', "en")).toBe("“a”");
  });

  it("leaves an empty text and a text with nothing to set as they are", () => {
    expect(typeset("", "fi")).toBe("");
    expect(typeset("Tervetuloa meille.", "fi")).toBe("Tervetuloa meille.");
  });
});

describe("typesetStrings", () => {
  it("sets the prose of an object and leaves the strings under the named keys", () => {
    const content = { name: "Firma 5 %", heading: { text: "Auki 7-15", origin: "brief" }, slug: "auki-7-15", list: ["10 €", { phone: "040-123 4567", note: "2 h" }], count: 3 };
    const out = typesetStrings(content, "fi", new Set(["name", "slug", "origin"]));
    expect(shown(JSON.stringify(out))).toBe(JSON.stringify({ name: "Firma 5 %", heading: { text: "Auki 7–15", origin: "brief" }, slug: "auki-7-15", list: ["10_€", { phone: "040-123 4567", note: "2_h" }], count: 3 }));
    expect(content.heading.text).toBe("Auki 7-15");
  });
});

describe("the Signature layer's counting figures", () => {
  // The layer counts a figure up when an element's text holds exactly one whole number
  // (signature/src/layer/modules/count.ts). It must read a typeset text as it read the written one.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(path.join(here, "../signature/src/layer/modules/count.ts"), "utf8");
  const built = readFileSync(path.join(here, "../signature/layer-dist/assets.mjs"), "utf8");
  const number = new RegExp(/const NUMBER = \/(.+)\/g;/.exec(source)![1], "g");
  /** What the module counts to, as it decides it: one number in the text, and not a decimal. */
  const countsTo = (text: string) => {
    const all = text.match(number) ?? [];
    return all.length !== 1 || /[.,]/.test(all[0]) ? null : { to: Number(all[0].replace(/\D/g, "")), as: all[0] };
  };

  it("reads the same figure from a typeset text as from the written one", () => {
    for (const [lang, text, to] of [
      ["fi", "10 €", 10],
      ["fi", "15 %", 15],
      ["sv", "45 min", 45],
      ["fi", "1 200", 1200],
      ["fi", "yli 1 200 asiakasta", 1200],
      ["sv", "2 429 500 kr", 2429500],
      ["en", "25 years", 25],
      ["fi", "1998", 1998],
    ] as const) {
      expect(countsTo(text)?.to, text).toBe(to);
      expect(countsTo(typeset(text, lang))?.to, text).toBe(to);
    }
    // The groups of a long number keep their no-break space while it counts.
    expect(countsTo(typeset("1 200", "fi"))?.as).toBe(`1${NBSP}200`);
  });

  it("still leaves a price, a range and opening hours alone", () => {
    for (const [lang, text] of [["fi", "89,50 €"], ["fi", "7.30-17"], ["sv", "kl. 8-16"], ["en", "24/7"], ["fi", "2 600 - 2 700 €"]] as const) {
      expect(countsTo(text), text).toBeNull();
      expect(countsTo(typeset(text, lang)), text).toBeNull();
    }
  });

  it("is built with the same reading of spaces: an ordinary, a no-break and a narrow no-break space", () => {
    const spaces = " " + NBSP + String.fromCharCode(0x202f);
    expect(source).toContain(`(?:[${spaces}]`);
    expect(built).toContain(`(?:[${spaces}]`);
  });
});
