/**
 * The styles of the client's offers on the home page, added to a site's stylesheet only when it
 * shows offers, so a site without them is written exactly as before. They draw from the direction's
 * and palette's own values (type, colours, radius, gutter) and set none of their own.
 */
export const OFFER_STYLES = `
.offers{padding:clamp(4rem,8vw,8rem) var(--gut) 0}
.offers-head{max-width:22ch;margin-bottom:clamp(1.5rem,3vw,2.5rem)}
.offer-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px}
.offer-list[data-count="1"]{grid-template-columns:minmax(0,40rem)}
.offer-list[data-count="2"]{grid-template-columns:repeat(2,minmax(0,1fr))}
.offer{display:flex;flex-direction:column;gap:.6rem;min-width:0;padding:1.5rem;border:1px solid var(--line);border-radius:var(--radius)}
.offer-frame{display:block;overflow:hidden;border-radius:var(--radius);background:var(--paper-2);margin-bottom:.6rem}
.offer-frame img{display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover}
.offer h3{font-family:var(--display);font-weight:var(--display-weight);letter-spacing:var(--display-track);font-size:clamp(1.25rem,1.9vw,1.7rem);line-height:1.15;margin:0}
.offer p{margin:0;line-height:1.5;overflow-wrap:anywhere}
.offer-dates{color:var(--mute);font-size:.875rem}
@media (max-width:820px){.offer-list,.offer-list[data-count="2"]{grid-template-columns:minmax(0,1fr)}}
`;
