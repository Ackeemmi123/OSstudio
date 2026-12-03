/** The words of the client app's Products screen, in Finnish, Swedish and English. */
import type { AppLocale } from "./words";

export interface ProductAppWords {
  button: string;
  title: string;
  lead: string;
  none: string;
  fromShop: string;
  readAt: (time: string) => string;
  notRead: string;
  inStock: string;
  soldOutInShop: string;
  notInShop: string;
  soldOutToday: string;
  soldOutNow: string;
  back: string;
  markedSoldOut: string;
  markedBack: string;
  published: string;
  ownAdd: string;
  ownChange: string;
  ownText: string;
  ownTextHint: string;
  removePhoto: string;
  emptyHint: string;
  cancel: string;
  leftOut: (language: string) => string;
}

export const PRODUCT_WORDS: Record<AppLocale, ProductAppWords> = {
  fi: {
    button: "Tuotteet",
    title: "Tuotteet",
    lead: "Merkitse tuote loppuneeksi täksi päiväksi tai lisää tuotteelle oma kuva ja lyhyt teksti.",
    none: "Sivustollasi ei ole tuotteita.",
    fromShop: "Hinta ja varasto tulevat Shopifysta. Muuta niitä Shopifyssa.",
    readAt: (time) => `Luettu ${time}.`,
    notRead: "Shopifyta ei saatu luettua juuri nyt.",
    inStock: "varastossa",
    soldOutInShop: "loppu Shopifyssa",
    notInShop: "ei löytynyt Shopifysta",
    soldOutToday: "Loppu tänään",
    soldOutNow: "Merkitty loppuneeksi tänään. Merkintä poistuu itsestään huomenna.",
    back: "Tuotetta on taas",
    markedSoldOut: "Julkaistu. Tuote näkyy sivustolla loppuneena tämän päivän.",
    markedBack: "Julkaistu. Tuotteen voi taas ostaa sivustolta.",
    published: "Julkaistu. Oma tekstisi ja kuvasi näkyvät tuotteen sivulla.",
    ownAdd: "Lisää oma teksti tai kuva",
    ownChange: "Muuta omaa tekstiä tai kuvaa",
    ownText: "Oma lyhyt teksti",
    ownTextHint: "Näkyy tuotteen sivulla ensimmäisenä. Enintään 300 merkkiä.",
    removePhoto: "Poista oma kuva",
    emptyHint: "Jos jätät tekstin ja kuvan tyhjiksi, sivusto näyttää tuotteen alkuperäisen tekstin ja kuvan.",
    cancel: "Peruuta",
    leftOut: (language) => `Emme saaneet tehtyä varmaa käännöstä kielelle ${language}, joten sillä kielellä näkyy tuotteen alkuperäinen teksti. Kerroimme asiasta sivustosi tekijälle.`,
  },
  sv: {
    button: "Produkter",
    title: "Produkter",
    lead: "Markera en produkt som slut för i dag, eller ge produkten en egen bild och en kort text.",
    none: "Det finns inga produkter på din webbplats.",
    fromShop: "Pris och lager kommer från Shopify. Ändra dem i Shopify.",
    readAt: (time) => `Läst ${time}.`,
    notRead: "Shopify kunde inte läsas just nu.",
    inStock: "i lager",
    soldOutInShop: "slut i Shopify",
    notInShop: "hittades inte i Shopify",
    soldOutToday: "Slut i dag",
    soldOutNow: "Markerad som slut i dag. Markeringen försvinner av sig själv i morgon.",
    back: "Finns igen",
    markedSoldOut: "Publicerat. Produkten visas som slut på webbplatsen i dag.",
    markedBack: "Publicerat. Produkten kan köpas på webbplatsen igen.",
    published: "Publicerat. Din egen text och bild syns på produktens sida.",
    ownAdd: "Lägg till egen text eller bild",
    ownChange: "Ändra egen text eller bild",
    ownText: "Egen kort text",
    ownTextHint: "Visas först på produktens sida. Högst 300 tecken.",
    removePhoto: "Ta bort den egna bilden",
    emptyHint: "Om du lämnar texten och bilden tomma visar webbplatsen produktens ursprungliga text och bild.",
    cancel: "Avbryt",
    leftOut: (language) => `Vi kunde inte göra en säker översättning till ${language}, så på det språket visas produktens ursprungliga text. Vi har meddelat den som gjort din webbplats.`,
  },
  en: {
    button: "Products",
    title: "Products",
    lead: "Mark a product as sold out for today, or give it a photo and a short text of your own.",
    none: "There are no products on your site.",
    fromShop: "The price and the stock come from Shopify. Change them in Shopify.",
    readAt: (time) => `Read ${time}.`,
    notRead: "Shopify could not be read just now.",
    inStock: "in stock",
    soldOutInShop: "sold out in Shopify",
    notInShop: "not found in Shopify",
    soldOutToday: "Sold out today",
    soldOutNow: "Marked as sold out today. The mark goes away by itself tomorrow.",
    back: "Back in stock",
    markedSoldOut: "Published. The product shows as sold out on the site today.",
    markedBack: "Published. The product can be bought on the site again.",
    published: "Published. Your own text and photo show on the product's page.",
    ownAdd: "Add your own text or photo",
    ownChange: "Change your own text or photo",
    ownText: "Your own short text",
    ownTextHint: "Shown first on the product's page. At most 300 characters.",
    removePhoto: "Remove your own photo",
    emptyHint: "If you leave the text and the photo empty, the site shows the product's original text and picture.",
    cancel: "Cancel",
    leftOut: (language) => `We could not make a safe translation into ${language}, so that language shows the product's original text. We have told the people who made your site.`,
  },
};
