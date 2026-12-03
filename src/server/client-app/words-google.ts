/**
 * The words of the client app's Google screens (the connection, what was
 * sent, the reviews), in Finnish, Swedish and English. Short and plain, like
 * the rest (words.ts).
 */
import type { GoogleRefusal } from "./google";
import type { AppLocale } from "./words";

export interface GoogleWords {
  button: string;
  title: string;
  lead: string;
  /** The switch is on, but Google has not given the studio access yet. */
  soonTitle: string;
  soon: string;
  // Connecting
  connectLead: string;
  /** What is asked for and what is done with it, before the owner goes to Google. */
  connectWhat: string;
  connect: string;
  connected: string;
  chooseTitle: string;
  chooseLead: string;
  choose: string;
  noLocations: string;
  chosen: string;
  connectedTo: (title: string) => string;
  connectedBy: string;
  disconnect: string;
  disconnectHint: string;
  disconnected: string;
  broken: string;
  again: string;
  connectProblems: Record<"denied" | "state" | "no_refresh_token" | "refused" | "failed", string>;
  // On Home
  homeNotConnected: string;
  homeChoose: string;
  hoursSent: (when: string) => string;
  hoursNotSentYet: string;
  hoursFailed: string;
  sendAgain: string;
  sendNow: string;
  sent: string;
  // Offers
  postTick: string;
  postHint: string;
  postSent: string;
  postFailed: string;
  onGoogle: string;
  // Reviews
  reviews: string;
  reviewsTitle: string;
  reviewsLead: string;
  average: (average: string, total: number) => string;
  noReviews: string;
  anonymous: string;
  stars: (stars: number) => string;
  answered: string;
  answer: string;
  answerHint: string;
  refusals: Record<GoogleRefusal, string>;
}

export const GOOGLE_WORDS: Record<AppLocale, GoogleWords> = {
  fi: {
    button: "Google",
    title: "Google-yritysprofiili",
    lead: "Kun yhdistät yrityksesi Google-profiilin, täällä muuttamasi aukioloajat menevät myös Googleen.",
    soonTitle: "Tulossa pian",
    soon: "Google-yhteys ei ole vielä käytössä. Kerromme, kun se on. Siihen asti muista päivittää aukioloajat myös Googleen itse.",
    connectLead: "Yhdistä kerran. Sinut ohjataan Googleen, jossa kirjaudut yrityksesi profiilin tilillä ja annat luvan.",
    connectWhat: "Pyydämme Googlelta oikeuden hallita yritysprofiiliasi. Käytämme sitä vain näihin: lähetämme aukioloaikasi ja poikkeuspäiväsi, julkaisemme tarjouksen, kun itse valitset niin, ja näytämme sinulle uusimmat arvostelut. Emme tallenna arvosteluja emmekä muuta profiilistasi mitään muuta.",
    connect: "Yhdistä Google",
    connected: "Google on yhdistetty.",
    chooseTitle: "Valitse toimipaikka",
    chooseLead: "Tililläsi on useita toimipaikkoja. Valitse se, jonka sivustoa hoidat täältä.",
    choose: "Valitse",
    noLocations: "Tältä Google-tililtä ei löytynyt yhtään toimipaikkaa. Kirjauduitko varmasti yrityksesi profiilin tilillä? Katkaise yhteys ja yritä toisella tilillä.",
    chosen: "Toimipaikka valittu.",
    connectedTo: (title) => `Yhdistetty: ${title}`,
    connectedBy: "Aukioloajat lähetetään Googleen aina, kun julkaiset ne täällä. Täällä julkaisemasi poikkeuspäivät korvaavat Googlessa olevat poikkeusajat.",
    disconnect: "Katkaise yhteys",
    disconnectHint: "Lakkaamme lähettämästä mitään Googleen ja poistamme luvan. Googlessa jo olevat tiedot jäävät ennalleen.",
    disconnected: "Yhteys Googleen on katkaistu.",
    broken: "Yhteys Googleen ei enää toimi. Yhdistä uudelleen.",
    again: "Yhdistä uudelleen",
    connectProblems: {
      denied: "Et antanut lupaa, joten Googlea ei yhdistetty.",
      state: "Yhdistäminen keskeytyi tai kesti liian kauan. Yritä uudelleen.",
      no_refresh_token: "Google ei antanut pysyvää lupaa. Yritä uudelleen ja hyväksy pyyntö.",
      refused: "Vain omistaja voi yhdistää Googlen.",
      failed: "Yhdistäminen ei onnistunut. Yritä hetken kuluttua uudelleen.",
    },
    homeNotConnected: "Yhdistä Google, niin aukioloajat päivittyvät sinnekin.",
    homeChoose: "Valitse vielä toimipaikka Googlesta.",
    hoursSent: (when) => `Aukioloajat lähetetty Googleen ✓ (${when})`,
    hoursNotSentYet: "Aukioloaikoja ei ole vielä lähetetty Googleen.",
    hoursFailed: "Aukioloajat eivät menneet Googleen. Sivustosi on päivitetty.",
    sendAgain: "Lähetä uudelleen Googleen",
    sendNow: "Lähetä aukioloajat Googleen",
    sent: "Lähetetty Googleen ✓",
    postTick: "Julkaise myös Googlessa",
    postHint: "Otsikko, teksti, päivät ja linkki sivustollesi näkyvät yrityksesi Google-profiilissa. Kuvaa ei lähetetä.",
    postSent: "Lähetetty Googleen ✓",
    postFailed: "Tarjous on sivustollasi, mutta se ei mennyt Googleen.",
    onGoogle: "myös Googlessa",
    reviews: "Arvostelut",
    reviewsTitle: "Google-arvostelut",
    reviewsLead: "Uusimmat arvostelut suoraan Googlesta. Emme tallenna niitä.",
    average: (average, total) => `Keskiarvo ${average} / 5 · ${total} arvostelua`,
    noReviews: "Arvosteluja ei ole vielä.",
    anonymous: "Nimetön",
    stars: (stars) => `${stars} / 5 tähteä`,
    answered: "Olet vastannut",
    answer: "Vastaa Googlessa",
    answerHint: "Arvosteluihin vastataan Googlessa. Linkki avaa yritysprofiilisi.",
    refusals: {
      reconnect: "Yhteys Googleen ei enää toimi. Omistajan pitää yhdistää Google uudelleen.",
      no_access: "Google ei antanut lupaa tähän. Tarkista, että tililläsi on oikeus hallita yritysprofiilia.",
      not_found: "Google ei löytänyt toimipaikkaa. Valitse toimipaikka uudelleen.",
      refused: "Google ei hyväksynyt tietoja. Kerro tästä meille, niin selvitämme asian.",
      busy: "Google on juuri nyt ruuhkainen. Yritä hetken kuluttua uudelleen.",
      limit: "Googleen on lähetetty tänään jo paljon. Yritä huomenna uudelleen.",
      failed: "Google ei vastannut. Yritä hetken kuluttua uudelleen.",
    },
  },
  sv: {
    button: "Google",
    title: "Google-företagsprofil",
    lead: "När du kopplar ditt företags Google-profil går öppettiderna du ändrar här också till Google.",
    soonTitle: "Kommer snart",
    soon: "Google-kopplingen är inte i bruk ännu. Vi berättar när den är det. Kom tills dess ihåg att uppdatera öppettiderna också på Google själv.",
    connectLead: "Koppla en gång. Du skickas till Google, där du loggar in med kontot för företagets profil och ger tillstånd.",
    connectWhat: "Vi ber Google om rätten att hantera din företagsprofil. Vi använder den bara till det här: vi skickar dina öppettider och avvikande dagar, publicerar ett erbjudande när du själv väljer det, och visar dig de senaste omdömena. Vi sparar inga omdömen och ändrar inget annat i din profil.",
    connect: "Koppla Google",
    connected: "Google är kopplat.",
    chooseTitle: "Välj verksamhetsställe",
    chooseLead: "Ditt konto har flera verksamhetsställen. Välj det vars webbplats du sköter här.",
    choose: "Välj",
    noLocations: "Vi hittade inget verksamhetsställe på det här Google-kontot. Loggade du in med kontot för företagets profil? Koppla från och försök med ett annat konto.",
    chosen: "Verksamhetsstället är valt.",
    connectedTo: (title) => `Kopplat: ${title}`,
    connectedBy: "Öppettiderna skickas till Google varje gång du publicerar dem här. De avvikande dagar du publicerar här ersätter de avvikande tider som finns på Google.",
    disconnect: "Koppla från",
    disconnectHint: "Vi slutar skicka något till Google och tar bort tillståndet. Det som redan finns på Google blir kvar som det är.",
    disconnected: "Kopplingen till Google är borttagen.",
    broken: "Kopplingen till Google fungerar inte längre. Koppla igen.",
    again: "Koppla igen",
    connectProblems: {
      denied: "Du gav inte tillstånd, så Google kopplades inte.",
      state: "Kopplingen avbröts eller tog för lång tid. Försök igen.",
      no_refresh_token: "Google gav inget bestående tillstånd. Försök igen och godkänn begäran.",
      refused: "Bara ägaren kan koppla Google.",
      failed: "Kopplingen lyckades inte. Försök igen om en stund.",
    },
    homeNotConnected: "Koppla Google, så uppdateras öppettiderna där också.",
    homeChoose: "Välj ännu verksamhetsstället från Google.",
    hoursSent: (when) => `Öppettiderna skickade till Google ✓ (${when})`,
    hoursNotSentYet: "Öppettiderna har inte skickats till Google ännu.",
    hoursFailed: "Öppettiderna gick inte till Google. Din webbplats är uppdaterad.",
    sendAgain: "Skicka till Google igen",
    sendNow: "Skicka öppettiderna till Google",
    sent: "Skickat till Google ✓",
    postTick: "Publicera också på Google",
    postHint: "Rubriken, texten, dagarna och en länk till din webbplats syns i företagets Google-profil. Bilden skickas inte.",
    postSent: "Skickat till Google ✓",
    postFailed: "Erbjudandet finns på din webbplats, men det gick inte till Google.",
    onGoogle: "också på Google",
    reviews: "Omdömen",
    reviewsTitle: "Google-omdömen",
    reviewsLead: "De senaste omdömena direkt från Google. Vi sparar dem inte.",
    average: (average, total) => `Medeltal ${average} / 5 · ${total} omdömen`,
    noReviews: "Det finns inga omdömen ännu.",
    anonymous: "Anonym",
    stars: (stars) => `${stars} / 5 stjärnor`,
    answered: "Du har svarat",
    answer: "Svara på Google",
    answerHint: "Omdömen besvaras på Google. Länken öppnar din företagsprofil.",
    refusals: {
      reconnect: "Kopplingen till Google fungerar inte längre. Ägaren behöver koppla Google igen.",
      no_access: "Google gav inte tillstånd till det här. Kontrollera att ditt konto får hantera företagsprofilen.",
      not_found: "Google hittade inte verksamhetsstället. Välj verksamhetsstället på nytt.",
      refused: "Google godkände inte uppgifterna. Berätta det för oss, så reder vi ut saken.",
      busy: "Google har mycket att göra just nu. Försök igen om en stund.",
      limit: "Mycket har redan skickats till Google i dag. Försök igen i morgon.",
      failed: "Google svarade inte. Försök igen om en stund.",
    },
  },
  en: {
    button: "Google",
    title: "Google Business Profile",
    lead: "When you connect your business's Google profile, the opening hours you change here go to Google too.",
    soonTitle: "Coming soon",
    soon: "The Google connection is not in use yet. We will tell you when it is. Until then, remember to update your opening hours on Google yourself.",
    connectLead: "Connect once. You are sent to Google, where you sign in with the account of your business's profile and give permission.",
    connectWhat: "We ask Google for the right to manage your Business Profile. We use it only for this: we send your opening hours and special days, publish an offer when you choose to, and show you the latest reviews. We store no reviews and change nothing else in your profile.",
    connect: "Connect Google",
    connected: "Google is connected.",
    chooseTitle: "Choose the location",
    chooseLead: "Your account has several locations. Choose the one whose site you look after here.",
    choose: "Choose",
    noLocations: "We found no location on this Google account. Did you sign in with the account of your business's profile? Disconnect and try another account.",
    chosen: "The location is chosen.",
    connectedTo: (title) => `Connected: ${title}`,
    connectedBy: "The opening hours are sent to Google every time you publish them here. The special days you publish here replace the special hours on Google.",
    disconnect: "Disconnect",
    disconnectHint: "We stop sending anything to Google and remove the permission. What is on Google already stays as it is.",
    disconnected: "The connection to Google is removed.",
    broken: "The connection to Google no longer works. Connect again.",
    again: "Connect again",
    connectProblems: {
      denied: "You did not give permission, so Google was not connected.",
      state: "Connecting was interrupted or took too long. Try again.",
      no_refresh_token: "Google gave no lasting permission. Try again and accept the request.",
      refused: "Only the owner can connect Google.",
      failed: "Connecting did not work. Try again in a moment.",
    },
    homeNotConnected: "Connect Google, and your opening hours are updated there too.",
    homeChoose: "Choose the location from Google to finish.",
    hoursSent: (when) => `Opening hours sent to Google ✓ (${when})`,
    hoursNotSentYet: "The opening hours have not been sent to Google yet.",
    hoursFailed: "The opening hours did not reach Google. Your site is updated.",
    sendAgain: "Send to Google again",
    sendNow: "Send the opening hours to Google",
    sent: "Sent to Google ✓",
    postTick: "Publish on Google too",
    postHint: "The title, the text, the days and a link to your site show in your business's Google profile. The photo is not sent.",
    postSent: "Sent to Google ✓",
    postFailed: "The offer is on your site, but it did not reach Google.",
    onGoogle: "on Google too",
    reviews: "Reviews",
    reviewsTitle: "Google reviews",
    reviewsLead: "The latest reviews straight from Google. We do not store them.",
    average: (average, total) => `Average ${average} / 5 · ${total} reviews`,
    noReviews: "There are no reviews yet.",
    anonymous: "Anonymous",
    stars: (stars) => `${stars} / 5 stars`,
    answered: "You have answered",
    answer: "Answer on Google",
    answerHint: "Reviews are answered on Google. The link opens your Business Profile.",
    refusals: {
      reconnect: "The connection to Google no longer works. The owner needs to connect Google again.",
      no_access: "Google did not allow this. Check that your account may manage the Business Profile.",
      not_found: "Google did not find the location. Choose the location again.",
      refused: "Google did not accept the details. Tell us, and we will sort it out.",
      busy: "Google is busy right now. Try again in a moment.",
      limit: "A lot has been sent to Google today already. Try again tomorrow.",
      failed: "Google did not answer. Try again in a moment.",
    },
  },
};
