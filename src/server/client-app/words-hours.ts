/**
 * The words of the opening-hours editor and of the bottom action bar, in Finnish, Swedish and English. The hours
 * screen's older words (days, fields, the checks) are in words.ts.
 */
import type { AppLocale } from "./words";

export interface HoursWords {
  /** The bar's button when nothing has been counted yet, or nothing changed. */
  publishChanges: string;
  /** The bar's button with the number of days and exceptions changed; "#" stands for the number in the page's script. */
  publishCount: (n: number | "#") => string;
  /** "07:00" as people say it here: "klo 7.00", "kl. 7.00", "7:00". */
  clock: (time: string) => string;
  /** Copies Monday's hours to Tuesday–Friday. */
  copyMonday: string;
  copied: string;
  /** A one-tap fix: the question, the button, and what is said after it. */
  didYouMean: (value: string) => string;
  yes: (value: string) => string;
  changedTo: (value: string) => string;
  /** After a fix made without the page's script. */
  fixed: string;
  /** Times typed otherwise than "07:00" were read: the page shows how before anything is published. */
  understood: string;
  readAs: (hours: string) => string;
  noExceptions: string;
  addException: string;
  edit: string;
  remove: string;
}

const time = (separator: string) => (value: string) => {
  const [hour, minute] = value.split(":");
  return `${Number(hour)}${separator}${minute}`;
};

export const HOURS_WORDS: Record<AppLocale, HoursWords> = {
  fi: {
    publishChanges: "Julkaise muutokset",
    publishCount: (n) => (n === 1 ? "Julkaise 1 muutos" : `Julkaise ${n} muutosta`),
    clock: (value) => `klo ${time(".")(value)}`,
    copyMonday: "Ti–Pe kuten maanantaina",
    copied: "Tiistaista perjantaihin on nyt samat ajat kuin maanantaina. Mitään ei ole vielä julkaistu.",
    didYouMean: (value) => `Tarkoititko ${value}?`,
    yes: (value) => `Kyllä, ${value}`,
    changedTo: (value) => `Muutettu: ${value}.`,
    fixed: "Muutettu. Mitään ei ole vielä julkaistu.",
    understood: "Luimme kirjoittamasi ajat näin. Tarkista ne ja julkaise.",
    readAs: (hours) => `Luimme: ${hours}`,
    noExceptions: "Ei poikkeuksia.",
    addException: "Lisää poikkeus",
    edit: "Muuta",
    remove: "Poista",
  },
  sv: {
    publishChanges: "Publicera ändringarna",
    publishCount: (n) => (n === 1 ? "Publicera 1 ändring" : `Publicera ${n} ändringar`),
    clock: (value) => `kl. ${time(".")(value)}`,
    copyMonday: "Tis–fre som måndag",
    copied: "Tisdag till fredag har nu samma tider som måndag. Inget är publicerat ännu.",
    didYouMean: (value) => `Menade du ${value}?`,
    yes: (value) => `Ja, ${value}`,
    changedTo: (value) => `Ändrat: ${value}.`,
    fixed: "Ändrat. Inget är publicerat ännu.",
    understood: "Så här läste vi tiderna du skrev. Kontrollera dem och publicera.",
    readAs: (hours) => `Vi läste: ${hours}`,
    noExceptions: "Inga undantag.",
    addException: "Lägg till ett undantag",
    edit: "Ändra",
    remove: "Ta bort",
  },
  en: {
    publishChanges: "Publish the changes",
    publishCount: (n) => (n === 1 ? "Publish 1 change" : `Publish ${n} changes`),
    clock: time(":"),
    copyMonday: "Tue–Fri same as Monday",
    copied: "Tuesday to Friday now have the same hours as Monday. Nothing is published yet.",
    didYouMean: (value) => `Did you mean ${value}?`,
    yes: (value) => `Yes, ${value}`,
    changedTo: (value) => `Changed: ${value}.`,
    fixed: "Changed. Nothing is published yet.",
    understood: "This is how we read the times you typed. Check them, then publish.",
    readAs: (hours) => `Read as: ${hours}`,
    noExceptions: "No exceptions.",
    addException: "Add an exception",
    edit: "Change",
    remove: "Remove",
  },
};
