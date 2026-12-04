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
  /** The preview step's one action, at its bottom: the client has looked, and publishes. */
  looksGood: string;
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
  /** Said before the form is sent, with the photo still picked, when the confirmation is not ticked. */
  needConsent: string;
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
    looksGood: "Näyttää hyvältä, julkaise",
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
    needConsent: "Vahvistus puuttuu. Vahvista rastilla, että sinulla on oikeus käyttää kuvaa ja että kuvassa näkyvät ihmiset ovat antaneet luvan.",
    photoProblems: {
      type: "Tiedosto ei ole kuva. Valitse JPEG-, PNG- tai WebP-kuva.",
      unreadable: "Kuvaa ei voitu lukea, joten sitä ei tallennettu. Valitse toinen kuva tai tallenna tämä uudelleen JPEG-kuvana.",
      too_large: "Kuva on yli 3 Mt, joten sitä ei tallennettu. Valitse pienempi kuva.",
      dimensions: "Kuva on liian pieni tai liian suuri, joten sitä ei tallennettu. Valitse kuva, jonka sivut ovat 200–2560 kuvapistettä.",
      description: "Kuvaa ei tallennettu, koska siltä puuttui kuvaus. Kerro lyhyesti, mitä kuvassa on, ja valitse kuva uudelleen.",
      characters: "Kuvauksessa on merkki < tai >, joten kuvaa ei tallennettu. Poista merkki ja valitse kuva uudelleen.",
      consent: "Kuvaa ei tallennettu, koska vahvistus puuttui. Vahvista, että sinulla on oikeus käyttää kuvaa ja että kuvassa näkyvät ihmiset ovat antaneet luvan, ja valitse kuva uudelleen.",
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
      shape: "Lomakkeen tiedot eivät tulleet perille kokonaan. Kirjoittamasi on tallessa alla: tarkista se ja yritä uudelleen.",
      title_missing: "Otsikko puuttuu. Kirjoita lyhyt otsikko.",
      title_long: "Otsikossa on yli 80 merkkiä. Lyhennä sitä.",
      text_long: "Tekstissä on yli 300 merkkiä. Lyhennä sitä.",
      characters: "Tekstissä on merkki < tai >. Poista se.",
      date: "Päivämäärä puuttuu. Valitse ensimmäinen ja viimeinen päivä.",
      dates_order: "Viimeinen päivä on ennen ensimmäistä. Valitse viimeiseksi päiväksi sama tai myöhempi päivä.",
      ended: "Viimeinen päivä on jo mennyt, joten tarjous ei näkyisi sivustolla. Valitse tämä päivä tai myöhempi.",
      too_far: "Ensimmäinen päivä on yli vuoden päässä. Valitse lähempi päivä.",
      too_long: "Tarjous kestäisi yli vuoden. Valitse lähempi viimeinen päivä.",
      too_many: "Sivustolla on jo kolme tarjousta. Poista yksi, niin voit lisätä uuden.",
      alt_missing: "Kuvan kuvaus puuttuu. Kerro lyhyesti, mitä kuvassa on.",
      alt_long: "Kuvauksessa on yli 160 merkkiä. Lyhennä sitä.",
      sold_out_day: "Loppu tänään -merkinnän voi tehdä vain tälle päivälle. Merkitse tuote uudelleen.",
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
    looksGood: "Ser bra ut, publicera",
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
    needConsent: "Bekräftelsen saknas. Bekräfta med ett kryss att du har rätt att använda bilden och att personerna på bilden har gett sitt tillstånd.",
    photoProblems: {
      type: "Filen är inte en bild. Välj en bild i JPEG, PNG eller WebP.",
      unreadable: "Bilden gick inte att läsa, så den sparades inte. Välj en annan bild eller spara den här på nytt som JPEG.",
      too_large: "Bilden är större än 3 MB, så den sparades inte. Välj en mindre bild.",
      dimensions: "Bilden är för liten eller för stor, så den sparades inte. Välj en bild vars sidor är 200–2560 bildpunkter.",
      description: "Bilden sparades inte, eftersom den saknade beskrivning. Berätta kort vad bilden visar och välj bilden på nytt.",
      characters: "Beskrivningen har tecknet < eller >, så bilden sparades inte. Ta bort tecknet och välj bilden på nytt.",
      consent: "Bilden sparades inte, eftersom bekräftelsen saknades. Bekräfta att du har rätt att använda bilden och att personerna på bilden har gett sitt tillstånd, och välj bilden på nytt.",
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
      shape: "Formulärets uppgifter kom inte fram helt. Det du skrev finns kvar nedan: kontrollera det och försök igen.",
      title_missing: "Rubriken saknas. Skriv en kort rubrik.",
      title_long: "Rubriken har fler än 80 tecken. Korta av den.",
      text_long: "Texten har fler än 300 tecken. Korta av den.",
      characters: "Texten har tecknet < eller >. Ta bort det.",
      date: "Ett datum saknas. Välj den första och den sista dagen.",
      dates_order: "Den sista dagen är före den första. Välj samma dag eller en senare dag som sista dag.",
      ended: "Den sista dagen har redan varit, så erbjudandet skulle inte synas på webbplatsen. Välj i dag eller en senare dag.",
      too_far: "Den första dagen är mer än ett år bort. Välj en närmare dag.",
      too_long: "Erbjudandet skulle pågå i mer än ett år. Välj en närmare sista dag.",
      too_many: "Webbplatsen har redan tre erbjudanden. Ta bort ett, så kan du lägga till ett nytt.",
      alt_missing: "Bildbeskrivningen saknas. Berätta kort vad bilden visar.",
      alt_long: "Beskrivningen har fler än 160 tecken. Korta av den.",
      sold_out_day: "Slut i dag kan bara markeras för i dag. Markera produkten på nytt.",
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
    looksGood: "Looks good, publish",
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
    needConsent: "The confirmation is missing. Tick that you have the right to use the photo and that the people in it agreed.",
    photoProblems: {
      type: "The file is not an image. Choose a JPEG, PNG or WebP image.",
      unreadable: "The photo could not be read, so it was not saved. Choose another photo, or save this one again as a JPEG.",
      too_large: "The photo is over 3 MB, so it was not saved. Choose a smaller photo.",
      dimensions: "The photo is too small or too large, so it was not saved. Choose one whose sides are 200–2560 pixels.",
      description: "The photo was not saved, because it had no description. Say briefly what the photo shows, and choose the photo again.",
      characters: "The description has the character < or >, so the photo was not saved. Remove the character and choose the photo again.",
      consent: "The photo was not saved, because the confirmation was missing. Confirm that you have the right to use the photo and that the people in it agreed, and choose the photo again.",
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
      shape: "Not all of the form's details arrived. What you wrote is kept below: check it and try again.",
      title_missing: "The title is missing. Write a short title.",
      title_long: "The title has more than 80 characters. Shorten it.",
      text_long: "The text has more than 300 characters. Shorten it.",
      characters: "The text has the character < or >. Remove it.",
      date: "A date is missing. Choose the first and the last day.",
      dates_order: "The last day is before the first. Choose the same day or a later one as the last day.",
      ended: "The last day has passed, so the offer would not show on the site. Choose today or a later day.",
      too_far: "The first day is more than a year away. Choose a nearer day.",
      too_long: "The offer would last more than a year. Choose a nearer last day.",
      too_many: "The site already has three offers. Remove one to add a new one.",
      alt_missing: "The photo's description is missing. Say briefly what the photo shows.",
      alt_long: "The description has more than 160 characters. Shorten it.",
      sold_out_day: "Sold out today can only be marked for today. Mark the product again.",
      photo: "The photo was not found. Add it again.",
    },
  },
};
