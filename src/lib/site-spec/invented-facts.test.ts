/** The strict check on what an AI edit may add. Every name, address and number here is invented. */
import { describe, expect, it } from "vitest";
import { factsIn, inflectedForms, inflectsFrom, inventedFacts, isNumberWord, siteWords } from "./invented-facts";

const added = (after: string, before: string | string[], comment: string, site = siteWords([])) => inventedFacts(after, Array.isArray(before) ? before : [before], comment, site).map((fact) => fact.shown);

describe("the red team's cases, each dropped", () => {
  it("a surname that only shares its start with a place in the comment", () => {
    expect(added("Pidämme yhteyttä Saarisen kanssa.", "Pidämme yhteyttä.", "Olemme nyt Saarijärvellä.")).toEqual(["Saarisen"]);
    expect(added("Mukana myös Saarinen.", "Mukana myös.", "Olemme nyt Saarijärvellä.")).toEqual(["Saarinen"]);
  });

  it("an e-mail address that is only part of the one in the comment", () => {
    expect(added("Kysy lisää: virtanen@kivikko-test.fi", "Kysy lisää.", "Uusi osoite on anna.virtanen@kivikko-test.fi")).toEqual(["virtanen@kivikko-test.fi"]);
  });

  it("a name at the start of a sentence, after a colon or a full stop", () => {
    expect(added("Kysy lisää: Pekka vastaa.", "Kysy lisää.", "Lisää että vastaamme nopeasti.")).toEqual(["Pekka"]);
    expect(added("Pekka vastaa. Soita!", "Soita!", "Lisää että vastaamme nopeasti.")).toEqual(["Pekka"]);
    expect(added("Testinen vastaa puhelimeen.", "Soita meille.", "Lisää kuka vastaa.")).toEqual(["Testinen"]);
  });

  it("an e-mail address written around its @", () => {
    expect(added("Kysy lisää: pekka(at)kivikko-test.fi", "Kysy lisää.", "Lisää sähköposti.")).toEqual(["pekka@kivikko-test.fi"]);
    expect(added("Kysy lisää: pekka [at] kivikko-test [dot] fi", "Kysy lisää.", "Lisää sähköposti.")).toEqual(["pekka@kivikko-test.fi"]);
    expect(added("Write to pekka at kivikko-test dot fi", "Write to us.", "Add the e-mail.")).toEqual(["pekka@kivikko-test.fi"]);
    expect(added("Kysy lisää: pekka @ kivikko-test.fi", "Kysy lisää.", "Lisää sähköposti.")).toEqual(["pekka@kivikko-test.fi"]);
  });

  it("a number that is only part of a number in the comment", () => {
    expect(added("Palvelemme 24 h vuorokaudessa.", "Palvelemme.", "Uusi postinumero on 1240.")).toEqual(["24"]);
  });

  it("a name in lower case", () => {
    expect(added("kysy lisää: pekka testinen", "Kysy lisää.", "Lisää kuka vastaa.")).toEqual(["pekka"]);
  });

  it("a year and a phone number written in words", () => {
    expect(added("Toiminut vuodesta tuhatyhdeksänsataakahdeksankymmentäseitsemän.", "Toiminut pitkään.", "Lisää kauanko olemme toimineet.")).toEqual(["tuhatyhdeksänsataakahdeksankymmentäseitsemän"]);
    expect(added("Soita nolla neljä nolla yksi kaksi kolme.", "Soita meille.", "Lisää puhelinnumero.")).toEqual(["nolla", "neljä", "yksi", "kaksi", "kolme"]);
    expect(added("Since nineteen eighty-seven.", "Since long ago.", "Say how long.")).toEqual(["nineteen", "eighty", "seven"]);
    expect(added("Sedan nittonhundraåttiosju.", "Sedan länge.", "Skriv hur länge.")).toEqual(["nittonhundraåttiosju"]);
  });
});

describe("what may stand", () => {
  it("anything the comment or the text it replaces says, in any language, whatever its case", () => {
    expect(added("Vanha talo, oikeat korjaukset", "Rakennusperintö kuntoon", 'Uusi otsikko: "Vanha talo, oikeat korjaukset".')).toEqual([]);
    expect(added("Emeritusprofessori, rakennushistoria", "Professori, rakennushistoria", "Titteli on nykyään emeritusprofessori.")).toEqual([]);
    expect(added("Ti–La 7–14\nSu–Ma suljettu", ["Ti–La 7–15\nSu–Ma suljettu", "Tue–Sat 7–15\nSun–Mon closed"], "Uudet aukioloajat 7–14, korjatkaa kaikkialle.")).toEqual([]);
    expect(added("Tue–Sat 7–14\nSun–Mon closed", ["Ti–La 7–15\nSu–Ma suljettu", "Tue–Sat 7–15\nSun–Mon closed"], "Uudet aukioloajat 7–14, korjatkaa kaikkialle.")).toEqual([]);
    expect(added("Kysy lisää: toimisto@kivikko-test.example", "Kysy lisää: info@kivikko-test.example", "Sähköposti on vaihtunut: toimisto@kivikko-test.example")).toEqual([]);
    expect(added("Kysy: pekka@kivikko-test.fi", "Kysy.", "Uusi osoite pekka(at)kivikko-test.fi")).toEqual([]);
  });

  it("ordinary words at the start of a sentence: common ones, and those the site writes in lower case", () => {
    const site = siteWords(["Leivomme pullat itse. Tuoreet pullat leivomme joka aamu."]);
    expect(added("Leivomme pullat joka aamu.", "Tervetuloa.", "Lisää että pullat leivotaan joka aamu.", site)).toEqual([]);
    expect(added("Meillä pullat leivotaan joka aamu.", "Tervetuloa.", "Lisää että pullat leivotaan joka aamu.")).toEqual([]);
    // Without the site's own words, an unknown word at a sentence start is treated as a name: strict.
    expect(added("Leivomme pullat joka aamu.", "Tervetuloa.", "Lisää että pullat leivotaan joka aamu.")).toEqual(["Leivomme"]);
  });

  it("a name the site writes with a capital is a name in lower case too", () => {
    const site = siteWords(["Asiantuntijana toimii Aino Testinen (TEST)."], ["Aino Testinen (TEST)"]);
    expect(site.names.has("testinen")).toBe(true);
    expect(added("kysy testiseltä tai testinen", "Kysy meiltä.", "Lisää kuka vastaa.", site)).toEqual(["testinen"]);
  });

  it("an address, a handle and a web address are facts; a time of day in the comment's digits is not new", () => {
    expect(added("Katso kivikko-test.fi ja @kivikkotest", "Katso.", "Lisää linkki.").sort()).toEqual(["@kivikkotest", "kivikko-test.fi"]);
    expect(added("Katso https://www.kivikko-test.fi/yhteys/", "Katso.", "Lisää linkki kivikko-test.fi/yhteys")).toEqual([]);
    expect(added("Avoinna 7.30–14", "Avoinna.", "Auki 7:30–14")).toEqual([]);
  });

  it("invisible characters and look-alike digits do not hide a fact", () => {
    expect(added("Soita: ２４", "Soita.", "Lisää numero.")).toEqual(["24"]);
    expect(added("Kysy: Pek​ka", "Kysy.", "Lisää nimi.")).toEqual(["Pekka"]);
  });
});

describe("Finnish case endings, only on a base form from the comment", () => {
  it("accepts the usual endings and stem changes", () => {
    for (const [base, form] of [
      ["Kuvitelmasäätiö", "Kuvitelmasäätiölle"],
      ["Virtanen", "Virtaselle"],
      ["Virtanen", "Virtasta"],
      ["Pekka", "Pekan"],
      ["Pekka", "Pekkaan"],
      ["Saarijärvi", "Saarijärvellä"],
      ["Helsinki", "Helsingissä"],
      ["Lahti", "Lahdessa"],
      ["Lindholm", "Lindholmille"],
      ["Yhdistys", "Yhdistykselle"],
      ["Turku", "Turussa"],
    ]) {
      expect(inflectedForms(base).has(form.toLocaleLowerCase("fi")), `${base} → ${form}`).toBe(true);
    }
  });

  it("accepts nothing else: no prefix, no other suffix, not the other way round", () => {
    expect(inflectsFrom("Saarinen", ["saarijärvellä"])).toBe(false);
    expect(inflectsFrom("Saarinen", ["saari"])).toBe(false);
    expect(inflectsFrom("Pekkanen", ["pekka"])).toBe(false);
    expect(inflectsFrom("Virtanen", ["virta"])).toBe(false);
    expect(inflectsFrom("Saarijärvi", ["saarijärvellä"])).toBe(false);
    expect(inflectsFrom("Annika", ["anna"])).toBe(false);
    expect(inflectsFrom("Ab", ["a"])).toBe(false);
  });

  it("applies to the comment's words, not the replaced text's", () => {
    expect(added("Kysy Testiseltä.", "Kysy Aino Testiseltä?", "Lisää kysymysmerkki pois.")).toEqual([]);
    expect(added("Kysy Testiselle.", "Kysy Testinen.", "Korjaa.")).toEqual(["Testiselle"]);
    expect(added("Kysy Testiselle.", "Kysy.", "Lisää Testinen.")).toEqual([]);
  });
});

describe("the pieces", () => {
  it("knows numbers in words, and words that only look like them", () => {
    for (const word of ["kolme", "kolmelle", "kaksituhattakaksikymmentäkuusi", "yksitoista", "noll", "nittonhundra", "twenty", "thousand"]) expect(isNumberWord(word), word).toBe(true);
    for (const word of ["en", "ett", "one", "yhdessä", "satama", "toista", "often", "tone", "enter", "kuukausi"]) expect(isNumberWord(word), word).toBe(false);
  });

  it("finds every kind of fact once", () => {
    expect(factsIn("Pekka (TEST) vastaa: 040 123 4567, pekka@kivikko-test.fi, www.kivikko-test.fi.").map((fact) => `${fact.kind}:${fact.key}`)).toEqual([
      "email:pekka@kivikko-test.fi",
      "web address:kivikko-test.fi",
      "number:040",
      "number:123",
      "number:4567",
      "name:pekka",
      "name:test",
    ]);
  });
});
