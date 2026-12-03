/**
 * The short line under each of Home's menu rows that says what is in there
 * now (design plan v2, High item 5), in Finnish, Swedish and English. Each
 * takes a count; nought, one and more are written as each language writes
 * them ("1 poikkeus", "2 poikkeusta"; "1 dag", "2 dagar").
 */
import type { AppLocale } from "./words";

export interface HomeMenuWords {
  /** Opening-hours exceptions that are not over. Home's week card already shows the week and today, so the row says what the card does not. */
  exceptions: (count: number) => string;
  /** Offers and news not yet ended: what the site shows now, future ones included (as `drawnOffers` draws them). */
  offersShown: (count: number) => string;
  /** Days of lunch from today on. */
  lunchDays: (count: number) => string;
  /** Products marked "sold out today" in the app. */
  soldOutToday: (count: number) => string;
  /** Products none of whose sizes the shop's last read says can be bought. Shown only when none is marked in the app. */
  soldOutInShop: (count: number) => string;
  allAvailable: string;
  /** Nothing marked sold out, while the shop's stock has not been read: what the app knows, and no more. */
  noneMarked: string;
  /** Who can sign in: the owner alone, or with the one member of staff. */
  people: (staff: number) => string;
}

export const HOME_MENU_WORDS: Record<AppLocale, HomeMenuWords> = {
  fi: {
    exceptions: (n) => (n === 0 ? "Ei poikkeuksia" : n === 1 ? "1 poikkeus" : `${n} poikkeusta`),
    offersShown: (n) => (n === 0 ? "Ei tarjouksia nyt" : `${n} näkyy nyt`),
    lunchDays: (n) => (n === 0 ? "Lista on tyhjä" : n === 1 ? "1 päivä listalla" : `${n} päivää listalla`),
    soldOutToday: (n) => `${n} loppu tänään`,
    soldOutInShop: (n) => `${n} loppu Shopifyssa`,
    allAvailable: "Kaikki saatavilla",
    noneMarked: "Mitään ei ole merkitty loppuneeksi",
    people: (n) => (n === 0 ? "Vain sinä" : n === 1 ? "Sinä ja 1 työntekijä" : `Sinä ja ${n} työntekijää`),
  },
  sv: {
    exceptions: (n) => (n === 0 ? "Inga undantag" : `${n} undantag`),
    offersShown: (n) => (n === 0 ? "Inga erbjudanden nu" : `${n} syns nu`),
    lunchDays: (n) => (n === 0 ? "Listan är tom" : n === 1 ? "1 dag på listan" : `${n} dagar på listan`),
    soldOutToday: (n) => `${n} slut i dag`,
    soldOutInShop: (n) => `${n} slut i Shopify`,
    allAvailable: "Allt går att köpa",
    noneMarked: "Inget är markerat som slut",
    people: (n) => (n === 0 ? "Bara du" : n === 1 ? "Du och 1 anställd" : `Du och ${n} anställda`),
  },
  en: {
    exceptions: (n) => (n === 0 ? "No exceptions" : n === 1 ? "1 exception" : `${n} exceptions`),
    offersShown: (n) => (n === 0 ? "No offers now" : `${n} showing now`),
    lunchDays: (n) => (n === 0 ? "The list is empty" : n === 1 ? "1 day on the list" : `${n} days on the list`),
    soldOutToday: (n) => `${n} sold out today`,
    soldOutInShop: (n) => `${n} sold out in Shopify`,
    allAvailable: "All available",
    noneMarked: "Nothing marked sold out",
    people: (n) => (n === 0 ? "Only you" : n === 1 ? "You and 1 member of staff" : `You and ${n} members of staff`),
  },
};
