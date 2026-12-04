/**
 * What Home's menu rows say under their names (design plan v2, High item 5):
 * the state of each screen now, so the owner sees what is on the site without
 * opening anything (Hick; recognition over recall, ui-research.md Q3).
 *
 * Read from the app's state only: no request, no clock of its own. Pure.
 *
 * The opening-hours row says how many exceptions there are, not the week or
 * today's hours: Home's door sign shows today and the week card shows the
 * week, both just above the menu, so a third copy would say nothing new.
 */
import { withoutPastExceptions } from "@/lib/client-app/hours";
import { withoutPastLunch } from "@/lib/client-app/lunch";
import { withoutEndedOffers } from "@/lib/client-app/offers";
import { shopReadFrom } from "@/lib/client-app/shopify";
import type { ClientAppState } from "./contract";
import { HOME_MENU_WORDS } from "./words-home";
import type { AppLocale } from "./words";

export interface MenuCounts {
  /** Opening-hours exceptions whose last day has not passed. */
  exceptions: number;
  /** Offers and news not yet ended: the site shows a coming offer with its dates as soon as it is published. */
  offers: number;
  /** Days of lunch from today on. */
  lunchDays: number;
  /** The site's products marked "sold out today" in the app. */
  soldOutToday: number;
  /** The site's products, not marked in the app, none of whose sizes the shop's last read says can be bought. */
  soldOutInShop: number;
  /** Whether the app knows the shop's stock: the site has no shop to read, or the shop's last read is of the shop the spec names. */
  stockKnown: boolean;
  /** The owner's one member of staff, if invited. */
  staff: number;
}

/** The product ids the site sells and each one's shop variant numbers, as `shopProducts` (products.ts) reads the spec. */
function specProducts(state: ClientAppState): { id: string; variants: string[] }[] {
  return (state.site?.products ?? []).flatMap((item) => {
    if (!item || typeof item.id !== "string" || !/^[a-z][a-z0-9_-]{0,63}$/.test(item.id)) return [];
    const variants = item.variants?.length ? item.variants.flatMap((variant) => (variant.checkoutId ? [variant.checkoutId] : [])) : item.checkoutId ? [item.checkoutId] : [];
    return [{ id: item.id, variants }];
  });
}

export function menuCounts(state: ClientAppState, today: string): MenuCounts {
  const products = specProducts(state);
  const notes = state.products ?? {};
  const marked = products.filter((product) => notes[product.id]?.soldOutOn === today);
  const read = state.site?.shop ? shopReadFrom(state.shopRead) : null;
  const usable = read && read.domain === state.site?.shop?.domain ? read : null;
  const inShop = usable
    ? products.filter((product) => {
        if (marked.includes(product)) return false;
        const known = product.variants.flatMap((id) => (usable.variants[id] ? [usable.variants[id]] : []));
        return known.length > 0 && known.every((variant) => !variant.available);
      })
    : [];
  return {
    exceptions: state.hours ? withoutPastExceptions(state.hours, today).exceptions.length : 0,
    offers: withoutEndedOffers(state.offers ?? [], today).length,
    lunchDays: withoutPastLunch(state.lunch, today)?.days.length ?? 0,
    soldOutToday: marked.length,
    soldOutInShop: inShop.length,
    stockKnown: !state.site?.shop || usable !== null,
    staff: state.staff ? 1 : 0,
  };
}

/** The line under each menu row, in the app's language. */
export function menuStates(state: ClientAppState, today: string, locale: AppLocale): { hours: string; offers: string; lunch: string; products: string; people: string } {
  const counts = menuCounts(state, today);
  const words = HOME_MENU_WORDS[locale];
  return {
    hours: words.exceptions(counts.exceptions),
    offers: words.offersShown(counts.offers),
    lunch: words.lunchDays(counts.lunchDays),
    // "All available" only when the app knows the stock; a shop never read yet is said as what the app knows.
    products: counts.soldOutToday ? words.soldOutToday(counts.soldOutToday) : counts.soldOutInShop ? words.soldOutInShop(counts.soldOutInShop) : counts.stockKnown ? words.allAvailable : words.noneMarked,
    people: words.people(counts.staff),
  };
}
