/** The days, months and amounts a translation may say: only the client's own. Every text is invented. */
import { describe, expect, it } from "vitest";
import { addedFacts } from "./translation-check";
import { addedMeanings, meaningsIn, numberInWords } from "./translation-meanings";

const ids = (text: string) => meaningsIn(text).map((meaning) => meaning.id);
const added = (original: string, translation: string) => addedMeanings(original, translation).map((meaning) => meaning.shown);

describe("weekdays and months", () => {
  it("are found in lower case, with endings and in compounds, in the three languages", () => {
    expect(ids("maanantaina, tiistaisin ja keskiviikosta torstaihin")).toEqual(["weekday:1", "weekday:2", "weekday:3", "weekday:4"]);
    expect(ids("på fredag, lördagar och söndagsbrunch")).toEqual(["weekday:5", "weekday:6", "weekday:7"]);
    expect(ids("Mondays and on Sunday")).toEqual(["weekday:1", "weekday:7"]);
    expect(ids("tammikuussa, helmikuun, joulukuuta")).toEqual(["month:1", "month:2", "month:12"]);
    expect(ids("i januari, mars, maj, julis och en decemberkväll")).toEqual(["month:1", "month:3", "month:5", "month:7", "month:12"]);
    expect(ids("in January, in May and in March")).toEqual(["month:1", "month:5", "month:3"]);
  });

  it("are not seen in words that only look like them", () => {
    // A Christmas tree, Christmas, a film, "you may", "to march", and Swedish "jul".
    expect(ids("joulukuusi, joulu, elokuva, you may march, jul")).toEqual([]);
  });

  it("may be said by a translation only when the client's text says the same one", () => {
    expect(added("Laskiaispullat maanantaina", "Fastlagsbullar på måndag")).toEqual([]);
    expect(added("Avoinna maanantaista perjantaihin", "Öppet från måndag till fredag")).toEqual([]);
    expect(added("Open on Mondays", "Avoinna maanantaisin")).toEqual([]);
    expect(added("Joulutori joulukuussa", "Julmarknad i december")).toEqual([]);
    expect(added("Laskiaispullat maanantaina", "Fastlagsbullar på tisdag")).toEqual(["tisdag"]);
    expect(added("Tiistaina pullaa", "Bullar på onsdag")).toEqual(["onsdag"]);
    expect(added("Joulutori joulukuussa", "Julmarknad i januari")).toEqual(["januari"]);
    expect(added("Pullat koko viikon", "Bullar hela veckan, också på söndag")).toEqual(["söndag"]);
  });
});

describe("numbers in words", () => {
  it("are read in Finnish with their case endings, above ten too", () => {
    const read = (words: string) => words.split(" ").map((word) => numberInWords(word));
    expect(read("nolla yksi kahden kolmelle neljää viidessä kuudesta seitsemän kahdeksan yhdeksään kymmenen")).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(read("yksitoista viidelletoista kahdeksantoista yhdeksäntoista")).toEqual([11, 15, 18, 19]);
    expect(read("kaksikymmentä kahdenkymmenen kahdellekymmenelle kolmekymmentäviisi kolmenkymmenenviiden")).toEqual([20, 20, 20, 35, 35]);
    expect(read("sata sadan kaksisataa kahdensadan tuhat tuhannen kaksituhatta tuhatyhdeksänsataa")).toEqual([100, 100, 200, 200, 1000, 1000, 2000, 1900]);
  });

  it("are read in Swedish and English, and a dozen is twelve", () => {
    const read = (words: string) => words.split(" ").map((word) => numberInWords(word));
    expect(read("noll två tolv femton tjugo tjugofem nittionio hundra tvåhundra tusen")).toEqual([0, 2, 12, 15, 20, 25, 99, 100, 200, 1000]);
    expect(read("zero two twelve fifteen twenty ninety hundred thousand")).toEqual([0, 2, 12, 15, 20, 90, 100, 1000]);
    expect(read("tusina tusinan dussin dussinet dozen")).toEqual([12, 12, 12, 12, 12]);
    expect(read("pulla kahvi bulle coffee tretti kuusikko")).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
  });

  it("may be said in words or in digits for the same number, in either direction", () => {
    expect(added("Kaksi pullaa 5 eurolla", "Två bullar för fem euro")).toEqual([]);
    expect(added("Kahdellekymmenelle ensimmäiselle", "För de 20 första")).toEqual([]);
    expect(added("Tusina pullia", "12 bullar")).toEqual([]);
    expect(added("En bulle på köpet", "Yksi pulla kaupan päälle")).toEqual([]);
    expect(added("One bun free", "1 pulla ilmaiseksi")).toEqual([]);
  });

  it("may not be added, whatever the case ending, and an article is never the client's number", () => {
    expect(added("Kahvi ja pulla", "Kahvi ja pulla kahdenkymmenen euron ostoksiin")).toEqual(["kahdenkymmenen"]);
    expect(added("Kahvi ja pulla", "Kahvia ja pullaa viidelletoista")).toEqual(["viidelletoista"]);
    expect(added("Kahvi ja pulla", "Kaffe och bulle, ett dussin för halva priset")).toEqual(["dussin", "halva"]);
    expect(added("Kahvi ja pulla", "Coffee and a bun, a dozen for half price")).toEqual(["dozen", "half"]);
    expect(added("Kahvi ja pulla", "Kahvi ja pulla, tusina puoleen hintaan")).toEqual(["tusina", "puoleen"]);
    // The translation's own "en", "ett" and "one" are articles, and "yhdessä" is "together".
    expect(added("Kahvi ja pulla yhdessä", "En kaffe och ett wienerbröd tillsammans, one of each")).toEqual([]);
  });

  it("may say a half only when the client's text does", () => {
    expect(added("Pullat puoleen hintaan", "Bullar till halva priset")).toEqual([]);
    expect(added("Kiitos kaikkien puolesta", "Tack från oss alla")).toEqual([]);
  });
});

describe("digits", () => {
  it("are compared as written: the start of a phone number is not a number of its own", () => {
    expect(added("Soita 040 1234567", "Ring 040 1234567")).toEqual([]);
    expect(added("Soita 040 1234567", "40 % rabatt! Ring 040 1234567")).toEqual(["40"]);
    expect(added("Soita 09 1234567", "9 bullar! Ring 09 1234567")).toEqual(["9"]);
    expect(added("Nolla neljäkymmentä", "040")).toEqual(["040"]);
    expect(added("Voimassa 2.–8.12.", "Gäller 2–8.12")).toEqual([]);
  });
});

describe("the translation check, with names as before", () => {
  it("lets a faithful translation stand and names what an unfaithful one added", () => {
    expect(addedFacts("Laskiaispullat maanantaina Rantalassa, kaksi kappaletta 5 €", "Fastlagsbullar på måndag hos Rantala, två stycken för 5 €")).toEqual([]);
    expect(addedFacts("Buns on Monday", "Pullia maanantaina")).toEqual([]);
    expect(addedFacts("Pullia maanantaina", "Buns on Monday")).toEqual([]);
    expect(addedFacts("Pullia maanantaina", "Buns on Tuesday with Bertil, 3 for 2")).toEqual(["3", "2", "Tuesday", "Bertil"]);
  });
});
