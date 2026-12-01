/**
 * The shop's styles, added to a site's stylesheet only when it has a shop, so a site
 * without one is written exactly as before. They draw from the direction's and palette's own
 * values (type, colours, radius, gutter) and set none of their own.
 */
export const SHOP_STYLES = `
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.product-grid{list-style:none;margin:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));column-gap:24px;row-gap:clamp(2.5rem,5vw,4.5rem);padding:clamp(1rem,3vw,2rem) var(--gut) 0}
.d-formal .product-grid--all,.d-statement .product-grid--all{padding-top:clamp(3rem,6vw,5rem)}
.product-card{display:flex;flex-direction:column;gap:.35rem;min-width:0}
.d-editorial .product-card a{background:none}
.product-card a{display:flex;flex-direction:column;gap:.7rem;color:inherit;text-decoration:none;background:none;padding:0}
.product-frame{display:block;overflow:hidden;border-radius:var(--radius);background:var(--paper-2)}
.product-frame img{display:block;width:100%;height:auto;aspect-ratio:4/5;object-fit:cover;transition:scale 1.1s cubic-bezier(.2,.7,.2,1)}
.product-name{font-family:var(--display);font-weight:var(--display-weight);letter-spacing:var(--display-track);font-size:clamp(1.25rem,1.9vw,1.7rem);line-height:1.12}
.product-price{font-size:1rem;line-height:1.4}
.product-price strong{font-weight:600}
.product-vat,.product-gone{color:var(--mute);font-size:.875rem;white-space:nowrap}
.product-card a:focus-visible{outline:2px solid var(--accent);outline-offset:6px}
@media (hover:hover){.product-card a:hover .product-frame img{scale:1.03}.product-card a:hover .product-name{color:var(--accent)}}
@media (prefers-reduced-motion:reduce){.product-frame img{transition:none}}
.shop-terms-line{padding:clamp(3rem,6vw,5rem) var(--gut) clamp(4rem,8vw,7rem);max-width:60rem;color:var(--mute)}
.shop-terms-line a,.buy-facts a,.buy-terms a,.buy-more a,.test-checkout a:not(.button),.shop-terms a{color:var(--ink)}
.shop-teaser{padding:clamp(4rem,8vw,8rem) 0 0}
.shop-teaser-head{padding:0 var(--gut)}
.shop-teaser-head .label{margin-bottom:1rem}
.shop-teaser-head h2{max-width:22ch}
.shop-teaser-more{padding:clamp(2rem,4vw,3rem) var(--gut) 0}
.product{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));column-gap:24px;align-items:start;padding:clamp(1.5rem,4vw,3.5rem) var(--gut) 0}
.product-picture{grid-column:1/7;margin:0;overflow:hidden;border-radius:var(--radius);background:var(--paper-2)}
.product-picture img{display:block;width:100%;height:auto;aspect-ratio:4/5;object-fit:cover}
.product-words{grid-column:8/13;min-width:0}
.product--plain .product-words{grid-column:1/9}
.product-words .label{margin-bottom:1rem}
.product-words .label a{color:inherit}
.product-words h1{font-size:var(--h2);margin-bottom:1.25rem}
.product-lead{font-size:clamp(1.1rem,1.5vw,1.25rem);line-height:1.5;margin-bottom:2rem}
.buy-rows{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.buy-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem 1.5rem;padding:1.15rem 0;border-bottom:1px solid var(--line)}
.buy-what{display:flex;flex-wrap:wrap;align-items:baseline;gap:.2rem .9rem;margin:0}
.buy-label{font-weight:500}
.buy-price{font-size:1.35rem;font-weight:600;font-variant-numeric:tabular-nums}
.buy-unit,.buy-gone,.buy-more,.buy-note{color:var(--mute);font-size:.9rem}
.buy-links{display:flex;flex-direction:column;align-items:flex-end;gap:.6rem}
.buy-links .button{min-width:7.5rem;text-align:center}
.buy-more{margin:0}
.buy-more a{display:inline-block;padding:.5rem .35rem;margin:-.5rem 0}
.buy-note{margin:1rem 0 2rem;line-height:1.5}
.buy-facts{margin:0;border-top:1px solid var(--line)}
.buy-facts div{display:grid;grid-template-columns:7rem minmax(0,1fr);gap:1rem;padding:.9rem 0;border-bottom:1px solid var(--line);font-size:.95rem;line-height:1.5}
.buy-facts dt{color:var(--mute)}
.buy-facts dd{margin:0}
.buy-terms{margin-top:1.25rem;font-size:.95rem}
.product-story p{grid-column:1/8}
.shop-terms h2{font-size:clamp(1.3rem,2vw,1.6rem);margin:2.5rem 0 .9rem;scroll-margin-top:6rem}
.test-checkout-flag{background:var(--ink);color:var(--paper);padding:.8rem 1rem;border-radius:var(--radius);font-weight:500;max-width:40rem}
.test-checkout h1{margin-top:2rem}
.order-lines{width:100%;max-width:40rem;border-collapse:collapse;margin-bottom:1.5rem}
.order-lines th,.order-lines td{padding:.8rem 0;border-bottom:1px solid var(--line);text-align:left;font-weight:400;vertical-align:baseline}
.order-lines td{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;padding-left:1rem}
.order-lines tr:nth-child(2) th,.order-lines tr:nth-child(2) td{color:var(--mute);font-size:.9rem}
.order-total th,.order-total td{font-weight:600;font-size:1.15rem}
@media (max-width:1100px){.product-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.shop-teaser .product-card:nth-child(4){display:none}}
@media (max-width:820px){
 .product-grid{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:16px}
 .shop-teaser .product-card:nth-child(4){display:flex}
 .product{display:block}
 .product-picture{margin:0 0 1.75rem}
 .product-picture img{aspect-ratio:1/1}
 .product-story p{grid-column:1/-1}
 .buy-links{align-items:flex-start}
}
@media (max-width:420px){.buy-facts div{grid-template-columns:1fr;gap:.15rem}}
`;
