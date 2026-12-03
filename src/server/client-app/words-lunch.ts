/**
 * The words of the client app's Lunch screen, in Finnish, Swedish and
 * English. Short and plain, like the rest (words.ts).
 */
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
      shape: "Lomakkeessa oli jotain, mitä emme ymmärtäneet. Lataa sivu uudelleen ja yritä uudestaan.",
      date: "Päivämäärässä on jotain vialla. Lataa sivu uudelleen ja yritä uudestaan.",
      ended: "Tämä päivä on jo mennyt.",
      too_far: "Lounaan voi kirjoittaa enintään kahdeksi viikoksi eteenpäin.",
      too_many_days: "Lounaan voi kirjoittaa enintään 14 päivälle kerrallaan.",
      too_many_dishes: "Yhdelle päivälle mahtuu enintään 8 ruokaa.",
      dish_long: "Ruoan nimi saa olla enintään 80 merkkiä.",
      characters: "Ruoan nimessä ei voi käyttää merkkejä < ja >.",
      price: "Hinta voi olla enintään 999,99 €.",
      diets: "Merkinnöissä on jotain vialla.",
      empty: "Kirjoita vähintään yksi ruoka.",
    },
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
      shape: "Det fanns något i formuläret som vi inte förstod. Ladda om sidan och försök igen.",
      date: "Något är fel med datumet. Ladda om sidan och försök igen.",
      ended: "Den här dagen har redan varit.",
      too_far: "Lunchen kan skrivas högst två veckor framåt.",
      too_many_days: "Lunchen kan skrivas för högst 14 dagar åt gången.",
      too_many_dishes: "En dag rymmer högst 8 rätter.",
      dish_long: "Rättens namn får vara högst 80 tecken.",
      characters: "Tecknen < och > kan inte användas i rättens namn.",
      price: "Priset kan vara högst 999,99 €.",
      diets: "Något är fel med märkningarna.",
      empty: "Skriv minst en rätt.",
    },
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
      shape: "There was something in the form we did not understand. Reload the page and try again.",
      date: "Something is wrong with the date. Reload the page and try again.",
      ended: "This day has already passed.",
      too_far: "The lunch can be written at most two weeks ahead.",
      too_many_days: "The lunch can be written for at most 14 days at a time.",
      too_many_dishes: "A day has room for at most 8 dishes.",
      dish_long: "A dish's name can be at most 80 characters.",
      characters: "The characters < and > cannot be used in a dish's name.",
      price: "A price can be at most €999.99.",
      diets: "Something is wrong with the marks.",
      empty: "Write at least one dish.",
    },
  },
};
