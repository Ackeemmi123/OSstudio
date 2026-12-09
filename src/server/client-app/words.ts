/**
 * Every word of the client app, in Finnish, Swedish and English. Written for
 * someone with flour on their hands: short, plain, and saying what to do next.
 */
import type { Day, HoursProblem } from "@/lib/client-app/hours";
import type { ClientPublishOutcome } from "./publish";

export const APP_LOCALES = ["fi", "sv", "en"] as const;
export type AppLocale = (typeof APP_LOCALES)[number];

type Refusal = Exclude<Extract<ClientPublishOutcome, { ok: false }>["reason"], "invalid">;

export interface Words {
  language: string;
  appName: string;
  // Signing in
  signInTitle: string;
  signInLead: string;
  email: string;
  sendCode: string;
  codeTitle: string;
  codeLead: (email: string) => string;
  code: string;
  codeHint: string;
  signIn: string;
  newCode: string;
  /** The new-code button while the last code's e-mail is under a minute old; "#" is the seconds left. */
  newCodeWait: string;
  /** Under the new-code button: where a code that seems not to come may be. */
  noCode: string;
  /** Said when the phone loses its connection: nothing can be published until it is back. */
  offline: string;
  /** The same on an edit screen, where the person may have typed something. */
  offlineKept: string;
  /** On the sign-in and code pages, when a change was sent after the sign-in had run out: what was typed is kept. */
  draftKept: string;
  /** Home, after signing in again: the change that the ended sign-in stopped, offered back. */
  draftTitle: string;
  draftText: string;
  /** Said too when a photo had been chosen: a photo is not kept, only the text. */
  draftPhoto: string;
  draftOpen: string;
  draftDrop: string;
  wrongCode: string;
  tooManyCodes: string;
  /** Nothing was typed in an e-mail field. */
  emailMissing: string;
  /** What was typed is not an e-mail address. It stays in the field, to be corrected. */
  notAnEmail: string;
  signOut: string;
  signedInAs: (email: string) => string;
  // Home
  siteUp: string;
  siteNotPublished: string;
  openSite: string;
  today: string;
  openToday: (hours: string) => string;
  closedToday: string;
  hoursFromSite: string;
  hoursButton: string;
  recent: string;
  noChanges: string;
  changed: string;
  undid: string;
  failed: string;
  undo: string;
  published: string;
  undone: string;
  googleTitle: string;
  googleText: string;
  googleLink: string;
  homeScreenTitle: string;
  homeScreenText: string;
  people: string;
  help: (studio: string) => string;
  // Opening hours
  hoursTitle: string;
  hoursLead: string;
  hoursStart: string;
  week: string;
  days: Record<Day, string>;
  closed: string;
  opens: string;
  closes: string;
  closeTodayButton: string;
  /** On the door sign when today is closed by a one-day exception: takes that exception away. */
  openTodayButton: string;
  exceptions: string;
  exceptionsLead: string;
  exception: (n: number) => string;
  newException: string;
  from: string;
  to: string;
  toHint: string;
  thoseDays: string;
  closedThen: string;
  openThen: string;
  note: string;
  noteHint: string;
  remove: string;
  addException: string;
  publish: string;
  publishing: string;
  publishHint: string;
  back: string;
  fixThese: string;
  problems: Record<HoursProblem["code"], string>;
  refusals: Record<Refusal, string>;
  publishingOff: string;
  // People
  peopleTitle: string;
  peopleLead: string;
  staffNow: (email: string) => string;
  noStaff: string;
  staffEmail: string;
  invite: string;
  invited: (email: string) => string;
  removed: string;
  removeStaff: string;
  emailTaken: string;
  tooManyInvites: string;
  // The e-mail with the code
  mailSubject: (code: string) => string;
  /** `link`: the app's address, or null when the server does not know its own (the sentence with it is then left out). */
  mailText: (code: string, client: string, studio: string, link: string | null) => string;
  notFound: string;
  error: string;
}

export const WORDS: Record<AppLocale, Words> = {
  fi: {
    language: "Suomi",
    appName: "Oma sivusto",
    signInTitle: "Kirjaudu sisään",
    signInLead: "Kirjoita sähköpostiosoitteesi. Lähetämme sinulle kuusinumeroisen koodin.",
    email: "Sähköposti",
    sendCode: "Lähetä koodi",
    codeTitle: "Kirjoita koodi",
    codeLead: (email) => `Jos osoitteella ${email} on käyttöoikeus, lähetimme siihen koodin. Koodi on voimassa 10 minuuttia.`,
    code: "Koodi",
    codeHint: "Kuusi numeroa",
    signIn: "Kirjaudu",
    newCode: "Lähetä uusi koodi",
    newCodeWait: "Voit pyytää uuden koodin # s kuluttua",
    noCode: "Eikö koodia kuulu? Katso myös roskapostikansio.",
    offline: "Ei verkkoyhteyttä. Voit julkaista, kun yhteys palaa.",
    offlineKept: "Ei verkkoyhteyttä. Muutoksesi pysyvät tällä sivulla. Julkaise ne, kun yhteys palaa.",
    draftKept: "Kirjaudu uudelleen. Kirjoittamasi teksti on tallessa tässä puhelimessa.",
    draftTitle: "Muutoksesi odottaa",
    draftText: "Kirjautumisesi oli vanhentunut, joten mitään ei lähetetty. Kirjoittamasi teksti on tallessa tässä puhelimessa tunnin ajan.",
    draftPhoto: "Valitse kuva uudelleen.",
    draftOpen: "Jatka siitä, mihin jäit",
    draftDrop: "Hylkää teksti",
    wrongCode: "Koodi ei ollut oikea tai se on vanhentunut. Tarkista koodi tai pyydä uusi.",
    tooManyCodes: "Koodeja on pyydetty liian monta. Yritä uudelleen tunnin kuluttua.",
    emailMissing: "Sähköpostiosoite puuttuu. Kirjoita se, esimerkiksi nimi@yritys.fi.",
    notAnEmail: "Tämä ei näytä sähköpostiosoitteelta. Tarkista se: osoite on muotoa nimi@yritys.fi.",
    signOut: "Kirjaudu ulos",
    signedInAs: (email) => `Kirjautunut: ${email}`,
    siteUp: "Sivustosi on verkossa",
    siteNotPublished: "Sivustoasi ei ole vielä julkaistu.",
    openSite: "Avaa sivusto",
    today: "Tänään",
    openToday: (hours) => `Avoinna ${hours}`,
    closedToday: "Suljettu",
    hoursFromSite: "Aukioloajat ovat sivustolla niin kuin ne alun perin kirjoitettiin. Kun muutat niitä täällä, ne päivittyvät sivustolle.",
    hoursButton: "Aukioloajat",
    recent: "Viimeisimmät muutokset",
    noChanges: "Et ole vielä tehnyt muutoksia.",
    changed: "Aukioloaikoja muutettiin",
    undid: "Muutos kumottiin",
    failed: "Julkaisu ei onnistunut",
    undo: "Kumoa",
    published: "Julkaistu. Uudet aukioloajat näkyvät sivustollasi.",
    undone: "Kumottu. Sivustollasi näkyvät taas aiemmat aukioloajat.",
    googleTitle: "Muista myös Google",
    googleText: "Google näyttää omat aukioloaikansa. Päivitä ne erikseen.",
    googleLink: "Avaa Google-yritysprofiili",
    homeScreenTitle: "Lisää Koti-valikkoon",
    homeScreenText: "Paina Safarissa Jaa-painiketta ja valitse ”Lisää Koti-valikkoon”. Sitten tämä aukeaa kuin sovellus.",
    people: "Käyttäjät",
    help: (studio) => `Tarvitsetko muuta? Ota yhteyttä: ${studio}.`,
    hoursTitle: "Aukioloajat",
    hoursLead: "Muuta ajat ja paina Julkaise. Sivusto päivittyy itse.",
    hoursStart: "Emme osanneet lukea sivustosi nykyisiä aukioloaikoja. Täytä viikko tähän kerran, niin jatkossa muutat vain sitä, mikä muuttuu.",
    week: "Viikko",
    days: { mon: "Maanantai", tue: "Tiistai", wed: "Keskiviikko", thu: "Torstai", fri: "Perjantai", sat: "Lauantai", sun: "Sunnuntai" },
    closed: "Suljettu",
    opens: "Aukeaa",
    closes: "Sulkeutuu",
    closeTodayButton: "Suljettu tänään",
    openTodayButton: "Avoinna taas tänään",
    exceptions: "Poikkeukset",
    exceptionsLead: "Pyhät, lomat ja muut päivät, jolloin ajat ovat toiset. Poikkeus poistuu itsestään viimeisen päivänsä jälkeen.",
    exception: (n) => `Poikkeus ${n}`,
    newException: "Uusi poikkeus",
    from: "Alkaa",
    to: "Päättyy",
    toHint: "Jätä tyhjäksi, jos poikkeus on yhden päivän.",
    thoseDays: "Niinä päivinä",
    closedThen: "Suljettu",
    openThen: "Avoinna eri aikaan",
    note: "Muistiinpano",
    noteHint: "Vain sinulle, esimerkiksi ”Joulu”. Ei näy sivustolla.",
    remove: "Poista tämä poikkeus",
    addException: "Lisää toinen poikkeus",
    publish: "Julkaise",
    publishing: "Tarkistetaan muutosta…",
    publishHint: "Muutos näkyy sivustollasi heti, kun julkaisu on valmis.",
    back: "Takaisin",
    fixThese: "Korjaa nämä, niin voit julkaista:",
    problems: {
      shape: "Lomakkeessa oli jotain, mitä emme ymmärtäneet. Lataa sivu uudelleen ja yritä uudestaan.",
      time: "Kirjoita kellonaika, esimerkiksi 07:00.",
      order: "Sulkemisajan pitää olla avaamisajan jälkeen.",
      date: "Valitse päivämäärä.",
      dates_order: "Päättymispäivän pitää olla alkamispäivän jälkeen.",
      too_far: "Poikkeus voi alkaa enintään vuoden päästä.",
      too_long: "Poikkeus voi kestää enintään vuoden.",
      too_many: "Poikkeuksia voi olla enintään 20.",
      note_long: "Muistiinpano saa olla enintään 60 merkkiä.",
      note_characters: "Muistiinpanossa ei voi käyttää merkkejä < ja >.",
      overlap: "Tämä poikkeus on samana päivänä kuin toinen poikkeus.",
    },
    refusals: {
      signed_out: "Kirjaudu uudelleen sisään.",
      unchanged: "Et muuttanut mitään, joten mitään ei julkaistu.",
      publishing_off: "Julkaiseminen on juuri nyt pois päältä. Ota meihin yhteyttä.",
      busy: "Edellistä muutosta julkaistaan vielä. Odota hetki ja yritä uudelleen.",
      limit: "Sivustoa on muutettu tänään jo 20 kertaa. Yritä huomenna uudelleen.",
      no_site: "Sivustoasi ei ole vielä julkaistu, joten sitä ei voi muuttaa täältä.",
      nothing_to_undo: "Kumottavaa ei ole.",
      build: "Sivustoa ei voitu rakentaa uusilla tiedoilla, joten mitään ei julkaistu. Otamme asian hoitaaksemme, jos kerrot siitä meille.",
      hosting: "Sivustoa ei saatu julkaistua, joten se on ennallaan. Yritä hetken kuluttua uudelleen.",
      failed: "Jokin meni vikaan, joten mitään ei julkaistu. Yritä uudelleen.",
    },
    publishingOff: "Julkaiseminen on juuri nyt pois päältä. Ota meihin yhteyttä.",
    peopleTitle: "Käyttäjät",
    peopleLead: "Voit antaa yhdelle työntekijälle oikeuden muuttaa aukioloaikoja.",
    staffNow: (email) => `Työntekijä: ${email}`,
    noStaff: "Työntekijää ei ole lisätty.",
    staffEmail: "Työntekijän sähköposti",
    invite: "Kutsu",
    invited: (email) => `Kutsu lähetettiin osoitteeseen ${email}.`,
    removed: "Työntekijä poistettiin.",
    removeStaff: "Poista työntekijä",
    emailTaken: "Tällä osoitteella on jo pääsy sovellukseen. Kirjoita toisen henkilön osoite.",
    tooManyInvites: "Kutsuja on lähetetty tänään jo viisi. Yritä huomenna uudelleen.",
    mailSubject: (code) => `Kirjautumiskoodisi: ${code}`,
    mailText: (code, client, studio, link) => `Hei!\n\nKirjautumiskoodisi sivuston ${client} hallintaan on:\n\n${code}\n\nKoodi on voimassa 10 minuuttia.${link ? ` Kirjoita se osoitteessa ${link}` : ""}\n\nJos et pyytänyt koodia, voit jättää tämän viestin huomiotta.\n\n${studio}`,
    notFound: "Sivua ei löytynyt.",
    error: "Jokin meni vikaan. Yritä uudelleen.",
  },
  sv: {
    language: "Svenska",
    appName: "Min webbplats",
    signInTitle: "Logga in",
    signInLead: "Skriv din e-postadress. Vi skickar en kod med sex siffror.",
    email: "E-post",
    sendCode: "Skicka koden",
    codeTitle: "Skriv koden",
    codeLead: (email) => `Om ${email} har tillgång har vi skickat en kod dit. Koden gäller i 10 minuter.`,
    code: "Kod",
    codeHint: "Sex siffror",
    signIn: "Logga in",
    newCode: "Skicka en ny kod",
    newCodeWait: "Du kan be om en ny kod om # s",
    noCode: "Har koden inte kommit? Titta också i skräpposten.",
    offline: "Ingen nätanslutning. Du kan publicera när anslutningen är tillbaka.",
    offlineKept: "Ingen nätanslutning. Dina ändringar finns kvar på sidan. Publicera dem när anslutningen är tillbaka.",
    draftKept: "Logga in igen. Det du skrev finns kvar i den här telefonen.",
    draftTitle: "Din ändring väntar",
    draftText: "Din inloggning hade gått ut, så inget skickades. Det du skrev finns kvar i den här telefonen i en timme.",
    draftPhoto: "Välj bilden igen.",
    draftOpen: "Fortsätt där du var",
    draftDrop: "Släng texten",
    wrongCode: "Koden var inte rätt, eller så är den för gammal. Kontrollera koden eller be om en ny.",
    tooManyCodes: "För många koder har begärts. Försök igen om en timme.",
    emailMissing: "E-postadressen saknas. Skriv den, till exempel namn@foretag.fi.",
    notAnEmail: "Det här ser inte ut som en e-postadress. Kontrollera den: en adress ser ut som namn@foretag.fi.",
    signOut: "Logga ut",
    signedInAs: (email) => `Inloggad: ${email}`,
    siteUp: "Din webbplats är uppe",
    siteNotPublished: "Din webbplats är inte publicerad ännu.",
    openSite: "Öppna webbplatsen",
    today: "I dag",
    openToday: (hours) => `Öppet ${hours}`,
    closedToday: "Stängt",
    hoursFromSite: "Öppettiderna står på webbplatsen som de skrevs från början. När du ändrar dem här uppdateras webbplatsen.",
    hoursButton: "Öppettider",
    recent: "Senaste ändringar",
    noChanges: "Du har inte gjort några ändringar ännu.",
    changed: "Öppettiderna ändrades",
    undid: "En ändring ångrades",
    failed: "Publiceringen lyckades inte",
    undo: "Ångra",
    published: "Publicerat. De nya öppettiderna syns på din webbplats.",
    undone: "Ångrat. Webbplatsen visar de tidigare öppettiderna igen.",
    googleTitle: "Kom ihåg Google också",
    googleText: "Google visar sina egna öppettider. Uppdatera dem separat.",
    googleLink: "Öppna Google-företagsprofilen",
    homeScreenTitle: "Lägg till på hemskärmen",
    homeScreenText: "Tryck på Dela i Safari och välj ”Lägg till på hemskärmen”. Sedan öppnas det här som en app.",
    people: "Användare",
    help: (studio) => `Behöver du något annat? Kontakta ${studio}.`,
    hoursTitle: "Öppettider",
    hoursLead: "Ändra tiderna och tryck på Publicera. Webbplatsen uppdateras själv.",
    hoursStart: "Vi kunde inte läsa webbplatsens nuvarande öppettider. Fyll i veckan här en gång, så ändrar du sedan bara det som ändras.",
    week: "Veckan",
    days: { mon: "Måndag", tue: "Tisdag", wed: "Onsdag", thu: "Torsdag", fri: "Fredag", sat: "Lördag", sun: "Söndag" },
    closed: "Stängt",
    opens: "Öppnar",
    closes: "Stänger",
    closeTodayButton: "Stängt i dag",
    openTodayButton: "Öppet igen i dag",
    exceptions: "Undantag",
    exceptionsLead: "Helger, semester och andra dagar med andra tider. Ett undantag försvinner av sig självt efter sin sista dag.",
    exception: (n) => `Undantag ${n}`,
    newException: "Nytt undantag",
    from: "Från",
    to: "Till",
    toHint: "Lämna tomt om undantaget gäller en dag.",
    thoseDays: "De dagarna",
    closedThen: "Stängt",
    openThen: "Öppet andra tider",
    note: "Anteckning",
    noteHint: "Bara för dig, till exempel ”Jul”. Syns inte på webbplatsen.",
    remove: "Ta bort det här undantaget",
    addException: "Lägg till ett undantag till",
    publish: "Publicera",
    publishing: "Ändringen kontrolleras…",
    publishHint: "Ändringen syns på webbplatsen så fort publiceringen är klar.",
    back: "Tillbaka",
    fixThese: "Rätta det här, så kan du publicera:",
    problems: {
      shape: "Formuläret innehöll något vi inte förstod. Ladda om sidan och försök igen.",
      time: "Skriv ett klockslag, till exempel 07:00.",
      order: "Stängningstiden måste vara efter öppningstiden.",
      date: "Välj ett datum.",
      dates_order: "Slutdatumet måste vara efter startdatumet.",
      too_far: "Ett undantag kan börja högst ett år framåt.",
      too_long: "Ett undantag kan vara högst ett år långt.",
      too_many: "Det går att ha högst 20 undantag.",
      note_long: "Anteckningen får vara högst 60 tecken.",
      note_characters: "Anteckningen kan inte innehålla tecknen < och >.",
      overlap: "Det här undantaget gäller samma dag som ett annat undantag.",
    },
    refusals: {
      signed_out: "Logga in igen.",
      unchanged: "Du ändrade ingenting, så inget publicerades.",
      publishing_off: "Publiceringen är avstängd just nu. Kontakta oss.",
      busy: "Den förra ändringen publiceras fortfarande. Vänta en stund och försök igen.",
      limit: "Webbplatsen har redan ändrats 20 gånger i dag. Försök igen i morgon.",
      no_site: "Din webbplats är inte publicerad ännu, så den kan inte ändras härifrån.",
      nothing_to_undo: "Det finns inget att ångra.",
      build: "Webbplatsen kunde inte byggas med de nya uppgifterna, så inget publicerades. Hör av dig till oss, så tar vi hand om det.",
      hosting: "Webbplatsen kunde inte publiceras, så den är som förut. Försök igen om en stund.",
      failed: "Något gick fel, så inget publicerades. Försök igen.",
    },
    publishingOff: "Publiceringen är avstängd just nu. Kontakta oss.",
    peopleTitle: "Användare",
    peopleLead: "Du kan låta en anställd ändra öppettiderna.",
    staffNow: (email) => `Anställd: ${email}`,
    noStaff: "Ingen anställd har lagts till.",
    staffEmail: "Den anställdas e-post",
    invite: "Bjud in",
    invited: (email) => `Inbjudan skickades till ${email}.`,
    removed: "Den anställda togs bort.",
    removeStaff: "Ta bort den anställda",
    emailTaken: "Den adressen har redan tillgång till appen. Skriv en annan persons adress.",
    tooManyInvites: "Fem inbjudningar har redan skickats i dag. Försök igen i morgon.",
    mailSubject: (code) => `Din inloggningskod: ${code}`,
    mailText: (code, client, studio, link) => `Hej!\n\nDin kod för att sköta webbplatsen för ${client} är:\n\n${code}\n\nKoden gäller i 10 minuter.${link ? ` Skriv den på ${link}` : ""}\n\nOm du inte bad om en kod kan du bortse från det här meddelandet.\n\n${studio}`,
    notFound: "Sidan hittades inte.",
    error: "Något gick fel. Försök igen.",
  },
  en: {
    language: "English",
    appName: "My website",
    signInTitle: "Sign in",
    signInLead: "Enter your e-mail address. We will send you a six-digit code.",
    email: "E-mail",
    sendCode: "Send the code",
    codeTitle: "Enter the code",
    codeLead: (email) => `If ${email} has access, we have sent a code there. The code works for 10 minutes.`,
    code: "Code",
    codeHint: "Six digits",
    signIn: "Sign in",
    newCode: "Send a new code",
    newCodeWait: "You can ask for a new code in # s",
    noCode: "No code yet? Check your spam folder too.",
    offline: "No connection. You can publish when it is back.",
    offlineKept: "No connection. Your changes stay on this page. Publish them when the connection is back.",
    draftKept: "Sign in again. What you wrote is kept on this phone.",
    draftTitle: "Your change is waiting",
    draftText: "Your sign-in had expired, so nothing was sent. What you wrote is kept on this phone for an hour.",
    draftPhoto: "Choose the photo again.",
    draftOpen: "Continue where you were",
    draftDrop: "Discard it",
    wrongCode: "The code was not right, or it is too old. Check the code or ask for a new one.",
    tooManyCodes: "Too many codes have been asked for. Try again in an hour.",
    emailMissing: "The e-mail address is missing. Enter it, for example name@company.fi.",
    notAnEmail: "This does not look like an e-mail address. Check it: an address looks like name@company.fi.",
    signOut: "Sign out",
    signedInAs: (email) => `Signed in: ${email}`,
    siteUp: "Your site is up",
    siteNotPublished: "Your site is not published yet.",
    openSite: "Open the site",
    today: "Today",
    openToday: (hours) => `Open ${hours}`,
    closedToday: "Closed",
    hoursFromSite: "The site shows the opening hours as they were first written. When you change them here, the site is updated.",
    hoursButton: "Opening hours",
    recent: "Recent changes",
    noChanges: "You have not made any changes yet.",
    changed: "The opening hours were changed",
    undid: "A change was undone",
    failed: "Publishing did not work",
    undo: "Undo",
    published: "Published. Your site shows the new opening hours.",
    undone: "Undone. Your site shows the earlier opening hours again.",
    googleTitle: "Remember Google too",
    googleText: "Google shows its own opening hours. Update them separately.",
    googleLink: "Open Google Business Profile",
    homeScreenTitle: "Add to Home Screen",
    homeScreenText: "In Safari, tap Share and choose “Add to Home Screen”. Then this opens like an app.",
    people: "People",
    help: (studio) => `Need something else? Contact ${studio}.`,
    hoursTitle: "Opening hours",
    hoursLead: "Change the times and press Publish. The site updates itself.",
    hoursStart: "We could not read the hours your site shows now. Fill in the week here once; after that you only change what changes.",
    week: "The week",
    days: { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" },
    closed: "Closed",
    opens: "Opens",
    closes: "Closes",
    closeTodayButton: "Closed today",
    openTodayButton: "Open again today",
    exceptions: "Exceptions",
    exceptionsLead: "Holidays and other days with different hours. An exception disappears by itself after its last day.",
    exception: (n) => `Exception ${n}`,
    newException: "New exception",
    from: "From",
    to: "To",
    toHint: "Leave empty if the exception is for one day.",
    thoseDays: "On those days",
    closedThen: "Closed",
    openThen: "Open at other times",
    note: "Note",
    noteHint: "Only for you, for example “Christmas”. Not shown on the site.",
    remove: "Remove this exception",
    addException: "Add another exception",
    publish: "Publish",
    publishing: "Checking your change…",
    publishHint: "The change shows on your site as soon as publishing is done.",
    back: "Back",
    fixThese: "Fix these, then you can publish:",
    problems: {
      shape: "The form held something we did not understand. Reload the page and try again.",
      time: "Enter a time, for example 07:00.",
      order: "The closing time must be after the opening time.",
      date: "Choose a date.",
      dates_order: "The last day must be after the first day.",
      too_far: "An exception can start at most a year from now.",
      too_long: "An exception can be at most a year long.",
      too_many: "There can be at most 20 exceptions.",
      note_long: "The note can be at most 60 characters.",
      note_characters: "The note cannot contain the characters < and >.",
      overlap: "This exception is on the same day as another exception.",
    },
    refusals: {
      signed_out: "Sign in again.",
      unchanged: "You changed nothing, so nothing was published.",
      publishing_off: "Publishing is turned off right now. Contact us.",
      busy: "The previous change is still being published. Wait a moment and try again.",
      limit: "The site has already been changed 20 times today. Try again tomorrow.",
      no_site: "Your site is not published yet, so it cannot be changed from here.",
      nothing_to_undo: "There is nothing to undo.",
      build: "The site could not be built with the new details, so nothing was published. Tell us, and we will take care of it.",
      hosting: "The site could not be published, so it is as it was. Try again in a moment.",
      failed: "Something went wrong, so nothing was published. Try again.",
    },
    publishingOff: "Publishing is turned off right now. Contact us.",
    peopleTitle: "People",
    peopleLead: "You can let one member of staff change the opening hours.",
    staffNow: (email) => `Staff: ${email}`,
    noStaff: "No member of staff has been added.",
    staffEmail: "The staff member's e-mail",
    invite: "Invite",
    invited: (email) => `The invitation was sent to ${email}.`,
    removed: "The member of staff was removed.",
    removeStaff: "Remove the member of staff",
    emailTaken: "That address already has access to the app. Enter someone else's address.",
    tooManyInvites: "Five invitations have been sent today already. Try again tomorrow.",
    mailSubject: (code) => `Your sign-in code: ${code}`,
    mailText: (code, client, studio, link) => `Hello!\n\nYour code for looking after the website of ${client} is:\n\n${code}\n\nThe code works for 10 minutes.${link ? ` Enter it at ${link}` : ""}\n\nIf you did not ask for a code, you can ignore this message.\n\n${studio}`,
    notFound: "The page was not found.",
    error: "Something went wrong. Try again.",
  },
};
