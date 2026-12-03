/**
 * The words of the client app's Offers screen, the photo fields and the
 * Share button, in Finnish, Swedish and English. Short and plain, like the
 * rest (words.ts).
 */
import type { ContentProblem } from "@/lib/client-app/offers";
import type { AppLocale } from "./words";

export interface OfferWords {
  button: string;
  title: string;
  lead: string;
  current: string;
  none: string;
  shownIn: (languages: string) => string;
  remove: string;
  removed: string;
  published: string;
  newOffer: string;
  full: string;
  offerTitle: string;
  offerTitleHint: string;
  offerText: string;
  offerTextHint: string;
  from: string;
  to: string;
  writeIn: (language: string) => string;
  aiNote: string;
  preview: string;
  previewTitle: string;
  previewLead: string;
  yourText: string;
  translation: (language: string) => string;
  leftOut: (language: string) => string;
  edit: string;
  changedOffers: string;
  changedProducts: string;
  changedSite: string;
  /** The nightly rebuild, in the list of changes. */
  refreshed: string;
  languages: Record<AppLocale, string>;
  translationLimit: string;
  translationLimitHour: string;
  // Photo
  photo: string;
  photoHint: string;
  photoDescription: string;
  photoDescriptionHint: string;
  photoConsent: string;
  photoProblems: Record<"type" | "unreadable" | "too_large" | "dimensions" | "description" | "characters" | "consent" | "limit" | "failed", string>;
  photoAlt: (description: string) => string;
  // Share
  shareTitle: string;
  shareLead: string;
  share: string;
  copy: string;
  copied: string;
  shareText: string;
  shareLink: string;
  problems: Record<ContentProblem["code"] | "photo", string>;
}

export const OFFER_WORDS: Record<AppLocale, OfferWords> = {
  fi: {
    button: "Tarjoukset ja uutiset",
    title: "Tarjoukset ja uutiset",
    lead: "Kerro tarjouksesta tai uutisesta. Se näkyy sivustosi etusivulla viimeiseen päiväänsä asti ja poistuu sitten itsestään.",
    current: "Nyt sivustolla",
    none: "Sivustolla ei ole nyt tarjouksia.",
    shownIn: (languages) => `Näkyy kielillä: ${languages}`,
    remove: "Poista",
    removed: "Poistettu sivustolta.",
    published: "Julkaistu. Se näkyy nyt sivustosi etusivulla.",
    newOffer: "Uusi tarjous tai uutinen",
    full: "Sivustolla voi olla kerralla kolme tarjousta. Poista yksi, niin voit lisätä uuden.",
    offerTitle: "Otsikko",
    offerTitleHint: "Esimerkiksi ”Laskiaispullat koko viikon”. Enintään 80 merkkiä.",
    offerText: "Lyhyt teksti",
    offerTextHint: "Ei pakollinen. Enintään 300 merkkiä.",
    from: "Ensimmäinen päivä",
    to: "Viimeinen päivä",
    writeIn: (language) => `Kirjoita kielellä: ${language}.`,
    aiNote: "Sivustosi muut kielet käännetään tekoälyllä. Näet käännökset ennen kuin mitään julkaistaan. Kuvaa ei lähetetä käännettäväksi.",
    preview: "Käännä ja esikatsele",
    previewTitle: "Tarkista ennen julkaisua",
    previewLead: "Näin se näkyy sivustollasi.",
    yourText: "Sinun tekstisi",
    translation: (language) => `Käännös: ${language}`,
    leftOut: (language) => `Emme saaneet tehtyä varmaa käännöstä kielelle ${language}, joten tarjous ei näy sillä kielellä. Kerroimme asiasta sivustosi tekijälle.`,
    edit: "Muuta tekstiä",
    changedOffers: "Tarjouksia muutettiin",
    changedProducts: "Tuotteita muutettiin",
    changedSite: "Sivustoa muutettiin",
    refreshed: "Sivusto päivitettiin itsestään: päättynyt poistui",
    languages: { fi: "suomi", sv: "ruotsi", en: "englanti" },
    translationLimit: "Käännöksiä on pyydetty tänään jo paljon. Yritä huomenna uudelleen.",
    translationLimitHour: "Käännöksiä on pyydetty tämän tunnin aikana jo kymmenen. Yritä tunnin kuluttua uudelleen.",
    photo: "Kuva",
    photoHint: "Ei pakollinen. JPEG, PNG tai WebP, enintään 3 Mt.",
    photoDescription: "Mitä kuvassa on?",
    photoDescriptionHint: "Lyhyesti, esimerkiksi ”Laskiaispullia tarjottimella”. Tämä luetaan ääneen niille, jotka eivät näe kuvaa.",
    photoConsent: "Minulla on oikeus käyttää tätä kuvaa, ja kuvassa näkyvät ihmiset ovat antaneet luvan.",
    photoProblems: {
      type: "Tiedosto ei ole kuva. Valitse JPEG-, PNG- tai WebP-kuva.",
      unreadable: "Kuvaa ei voitu lukea, joten sitä ei tallennettu. Valitse toinen kuva tai tallenna tämä uudelleen JPEG-kuvana.",
      too_large: "Kuva on liian suuri. Suurin koko on 3 Mt.",
      dimensions: "Kuvan pitää olla vähintään 200 ja enintään 2560 kuvapistettä leveä ja korkea.",
      description: "Kerro lyhyesti, mitä kuvassa on (enintään 160 merkkiä).",
      characters: "Kuvauksessa ei voi käyttää merkkejä < ja >.",
      consent: "Vahvista, että sinulla on oikeus käyttää kuvaa ja että kuvassa näkyvät ihmiset ovat antaneet luvan.",
      limit: "Kuvia on lisätty tänään jo 30. Yritä huomenna uudelleen.",
      failed: "Kuvaa ei saatu tallennettua. Yritä uudelleen.",
    },
    photoAlt: (description) => `Kuva: ${description}`,
    shareTitle: "Jaa myös somessa",
    shareLead: "Teksti ja linkki ovat valmiina. Valitse, minne jaat.",
    share: "Jaa",
    copy: "Kopioi teksti",
    copied: "Kopioitu.",
    shareText: "Teksti",
    shareLink: "Linkki sivustollesi",
    problems: {
      shape: "Lomakkeessa oli jotain, mitä emme ymmärtäneet. Lataa sivu uudelleen ja yritä uudestaan.",
      title_missing: "Kirjoita otsikko.",
      title_long: "Otsikko saa olla enintään 80 merkkiä.",
      text_long: "Teksti saa olla enintään 300 merkkiä.",
      characters: "Tekstissä ei voi käyttää merkkejä < ja >.",
      date: "Valitse päivämäärä.",
      dates_order: "Viimeisen päivän pitää olla ensimmäisen päivän jälkeen.",
      ended: "Viimeinen päivä on jo mennyt.",
      too_far: "Tarjous voi alkaa enintään vuoden päästä.",
      too_long: "Tarjous voi kestää enintään vuoden.",
      too_many: "Sivustolla voi olla kerralla kolme tarjousta.",
      alt_missing: "Kerro lyhyesti, mitä kuvassa on.",
      alt_long: "Kuvaus saa olla enintään 160 merkkiä.",
      sold_out_day: "Loppu tänään -merkinnän voi tehdä vain tälle päivälle.",
      photo: "Kuvaa ei löytynyt. Lisää se uudelleen.",
    },
  },
  sv: {
    button: "Erbjudanden och nyheter",
    title: "Erbjudanden och nyheter",
    lead: "Berätta om ett erbjudande eller en nyhet. Det syns på webbplatsens förstasida till sin sista dag och försvinner sedan av sig självt.",
    current: "På webbplatsen nu",
    none: "Det finns inga erbjudanden på webbplatsen just nu.",
    shownIn: (languages) => `Visas på: ${languages}`,
    remove: "Ta bort",
    removed: "Borttaget från webbplatsen.",
    published: "Publicerat. Det syns nu på webbplatsens förstasida.",
    newOffer: "Nytt erbjudande eller ny nyhet",
    full: "Webbplatsen kan ha tre erbjudanden samtidigt. Ta bort ett, så kan du lägga till ett nytt.",
    offerTitle: "Rubrik",
    offerTitleHint: "Till exempel ”Fastlagsbullar hela veckan”. Högst 80 tecken.",
    offerText: "Kort text",
    offerTextHint: "Frivillig. Högst 300 tecken.",
    from: "Första dagen",
    to: "Sista dagen",
    writeIn: (language) => `Skriv på ${language}.`,
    aiNote: "Webbplatsens andra språk översätts med AI. Du ser översättningarna innan något publiceras. Bilden skickas inte för översättning.",
    preview: "Översätt och förhandsgranska",
    previewTitle: "Kontrollera före publicering",
    previewLead: "Så här syns det på din webbplats.",
    yourText: "Din text",
    translation: (language) => `Översättning: ${language}`,
    leftOut: (language) => `Vi kunde inte göra en säker översättning till ${language}, så erbjudandet visas inte på det språket. Vi har meddelat den som gjort din webbplats.`,
    edit: "Ändra texten",
    changedOffers: "Erbjudandena ändrades",
    changedProducts: "Produkterna ändrades",
    changedSite: "Webbplatsen ändrades",
    refreshed: "Webbplatsen uppdaterades av sig själv: det som gått ut togs bort",
    languages: { fi: "finska", sv: "svenska", en: "engelska" },
    translationLimit: "Många översättningar har redan gjorts i dag. Försök igen i morgon.",
    translationLimitHour: "Tio översättningar har redan gjorts den här timmen. Försök igen om en timme.",
    photo: "Bild",
    photoHint: "Frivillig. JPEG, PNG eller WebP, högst 3 MB.",
    photoDescription: "Vad visar bilden?",
    photoDescriptionHint: "Kort, till exempel ”Fastlagsbullar på en bricka”. Det här läses upp för den som inte ser bilden.",
    photoConsent: "Jag har rätt att använda den här bilden, och personerna på bilden har gett sitt tillstånd.",
    photoProblems: {
      type: "Filen är inte en bild. Välj en bild i JPEG, PNG eller WebP.",
      unreadable: "Bilden gick inte att läsa, så den sparades inte. Välj en annan bild eller spara den här på nytt som JPEG.",
      too_large: "Bilden är för stor. Den får vara högst 3 MB.",
      dimensions: "Bilden ska vara minst 200 och högst 2560 bildpunkter bred och hög.",
      description: "Berätta kort vad bilden visar (högst 160 tecken).",
      characters: "Beskrivningen kan inte innehålla tecknen < och >.",
      consent: "Bekräfta att du har rätt att använda bilden och att personerna på bilden har gett sitt tillstånd.",
      limit: "30 bilder har redan lagts till i dag. Försök igen i morgon.",
      failed: "Bilden kunde inte sparas. Försök igen.",
    },
    photoAlt: (description) => `Bild: ${description}`,
    shareTitle: "Dela också i sociala medier",
    shareLead: "Texten och länken är klara. Välj var du delar.",
    share: "Dela",
    copy: "Kopiera texten",
    copied: "Kopierat.",
    shareText: "Text",
    shareLink: "Länk till din webbplats",
    problems: {
      shape: "Det fanns något i formuläret som vi inte förstod. Ladda om sidan och försök igen.",
      title_missing: "Skriv en rubrik.",
      title_long: "Rubriken får vara högst 80 tecken.",
      text_long: "Texten får vara högst 300 tecken.",
      characters: "Texten kan inte innehålla tecknen < och >.",
      date: "Välj ett datum.",
      dates_order: "Den sista dagen måste vara efter den första.",
      ended: "Den sista dagen har redan varit.",
      too_far: "Ett erbjudande kan börja högst ett år framåt.",
      too_long: "Ett erbjudande kan vara högst ett år.",
      too_many: "Webbplatsen kan ha tre erbjudanden samtidigt.",
      alt_missing: "Berätta kort vad bilden visar.",
      alt_long: "Beskrivningen får vara högst 160 tecken.",
      sold_out_day: "Slut i dag kan bara markeras för i dag.",
      photo: "Bilden hittades inte. Lägg till den igen.",
    },
  },
  en: {
    button: "Offers and news",
    title: "Offers and news",
    lead: "Tell people about an offer or a piece of news. It shows on your site's home page until its last day, then goes away by itself.",
    current: "On the site now",
    none: "There are no offers on the site right now.",
    shownIn: (languages) => `Shown in: ${languages}`,
    remove: "Remove",
    removed: "Removed from the site.",
    published: "Published. It now shows on your site's home page.",
    newOffer: "New offer or news",
    full: "The site can have three offers at a time. Remove one to add a new one.",
    offerTitle: "Title",
    offerTitleHint: "For example “Shrove buns all week”. At most 80 characters.",
    offerText: "Short text",
    offerTextHint: "Optional. At most 300 characters.",
    from: "First day",
    to: "Last day",
    writeIn: (language) => `Write in ${language}.`,
    aiNote: "Your site's other languages are translated with AI. You see the translations before anything is published. The photo is not sent for translation.",
    preview: "Translate and preview",
    previewTitle: "Check before publishing",
    previewLead: "This is how it will read on your site.",
    yourText: "Your text",
    translation: (language) => `Translation: ${language}`,
    leftOut: (language) => `We could not make a safe translation into ${language}, so the offer is not shown in that language. We have told the people who made your site.`,
    edit: "Change the text",
    changedOffers: "The offers were changed",
    changedProducts: "The products were changed",
    changedSite: "The site was changed",
    refreshed: "The site updated itself: what had ended was removed",
    languages: { fi: "Finnish", sv: "Swedish", en: "English" },
    translationLimit: "Many translations have been made today already. Try again tomorrow.",
    translationLimitHour: "Ten translations have been made this hour already. Try again in an hour.",
    photo: "Photo",
    photoHint: "Optional. JPEG, PNG or WebP, at most 3 MB.",
    photoDescription: "What does the photo show?",
    photoDescriptionHint: "Briefly, for example “Shrove buns on a tray”. This is read aloud to people who cannot see the photo.",
    photoConsent: "I have the right to use this photo, and the people in it agreed.",
    photoProblems: {
      type: "The file is not an image. Choose a JPEG, PNG or WebP image.",
      unreadable: "The photo could not be read, so it was not saved. Choose another photo, or save this one again as a JPEG.",
      too_large: "The photo is too large. It can be at most 3 MB.",
      dimensions: "The photo must be at least 200 and at most 2560 pixels wide and high.",
      description: "Say briefly what the photo shows (at most 160 characters).",
      characters: "The description cannot have the characters < and >.",
      consent: "Confirm that you have the right to use the photo and that the people in it agreed.",
      limit: "30 photos have been added today already. Try again tomorrow.",
      failed: "The photo could not be saved. Try again.",
    },
    photoAlt: (description) => `Photo: ${description}`,
    shareTitle: "Share it on social media too",
    shareLead: "The text and the link are ready. Choose where to share.",
    share: "Share",
    copy: "Copy the text",
    copied: "Copied.",
    shareText: "Text",
    shareLink: "Link to your site",
    problems: {
      shape: "There was something in the form we did not understand. Reload the page and try again.",
      title_missing: "Write a title.",
      title_long: "The title can be at most 80 characters.",
      text_long: "The text can be at most 300 characters.",
      characters: "The text cannot have the characters < and >.",
      date: "Choose a date.",
      dates_order: "The last day must be after the first day.",
      ended: "The last day has already passed.",
      too_far: "An offer can start at most a year from now.",
      too_long: "An offer can last at most a year.",
      too_many: "The site can have three offers at a time.",
      alt_missing: "Say briefly what the photo shows.",
      alt_long: "The description can be at most 160 characters.",
      sold_out_day: "Sold out today can only be marked for today.",
      photo: "The photo was not found. Add it again.",
    },
  },
};
