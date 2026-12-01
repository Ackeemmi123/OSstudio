/**
 * The shop's pages in the company design: the products, each product, the terms, and for a test
 * site the stand-in checkout. They use the direction's own type, colours and buttons and add no
 * art direction of their own. Every price is drawn with its VAT rate, and every product page leads
 * to who sells, how it is delivered and how to withdraw.
 */
import type { Asset } from "./content";
import { Frame, Picture, displayTier, find, type PageContext } from "./pages";
import { QUANTITIES, checkoutOf, fromPrice, money, rate, unitPrice, vatIn, type Product, type Shop, type Variant } from "./shop";

type Language = PageContext["content"]["language"];

/** The shop's own interface words. Nothing here is about the business. */
export const SHOP_WORDS: Record<Language, { from: string; inclVat: string; buy: string; more: string; pieces: string; soldOut: string; leaves: string; seller: string; delivery: string; withdrawal: string; withdrawalRight: string; readTerms: string; all: string; options: string; perUnit: string; testCheckout: string; testCheckoutText: string; order: string; total: string; vatPart: string; deliveryAdded: string; backToProduct: string }> = {
  fi: { from: "alkaen", inclVat: "sis. ALV {rate}", buy: "Osta", more: "Useampi kerralla:", pieces: "{n} kpl", soldOut: "Loppu", leaves: "Maksat kaupan omassa kassassa, jossa valitset myös toimitustavan.", seller: "Myyjä", delivery: "Toimitus", withdrawal: "Palautus", withdrawalRight: "14 päivän peruuttamisoikeus.", readTerms: "Toimitus-, maksu- ja palautusehdot", all: "Kaikki tuotteet", options: "Vaihtoehdot ja hinnat", perUnit: "Kilohinta tai litrahinta", testCheckout: "Testikassa: mitään ei tilattu eikä veloitettu.", testCheckoutText: "Oikealla sivustolla tämä linkki avaa kauppa-alustan kassan yrityksen omalla tilillä. Siellä asiakas valitsee toimitustavan ja maksutavan ja saa tilausvahvistuksen. Yllä on se, mitä kassa saisi tältä sivulta.", order: "Tilauksesi", total: "Yhteensä", vatPart: "josta ALV {rate}", deliveryAdded: "Toimitus lisätään kassalla.", backToProduct: "Takaisin tuotteeseen" },
  sv: { from: "från", inclVat: "inkl. moms {rate}", buy: "Köp", more: "Flera på en gång:", pieces: "{n} st.", soldOut: "Slut", leaves: "Du betalar i butikens egen kassa, där du också väljer leveranssätt.", seller: "Säljare", delivery: "Leverans", withdrawal: "Retur", withdrawalRight: "14 dagars ångerrätt.", readTerms: "Leverans-, betalnings- och returvillkor", all: "Alla produkter", options: "Alternativ och priser", perUnit: "Pris per kilo eller liter", testCheckout: "Testkassa: inget beställdes och inget debiterades.", testCheckoutText: "På en riktig webbplats öppnar länken butiksplattformens kassa på företagets eget konto. Där väljer kunden leveranssätt och betalningssätt och får en orderbekräftelse. Ovan visas det som kassan skulle få från den här sidan.", order: "Din beställning", total: "Totalt", vatPart: "varav moms {rate}", deliveryAdded: "Leveransen läggs till i kassan.", backToProduct: "Tillbaka till produkten" },
  en: { from: "from", inclVat: "incl. VAT {rate}", buy: "Buy", more: "Several at once:", pieces: "{n} pcs", soldOut: "Sold out", leaves: "You pay in the shop's own checkout, where you also choose the delivery.", seller: "Seller", delivery: "Delivery", withdrawal: "Returns", withdrawalRight: "14-day right of withdrawal.", readTerms: "Delivery, payment and return terms", all: "All products", options: "Options and prices", perUnit: "Price per kilo or litre", testCheckout: "Test checkout: nothing was ordered and nothing was charged.", testCheckoutText: "On a real site this link opens the shop platform's checkout in the firm's own account. There the customer chooses delivery and payment and gets an order confirmation. Above is what the checkout would receive from this page.", order: "Your order", total: "Total", vatPart: "of which VAT {rate}", deliveryAdded: "Delivery is added at the checkout.", backToProduct: "Back to the product" },
};

const vatNote = (product: Product, language: Language) => SHOP_WORDS[language].inclVat.replace("{rate}", rate(product.vatRate, language));

/** A product as a card: its picture, name and price with VAT, the way into its own page. */
function ProductCard({ context, product, first }: { context: PageContext; product: Product; first?: boolean }) {
  const { content, root } = context;
  const words = SHOP_WORDS[content.language];
  const image = find(content, product.imageId);
  const price = fromPrice(product);
  const allGone = product.variants.every((variant) => variant.soldOut);
  return (
    <li className="product-card">
      <a href={`${root}${product.slug}/`}>
        {image ? (
          <span className="product-frame">
            <Picture asset={image} ratio={4 / 5} sizes="(max-width: 520px) 50vw, (max-width: 820px) 50vw, 25vw" widths={[320, 480, 800]} first={first} />
          </span>
        ) : null}
        <span className="product-name">{product.name.text}</span>
      </a>
      <p className="product-price">
        {price.varies ? `${words.from} ` : ""}
        <strong>{money(price.cents, content.language)}</strong> <span className="product-vat">{vatNote(product, content.language)}</span>
        {allGone ? <span className="product-gone"> · {words.soldOut}</span> : null}
      </p>
    </li>
  );
}

/** The home page's products section: a few products and the way to all of them. */
export function ShopTeaser({ context }: { context: PageContext }) {
  const { content, root } = context;
  const { shop } = content;
  if (!shop) return null;
  const shown = shop.products.slice(0, 4);
  return (
    <section className="shop-teaser" aria-labelledby="shop">
      <div className="shop-teaser-head">
        <p className="label">{shop.label}</p>
        <h2 id="shop">{shop.heading.text}</h2>
      </div>
      <ul className="product-grid" data-count={shown.length}>
        {shown.map((product) => (
          <ProductCard key={product.slug} context={context} product={product} />
        ))}
      </ul>
      <p className="shop-teaser-more">
        <a className="link-action link-action--arrow" href={`${root}${shop.slug}/`}>{SHOP_WORDS[content.language].all}</a>
      </p>
    </section>
  );
}

/** What every page that shows a price says under them: delivery, who is paid, and the terms. */
function BuyTerms({ context, shop }: { context: PageContext; shop: Shop }) {
  const words = SHOP_WORDS[context.content.language];
  return (
    <p className="shop-terms-line">
      {shop.deliveryNote.text} <a href={`${context.root}${shop.terms.slug}/`}>{words.readTerms}</a>
    </p>
  );
}

export function ShopPage({ context }: { context: PageContext }) {
  const { content } = context;
  const shop = content.shop!;
  return (
    <Frame context={context}>
      <section className="page-intro" data-tier={displayTier(shop.heading.text)}>
        <p className="label">{shop.label}</p>
        <h1>{shop.heading.text}</h1>
        {shop.lead ? <p className="page-lead">{shop.lead.text}</p> : null}
      </section>
      <ul className="product-grid product-grid--all" data-count={shop.products.length}>
        {shop.products.map((product, i) => (
          <ProductCard key={product.slug} context={context} product={product} first={i < 2} />
        ))}
      </ul>
      <BuyTerms context={context} shop={shop} />
    </Frame>
  );
}

function variantName(product: Product, variant: Variant): string {
  return [product.name.text, variant.label].filter(Boolean).join(", ");
}

/** One variant: what it is, what it costs with VAT and by the kilo, and the links that buy it. */
function BuyRow({ context, product, variant }: { context: PageContext; product: Product; variant: Variant }) {
  const { content, root } = context;
  const language = content.language;
  const words = SHOP_WORDS[language];
  const checkout = checkoutOf(content.shop!);
  const perUnit = unitPrice(variant, language);
  const price = money(variant.price, language);
  const link = (quantity: number) => checkout.address([{ variantId: variant.id, quantity }], root);
  const outside = checkout.external ? { rel: "noopener" } : {};
  return (
    <li className="buy-row">
      <p className="buy-what">
        {variant.label ? <span className="buy-label">{variant.label}</span> : null}
        <strong className="buy-price">{price}</strong>
        {perUnit ? <span className="buy-unit">{perUnit}</span> : null}
      </p>
      {variant.soldOut ? (
        <p className="buy-gone">{words.soldOut}</p>
      ) : (
        <div className="buy-links">
          <a className="button" href={link(1)} {...outside}>
            {words.buy}
            <span className="vh">: {variantName(product, variant)}, {price}</span>
          </a>
          <p className="buy-more">
            {words.more}{" "}
            {QUANTITIES.filter((quantity) => quantity > 1).map((quantity) => (
              <a key={quantity} href={link(quantity)} {...outside}>
                {words.pieces.replace("{n}", String(quantity))}
                <span className="vh"> {variantName(product, variant)}, {money(variant.price * quantity, language)}</span>
              </a>
            ))}
          </p>
        </div>
      )}
    </li>
  );
}

export function ProductPage({ context }: { context: PageContext }) {
  const { content, root } = context;
  const shop = content.shop!;
  const words = SHOP_WORDS[content.language];
  const product = shop.products[context.product ?? 0];
  const image: Asset | null = find(content, product.imageId);
  const { business } = content;
  return (
    <Frame context={context}>
      <article className={image ? "product" : "product product--plain"}>
        {image ? (
          <figure className="product-picture">
            <Picture asset={image} ratio={4 / 5} sizes="(max-width: 820px) 100vw, 46vw" widths={[480, 800, 1200]} first />
          </figure>
        ) : null}
        <div className="product-words">
          <p className="label">
            <a href={`${root}${shop.slug}/`}>{shop.menuLabel}</a>
          </p>
          <h1>{product.name.text}</h1>
          <p className="product-lead">{product.text.text}</p>
          <section className="buy" aria-labelledby="buy">
            <h2 id="buy" className="vh">{words.options}</h2>
            <ul className="buy-rows">
              {product.variants.map((variant) => (
                <BuyRow key={variant.id} context={context} product={product} variant={variant} />
              ))}
            </ul>
            <p className="buy-note">
              {vatNote(product, content.language)}. {shop.deliveryNote.text} {words.leaves}
            </p>
          </section>
          <dl className="buy-facts">
            <div>
              <dt>{words.seller}</dt>
              <dd>
                {business.legalName}, {business.businessId}. {business.address}. <a href={`mailto:${business.email}`}>{business.email}</a>
              </dd>
            </div>
            <div>
              <dt>{words.delivery}</dt>
              <dd>
                {shop.terms.delivery.paragraphs[0].text} <a href={`${root}${shop.terms.slug}/#delivery`}>{shop.terms.delivery.heading}</a>
              </dd>
            </div>
            <div>
              <dt>{words.withdrawal}</dt>
              <dd>
                {product.noWithdrawal ? product.noWithdrawal.text : words.withdrawalRight} <a href={`${root}${shop.terms.slug}/#withdrawal`}>{shop.terms.withdrawal.heading}</a>
              </dd>
            </div>
          </dl>
          <p className="buy-terms">
            <a href={`${root}${shop.terms.slug}/`}>{words.readTerms}</a>
          </p>
        </div>
      </article>
      {product.details.length ? (
        <section className="story product-story" aria-label={product.name.text}>
          {product.details.map((paragraph) => (
            <p key={paragraph.text}>{paragraph.text}</p>
          ))}
        </section>
      ) : null}
      <nav className="project-next" aria-label={words.all}>
        <a className="link-action link-action--arrow" href={`${root}${shop.slug}/`}>{words.all}</a>
      </nav>
    </Frame>
  );
}

const TERMS_PARTS = ["delivery", "withdrawal", "payment", "complaints"] as const;

/** What a consumer is told before buying: the seller, then delivery, withdrawal, payment and complaints. */
export function TermsPage({ context }: { context: PageContext }) {
  const { content } = context;
  const { terms } = content.shop!;
  const { business } = content;
  const words = SHOP_WORDS[content.language];
  return (
    <Frame context={context}>
      <section className="plain-page shop-terms">
        <h1>{terms.heading}</h1>
        <h2 id="seller">{words.seller}</h2>
        <p>
          {business.legalName}, {business.businessId}
          <br />
          {business.address}
          <br />
          <a href={`mailto:${business.email}`}>{business.email}</a>
          {business.phone ? <>, {business.phone}</> : null}
        </p>
        {TERMS_PARTS.map((part) => (
          <section key={part} aria-labelledby={part}>
            <h2 id={part}>{terms[part].heading}</h2>
            {terms[part].paragraphs.map((paragraph) => (
              <p key={paragraph.text}>{paragraph.text}</p>
            ))}
          </section>
        ))}
      </section>
    </Frame>
  );
}

/** The test site's stand-in for the hosted checkout: what the platform would receive, and that nothing happened. */
export function TestCheckoutPage({ context }: { context: PageContext }) {
  const { content, root } = context;
  const language = content.language;
  const shop = content.shop!;
  const words = SHOP_WORDS[language];
  const product = shop.products[context.product ?? 0];
  const { variant: v, quantity } = context.line ?? { variant: 0, quantity: 1 };
  const variant = product.variants[v];
  const total = variant.price * quantity;
  return (
    <Frame context={context}>
      <section className="plain-page test-checkout">
        <p className="test-checkout-flag">{words.testCheckout}</p>
        <h1>{words.order}</h1>
        <table className="order-lines">
          <tbody>
            <tr>
              <th scope="row">
                {variantName(product, variant)} × {quantity}
              </th>
              <td>{money(total, language)}</td>
            </tr>
            <tr>
              <th scope="row">{words.vatPart.replace("{rate}", rate(product.vatRate, language))}</th>
              <td>{money(vatIn(total, product.vatRate), language)}</td>
            </tr>
            <tr className="order-total">
              <th scope="row">{words.total}</th>
              <td>{money(total, language)}</td>
            </tr>
          </tbody>
        </table>
        <p>{words.deliveryAdded} {shop.deliveryNote.text}</p>
        <p>{words.testCheckoutText}</p>
        <p>
          <a className="button" href={`${root}${product.slug}/`}>{words.backToProduct}</a>
        </p>
        <p>
          <a href={`${root}${shop.terms.slug}/`}>{words.readTerms}</a>
        </p>
      </section>
    </Frame>
  );
}
