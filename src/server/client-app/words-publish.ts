/**
 * The words of the publish journey (publish-status.ts): the three steps, the
 * line that says the person may leave, the end state and a failure. Finnish,
 * Swedish and English, written for someone with flour on their hands.
 */
import type { AppLocale } from "./words";

export interface PublishWords {
  /** The status screen's title. */
  title: string;
  /** The three steps, in order: the checks, the build and hosting, live. */
  steps: [string, string, string];
  /** Beside a step, in words, so the state is never told by colour alone. */
  stepDone: string;
  stepNow: string;
  stepWaiting: string;
  stepStopped: string;
  /** A publish the server cut off: nobody knows whether it went live. */
  stepUnconfirmed: string;
  /** While the publish runs. */
  workingTitle: string;
  leave: string;
  usually: string;
  /** The end: "Verkossa klo 14.32", with the date when it was not today. */
  liveAt: (time: string, date: string | null) => string;
  liveText: string;
  liveTextUndo: string;
  viewSite: string;
  /** A publish that failed: the earlier version is still live. */
  failedTitle: string;
  failedText: string;
  failedWhat: (studio: string) => string;
  tryAgain: string;
  kept: string;
  redo: string;
  /** A publish that never said it finished (the server stopped it). */
  stoppedTitle: string;
  stoppedText: string;
  stoppedWhat: string;
  /** Nothing to follow. */
  noneText: string;
  /** On Home: the link to the status screen. */
  showStatus: string;
}

export const PUBLISH_WORDS: Record<AppLocale, PublishWords> = {
  fi: {
    title: "Julkaisu",
    steps: ["Tarkistetaan", "Rakennetaan", "Verkossa"],
    stepDone: "valmis",
    stepNow: "käynnissä",
    stepWaiting: "odottaa",
    stepStopped: "ei onnistunut",
    stepUnconfirmed: "ei vahvistusta",
    workingTitle: "Muutosta julkaistaan",
    leave: "Voit poistua sivulta – julkaisu jatkuu",
    usually: "Muutos näkyy sivustollasi yleensä minuutin kuluessa.",
    liveAt: (time, date) => (date ? `Verkossa ${date} klo ${time}` : `Verkossa klo ${time}`),
    liveText: "Muutos näkyy nyt sivustollasi.",
    liveTextUndo: "Sivustollasi näkyy taas aiempi versio.",
    viewSite: "Katso sivusto",
    failedTitle: "Ei julkaistu",
    failedText: "Sivustollasi näkyy yhä aiempi versio.",
    failedWhat: (studio) => `Yritä uudelleen hetken kuluttua. Jos julkaisu ei vieläkään onnistu, ota yhteyttä: ${studio}.`,
    tryAgain: "Yritä uudelleen",
    kept: "Muutoksesi on tallessa tässä puhelimessa.",
    redo: "Tee muutos uudelleen",
    stoppedTitle: "Julkaisu ei valmistunut",
    stoppedText: "Emme saaneet vahvistusta siitä, että muutos on verkossa.",
    stoppedWhat: "Katso sivusto ja yritä tarvittaessa uudelleen.",
    noneText: "Juuri nyt ei julkaista mitään. Viimeisimmät muutokset näet etusivulta.",
    showStatus: "Näytä tilanne",
  },
  sv: {
    title: "Publicering",
    steps: ["Kontrolleras", "Byggs", "Publicerad"],
    stepDone: "klart",
    stepNow: "pågår",
    stepWaiting: "väntar",
    stepStopped: "lyckades inte",
    stepUnconfirmed: "ingen bekräftelse",
    workingTitle: "Ändringen publiceras",
    leave: "Du kan lämna sidan – publiceringen fortsätter",
    usually: "Ändringen syns oftast på webbplatsen inom en minut.",
    liveAt: (time, date) => (date ? `Publicerad ${date} kl. ${time}` : `Publicerad kl. ${time}`),
    liveText: "Ändringen syns nu på din webbplats.",
    liveTextUndo: "Webbplatsen visar den tidigare versionen igen.",
    viewSite: "Visa webbplatsen",
    failedTitle: "Inte publicerad",
    failedText: "Webbplatsen visar fortfarande den tidigare versionen.",
    failedWhat: (studio) => `Försök igen om en stund. Om det fortfarande inte lyckas, kontakta ${studio}.`,
    tryAgain: "Försök igen",
    kept: "Din ändring finns sparad i den här telefonen.",
    redo: "Gör ändringen på nytt",
    stoppedTitle: "Publiceringen blev inte klar",
    stoppedText: "Vi fick ingen bekräftelse på att ändringen syns.",
    stoppedWhat: "Titta på webbplatsen och försök igen vid behov.",
    noneText: "Just nu publiceras ingenting. De senaste ändringarna ser du på startsidan.",
    showStatus: "Visa läget",
  },
  en: {
    title: "Publishing",
    steps: ["Checking", "Building", "Live"],
    stepDone: "done",
    stepNow: "in progress",
    stepWaiting: "waiting",
    stepStopped: "did not work",
    stepUnconfirmed: "not confirmed",
    workingTitle: "Publishing your change",
    leave: "You can leave this page – publishing continues",
    usually: "The change usually shows on your site within a minute.",
    liveAt: (time, date) => (date ? `Live on ${date} at ${time}` : `Live at ${time}`),
    liveText: "Your site shows the change now.",
    liveTextUndo: "Your site shows the earlier version again.",
    viewSite: "View the site",
    failedTitle: "Not published",
    failedText: "Your site still shows the earlier version.",
    failedWhat: (studio) => `Try again in a moment. If it still does not work, contact ${studio}.`,
    tryAgain: "Try again",
    kept: "Your change is kept on this phone.",
    redo: "Make the change again",
    stoppedTitle: "Publishing did not finish",
    stoppedText: "We got no confirmation that the change is live.",
    stoppedWhat: "Look at the site and try again if needed.",
    noneText: "Nothing is being published right now. You can see the latest changes on Home.",
    showStatus: "Show the status",
  },
};
