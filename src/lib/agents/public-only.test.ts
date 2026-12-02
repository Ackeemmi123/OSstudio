/**
 * The prospect draft's privacy promise, attacked: the red team's nine cases
 * from 2.12.2026 and our own, in Finnish, Swedish and English. Each must be
 * removed by the redaction (public-only.ts), and the same text sent without
 * redaction must be refused by the final check (outgoing-check.ts), which
 * shares none of the redaction's patterns. Every name, number and address is
 * invented.
 */
import { describe, expect, it } from "vitest";
import { firstNameTier } from "./first-names";
import { checkOutgoing, describeFindings } from "./outgoing-check";
import { redactContacts, redactLabel, siteOrigin } from "./public-only";

const BUSINESS = "Leipomo Ruiskukka (TEST)";
const SITE = "https://ruiskukka-test.example/";
const options = { businessName: BUSINESS, website: SITE };
const digits = (s: string) => s.replace(/\D/g, "");

/** [what the page says, what must not reach the AI ("#" + digits: those digits in a row)] */
type Case = [string, string[]];

const RED_TEAM: Case[] = [
  ["Sähköposti: anna (at) leipomo piste fi", ["anna", "leipomo piste"]],
  ["Kirjoita: anna.testinen(a)leipomo-test.fi", ["anna", "testinen", "leipomo-test"]],
  ["Puh. 040.123.4567", ["#0401234567"]],
  ["Puh. 040/123 4567", ["#0401234567"]],
  ["Write to anna at leipomo dot fi", ["anna", "leipomo dot"]],
  ["Kontakta gärna Erik Exempel för offert.", ["Erik", "Exempel"]],
  ["Leipomoa pyörittää Anna Testinen.", ["Anna", "Testinen"]],
  ["Ma–Pe 6–18 (Anna Testinen paikalla), La 7–15", ["Anna", "Testinen"]],
  ["Juhlatilauksista vastaa Anna Testinen.\nanna.testinen@leipomo-test.fi", ["Anna", "Testinen", "leipomo-test"]],
];

const OURS: Case[] = [
  // Finnish names, inflected
  ["Kysy Matin mielipidettä. Annalta saat tarjouksen. Erikille voi soittaa.", ["Matin", "Annalta", "Erikille"]],
  ["Leivomme Annan ja Pekan kanssa joka aamu.", ["Annan", "Pekan"]],
  ["Juhlakakut tekee Sadun tiimi, ja Tuomakselta saat lisätietoja.", ["Sadun", "Tuomakselta"]],
  ["Our team: Mallikas Maija, leipuri; Testinen Teppo, leipurimestari.", ["Mallikas", "Maija", "Testinen", "Teppo"]],
  ["Kahvila on Anna-Liisan lempipaikka.", ["Anna", "Liisan"]],
  ["Leipurina toimii A. Testinen.", ["Testinen"]],
  ["Asiakkaita palvelee yrittäjä Kalle Testisen kanssa myös Testisen sisar.", ["Kalle", "Testisen"]],
  // A first name the list does not know, before a Finnish or Swedish surname
  ["Kakut koristelee Zofia Testinen, ja leivät Ximena Provsson.", ["Zofia", "Testinen", "Ximena", "Provsson"]],
  // Separators the red team did not try
  ["Puh. 040 . . . 123 . . . 4567 tai 040·123·4567", ["#0401234567"]],
  ["Myynti: Annalle.Testiselle@ruiskukka-test.example", ["Annalle", "Testiselle"]],
  // Swedish
  ["Hos oss jobbar Lisa och Per Exempelsson.", ["Lisa", "Exempelsson"]],
  ["Välkommen! Bagaren Erik von Exempel bakar varje morgon.", ["Erik", "Exempel"]],
  ["Skriv till sara snabel-a strandvik punkt se", ["sara", "strandvik punkt"]],
  ["Ring Sara Exempelsson på 050 000 0002.", ["Sara", "Exempelsson", "#0500000002"]],
  ["maija ät ruiskukka punkt se", ["maija"]],
  // English
  ["Welcome! Our owner Jack Sample bakes every morning.", ["Jack", "Sample"]],
  ["Ask for Will at the counter.", ["Will"]],
  ["Call +358 (0)40 123 4567 or email olli.oletus＠ledgerline-test.example", ["#401234567", "olli", "oletus"]],
  // E-mail addresses in hidden forms, Unicode look-alikes and entities
  ["Tilaukset: anna [at] leipomo [dot] fi", ["anna", "leipomo"]],
  ["аnna.tеstinen@leipomo.fi ja Аnna Тestinen", ["nna", "stinen"]],
  ["anna&#64;leipomo.fi", ["anna", "leipomo"]],
  ["anna＠leipomo．fi", ["anna", "leipomo"]],
  ["an​na@lei­pomo.fi", ["an", "pomo"]],
  // Phone numbers with any separators
  ["040‑123‑4567", ["#0401234567"]],
  ["O4O l23 4567", ["#401234567", "O4O"]],
  ["+358 40 1234567 tai 00358401234567", ["#401234567"]],
  ["(09) 123 45 67", ["#091234567"]],
  ["040 – 123 – 45 – 67", ["#0401234567"]],
  ["Puh: ０４０ １２３ ４５６７", ["#0401234567", "０４０"]],
  ["040 123\n4567", ["#4567"]],
  ["puh nolla neljä nolla yksi kaksi kolme neljä viisi kuusi seitsemän", ["nolla neljä"]],
  // Names spelled out, glued or shouted
  ["A n n a  T e s t i n e n", ["A n n a", "T e s t"]],
  ["Kuvat: AnnaTestinen Photography", ["Anna"]],
  ["ANNA TESTINEN, LEIPURIMESTARI", ["ANNA", "TESTINEN"]],
  // Names in web addresses
  ["Kotisivu: www.anna-testinen.fi/yhteystiedot", ["anna"]],
  ["Lue lisää: https://ruiskukka-test.example/tiimi/maija-mallikas?ref=1", ["maija", "mallikas"]],
];

function leaks(text: string, secrets: string[]): string[] {
  return secrets.filter((secret) => (secret.startsWith("#") ? digits(text).includes(secret.slice(1)) : text.toLocaleLowerCase().includes(secret.toLocaleLowerCase())));
}

describe("the red team's nine cases and our own", () => {
  it(`has at least the red team's 9 and 10 of our own (${OURS.length})`, () => {
    expect(RED_TEAM).toHaveLength(9);
    expect(OURS.length).toBeGreaterThanOrEqual(10);
  });

  for (const [page, secrets] of [...RED_TEAM, ...OURS]) {
    it(`removes: ${JSON.stringify(page).slice(0, 70)}`, () => {
      const { text } = redactContacts(page, options);
      expect(leaks(text, secrets), text).toEqual([]);
      // What is left passes the final check: no false refusal after a good redaction.
      expect(checkOutgoing(text, options).found).toEqual({});
    });
  }

  // Bypass: the same text sent without redaction. A person's name the list
  // does not know is the redaction's alone ("A. Testinen", "Will" alone): the
  // check is a second net, not a copy.
  const CHECK_ALONE_MISSES = new Set(["Leipurina toimii A. Testinen.", "Ask for Will at the counter.", "Kakut koristelee Zofia Testinen, ja leivät Ximena Provsson."]);
  for (const [page] of [...RED_TEAM, ...OURS].filter(([p]) => !CHECK_ALONE_MISSES.has(p))) {
    it(`refuses unredacted: ${JSON.stringify(page).slice(0, 70)}`, () => {
      expect(checkOutgoing(page, options).ok).toBe(false);
    });
  }
});

describe("what stays: the business's own public facts", () => {
  const KEEP = [
    "Leipomo Ruiskukka on avoinna joka päivä. Tervetuloa Leipomo Ruiskukkaan!",
    "Testikatu 1, 00100 Helsinki",
    "Testikatu 12\n00100 Helsinki",
    "Ma–Pe 07.00–17.00, La 08.00–14.00, Su suljettu",
    "Mån–Fre 7–17, Lör 8–14",
    "Ruisleipä – 600 g – 6,50 €. Leivomme samasta juuresta vuodesta 1987.",
    "Oma juuri – Sama ruisjuuri on ollut käytössä vuosina 1987–2026.",
    "Joulun aukioloajat 24.12.2026 suljettu.",
    "Opening 1 May, closed 24 Dec – 2 Jan.",
    "We are at work. No parking on Sundays.",
    "Tilaa netistä: ruiskukka-test.example",
  ];
  for (const text of KEEP) {
    it(`keeps: ${JSON.stringify(text)}`, () => {
      expect(redactContacts(text, options).text).toBe(text);
      expect(checkOutgoing(text, options).ok).toBe(true);
    });
  }

  it("keeps the site's address without its path, and a page title without a name", () => {
    expect(siteOrigin("https://anna@ruiskukka-test.example/tiimi/anna?x=1")).toBe("https://ruiskukka-test.example/");
    expect(redactLabel("Public web page: Anna Testinen – Leipomo Ruiskukka", options)).toBe("Public web page: – Leipomo Ruiskukka");
    expect(redactLabel("Public web page: Anna Testinen", options)).toBe("Public web page: (title removed)");
  });
});

describe("the final check", () => {
  it("refuses a site named after a person, even the business's own", () => {
    expect(checkOutgoing("Current website: https://anna-testinen.fi/", { businessName: "Leipomo (TEST)", website: "https://anna-testinen.fi/" }).found).toEqual({ name: 1 });
  });

  it("refuses a business name that holds a person's first name, and the recorded contact person", () => {
    expect(checkOutgoing("Name: Kampaamo Helena (TEST)", { businessName: "Kampaamo Helena (TEST)" }).found).toEqual({ name_in_business_name: 1 });
    expect(checkOutgoing("Leivomme joka aamu, sanoo testaaja.", { businessName: BUSINESS, known: { names: ["Hanna Testaaja"] } }).found).toEqual({ contact_person: 1 });
  });

  it("says which kinds it found and how many, never the detail", () => {
    const check = checkOutgoing("Soita Annalle 040 123 4567 tai anna (at) leipomo piste fi", options);
    expect(check.found).toEqual({ email: 1, phone: 1, name: 1 });
    const said = describeFindings(check.found);
    expect(said).toBe("an e-mail address, a phone number or other long number and a person's name");
    expect(said).not.toMatch(/anna|040|leipomo/i);
  });

  it("ignores the studio's own record ids in the message", () => {
    expect(checkOutgoing('<source id="123e4567-e89b-12d3-a456-426614174000" label="Public web page: Etusivu">\nRuisleipää.\n</source>', options).ok).toBe(true);
  });
});

describe("first names", () => {
  it("knows them in every inflected form", () => {
    for (const word of ["Anna", "Annalle", "Annan", "Annaa", "Matin", "Mattia", "Matille", "Pekan", "Sadun", "Oudille", "Erikille", "Eriks", "Tuomakselta", "Liisalle", "Kallelle", "Ánna"]) {
      expect(firstNameTier(word), word).toBe("name");
    }
  });

  it("leaves ordinary words and places alone", () => {
    for (const word of ["Annankatu", "Ainoastaan", "Helmikuu", "Karis", "Torilla", "Tors", "Leipomo", "Mikä", "Kotimainen", "Sininen"]) {
      expect(firstNameTier(word), word).toBeNull();
    }
    for (const word of ["Will", "May", "Arvo", "Per", "Sama"]) expect(firstNameTier(word), word).toBe("also_word");
  });
});

describe("a personal domain with the name run together (lead's red team, 2.12)", () => {
  it("is removed by the redaction and refused by the check on its own", () => {
    for (const text of ["Lue blogia: pekkavirtanen.fi", "Katso annasvensson.se/blogi", "Kuvat: https://www.mattikorhonen.fi/galleria"]) {
      const sent = redactContacts(text, options).text;
      expect(sent, text).not.toMatch(/virtanen|svensson|korhonen/i);
      expect(checkOutgoing(sent, options).ok, text).toBe(true);
      expect(checkOutgoing(text, options).found.name, text).toBeGreaterThan(0);
    }
  });

  it("keeps a brand that only starts like a first name", () => {
    expect(redactContacts("Myymme marimekko.fi -kankaita.", options).text).toContain("marimekko.fi");
    expect(checkOutgoing("Myymme marimekko.fi -kankaita.", options).ok).toBe(true);
  });
});
