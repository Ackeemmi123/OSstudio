/**
 * The words of the client app's Lunch screen, in Finnish, Swedish and
 * English. Short and plain, like the rest (words.ts).
 */
import type { Day } from "@/lib/client-app/hours";
import type { LunchProblem } from "@/lib/client-app/lunch";
import type { AppLocale } from "./words";

export interface LunchWords {
  button: string;
  title: string;
  lead: string;
  /** How a line is written, with an example. */
  how: string;
  /** What the marks mean; `marks` is "L laktoositon, G gluteeniton, …". */
  marks: (marks: string) => string;
  writeIn: (language: string) => string;
  aiNote: string;
  preview: string;
  previewTitle: string;
  previewLead: string;
  /** Some dishes got no safe translation and are shown in the client's own words in that language. */
  notTranslated: (count: number, language: string) => string;
  ownWords: string;
  /** Publishing an empty list takes the lunch off the site. */
  emptyNow: string;
  published: string;
  removed: string;
  edit: string;
  changedLunch: string;
  noDishes: string;
  problems: Record<LunchProblem["code"] | "empty", string>;
  /** A problem with one dish, by its line in the day's field. */
  onLine: (line: number, text: string) => string;
  /** The button beside a day's label that adds the day before's dishes to it; `copyTo` is said to screen readers only. */
  copyFrom: (from: Day) => string;
  copyTo: (to: Day) => string;
  /** Marks in small letters that stay part of a dish's name ("l, g"), and the one-tap fix. */
  unreadMarks: (marks: string) => string;
  fixMarks: string;
  /** The preview's one action when the list is empty: publishing it takes the lunch off the site. */
  removeAction: string;
}

export const LUNCH_WORDS: Record<AppLocale, LunchWords> = {
  fi: {
    button: "Lounaslista",
    title: "Lounaslista",
    lead: "Kirjoita lounas päivä kerrallaan. Jokainen päivä näkyy sivustollasi oman päivänsä loppuun ja poistuu sitten itsestään.",
    how: "Yksi ruoka riville. Lisää perään merkinnät ja hinta, jos haluat. Esimerkiksi: Lohikeitto L, G 12,90",
    marks: (marks) => `Merkinnät isoilla kirjaimilla: ${marks}. Sivustolle tulee listan alle selitys käyttämistäsi merkinnöistä.`,
    writeIn: (language) => `Kirjoita kielellä: ${language}.`,
    aiNote: "Sivustosi muut kielet käännetään tekoälyllä. Näet käännökset ennen kuin mitään julkaistaan.",
    preview: "Käännä ja esikatsele",
    previewTitle: "Tarkista ennen julkaisua",
    previewLead: "Näin luimme listasi. Tarkista erityisesti merkinnät ja hinnat.",
    notTranslated: (count, language) => `${count === 1 ? "Yhdelle ruoalle" : `${count} ruoalle`} emme saaneet varmaa käännöstä kielelle ${language}. ${count === 1 ? "Se näkyy" : "Ne näkyvät"} sillä kielellä sinun sanoillasi.`,
    ownWords: "sinun sanoillasi",
    emptyNow: "Lista on tyhjä. Kun julkaiset, lounaslista poistuu sivustolta.",
    published: "Julkaistu. Lounaslista näkyy nyt sivustollasi.",
    removed: "Lounaslista poistettiin sivustolta.",
    edit: "Muuta listaa",
    changedLunch: "Lounaslistaa muutettiin",
    noDishes: "Ei lounasta",
    problems: {
      shape: "Lomakkeen tiedot eivät tulleet perille kokonaan. Kirjoittamasi on tallessa alla: tarkista se ja yritä uudelleen.",
      date: "Päivä ei kuulu tähän lomakkeeseen. Kirjoittamasi on tallessa: tarkista päivät ja yritä uudelleen.",
      ended: "Tämä päivä on jo mennyt, joten sitä ei voi enää julkaista. Siirrä ruoat toiselle päivälle tai poista ne.",
      too_far: "Tämä päivä on yli kahden viikon päässä. Lounaan voi kirjoittaa enintään kahdeksi viikoksi eteenpäin.",
      too_many_days: "Listalla on yli 14 päivää. Poista osa päivistä.",
      too_many_dishes: "Tälle päivälle on kirjoitettu yli 8 ruokaa. Poista ylimääräiset tai siirrä ne toiselle päivälle.",
      dish_long: "Ruoan nimessä on yli 80 merkkiä. Lyhennä sitä.",
      characters: "Ruoan nimessä on merkki < tai >. Poista se.",
      price: "Hinta on yli 999,99 €. Tarkista hinta.",
      diets: "Merkintää ei tunnistettu. Käytä merkintöjä L, VL, G, M, VE ja VEG.",
      empty: "Listalla ei ole yhtään ruokaa. Kirjoita vähintään yksi ruoka.",
    },
    onLine: (line, text) => `Rivi ${line}: ${text}`,
    copyFrom: (from) => `Kopioi ${{ mon: "maanantain", tue: "tiistain", wed: "keskiviikon", thu: "torstain", fri: "perjantain", sat: "lauantain", sun: "sunnuntain" }[from]} ruoat`,
    copyTo: (to) => ({ mon: "maanantaille", tue: "tiistaille", wed: "keskiviikolle", thu: "torstaille", fri: "perjantaille", sat: "lauantaille", sun: "sunnuntaille" })[to],
    unreadMarks: (marks) => `”${marks}” jää osaksi ruoan nimeä, koska merkinnät luetaan vain isoilla kirjaimilla.`,
    fixMarks: "Korjaa merkinnät isoiksi kirjaimiksi",
    removeAction: "Poista lounaslista sivustolta",
  },
  sv: {
    button: "Lunchmeny",
    title: "Lunchmeny",
    lead: "Skriv lunchen dag för dag. Varje dag syns på din webbplats till dagens slut och försvinner sedan av sig själv.",
    how: "En rätt per rad. Lägg till märkningar och pris efter rätten om du vill. Till exempel: Laxsoppa L, G 12,90",
    marks: (marks) => `Märkningar med stora bokstäver: ${marks}. På webbplatsen förklaras de märkningar du använder under listan.`,
    writeIn: (language) => `Skriv på: ${language}.`,
    aiNote: "Webbplatsens andra språk översätts med AI. Du ser översättningarna innan något publiceras.",
    preview: "Översätt och förhandsgranska",
    previewTitle: "Kontrollera före publicering",
    previewLead: "Så här läste vi din lista. Kontrollera särskilt märkningar och priser.",
    notTranslated: (count, language) => `${count === 1 ? "En rätt" : `${count} rätter`} fick ingen säker översättning till ${language}. ${count === 1 ? "Den visas" : "De visas"} på det språket med dina egna ord.`,
    ownWords: "med dina egna ord",
    emptyNow: "Listan är tom. När du publicerar tas lunchmenyn bort från webbplatsen.",
    published: "Publicerat. Lunchmenyn syns nu på din webbplats.",
    removed: "Lunchmenyn togs bort från webbplatsen.",
    edit: "Ändra listan",
    changedLunch: "Lunchmenyn ändrades",
    noDishes: "Ingen lunch",
    problems: {
      shape: "Formulärets uppgifter kom inte fram helt. Det du skrev finns kvar nedan: kontrollera det och försök igen.",
      date: "Dagen hör inte till det här formuläret. Det du skrev finns kvar: kontrollera dagarna och försök igen.",
      ended: "Den här dagen har redan varit, så den kan inte publiceras längre. Flytta rätterna till en annan dag eller ta bort dem.",
      too_far: "Den här dagen är mer än två veckor bort. Lunchen kan skrivas högst två veckor framåt.",
      too_many_days: "Listan har fler än 14 dagar. Ta bort några av dagarna.",
      too_many_dishes: "Den här dagen har fler än 8 rätter. Ta bort de som är för många eller flytta dem till en annan dag.",
      dish_long: "Rättens namn har fler än 80 tecken. Korta av det.",
      characters: "Rättens namn har tecknet < eller >. Ta bort det.",
      price: "Priset är över 999,99 €. Kontrollera priset.",
      diets: "Märkningen kändes inte igen. Använd märkningarna L, VL, G, M, VE och VEG.",
      empty: "Listan har inga rätter. Skriv minst en rätt.",
    },
    onLine: (line, text) => `Rad ${line}: ${text}`,
    copyFrom: (from) => `Kopiera ${{ mon: "måndagens", tue: "tisdagens", wed: "onsdagens", thu: "torsdagens", fri: "fredagens", sat: "lördagens", sun: "söndagens" }[from]} rätter`,
    copyTo: (to) => `till ${{ mon: "måndag", tue: "tisdag", wed: "onsdag", thu: "torsdag", fri: "fredag", sat: "lördag", sun: "söndag" }[to]}`,
    unreadMarks: (marks) => `”${marks}” blir en del av rättens namn, eftersom märkningar bara läses med stora bokstäver.`,
    fixMarks: "Rätta märkningarna till stora bokstäver",
    removeAction: "Ta bort lunchmenyn från webbplatsen",
  },
  en: {
    button: "Lunch menu",
    title: "Lunch menu",
    lead: "Write the lunch day by day. Each day shows on your site until the day is over, and then goes by itself.",
    how: "One dish per line. Add the marks and a price after it if you like. For example: Salmon soup L, G 12,90",
    marks: (marks) => `Marks in capital letters: ${marks}. On the site, the marks you use are explained under the list.`,
    writeIn: (language) => `Write in: ${language}.`,
    aiNote: "Your site's other languages are translated by AI. You see the translations before anything is published.",
    preview: "Translate and preview",
    previewTitle: "Check before publishing",
    previewLead: "This is how we read your list. Check the marks and the prices in particular.",
    notTranslated: (count, language) => `${count === 1 ? "One dish" : `${count} dishes`} got no safe translation into ${language}. ${count === 1 ? "It is" : "They are"} shown in that language in your own words.`,
    ownWords: "in your own words",
    emptyNow: "The list is empty. When you publish, the lunch menu is taken off the site.",
    published: "Published. The lunch menu is now on your site.",
    removed: "The lunch menu was taken off the site.",
    edit: "Change the list",
    changedLunch: "The lunch menu was changed",
    noDishes: "No lunch",
    problems: {
      shape: "Not all of the form's details arrived. What you wrote is kept below: check it and try again.",
      date: "That day is not one of this form's days. What you wrote is kept: check the days and try again.",
      ended: "This day has passed, so it can no longer be published. Move the dishes to another day or remove them.",
      too_far: "This day is more than two weeks ahead. The lunch can be written at most two weeks ahead.",
      too_many_days: "The list has more than 14 days. Remove some of the days.",
      too_many_dishes: "This day has more than 8 dishes. Remove the extra ones or move them to another day.",
      dish_long: "The dish's name has more than 80 characters. Shorten it.",
      characters: "The dish's name has the character < or >. Remove it.",
      price: "The price is over €999.99. Check the price.",
      diets: "A mark was not recognised. Use the marks L, VL, G, M, VE and VEG.",
      empty: "The list has no dishes. Write at least one dish.",
    },
    onLine: (line, text) => `Line ${line}: ${text}`,
    copyFrom: (from) => `Copy ${{ mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" }[from]}'s dishes`,
    copyTo: (to) => `to ${{ mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" }[to]}`,
    unreadMarks: (marks) => `“${marks}” stays part of the dish's name, because marks are read only in capital letters.`,
    fixMarks: "Make the marks capital letters",
    removeAction: "Take the lunch menu off the site",
  },
};
