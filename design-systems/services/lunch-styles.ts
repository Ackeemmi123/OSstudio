/**
 * The styles of the client's lunch menu, added to a site's stylesheet only when it shows one, so a
 * site without it is written exactly as before. Like the offers' (offer-styles.ts) they draw from the
 * direction's and palette's own values, and the dish lines are the menu page's own (.menu-lines).
 */
export const LUNCH_STYLES = `
.lunch{padding:clamp(4rem,8vw,8rem) var(--gut) 0}
.page-intro + .lunch{padding-top:clamp(2.5rem,5vw,4rem)}
.lunch + .menu-jump,.lunch + .menu-groups{margin-top:clamp(2.5rem,5vw,4rem)}
.lunch-head{max-width:22ch;margin-bottom:clamp(1.5rem,3vw,2.5rem)}
.lunch-days{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,20rem),1fr));gap:24px}
.lunch-day{min-width:0;padding:1.5rem;border:1px solid var(--line);border-radius:min(var(--radius),1.1rem);background:var(--paper-2)}
.lunch-day h3{font-family:var(--display);font-weight:var(--display-weight);letter-spacing:var(--display-track);font-size:clamp(1.25rem,1.9vw,1.7rem);line-height:1.15;margin:0 0 1.25rem}
.lunch-day .menu-lines li{padding:.8rem 0;animation:none}
.lunch-day .menu-lines li:first-child{padding-top:0}
.lunch-day .menu-lines li:last-child{border-bottom:0;padding-bottom:0}
.lunch-day .menu-name{font-size:1.1rem;overflow-wrap:anywhere;min-width:0}
.lunch-day .menu-dots{flex:1 1 1rem;min-width:.75rem}
.lunch-day .menu-dots{animation:none}
.lunch-legend{margin-top:1.5rem;color:var(--mute);font-size:.9rem;line-height:1.5}
`;
