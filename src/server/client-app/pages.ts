/**
 * The client app's screens: sign-in, home, opening hours and people. Plain
 * server-rendered HTML forms, so every screen works without scripts; one
 * small script (under a nonce) only adds comfort: it hides the times of a
 * closed day, adds another exception row, says that the change is being
 * checked, and follows a publish (publish-script.ts). Every text a person
 * typed is escaped before it is written.
 *
 * Built for a phone held in one hand: one column, 48 px controls, sizes in
 * rem so enlarged text works, errors in words beside the field, no time
 * limits. Axivo's colours (docs/brand.md).
 */
import { createHash } from "node:crypto";
import { DAYS, drawnHours, exceptionText, hoursOn, isDate, rangeText, type ClientHours, type Day, type HoursProblem } from "@/lib/client-app/hours";
import { lunchDayLabel } from "@/lib/client-app/lunch";
import type { ClientAppState } from "./contract";
import { CONTENT_STYLES } from "./content-styles";
import type { GoogleStatus } from "./google";
import { menuStates } from "./home-menu";
import { googleHomeCard, googleRefusal } from "./google-pages";
import { GOOGLE_WORDS } from "./words-google";
import { HOURS_WORDS } from "./words-hours";
import { changeCount, exceptionChanged, exceptionProblem, fixText, rowFix, wasRead, type HoursFix } from "./hours-form";
import { LUNCH_WORDS } from "./words-lunch";
import { OFFER_WORDS } from "./words-offers";
import { PRODUCT_WORDS } from "./words-products";
import { JOURNEY_SCRIPT, JOURNEY_STYLES } from "./publish-script";
import { APP_LOCALES, WORDS, type AppLocale, type Words } from "./words";

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const e = escapeHtml;

/**
 * The opening-hours form as the person filled it in, kept as typed so a form with a mistake comes back unchanged.
 * `read`: a time typed otherwise than "07:00" was read (hours-form.ts). An exception's `was` names the live one it
 * started from ("2026-12-24|2026-12-26"), so a form that comes back can say what changed; `remove` keeps one marked
 * for removal on the page, ticked, until it is published.
 */
export interface HoursForm {
  week: Record<Day, { closed: boolean; open: string; close: string; read?: boolean }>;
  exceptions: { from: string; to: string; kind: "closed" | "open"; open: string; close: string; note: string; was?: string; remove?: boolean; read?: boolean }[];
}

export function formFromHours(hours: ClientHours): HoursForm {
  return {
    week: Object.fromEntries(DAYS.map((day) => [day, { closed: hours.week[day] === null, open: hours.week[day]?.open ?? "", close: hours.week[day]?.close ?? "" }])) as HoursForm["week"],
    exceptions: hours.exceptions.map((exception) => ({ from: exception.from, to: exception.to === exception.from ? "" : exception.to, kind: exception.hours ? "open" : "closed", open: exception.hours?.open ?? "", close: exception.hours?.close ?? "", note: exception.note ?? "", was: `${exception.from}|${exception.to}` })),
  };
}

const WAS = /^\d{4}-\d{2}-\d{2}\|\d{4}-\d{2}-\d{2}$/;

/** How many exception rows a form may carry (the checks allow 20; a few more are read so the 21st is refused in words). */
export const MAX_FORM_EXCEPTIONS = 24;

export function formFromRequest(form: FormData): HoursForm {
  const value = (name: string) => {
    const field = form.get(name);
    return typeof field === "string" ? field.trim().slice(0, 200) : "";
  };
  const exceptions: HoursForm["exceptions"] = [];
  for (let i = 0; i < MAX_FORM_EXCEPTIONS; i++) {
    const was = WAS.test(value(`ex_was_${i}`)) ? value(`ex_was_${i}`) : undefined;
    const remove = Boolean(value(`ex_remove_${i}`));
    // A new row without a first day is an empty row, and a new row marked for removal is left out. A live one is
    // kept either way: marked for removal it stays ticked, and with its first day cleared the checks say so.
    if (!was && (!value(`ex_from_${i}`) || remove)) continue;
    // A last day that is the first day is a one-day exception, written as the page writes it: no last day.
    exceptions.push({ from: value(`ex_from_${i}`), to: value(`ex_to_${i}`) === value(`ex_from_${i}`) ? "" : value(`ex_to_${i}`), kind: value(`ex_kind_${i}`) === "open" ? "open" : "closed", open: value(`ex_open_${i}`), close: value(`ex_close_${i}`), note: value(`ex_note_${i}`), ...(was ? { was } : {}), ...(remove ? { remove } : {}) });
  }
  return {
    week: Object.fromEntries(DAYS.map((day) => [day, { closed: Boolean(value(`${day}_closed`)), open: value(`${day}_open`), close: value(`${day}_close`) }])) as HoursForm["week"],
    exceptions,
  };
}

/** The form as the checks read it. An exception without a last day is for one day; one marked for removal is left out. */
export function hoursFromForm(form: HoursForm): unknown {
  return {
    week: Object.fromEntries(DAYS.map((day) => [day, form.week[day].closed ? null : { open: form.week[day].open, close: form.week[day].close }])),
    exceptions: form.exceptions.filter((exception) => !exception.remove).map((exception) => ({
      from: exception.from,
      to: exception.to || exception.from,
      hours: exception.kind === "open" ? { open: exception.open, close: exception.close } : null,
      ...(exception.note ? { note: exception.note } : {}),
    })),
  };
}

const STYLES = `
/* The client app's own look (proof/out/kundapp-plan-2026-12-02/designplan-app.md): white paper, pine for the one action, ink for text, and the door sign on Home as the one bold thing. */
:root{--paper:#fff;--stone:#ecefea;--pine:#1e5a44;--ink:#14302a;--muted:#4e5c56;--alert:#9e2a1e;--line:#c5cec8;--good:var(--pine);--bad:var(--alert);--white:#fff;--cloud:var(--paper);--ice:var(--stone);--soft:var(--line)}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:1.0625rem/1.5 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:34rem;margin:0 auto;padding:1.25rem 1rem 4rem}
header.top{max-width:34rem;margin:0 auto;padding:1rem 1rem 0;display:flex;align-items:center;justify-content:space-between;gap:1rem}
.mark{display:flex;align-items:center;gap:.6rem;font-weight:600;color:var(--ink);text-decoration:none;min-height:3rem}
.mark svg{width:2rem;height:2rem;flex:none}
h1{font-size:1.75rem;line-height:1.15;margin:1rem 0 .5rem;font-weight:700;letter-spacing:-.01em}
h2{font-size:1.3rem;line-height:1.25;margin:2.25rem 0 .5rem;font-weight:700}
p{margin:.5rem 0}
.lead{color:var(--muted)}
.card{background:var(--stone);border-radius:.9rem;padding:1rem;margin:1rem 0}
.status{display:flex;gap:.75rem;align-items:flex-start}
.dot{width:.9rem;height:.9rem;border-radius:50%;background:var(--good);margin-top:.4rem;flex:none}
.dot.off{background:var(--line)}
.big{font-size:1.3rem;font-weight:650;margin:0}
a{color:var(--ink);text-underline-offset:.2em}
a.tap{display:inline-flex;align-items:center;min-height:2.75rem;min-width:2.75rem}
label{display:block;font-weight:600;margin:.75rem 0 .25rem}
input[type=email],input[type=text],input[type=time],input[type=date],input[type=file],select,textarea{width:100%;min-height:3rem;padding:.5rem .75rem;font:inherit;color:var(--ink);background:var(--white);border:2px solid var(--line);border-radius:.6rem}
textarea{min-height:6rem;resize:vertical}
img.photo{display:block;max-width:100%;height:auto;border-radius:.6rem;margin:.5rem 0}
.buttons{display:grid;gap:.75rem;margin:1rem 0}.buttons .button{margin:0}
input.code{font-size:1.6rem;letter-spacing:.3em;text-align:center}
input:focus-visible,select:focus-visible,textarea:focus-visible,button:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid var(--pine);outline-offset:3px}
button,.button{display:flex;align-items:center;justify-content:center;width:100%;min-height:3.25rem;padding:.6rem 1rem;font:inherit;font-weight:700;color:var(--paper);background:var(--pine);border:2px solid var(--pine);border-radius:.75rem;text-decoration:none;cursor:pointer;margin:.75rem 0 0}
button.quiet,.button.quiet{background:transparent;color:var(--ink);border-color:var(--line);font-weight:600}
button.small{width:auto;min-height:2.75rem;min-width:2.75rem;margin:0}
.button.main{min-height:4.5rem;font-size:1.25rem}
button[disabled]{opacity:.6;cursor:progress}
.hint{color:var(--muted);font-size:.95rem;margin:.25rem 0 0}
.note{border-radius:.75rem;padding:.75rem 1rem;margin:1rem 0;border:0;border-left:.3rem solid var(--muted);background:var(--stone)}
.note.good{border-left-color:var(--pine);background:#e6f0eb}
.note.bad{border-left-color:var(--alert);background:#f8ebe9}
.note strong{display:block}
.problem{color:var(--bad);font-weight:600;margin:.4rem 0 0}
.problem::before{content:"! ";font-weight:800}
fieldset{border:0;border-top:1px solid var(--line);border-radius:0;background:transparent;padding:.75rem 0 1rem;margin:.75rem 0;min-width:0}
legend{font-weight:700;padding:.75rem 0 0;font-size:1.1rem;float:left;width:100%}legend+*{clear:both}
.check{display:flex;align-items:center;gap:.75rem;min-height:3rem;font-weight:500;margin:0}
.check input{width:1.6rem;height:1.6rem;flex:none;accent-color:var(--pine)}
.times{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.75rem}.times>*{min-width:0}.times input{min-width:0}
.times label{margin-top:.25rem}
ul.plain{list-style:none;padding:0;margin:0}
ul.plain li{padding:.75rem 0;border-top:1px solid var(--soft);display:flex;justify-content:space-between;align-items:center;gap:1rem}
ul.plain li:first-child{border-top:0}
ul.stock li{padding:.25rem 0;border:0;justify-content:flex-start}
details{margin:.75rem 0 0}summary{min-height:2.75rem;display:flex;align-items:center;font-weight:600;cursor:pointer;text-decoration:underline;text-underline-offset:.2em}
.when{color:var(--muted);font-size:.95rem;display:block}
dl.week{margin:.5rem 0 0;display:grid;grid-template-columns:auto 1fr;gap:.2rem 1rem}
dl.week dt{font-weight:600}
dl.week dd{margin:0}
footer.end{max-width:34rem;margin:0 auto;padding:0 1rem 3rem;color:var(--muted);font-size:.95rem}
footer.end form{display:inline}
footer.end form.langs{display:flex;gap:.5rem;flex-wrap:wrap;margin:.75rem 0}
.langs button{width:auto;min-height:2.75rem;margin:0;padding:.4rem .9rem;font-weight:500}
.row{display:flex;gap:.75rem;flex-wrap:wrap;align-items:center}
.back{display:inline-flex;align-items:center;gap:.35rem;min-height:2.75rem;font-weight:600;text-decoration:none}.back svg{width:1.1rem;height:1.1rem}
.sign{border-radius:1rem;padding:1.1rem 1.25rem 1.25rem;margin:1rem 0 .75rem;color:var(--paper);background:var(--ink)}
.sign.open{background:var(--pine)}
.sign.unknown{background:var(--stone);color:var(--ink)}
.sign h2{margin:0;font-size:1rem;font-weight:600;opacity:.92}
.sign .now{margin:.15rem 0 0;font-size:2.5rem;line-height:1.05;font-weight:700;letter-spacing:-.015em}
.sign form{margin:1rem 0 0}
.sign .sign-action{margin:0;min-height:3rem;background:var(--paper);color:var(--ink);border-color:var(--paper)}
.sign.open .sign-action{color:var(--pine)}
.week-card{background:var(--stone);border-radius:.9rem;padding:.75rem 1.25rem;margin:0 0 1.5rem}
.week-card dl.week{margin:0}
.site{display:flex;gap:.75rem;align-items:flex-start;margin:1.25rem 0 0}
.site p{margin:0}
nav.menu{margin:1.75rem 0 0;border-top:1px solid var(--line)}
nav.menu a{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:3.5rem;padding:.5rem 0;border-bottom:1px solid var(--line);font-size:1.15rem;font-weight:700;text-decoration:none;color:var(--ink)}
nav.menu a svg{width:1.25rem;height:1.25rem;flex:none;color:var(--muted)}
nav.menu a:active{background:var(--stone)}
[hidden]{display:none!important}
.sr{position:absolute;width:1px;height:1px;min-height:0;margin:0;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
/* The bottom bar (designplan-app-v2.md, item 3): the screen's one action where the thumb is, white with a hairline on top, above the iPhone's home indicator. The page keeps room for it, and scrolling to a field keeps the field above it. While a field has the keyboard on a touch screen the bar steps aside (the script), and on a short screen (a phone on its side) it is part of the page. */
.bar{position:fixed;z-index:5;left:0;right:0;bottom:0;background:var(--paper);border-top:1px solid var(--line);padding:.75rem max(1rem,env(safe-area-inset-right)) calc(.75rem + env(safe-area-inset-bottom)) max(1rem,env(safe-area-inset-left))}
.bar>*{max-width:32rem;margin-left:auto;margin-right:auto}
.bar .go{margin:0 auto}
.bar .note{margin:0 auto .6rem}
.bar .go:disabled{background:var(--stone);border-color:var(--line);color:var(--muted);opacity:1;cursor:not-allowed}
.sending .bar .go:disabled{background:var(--pine);border-color:var(--pine);color:var(--paper);opacity:.6;cursor:progress}
html.has-bar{scroll-padding-bottom:calc(5.5rem + env(safe-area-inset-bottom))}
html.has-bar body{padding-bottom:calc(4.85rem + env(safe-area-inset-bottom))}
.typing .bar{visibility:hidden}
@media (max-height:30rem){.bar{position:static;padding:1rem 0 0;border:0;background:none}html.has-bar body{padding-bottom:0}html.has-bar{scroll-padding-bottom:0}}
/* Opening hours: a day is one row, its name and the Closed switch, then the two times. */
.cols{color:var(--muted);font-size:.95rem;font-weight:600;margin:.25rem 0 .1rem}
.cols .to{visibility:hidden}
.day{border-top:1px solid var(--line);padding:.25rem 0 .75rem}
.day-head{display:flex;align-items:center;justify-content:space-between;gap:1rem}
.day-name{font-weight:700;font-size:1.1rem}
.hrs{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:.5rem}
.hrs>div{min-width:0}
.hrs .to{color:var(--muted);font-weight:600}
.switch{display:flex;align-items:center;gap:.6rem;min-height:2.75rem;margin:0;font-weight:500;cursor:pointer}
.switch input{-webkit-appearance:none;appearance:none;flex:none;position:relative;width:3.25rem;height:2rem;margin:0;border:2px solid var(--muted);border-radius:1rem;background:var(--paper);cursor:pointer}
.switch input::before{content:"";position:absolute;top:.2rem;left:.2rem;width:1.35rem;height:1.35rem;border-radius:50%;background:var(--muted)}
.switch input:checked{background:var(--ink);border-color:var(--ink)}
.switch input:checked::before{left:calc(100% - 1.55rem);background:var(--paper)}
.copy{margin:.1rem 0 .5rem}
.fix{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem .75rem;margin:.4rem 0 0;font-weight:600}
.ex-list{list-style:none;padding:0;margin:.5rem 0 0}
.ex{border-top:1px solid var(--line);padding:.4rem 0 .5rem}
.ex-line{display:flex;align-items:center;justify-content:space-between;gap:.75rem}
.ex-line p{margin:0}
.ex .remove{flex:none;min-height:2.75rem}
.ex:has(input[name^=ex_remove_]:checked) .ex-line strong{text-decoration:line-through}
.ex details{margin:0}
details.add{margin:1rem 0 0}
details.add>summary{justify-content:center;min-height:3.25rem;border:2px solid var(--line);border-radius:.75rem;text-decoration:none}
details.add[open]>summary{margin-bottom:.25rem}
@media (prefers-reduced-motion:no-preference){button,.button{transition:background-color .15s}.switch input::before{transition:left .15s}}
`;

/** Chevrons for the back link and the menu rows: drawn, not typed, so no arrow sits in the words. */
const CHEVRON = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
export const CHEVRON_LEFT = CHEVRON("M15 5l-7 7 7 7");
export const CHEVRON_RIGHT = CHEVRON("M9 5l7 7-7 7");

/** The link back to Home at the top of every screen. */
export function backLink(back: string): string {
  return `<p><a class="back" href="/app">${CHEVRON_LEFT}${escapeHtml(back)}</a></p>`;
}

const MARK = `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="28" fill="#151922"/><g fill="none" stroke-width="13.6" stroke-linecap="round"><path d="M31.4 25.8a25.02 25.02 0 0 1 0 48.4" stroke="#F7F9FC"/><path d="M68.6 25.8a25.02 25.02 0 0 0 0 48.4" stroke="#879DC7"/></g></svg>`;

/** How long typed text that an ended sign-in stopped is kept on the phone (the words say "an hour"). */
export const DRAFT_MS = 60 * 60 * 1000;

/**
 * Where kept text goes back to: each edit screen's form, shown again with the text in it, so that nothing is published
 * before the person has looked. The hours form comes back with `do=keep` (app.ts); the others through their edit step.
 */
export const DRAFT_TARGETS = ["/app/hours", "/app/offers/edit", "/app/lunch/edit", "/app/products/edit"] as const;

/**
 * Whose kept text it is, without the address itself: the same short value on the signed-in pages (by Sign out) and on
 * the code page (by the code's form), so the text is offered back only to the person who wrote it. Another person
 * signing in on the same phone never gets it, as the publish journey's own kept form (publish-script.ts).
 */
export function whoOf(email: string): string {
  return createHash("sha256").update(`client-app-kept:${email.trim().toLowerCase()}`).digest("hex").slice(0, 16);
}

/** The page's one script: comfort only. Everything it touches works without it. Exported for its tests. */
export const SCRIPT = `
(function(){
  function times(row){return row?row.querySelector('[data-times]'):null;}
  function sync(box){var t=times(box.closest('[data-row]'));if(t)t.hidden=box.checked;if(box.name==='mon_closed'){var copy=document.getElementById('copy');if(copy)copy.hidden=box.checked;}}
  document.querySelectorAll('input[data-closes]').forEach(function(box){sync(box);box.addEventListener('change',function(){sync(box);});});
  function kind(select){var t=times(select.closest('[data-row]'));if(t)t.hidden=select.value!=='open';}
  function wire(root){root.querySelectorAll('select[data-kind]').forEach(function(select){kind(select);select.addEventListener('change',function(){kind(select);});});}
  wire(document);
  var add=document.getElementById('add-exception'),template=document.getElementById('exception-template'),list=document.getElementById('exceptions');
  if(add&&template&&list){add.hidden=false;add.addEventListener('click',function(){
    var n=Number(list.getAttribute('data-next'));if(n>=${MAX_FORM_EXCEPTIONS}){add.hidden=true;return;}
    var holder=document.createElement('div');holder.innerHTML=template.innerHTML.replace(/__N__/g,String(n));
    var row=holder.firstElementChild;list.appendChild(row);list.setAttribute('data-next',String(n+1));wire(row);
    var first=row.querySelector('input');if(first)first.focus();
  });}
  document.querySelectorAll('form[data-slow]').forEach(function(form){form.addEventListener('submit',function(){
    var note=form.querySelector('[data-working]')||document.getElementById('working')||document.querySelector('[data-working]');if(note)note.hidden=false;
    form.classList.add('sending');
    form.querySelectorAll('button').forEach(function(button){button.disabled=true;});
  });});
  // The bottom bar: its button waits until something on the form changed, and on the hours it counts the days and exceptions changed (as hours-form.ts changeCount does).
  function differs(el){
    if(!el.name||el.disabled||/^(hidden|submit|button|reset)$/.test(el.type)||el.closest('[hidden]'))return false;
    var live=el.getAttribute('data-live');
    if(el.type==='checkbox'||el.type==='radio')return el.checked!==(live===null?el.defaultChecked:live==='1');
    if(el.tagName==='SELECT'){var first=null,chosen=null;for(var i=0;i<el.options.length;i++){if(first===null)first=el.options[i].value;if(el.options[i].defaultSelected)chosen=el.options[i].value;}return el.value!==(live===null?(chosen===null?first:chosen):live);}
    return el.value!==(live===null?el.defaultValue:live);
  }
  function changes(form){
    var rows=form.querySelectorAll('[data-row]'),n=0;
    if(!rows.length)return Array.prototype.some.call(form.elements,differs)?1:0;
    rows.forEach(function(row){
      if(row.getAttribute('data-row')==='new'){var from=row.querySelector('input[type=date]'),gone=row.querySelector('input[name^=ex_remove_]');if(from&&from.value&&!(gone&&gone.checked))n++;return;}
      if(Array.prototype.some.call(row.querySelectorAll('input,select,textarea'),differs))n++;
    });
    return n;
  }
  document.querySelectorAll('form[data-bar]').forEach(function(form){
    var go=form.querySelector('.bar .go');if(!go||go.disabled||form.hasAttribute('data-changed'))return;
    var spare=form.querySelector('button[data-default]');
    function update(){
      var n=changes(form),one=go.getAttribute('data-one'),off=navigator.onLine===false;go.disabled=n===0||off;if(spare)spare.disabled=n===0||off;
      if(one)go.textContent=n===0?go.getAttribute('data-none'):n===1?one:go.getAttribute('data-many').replace('#',String(n));
    }
    form.addEventListener('input',update);form.addEventListener('change',update);update();
  });
  // "Tue–Fri same as Monday" and the one-tap fixes, at once. Without this script the same buttons post the form, and the server does it.
  var copy=document.querySelector('button[data-copy]');
  if(copy)copy.addEventListener('click',function(event){
    event.preventDefault();var f=copy.form;
    ['tue','wed','thu','fri'].forEach(function(day){
      f.elements[day+'_open'].value=f.elements.mon_open.value;f.elements[day+'_close'].value=f.elements.mon_close.value;
      var row=f.elements[day+'_closed'].closest('[data-row]');row.querySelectorAll('.problem,.fix').forEach(function(old){old.hidden=true;});
      f.elements[day+'_closed'].checked=f.elements.mon_closed.checked;f.elements[day+'_closed'].dispatchEvent(new Event('change',{bubbles:true}));
    });
    var said=document.getElementById('copied');if(said){said.innerHTML='';var p=document.createElement('p');p.className='note good';p.textContent=said.getAttribute('data-text');said.appendChild(p);}
  });
  document.querySelectorAll('button[data-set]').forEach(function(button){button.addEventListener('click',function(event){
    event.preventDefault();var f=button.form,line=button.parentNode,row=button.closest('[data-row]'),problem=row&&row.querySelector('.problem');
    button.getAttribute('data-set').split(' ').forEach(function(pair){var at=pair.indexOf('='),field=f.elements[pair.slice(0,at)];if(field)field.value=pair.slice(at+1);});
    if(problem)problem.hidden=true;
    line.textContent=button.getAttribute('data-done');line.setAttribute('tabindex','-1');line.focus();
    f.dispatchEvent(new Event('change'));
  });});
  // On a touch screen the keyboard or the time wheel covers the bottom of the screen, and iOS moves fixed things about under it: the bar steps aside while a field has it.
  if(document.querySelector('.bar')&&window.matchMedia&&window.matchMedia('(pointer: coarse)').matches){
    var root=document.documentElement;
    document.addEventListener('focusin',function(event){var t=event.target;if(t&&t.matches&&t.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=submit]):not([type=button]),select,textarea'))root.classList.add('typing');});
    document.addEventListener('focusout',function(){root.classList.remove('typing');});
  }
  var share=document.getElementById('share');
  if(share){
    var text=share.getAttribute('data-text')||'',url=share.getAttribute('data-url')||'',photo=share.getAttribute('data-photo'),file=null;
    var go=document.getElementById('share-go'),copy=document.getElementById('share-copy'),copied=document.getElementById('share-done');
    if(photo&&window.fetch&&window.File){fetch(photo,{credentials:'same-origin'}).then(function(r){return r.ok?r.blob():null;}).then(function(b){if(b)file=new File([b],'photo.'+(b.type.split('/')[1]||'jpg').replace('jpeg','jpg'),{type:b.type});}).catch(function(){});}
    if(navigator.share&&go){go.hidden=false;go.addEventListener('click',function(){
      var data={text:text,url:url};
      if(file&&navigator.canShare&&navigator.canShare({files:[file]}))data.files=[file];
      navigator.share(data).catch(function(){});
    });}
    if(navigator.clipboard&&copy){copy.hidden=false;copy.addEventListener('click',function(){navigator.clipboard.writeText(text+'\\n'+url).then(function(){if(copied)copied.hidden=false;}).catch(function(){});});}
  }
  // A phone's photo is made smaller before it is sent (at most 2000 px a side, JPEG), so it fits what the server takes. Without this the file goes as it is.
  document.querySelectorAll('input[type=file][data-photo]').forEach(function(input){input.addEventListener('change',function(){
    var picked=input.files&&input.files[0];
    if(!picked||!window.createImageBitmap||!window.DataTransfer||!/^image\\/(jpeg|png|webp)$/.test(picked.type))return;
    createImageBitmap(picked,{imageOrientation:'from-image'}).then(function(bitmap){
      var scale=Math.min(1,2000/Math.max(bitmap.width,bitmap.height));
      if(scale===1&&picked.size<=2500000)return;
      var canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      canvas.toBlob(function(blob){
        if(!blob)return;
        var list=new DataTransfer();list.items.add(new File([blob],'photo.jpg',{type:'image/jpeg'}));input.files=list.files;
      },'image/jpeg',0.85);
    }).catch(function(){});
  });});
  var hint=document.getElementById('home-screen');
  if(hint&&(window.navigator.standalone||window.matchMedia('(display-mode: standalone)').matches))hint.hidden=true;
  // The code: six digits sign in at once, as when iOS fills them in from the e-mail. Without the script the button does it.
  var code=document.getElementById('code');
  if(code&&code.form){var signing=false;code.addEventListener('input',function(){
    var digits=code.value.replace(/\\D/g,'');
    if(digits.length!==6||signing||navigator.onLine===false)return;
    signing=true;code.value=digits;code.form.submit();
  });}
  // A new code: the button wakes when the last e-mail is a minute old (NEW_CODE_WAIT). Counted by the clock, since a phone that is away in Mail stops timers.
  var again=document.querySelector('button[data-wait]');
  if(again){var until=Date.now()+Number(again.getAttribute('data-wait'))*1000;(function tick(){
    var left=Math.ceil((until-Date.now())/1000);
    if(left<=0){again.disabled=false;again.textContent=again.getAttribute('data-ready');return;}
    again.disabled=true;again.textContent=again.getAttribute('data-waiting').replace('#',String(left));setTimeout(tick,1000);
  })();}
  // No connection: whatever would post waits, and the page says so (by the bar on an edit screen). What was typed stays where it is.
  var offline=document.getElementById('offline'),bottom=document.querySelector('.bar');
  if(offline&&bottom)bottom.insertBefore(offline,bottom.firstChild);
  function net(){
    var off=navigator.onLine===false;
    document.querySelectorAll('form[method=post] button:not([type=button]):not([data-copy]):not([data-set])').forEach(function(b){
      if(off){if(!b.disabled){b.disabled=true;b.setAttribute('data-off','');}}
      else if(b.hasAttribute('data-off')){b.removeAttribute('data-off');b.disabled=false;}
    });
    if(offline){
      if(off&&!offline.firstChild){var p=document.createElement('p');p.className='note bad';p.textContent=offline.getAttribute('data-text');offline.appendChild(p);}
      if(!off)offline.textContent='';
    }
    if(!off)document.querySelectorAll('form[data-bar]').forEach(function(form){form.dispatchEvent(new Event('change'));});
  }
  window.addEventListener('offline',net);window.addEventListener('online',net);net();
  // Typed text sent after the sign-in had ended: kept on this phone for DRAFT_MS and offered back on Home after signing in
  // again, to the same person only (whoOf). Only an edit screen's own form (the hours, an offer, the lunch, a product),
  // and it goes back to that screen's form to be looked at, never straight to a publish (DRAFT_TARGETS). A chosen photo
  // is not kept. Signing out, or another person signing in, forgets it. Its own key: the publish journey has another.
  var KEY='client-app-kept',TARGETS=${JSON.stringify(DRAFT_TARGETS)};
  var out=document.querySelector('form[action="/app/sign-out"]'),who=out?out.getAttribute('data-who'):null;
  var codeForm=out?null:document.querySelector('form[action="/app/sign-in"]'),signingIn=!out&&!!document.querySelector('form[action="/app/code"],form[action="/app/sign-in"]');
  function readDraft(){try{var d=JSON.parse(localStorage.getItem(KEY)||'null');if(d&&d.v===1&&d.at<=Date.now()&&Date.now()-d.at<${DRAFT_MS}&&TARGETS.indexOf(d.to)>=0&&typeof d.who==='string'&&Array.isArray(d.fields))return d;localStorage.removeItem(KEY);}catch(x){}return null;}
  function keepDraft(d){try{if(d)localStorage.setItem(KEY,JSON.stringify(d));else localStorage.removeItem(KEY);}catch(x){}}
  function draftTo(action){
    var p=action.split('/'),section=p[2],step=p[3];
    if(p[0]!==''||p[1]!=='app'||p.length>4||['hours','offers','lunch','products'].indexOf(section)<0)return null;
    if(section==='hours')return step===undefined?'/app/hours':null;
    return ['preview','publish','edit','copy'].indexOf(step)<0?null:'/app/'+section+'/edit';
  }
  document.addEventListener('submit',function(event){
    var form=event.target,action=form.getAttribute('action')||'';
    if(action==='/app/sign-out'){keepDraft(null);return;}
    // Sent from Home: kept until a signed-in screen answers, in case this sign-in has ended too.
    if(form.id==='draft'){var again=readDraft();if(again){again.state='sent';keepDraft(again);}return;}
    var to=who?draftTo(action):null;if(!to)return;
    var fields=[],photo=false;
    Array.prototype.forEach.call(form.elements,function(el){
      if(!el.name||el.disabled||/^(submit|button|reset|image)$/.test(el.type))return;
      if(el.type==='file'){if(el.files&&el.files.length)photo=true;return;}
      if((el.type==='checkbox'||el.type==='radio')&&!el.checked)return;
      fields.push([el.name,el.value]);
    });
    keepDraft({v:1,at:Date.now(),to:to,who:who,fields:fields,photo:photo,state:'sent'});
  },true);
  // The sign-in page right after the post: the ended sign-in stopped it, so the text waits, and the page says so. Later,
  // only the code page for the same person says so. A signed-in screen: one that answered what was sent forgets it;
  // Home offers kept text back to the person who wrote it, and anyone else signing in makes it forgotten.
  var draft=readDraft(),kept=document.getElementById('draft-kept');
  if(draft&&signingIn){
    var fresh=draft.state==='sent';
    if(fresh){draft.state='kept';keepDraft(draft);}
    if(kept&&(fresh||(codeForm&&codeForm.getAttribute('data-who')===draft.who)))kept.hidden=false;
  }else if(draft&&who){
    if(draft.who!==who||draft.state!=='kept')keepDraft(null);
    else{var box=document.getElementById('draft');if(box){
      box.setAttribute('action',draft.to);
      draft.fields.concat(draft.to==='/app/hours'?[['do','keep']]:[]).forEach(function(pair){
        if(!Array.isArray(pair)||typeof pair[0]!=='string'||typeof pair[1]!=='string')return;
        var input=document.createElement('input');input.type='hidden';input.name=pair[0];input.value=pair[1];box.appendChild(input);
      });
      var pic=document.getElementById('draft-photo');if(pic)pic.hidden=!draft.photo;
      box.hidden=false;
      var drop=document.getElementById('draft-drop');if(drop)drop.addEventListener('click',function(){keepDraft(null);box.hidden=true;});
    }}
  }
})();`;


interface Shell {
  locale: AppLocale;
  nonce: string;
  title: string;
  body: string;
  /** Where the language buttons come back to. */
  path: string;
  signedIn?: string;
}

export function shell({ locale, nonce, title, body, path, signedIn }: Shell): string {
  const w = WORDS[locale];
  const languages = APP_LOCALES.filter((other) => other !== locale)
    .map((other) => `<button class="quiet" name="lang" value="${other}" lang="${other}">${e(WORDS[other].language)}</button>`)
    .join("");
  // A screen with the bottom bar keeps room for it at the end of the page.
  const bar = body.includes('<div class="bar">');
  return `<!doctype html>
<html lang="${locale}"${bar ? ' class="has-bar"' : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#ffffff">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${e(w.appName)}">
<link rel="manifest" href="/app/manifest.webmanifest">
<link rel="icon" href="/app/icon-192.png">
<link rel="apple-touch-icon" href="/app/icon-192.png">
<title>${e(title)} · ${e(w.appName)}</title>
<style>${STYLES}${CONTENT_STYLES}${JOURNEY_STYLES}</style>
</head>
<body>
<header class="top"><a class="mark" href="/app">${MARK}<span>${e(w.appName)}</span></a></header>
<main id="main"><div id="offline" role="status" data-text="${e(bar ? w.offlineKept : w.offline)}"></div>${body}</main>
<footer class="end">
${signedIn ? `<p>${e(w.signedInAs(signedIn))}</p><form method="post" action="/app/sign-out" data-who="${whoOf(signedIn)}"><button class="quiet">${e(w.signOut)}</button></form>` : ""}
<form method="post" action="/app/language" class="langs"><input type="hidden" name="back" value="${e(path)}">${languages}</form>
</footer>
<script nonce="${nonce}">${SCRIPT}${JOURNEY_SCRIPT}</script>
</body>
</html>`;
}

/**
 * An edit screen's one main action, in the bar pinned to the bottom (STYLES). Put inside its form, as the form's last
 * thing. With `data-bar` on the form the page's script keeps the button off until something changed (a form that
 * comes back with the person's own changes says `data-changed`); without the script it is always on. `count`: the
 * button's words for none, one and many ("#") changes, which the script switches between. `working`: what is said
 * while a slow publish runs.
 */
export function actionBar(input: { label: string; disabled?: boolean; working?: string; count?: { none: string; one: string; many: string } }): string {
  const count = input.count ? ` data-none="${e(input.count.none)}" data-one="${e(input.count.one)}" data-many="${e(input.count.many)}"` : "";
  return `<div class="bar">${input.working ? `<p class="note" data-working role="status" hidden>${e(input.working)}</p>` : ""}<button class="go"${input.disabled ? " disabled" : ""}${count}>${e(input.label)}</button></div>`;
}

/** On the sign-in and code pages: shown by the page's script when text sent after the sign-in ended is kept. */
function draftKept(w: Words): string {
  return `<p class="note" id="draft-kept" role="status" hidden>${e(w.draftKept)}</p>`;
}

/**
 * On Home: the text that an ended sign-in stopped, offered back. The page's script fills the form from the phone and
 * shows it; without the script, or with nothing kept, it stays hidden.
 */
function draftBox(w: Words): string {
  return `<form method="post" id="draft" class="note" hidden aria-labelledby="draft-title"><strong id="draft-title">${e(w.draftTitle)}</strong>${e(w.draftText)}<p id="draft-photo" hidden>${e(w.draftPhoto)}</p><div class="buttons"><button>${e(w.draftOpen)}</button><button type="button" class="quiet" id="draft-drop">${e(w.draftDrop)}</button></div></form>`;
}

export function signInPage(input: { locale: AppLocale; nonce: string; email?: string; problem?: "email" | "limited" }): string {
  const w = WORDS[input.locale];
  const problem = input.problem === "email" ? (input.email ? w.notAnEmail : w.emailMissing) : input.problem === "limited" ? w.tooManyCodes : "";
  const body = `<h1>${e(w.signInTitle)}</h1>
<p class="lead">${e(w.signInLead)}</p>
${draftKept(w)}
<form method="post" action="/app/code" novalidate>
<label for="email">${e(w.email)}</label>
<input id="email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" required value="${e(input.email ?? "")}"${problem ? ' aria-invalid="true" aria-describedby="email-problem"' : ""}>
${problem ? `<p class="problem" id="email-problem" role="alert">${e(problem)}</p>` : ""}
<button>${e(w.sendCode)}</button>
</form>`;
  return shell({ locale: input.locale, nonce: input.nonce, title: w.signInTitle, body, path: "/app" });
}

/**
 * Seconds before the new-code button wakes. The database e-mails the same good code again only when its last e-mail
 * is a minute old (request_client_login_code), so a press before that would send nothing.
 */
export const NEW_CODE_WAIT = 60;

export function codePage(input: { locale: AppLocale; nonce: string; email: string; wrong?: boolean }): string {
  const w = WORDS[input.locale];
  const body = `<h1>${e(w.codeTitle)}</h1>
<p class="lead">${e(w.codeLead(input.email))}</p>
${draftKept(w)}
<form method="post" action="/app/sign-in" novalidate data-who="${whoOf(input.email)}">
<input type="hidden" name="email" value="${e(input.email)}">
<label for="code">${e(w.code)}</label>
<input id="code" class="code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" required aria-describedby="code-hint${input.wrong ? " code-problem" : ""}"${input.wrong ? ' aria-invalid="true"' : ""}>
<p class="hint" id="code-hint">${e(w.codeHint)}</p>
${input.wrong ? `<p class="problem" id="code-problem" role="alert">${e(w.wrongCode)}</p>` : ""}
<button>${e(w.signIn)}</button>
</form>
<form method="post" action="/app/code"><input type="hidden" name="email" value="${e(input.email)}"><button class="quiet" data-wait="${NEW_CODE_WAIT}" data-ready="${e(w.newCode)}" data-waiting="${e(w.newCodeWait)}" aria-describedby="no-code">${e(w.newCode)}</button></form>
<p class="hint" id="no-code">${e(w.noCode)}</p>`;
  return shell({ locale: input.locale, nonce: input.nonce, title: w.codeTitle, body, path: "/app" });
}

const DATE_TIME: Record<AppLocale, Intl.DateTimeFormat> = {
  fi: new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }),
  sv: new Intl.DateTimeFormat("sv-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }),
  en: new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
};

/**
 * The sentence for why something was not published, or "" for a reason that is not one of ours. The reason may come
 * straight from a link (?refused=…), so it is looked up among the refusals' own names only: `in` would also find what
 * every object inherits ("constructor", "toString"), and hand back a function where a sentence belongs.
 */
export function refusal(w: Words, reason: string | undefined): string {
  if (!reason || !Object.hasOwn(w.refusals, reason)) return "";
  const sentence = w.refusals[reason as keyof Words["refusals"]];
  return typeof sentence === "string" ? sentence : "";
}

export function homePage(input: { locale: AppLocale; nonce: string; state: ClientAppState; today: string; done?: "published" | "undone"; refused?: string; iPhone: boolean; /** The door sign's one action: close today, or open again after a one-day closing. */ canCloseToday?: boolean; canOpenToday?: boolean; /** The Google connection; null or left out while its switch is off. */ google?: GoogleStatus | "soon" | null; /** How a sending to Google just went ("sent", or why not). May come from a link. */ googleDone?: string; /** A publish that is running, or how the one followed ended (publish-status.ts homeJourney). */ journey?: string }): string {
  const { locale, state, today } = input;
  const w = WORDS[locale];
  const todays = state.hours ? hoursOn(state.hours, today) : undefined;
  const week = state.hours ? drawnHours(state.hours, locale, today) : null;
  const specHours = state.site?.specHours ? (state.site.specHours[locale] ?? state.site.specHours[state.site.locale] ?? "") : "";
  const refused = refusal(w, input.refused);
  const o = OFFER_WORDS[locale];
  // What a change was about, when the database says: the hours, the offers, the products, or several.
  const changeText = (change: ClientAppState["changes"][number]) => {
    if (change.status === "failed") return w.failed;
    if (change.kind === "undo") return w.undid;
    if (change.kind === "refresh") return o.refreshed;
    const what = change.what ?? ["hours"];
    return what.length !== 1 ? o.changedSite : what[0] === "offers" ? o.changedOffers : what[0] === "products" ? o.changedProducts : what[0] === "lunch" ? LUNCH_WORDS[locale].changedLunch : w.changed;
  };
  const done = input.done === "undone" ? w.undone : w.published;
  // Each menu row says what is in it now, on a line of its own. The link's name is its text, so a screen reader hears
  // the line as part of it, after a comma that is clipped from view but stays inline ("Aukioloajat, 2 poikkeusta").
  const now = menuStates(state, today, locale);
  const menuRow = (href: string, name: string, line: string) => `<a href="${href}"><span>${e(name)}<span class="menu-comma">,</span><span class="menu-state">${e(line)}</span></span>${CHEVRON_RIGHT}</a>`;
  // With Google connected the app sends the hours itself, so the reminder to do it by hand is not shown.
  const google = input.google ?? null;
  const sendsToGoogle = google !== null && google !== "soon" && google.connected && google.location !== null;
  const g = GOOGLE_WORDS[locale];
  const googleNote = !google ? "" : input.googleDone === "sent" ? `<div class="note good" role="status"><strong>${e(g.sent)}</strong></div>` : googleRefusal(g, input.googleDone) ? `<div class="note bad" role="alert"><strong>${e(g.hoursFailed)}</strong>${e(googleRefusal(g, input.googleDone))}</div>` : "";
  const body = `<h1 class="sr">${e(state.client)}</h1>
${input.done ? `<div class="note good" role="status"><strong>${e(done)}</strong></div>` : ""}
${googleNote}
${input.done === "published" && !sendsToGoogle ? `<div class="note"><strong>${e(w.googleTitle)}</strong>${e(w.googleText)} <a class="tap" href="https://business.google.com/" rel="noopener noreferrer" target="_blank">${e(w.googleLink)}</a></div>` : ""}
${refused ? `<div class="note bad" role="alert"><strong>${e(refused)}</strong></div>` : ""}
${draftBox(w)}
${!state.publishingEnabled ? `<div class="note bad" role="status"><strong>${e(w.publishingOff)}</strong></div>` : ""}
<section class="sign ${todays === undefined ? "unknown" : todays ? "open" : "closed"}" aria-labelledby="today">
<h2 id="today"><span class="sr">${e(w.today)}: </span>${e(lunchDayLabel(today, locale))}</h2>
${todays !== undefined ? `<p class="now">${e(todays ? w.openToday(rangeText(todays, locale)) : w.closedToday)}</p>` : `<p class="now">${e(w.today)}</p>`}
${input.canOpenToday ? `<form method="post" action="/app/hours/open-today" data-slow><button class="sign-action">${e(w.openTodayButton)}</button></form>` : input.canCloseToday ? `<form method="post" action="/app/hours/closed-today" data-slow><button class="sign-action">${e(w.closeTodayButton)}</button></form>` : ""}
</section>
<p class="note" id="working" role="status" hidden>${e(w.publishing)}</p>
${input.journey ?? ""}
<div class="week-card">
${week ? `<dl class="week">${week.lines.map((line) => `<dt>${e(line.days)}</dt><dd>${e(line.time)}</dd>`).join("")}</dl>${week.notices.map((notice) => `<p>${e(notice)}</p>`).join("")}` : `${specHours ? `<p>${e(specHours).replace(/\n/g, "<br>")}</p>` : ""}<p class="hint">${e(w.hoursFromSite)}</p>`}
</div>
<div class="site"><span class="dot${state.site ? "" : " off"}" aria-hidden="true"></span><div>
<p class="big">${e(state.site ? w.siteUp : w.siteNotPublished)}</p>
${state.site ? `<p><a class="tap" href="${e(state.site.url)}" rel="noopener noreferrer" target="_blank">${e(w.openSite)}</a></p>` : ""}
</div></div>
<nav class="menu" aria-label="${e(state.client)}">${menuRow("/app/hours", w.hoursButton, now.hours)}${menuRow("/app/offers", o.button, now.offers)}${state.site?.industry === "cafe_restaurant" || state.lunch ? menuRow("/app/lunch", LUNCH_WORDS[locale].button, now.lunch) : ""}${state.site?.products?.length ? menuRow("/app/products", PRODUCT_WORDS[locale].button, now.products) : ""}${state.user.role === "owner" ? menuRow("/app/people", w.people, now.people) : ""}</nav>
${google ? googleHomeCard({ locale, status: google, role: state.user.role, hasHours: Boolean(state.hours) }) : ""}
<h2 id="recent">${e(w.recent)}</h2>
${state.changes.length ? `<ul class="plain" aria-labelledby="recent">${state.changes
    .map((change, i, all) => `<li><span>${e(changeText(change))}<span class="when">${e(DATE_TIME[locale].format(new Date(change.at)))}</span>${change.by ? `<span class="when">${e(change.by)}</span>` : ""}</span>${i === all.findIndex((entry) => entry.kind !== "refresh" && entry.status === "published") && state.canUndo && state.publishingEnabled && !state.publishing ? `<form method="post" action="/app/undo" data-slow><button class="quiet small">${e(w.undo)}</button></form>` : ""}</li>`)
    .join("")}</ul>` : `<p class="lead">${e(w.noChanges)}</p>`}
${input.iPhone ? `<div class="note" id="home-screen"><strong>${e(w.homeScreenTitle)}</strong>${e(w.homeScreenText)}</div>` : ""}
<p class="lead">${e(w.help(state.studio))}${state.studioEmail ? ` <a class="tap" href="mailto:${e(state.studioEmail)}">${e(state.studioEmail)}</a>` : ""}</p>`;
  return shell({ locale, nonce: input.nonce, title: state.client, body, path: "/app", signedIn: state.user.email });
}

type ExceptionRow = HoursForm["exceptions"][number];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** ` data-live="…"` when a field shows something else than the live hours, so the page's script counts it as a change. */
const liveAttribute = (now: string, live: string | undefined) => (live !== undefined && now !== live ? ` data-live="${e(live)}"` : "");

/** An exception's fields: its dates, closed or open, its times and the note. `live`: the exception it started from. */
function exceptionFields(w: Words, n: number | "__N__", row: ExceptionRow | null, live: ExceptionRow | undefined): string {
  const id = `ex_${n}`;
  const was = (field: "from" | "to" | "kind" | "open" | "close" | "note") => liveAttribute(row?.[field] ?? "", live?.[field]);
  return `<div class="times"><div><label for="${id}_from">${e(w.from)}</label><input id="${id}_from" name="ex_from_${n}" type="date" value="${e(row?.from ?? "")}"${was("from")}></div><div><label for="${id}_to">${e(w.to)}</label><input id="${id}_to" name="ex_to_${n}" type="date" value="${e(row?.to ?? "")}" aria-describedby="${id}_to_hint"${was("to")}></div></div>
<p class="hint" id="${id}_to_hint">${e(w.toHint)}</p>
<label for="${id}_kind">${e(w.thoseDays)}</label>
<select id="${id}_kind" name="ex_kind_${n}" data-kind${was("kind")}><option value="closed"${row?.kind !== "open" ? " selected" : ""}>${e(w.closedThen)}</option><option value="open"${row?.kind === "open" ? " selected" : ""}>${e(w.openThen)}</option></select>
<div class="times" data-times><div><label for="${id}_open">${e(w.opens)}</label><input id="${id}_open" name="ex_open_${n}" type="time" value="${e(row?.open ?? "")}" step="900"${was("open")}></div><div><label for="${id}_close">${e(w.closes)}</label><input id="${id}_close" name="ex_close_${n}" type="time" value="${e(row?.close ?? "")}" step="900"${was("close")}></div></div>
<label for="${id}_note">${e(w.note)}</label><input id="${id}_note" name="ex_note_${n}" type="text" maxlength="60" value="${e(row?.note ?? "")}" aria-describedby="${id}_note_hint"${was("note")}>
<p class="hint" id="${id}_note_hint">${e(w.noteHint)}</p>`;
}

/** A new exception: a row of the "Add an exception" part, or the template the page's script copies. */
function exceptionRow(w: Words, n: number | "__N__", row: ExceptionRow | null, problem: string, more = ""): string {
  const id = `ex_${n}`;
  return `<fieldset data-row="new"${problem ? ` aria-describedby="${id}_problem"` : ""}>
<legend>${e(w.newException)}</legend>
${exceptionFields(w, n, row, undefined)}
${row ? `<label class="check"><input type="checkbox" name="ex_remove_${n}" value="1"> ${e(w.remove)}</label>` : ""}
${problem ? `<p class="problem" id="${id}_problem" role="alert">${e(problem)}</p>` : ""}${more}
</fieldset>`;
}

export function hoursPage(input: { locale: AppLocale; nonce: string; state: ClientAppState; form: HoursForm; /** What is live now: the page says what the form changes against it. Left out: the form itself. */ live?: HoursForm; problems?: HoursProblem[]; refused?: string; checks?: string[]; unread?: boolean; canCloseToday: boolean; /** What was just done to the form without the page's script. */ note?: "copied" | "fixed" }): string {
  const { locale, state, form } = input;
  const live = input.live ?? form;
  const w = WORDS[locale];
  const h = HOURS_WORDS[locale];
  const problems = input.problems ?? [];
  const general = problems.find((problem) => problem.day === undefined && problem.exception === undefined);
  const refused = refusal(w, input.refused);
  const canPublish = state.publishingEnabled && Boolean(state.site);

  // A one-tap fix under a row: the question, and a button that sets the fields (the script does it at once; without it the form is posted with fix=…).
  const fixLine = (fix: HoursFix | null, where: string) => {
    if (!fix) return "";
    const text = fixText(fix, h.clock, locale);
    const set = fix.set.map(([name, value]) => `${name}=${value}`).join(" ");
    return `<p class="fix"><span>${e(h.didYouMean(text))}</span> <button type="submit" name="fix" value="${e(set)}" class="quiet small" data-set="${e(set)}" data-done="${e(h.changedTo(text))}">${e(h.yes(text))}<span class="sr"> (${e(where)})</span></button></p>`;
  };
  const readLine = (row: { open: string; close: string; read?: boolean }, problem: unknown) => (row.read && !problem && TIME.test(row.open) && TIME.test(row.close) ? `<p class="hint">${e(h.readAs(rangeText(row, locale)))}</p>` : "");

  const dayRow = (day: Day) => {
    const row = form.week[day];
    const was = live.week[day];
    const problem = problems.find((entry) => entry.day === day);
    const fix = problem ? rowFix(problem.code, row, { open: `${day}_open`, close: `${day}_close` }) : null;
    const name = w.days[day];
    return `<div class="day" role="group" aria-labelledby="${day}_name" data-row${problem ? ` aria-describedby="${day}_problem"` : ""}>
<div class="day-head"><span class="day-name" id="${day}_name">${e(name)}</span><label class="switch"><span id="${day}_closed_text">${e(w.closed)}</span><input type="checkbox" id="${day}_closed" aria-labelledby="${day}_name ${day}_closed_text" name="${day}_closed" value="1" data-closes${row.closed ? " checked" : ""}${row.closed !== was.closed ? ` data-live="${was.closed ? "1" : ""}"` : ""}></label></div>
<div class="hrs" data-times><div><label for="${day}_open" class="sr">${e(name)}: ${e(w.opens.toLowerCase())}</label><input id="${day}_open" name="${day}_open" type="time" value="${e(row.open)}" step="900"${liveAttribute(row.open, was.open)}></div><span class="to" aria-hidden="true">–</span><div><label for="${day}_close" class="sr">${e(name)}: ${e(w.closes.toLowerCase())}</label><input id="${day}_close" name="${day}_close" type="time" value="${e(row.close)}" step="900"${liveAttribute(row.close, was.close)}></div></div>
${problem ? `<p class="problem" id="${day}_problem" role="alert">${e(w.problems[problem.code])}</p>` : ""}${fixLine(fix, `${name}: ${(fix?.set[0][0].endsWith("_open") ? w.opens : w.closes).toLowerCase()}`)}${readLine(row, problem)}
</div>`;
  };
  // Monday, then "Tue–Fri same as Monday" (hours-form.ts says why not the weekend), then the rest of the week.
  const days = DAYS.map((day) => dayRow(day) + (day === "mon" ? `<p class="copy" id="copy"><button type="submit" name="do" value="copy_monday" class="quiet small" data-copy>${e(h.copyMonday)}</button></p><div id="copied" role="status" data-text="${e(h.copied)}">${input.note === "copied" ? `<p class="note good">${e(h.copied)}</p>` : ""}</div>` : "")).join("");

  // Exceptions: the live ones as a list in date order, each with Remove and its fields under Change; new ones under "Add an exception".
  const liveRows = new Map(live.exceptions.filter((row) => row.was).map((row) => [row.was!, row]));
  const rows = form.exceptions.map((row, i) => ({ row, problem: exceptionProblem(form, problems, i), was: row.was ? liveRows.get(row.was) : undefined }));
  const listed = rows.filter((entry) => entry.row.was).sort((a, b) => a.row.from.localeCompare(b.row.from) || a.row.to.localeCompare(b.row.to));
  const added = rows.filter((entry) => !entry.row.was);
  const summaryOf = (row: ExceptionRow | undefined): string | null => {
    if (!row || !isDate(row.from) || (row.to && !isDate(row.to)) || (row.to || row.from) < row.from) return null;
    if (row.kind === "open" && !(TIME.test(row.open) && TIME.test(row.close) && row.close > row.open)) return null;
    return exceptionText({ from: row.from, to: row.to || row.from, hours: row.kind === "open" ? { open: row.open, close: row.close } : null }, locale);
  };
  const exceptionFix = (entry: (typeof rows)[number], n: number, where: string) => (entry.problem ? fixLine(rowFix(entry.problem.code, entry.row, { open: `ex_open_${n}`, close: `ex_close_${n}`, from: `ex_from_${n}`, to: `ex_to_${n}` }), where) : "");
  const listItem = (entry: (typeof rows)[number], n: number) => {
    const { row, problem, was } = entry;
    const summary = summaryOf(row) ?? summaryOf(was) ?? w.exception(n + 1);
    const changed = !was || exceptionChanged(row, was);
    return `<li class="ex" data-row${was ? "" : '="new"'}>
<div class="ex-line"><p><strong>${e(summary)}</strong>${row.note ? `<span class="when">${e(row.note)}</span>` : ""}</p><label class="check remove"><input type="checkbox" name="ex_remove_${n}" value="1"${row.remove ? ' checked data-live=""' : ""}> ${e(h.remove)}<span class="sr">: ${e(summary)}</span></label></div>
<input type="hidden" name="ex_was_${n}" value="${e(row.was ?? "")}">
<details${problem || (changed && !row.remove) ? " open" : ""}><summary>${e(h.edit)}<span class="sr">: ${e(summary)}</span></summary>
<fieldset${problem ? ` aria-describedby="ex_${n}_problem"` : ""}><legend class="sr">${e(summary)}</legend>
${exceptionFields(w, n, row, was)}
</fieldset></details>
${problem ? `<p class="problem" id="ex_${n}_problem" role="alert">${e(w.problems[problem.code])}</p>` : ""}${exceptionFix(entry, n, summary)}${readLine(row, problem)}
</li>`;
  };
  const list = listed.map((entry, n) => listItem(entry, n)).join("");
  const news = added.map((entry, i) => {
    const n = listed.length + i;
    return exceptionRow(w, n, entry.row, entry.problem ? w.problems[entry.problem.code] : "", exceptionFix(entry, n, w.newException) + readLine(entry.row, entry.problem));
  }).join("");
  const next = form.exceptions.length;
  const count = changeCount(form, live);

  const body = `${backLink(w.back)}
<h1>${e(w.hoursTitle)}</h1>
<p class="lead">${e(w.hoursLead)}</p>
${input.unread ? `<div class="note" role="status">${e(w.hoursStart)}</div>` : ""}
${!state.publishingEnabled ? `<div class="note bad" role="status"><strong>${e(w.publishingOff)}</strong></div>` : ""}
${refused ? `<div class="note bad" role="alert"><strong>${e(refused)}</strong>${(input.checks ?? []).map((check) => `<br>${e(check)}`).join("")}</div>` : ""}
${problems.length ? `<div class="note bad" role="alert"><strong>${e(w.fixThese)}</strong>${general ? e(w.problems[general.code]) : ""}</div>` : ""}
${wasRead(form) ? `<div class="note" role="status"><strong>${e(h.understood)}</strong></div>` : ""}
${input.note === "fixed" ? `<div class="note good" role="status"><strong>${e(h.fixed)}</strong></div>` : ""}
${input.canCloseToday ? `<form method="post" action="/app/hours/closed-today" data-slow><button class="quiet">${e(w.closeTodayButton)}</button></form>` : ""}
<form method="post" action="/app/hours" data-slow data-bar novalidate>
<button class="sr" tabindex="-1" aria-hidden="true" data-default${canPublish ? "" : " disabled"}>${e(h.publishChanges)}</button>
<h2>${e(w.week)}</h2>
<div class="cols hrs" aria-hidden="true"><span>${e(w.opens)}</span><span class="to">–</span><span>${e(w.closes)}</span></div>
${days}
<h2 id="exceptions-title">${e(w.exceptions)}</h2>
<p class="lead">${e(w.exceptionsLead)}</p>
${list ? `<ul class="ex-list" aria-labelledby="exceptions-title">${list}</ul>` : `<p class="hint">${e(h.noExceptions)}</p>`}
<details class="add"${news ? " open" : ""}><summary>${e(h.addException)}</summary>
<div id="exceptions" data-next="${next + 1}">
${news}
${next < MAX_FORM_EXCEPTIONS ? exceptionRow(w, next, null, "") : ""}
</div>
<button type="button" class="quiet" id="add-exception" hidden>${e(w.addException)}</button>
</details>
<p class="hint">${e(w.publishHint)}</p>
${actionBar({ label: count ? h.publishCount(count) : h.publishChanges, disabled: !canPublish, working: w.publishing, count: { none: h.publishChanges, one: h.publishCount(1), many: h.publishCount("#") } })}
</form>
<template id="exception-template">${exceptionRow(w, "__N__", null, "")}</template>`;
  return shell({ locale, nonce: input.nonce, title: w.hoursTitle, body, path: "/app/hours", signedIn: state.user.email });
}

export function peoplePage(input: { locale: AppLocale; nonce: string; state: ClientAppState; done?: "invited" | "removed"; invited?: string; problem?: "email" | "taken" | "limit"; /** The address as typed, kept in the field when the invitation was not sent. */ email?: string }): string {
  const { locale, state } = input;
  const w = WORDS[locale];
  const problem = input.problem === "email" ? (input.email ? w.notAnEmail : w.emailMissing) : input.problem === "taken" ? w.emailTaken : input.problem === "limit" ? w.tooManyInvites : "";
  const body = `${backLink(w.back)}
<h1>${e(w.peopleTitle)}</h1>
<p class="lead">${e(w.peopleLead)}</p>
${input.done === "invited" ? `<div class="note good" role="status"><strong>${e(w.invited(input.invited ?? state.staff?.email ?? ""))}</strong></div>` : ""}
${input.done === "removed" ? `<div class="note good" role="status"><strong>${e(w.removed)}</strong></div>` : ""}
${state.staff
    ? `<section class="card"><p class="big">${e(w.staffNow(state.staff.email))}</p><form method="post" action="/app/people/remove"><button class="quiet">${e(w.removeStaff)}</button></form></section>`
    : `<p>${e(w.noStaff)}</p>
<form method="post" action="/app/people/invite" novalidate data-bar${input.email ? " data-changed" : ""}>
<label for="staff">${e(w.staffEmail)}</label>
<input id="staff" name="email" type="email" inputmode="email" autocomplete="off" autocapitalize="none" spellcheck="false" required value="${e(input.email ?? "")}"${problem ? ' aria-invalid="true" aria-describedby="staff-problem"' : ""}>
${problem ? `<p class="problem" id="staff-problem" role="alert">${e(problem)}</p>` : ""}
${actionBar({ label: w.invite })}
</form>`}`;
  return shell({ locale, nonce: input.nonce, title: w.peopleTitle, body, path: "/app/people", signedIn: state.user.email });
}

export function messagePage(input: { locale: AppLocale; nonce: string; message: string }): string {
  return shell({ locale: input.locale, nonce: input.nonce, title: input.message, body: `<h1>${e(input.message)}</h1><p><a class="tap" href="/app">${e(WORDS[input.locale].back)}</a></p>`, path: "/app" });
}
