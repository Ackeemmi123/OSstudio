/**
 * Styles for Home's menu rows with their state, the preview steps of Offers
 * and Lunch, and the lunch preview's diet chips (design plan v2: High item 5
 * and the Medium items for offers and lunch). Kept apart from the base styles
 * in pages.ts, which they only add to: they restyle nothing of the base.
 */
export const CONTENT_STYLES = `
/* Home: each menu row's state, a quieter second line inside the link. */
nav.menu a>span{min-width:0}
nav.menu .menu-state{display:block;margin-top:.1rem;font-size:.95rem;line-height:1.35;font-weight:500;color:var(--muted)}
/* The comma between the name and the line is for the ear: clipped from view, but inline, so a link's name reads "Aukioloajat, 2 poikkeusta" with no stray space. */
nav.menu .menu-comma{clip-path:inset(50%)}
/* A preview step: its way back to the form sits where the back link is, so the bottom is the one action. */
button.back{display:inline-flex;width:auto;min-height:2.75rem;margin:0;padding:0;justify-content:flex-start;background:none;border:0;color:var(--ink);font-weight:600}
form.step-back{margin:0}
/* Lunch: a day's label with its copy button, the dishes as read, and their diet marks as chips. (Not .day-head, an opening-hours row's head in the base styles, nor .lunch-day, the built site's own.) */
.lunch-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.25rem .75rem;margin:.75rem 0 .25rem}
.lunch-head label{margin:0}
.lunch-head button{width:auto;min-height:2.75rem;margin:0;padding:.35rem .8rem;font-size:.95rem}
ul.dishes li{align-items:flex-start}
ul.dishes li>span:first-child{min-width:0}
ul.dishes .price{white-space:nowrap;font-weight:600}
ul.dishes .problem{display:block}
.chips{display:flex;flex-wrap:wrap;gap:.35rem;margin:.4rem 0 0}
.chip{padding:.1rem .5rem;border:1px solid var(--line);border-radius:.4rem;background:var(--paper);color:var(--ink);font-size:.9rem;font-weight:500}
.chip b{font-weight:800}
`;
