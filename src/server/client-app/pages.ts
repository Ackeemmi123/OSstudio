/**
 * The client app's screens: sign-in, home, opening hours and people. Plain
 * server-rendered HTML forms, so every screen works without scripts; one
 * small script (under a nonce) only adds comfort: it hides the times of a
 * closed day, adds another exception row and says that publishing takes a
 * minute. Every text a person typed is escaped before it is written.
 *
 * Built for a phone held in one hand: one column, 48 px controls, sizes in
 * rem so enlarged text works, errors in words beside the field, no time
 * limits. Axivo's colours (docs/brand.md).
 */
import { DAYS, drawnHours, hoursOn, rangeText, type ClientHours, type Day, type HoursProblem } from "@/lib/client-app/hours";
import { lunchDayLabel } from "@/lib/client-app/lunch";
import type { ClientAppState } from "./contract";
import { CONTENT_STYLES } from "./content-styles";
import type { GoogleStatus } from "./google";
import { menuStates } from "./home-menu";
import { googleHomeCard, googleRefusal } from "./google-pages";
import { GOOGLE_WORDS } from "./words-google";
import { LUNCH_WORDS } from "./words-lunch";
import { OFFER_WORDS } from "./words-offers";
import { PRODUCT_WORDS } from "./words-products";
import { APP_LOCALES, WORDS, type AppLocale, type Words } from "./words";

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const e = escapeHtml;

/** The opening-hours form as the person filled it in, kept as typed so a form with a mistake comes back unchanged. */
export interface HoursForm {
  week: Record<Day, { closed: boolean; open: string; close: string }>;
  exceptions: { from: string; to: string; kind: "closed" | "open"; open: string; close: string; note: string }[];
}

export function formFromHours(hours: ClientHours): HoursForm {
  return {
    week: Object.fromEntries(DAYS.map((day) => [day, { closed: hours.week[day] === null, open: hours.week[day]?.open ?? "", close: hours.week[day]?.close ?? "" }])) as HoursForm["week"],
    exceptions: hours.exceptions.map((exception) => ({ from: exception.from, to: exception.to === exception.from ? "" : exception.to, kind: exception.hours ? "open" : "closed", open: exception.hours?.open ?? "", close: exception.hours?.close ?? "", note: exception.note ?? "" })),
  };
}

/** How many exception rows a form may carry (the checks allow 20; a few more are read so the 21st is refused in words). */
export const MAX_FORM_EXCEPTIONS = 24;

export function formFromRequest(form: FormData): HoursForm {
  const value = (name: string) => {
    const field = form.get(name);
    return typeof field === "string" ? field.trim().slice(0, 200) : "";
  };
  const exceptions: HoursForm["exceptions"] = [];
  for (let i = 0; i < MAX_FORM_EXCEPTIONS; i++) {
    // A row without a first day is an empty row; a row marked for removal is left out.
    if (!value(`ex_from_${i}`) || value(`ex_remove_${i}`)) continue;
    exceptions.push({ from: value(`ex_from_${i}`), to: value(`ex_to_${i}`), kind: value(`ex_kind_${i}`) === "open" ? "open" : "closed", open: value(`ex_open_${i}`), close: value(`ex_close_${i}`), note: value(`ex_note_${i}`) });
  }
  return {
    week: Object.fromEntries(DAYS.map((day) => [day, { closed: Boolean(value(`${day}_closed`)), open: value(`${day}_open`), close: value(`${day}_close`) }])) as HoursForm["week"],
    exceptions,
  };
}

/** The form as the checks read it. An exception without a last day is for one day. */
export function hoursFromForm(form: HoursForm): unknown {
  return {
    week: Object.fromEntries(DAYS.map((day) => [day, form.week[day].closed ? null : { open: form.week[day].open, close: form.week[day].close }])),
    exceptions: form.exceptions.map((exception) => ({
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
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion:no-preference){button,.button{transition:background-color .15s}}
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

/** The page's one script: comfort only. Everything it touches works without it. */
const SCRIPT = `
(function(){
  function sync(box){var times=box.closest('fieldset').querySelector('.times');if(times)times.hidden=box.checked;}
  document.querySelectorAll('input[data-closes]').forEach(function(box){sync(box);box.addEventListener('change',function(){sync(box);});});
  function kind(select){var times=select.closest('fieldset').querySelector('.times');if(times)times.hidden=select.value!=='open';}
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
    var note=document.getElementById('working');if(note)note.hidden=false;
    form.querySelectorAll('button').forEach(function(button){button.disabled=true;});
  });});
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
  return `<!doctype html>
<html lang="${locale}">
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
<style>${STYLES}${CONTENT_STYLES}</style>
</head>
<body>
<header class="top"><a class="mark" href="/app">${MARK}<span>${e(w.appName)}</span></a></header>
<main id="main">${body}</main>
<footer class="end">
${signedIn ? `<p>${e(w.signedInAs(signedIn))}</p><form method="post" action="/app/sign-out"><button class="quiet">${e(w.signOut)}</button></form>` : ""}
<form method="post" action="/app/language" class="langs"><input type="hidden" name="back" value="${e(path)}">${languages}</form>
</footer>
<script nonce="${nonce}">${SCRIPT}</script>
</body>
</html>`;
}

export function signInPage(input: { locale: AppLocale; nonce: string; email?: string; problem?: "email" | "limited" }): string {
  const w = WORDS[input.locale];
  const problem = input.problem === "email" ? (input.email ? w.notAnEmail : w.emailMissing) : input.problem === "limited" ? w.tooManyCodes : "";
  const body = `<h1>${e(w.signInTitle)}</h1>
<p class="lead">${e(w.signInLead)}</p>
<form method="post" action="/app/code" novalidate>
<label for="email">${e(w.email)}</label>
<input id="email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" required value="${e(input.email ?? "")}"${problem ? ' aria-invalid="true" aria-describedby="email-problem"' : ""}>
${problem ? `<p class="problem" id="email-problem" role="alert">${e(problem)}</p>` : ""}
<button>${e(w.sendCode)}</button>
</form>`;
  return shell({ locale: input.locale, nonce: input.nonce, title: w.signInTitle, body, path: "/app" });
}

export function codePage(input: { locale: AppLocale; nonce: string; email: string; wrong?: boolean }): string {
  const w = WORDS[input.locale];
  const body = `<h1>${e(w.codeTitle)}</h1>
<p class="lead">${e(w.codeLead(input.email))}</p>
<form method="post" action="/app/sign-in" novalidate>
<input type="hidden" name="email" value="${e(input.email)}">
<label for="code">${e(w.code)}</label>
<input id="code" class="code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" required aria-describedby="code-hint${input.wrong ? " code-problem" : ""}"${input.wrong ? ' aria-invalid="true"' : ""}>
<p class="hint" id="code-hint">${e(w.codeHint)}</p>
${input.wrong ? `<p class="problem" id="code-problem" role="alert">${e(w.wrongCode)}</p>` : ""}
<button>${e(w.signIn)}</button>
</form>
<form method="post" action="/app/code"><input type="hidden" name="email" value="${e(input.email)}"><button class="quiet">${e(w.newCode)}</button></form>`;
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

export function homePage(input: { locale: AppLocale; nonce: string; state: ClientAppState; today: string; done?: "published" | "undone"; refused?: string; iPhone: boolean; /** The door sign's one action: close today, or open again after a one-day closing. */ canCloseToday?: boolean; canOpenToday?: boolean; /** The Google connection; null or left out while its switch is off. */ google?: GoogleStatus | "soon" | null; /** How a sending to Google just went ("sent", or why not). May come from a link. */ googleDone?: string }): string {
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
${!state.publishingEnabled ? `<div class="note bad" role="status"><strong>${e(w.publishingOff)}</strong></div>` : ""}
<section class="sign ${todays === undefined ? "unknown" : todays ? "open" : "closed"}" aria-labelledby="today">
<h2 id="today"><span class="sr">${e(w.today)}: </span>${e(lunchDayLabel(today, locale))}</h2>
${todays !== undefined ? `<p class="now">${e(todays ? w.openToday(rangeText(todays, locale)) : w.closedToday)}</p>` : `<p class="now">${e(w.today)}</p>`}
${input.canOpenToday ? `<form method="post" action="/app/hours/open-today" data-slow><button class="sign-action">${e(w.openTodayButton)}</button></form>` : input.canCloseToday ? `<form method="post" action="/app/hours/closed-today" data-slow><button class="sign-action">${e(w.closeTodayButton)}</button></form>` : ""}
</section>
<p class="note" id="working" role="status" hidden>${e(w.publishing)}</p>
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
    .map((change, i, all) => `<li><span>${e(changeText(change))}<span class="when">${e(DATE_TIME[locale].format(new Date(change.at)))}</span>${change.by ? `<span class="when">${e(change.by)}</span>` : ""}</span>${i === all.findIndex((entry) => entry.kind !== "refresh") && state.canUndo && state.publishingEnabled ? `<form method="post" action="/app/undo" data-slow><button class="quiet small">${e(w.undo)}</button></form>` : ""}</li>`)
    .join("")}</ul>` : `<p class="lead">${e(w.noChanges)}</p>`}
${input.iPhone ? `<div class="note" id="home-screen"><strong>${e(w.homeScreenTitle)}</strong>${e(w.homeScreenText)}</div>` : ""}
<p class="lead">${e(w.help(state.studio))}${state.studioEmail ? ` <a class="tap" href="mailto:${e(state.studioEmail)}">${e(state.studioEmail)}</a>` : ""}</p>`;
  return shell({ locale, nonce: input.nonce, title: state.client, body, path: "/app", signedIn: state.user.email });
}

function problemText(w: Words, problems: HoursProblem[], where: { day?: Day; exception?: number }): string {
  const found = problems.find((problem) => (where.day ? problem.day === where.day : problem.exception === where.exception));
  return found ? w.problems[found.code] : "";
}

function exceptionRow(w: Words, n: number | "__N__", row: HoursForm["exceptions"][number] | null, problem: string, label: string): string {
  const id = `ex_${n}`;
  return `<fieldset${problem ? ` aria-describedby="${id}_problem"` : ""}>
<legend>${e(label)}</legend>
<label for="${id}_from">${e(w.from)}</label><input id="${id}_from" name="ex_from_${n}" type="date" value="${e(row?.from ?? "")}">
<label for="${id}_to">${e(w.to)}</label><input id="${id}_to" name="ex_to_${n}" type="date" value="${e(row?.to ?? "")}" aria-describedby="${id}_to_hint">
<p class="hint" id="${id}_to_hint">${e(w.toHint)}</p>
<label for="${id}_kind">${e(w.thoseDays)}</label>
<select id="${id}_kind" name="ex_kind_${n}" data-kind><option value="closed"${row?.kind !== "open" ? " selected" : ""}>${e(w.closedThen)}</option><option value="open"${row?.kind === "open" ? " selected" : ""}>${e(w.openThen)}</option></select>
<div class="times"><div><label for="${id}_open">${e(w.opens)}</label><input id="${id}_open" name="ex_open_${n}" type="time" value="${e(row?.open ?? "")}"></div><div><label for="${id}_close">${e(w.closes)}</label><input id="${id}_close" name="ex_close_${n}" type="time" value="${e(row?.close ?? "")}"></div></div>
<label for="${id}_note">${e(w.note)}</label><input id="${id}_note" name="ex_note_${n}" type="text" maxlength="60" value="${e(row?.note ?? "")}" aria-describedby="${id}_note_hint">
<p class="hint" id="${id}_note_hint">${e(w.noteHint)}</p>
${row ? `<label class="check"><input type="checkbox" name="ex_remove_${n}" value="1"> ${e(w.remove)}</label>` : ""}
${problem ? `<p class="problem" id="${id}_problem" role="alert">${e(problem)}</p>` : ""}
</fieldset>`;
}

export function hoursPage(input: { locale: AppLocale; nonce: string; state: ClientAppState; form: HoursForm; problems?: HoursProblem[]; refused?: string; checks?: string[]; unread?: boolean; canCloseToday: boolean }): string {
  const { locale, state, form } = input;
  const w = WORDS[locale];
  const problems = input.problems ?? [];
  const general = problems.find((problem) => problem.day === undefined && problem.exception === undefined);
  const refused = refusal(w, input.refused);
  const days = DAYS.map((day) => {
    const row = form.week[day];
    const problem = problemText(w, problems, { day });
    return `<fieldset${problem ? ` aria-describedby="${day}_problem"` : ""}>
<legend>${e(w.days[day])}</legend>
<label class="check"><input type="checkbox" name="${day}_closed" value="1" data-closes${row.closed ? " checked" : ""}> ${e(w.closed)}</label>
<div class="times"><div><label for="${day}_open">${e(w.opens)}</label><input id="${day}_open" name="${day}_open" type="time" value="${e(row.open)}"></div><div><label for="${day}_close">${e(w.closes)}</label><input id="${day}_close" name="${day}_close" type="time" value="${e(row.close)}"></div></div>
${problem ? `<p class="problem" id="${day}_problem" role="alert">${e(problem)}</p>` : ""}
</fieldset>`;
  }).join("");
  const rows = form.exceptions.map((row, i) => exceptionRow(w, i, row, problemText(w, problems, { exception: i }), w.exception(i + 1))).join("");
  const next = form.exceptions.length;
  const body = `${backLink(w.back)}
<h1>${e(w.hoursTitle)}</h1>
<p class="lead">${e(w.hoursLead)}</p>
${input.unread ? `<div class="note" role="status">${e(w.hoursStart)}</div>` : ""}
${!state.publishingEnabled ? `<div class="note bad" role="status"><strong>${e(w.publishingOff)}</strong></div>` : ""}
${refused ? `<div class="note bad" role="alert"><strong>${e(refused)}</strong>${(input.checks ?? []).map((check) => `<br>${e(check)}`).join("")}</div>` : ""}
${problems.length ? `<div class="note bad" role="alert"><strong>${e(w.fixThese)}</strong>${general ? e(w.problems[general.code]) : ""}</div>` : ""}
${input.canCloseToday ? `<form method="post" action="/app/hours/closed-today" data-slow><button class="quiet">${e(w.closeTodayButton)}</button></form>` : ""}
<form method="post" action="/app/hours" data-slow novalidate>
<h2>${e(w.week)}</h2>
${days}
<h2>${e(w.exceptions)}</h2>
<p class="lead">${e(w.exceptionsLead)}</p>
<div id="exceptions" data-next="${next + 1}">
${rows}
${next < MAX_FORM_EXCEPTIONS ? exceptionRow(w, next, null, "", w.newException) : ""}
</div>
<button type="button" class="quiet" id="add-exception" hidden>${e(w.addException)}</button>
<p class="note" id="working" role="status" hidden>${e(w.publishing)}</p>
<button${state.publishingEnabled && state.site ? "" : " disabled"}>${e(w.publish)}</button>
<p class="hint">${e(w.publishHint)}</p>
</form>
<template id="exception-template">${exceptionRow(w, "__N__", null, "", w.newException)}</template>`;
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
<form method="post" action="/app/people/invite" novalidate>
<label for="staff">${e(w.staffEmail)}</label>
<input id="staff" name="email" type="email" inputmode="email" autocomplete="off" autocapitalize="none" spellcheck="false" required value="${e(input.email ?? "")}"${problem ? ' aria-invalid="true" aria-describedby="staff-problem"' : ""}>
${problem ? `<p class="problem" id="staff-problem" role="alert">${e(problem)}</p>` : ""}
<button>${e(w.invite)}</button>
</form>`}`;
  return shell({ locale, nonce: input.nonce, title: w.peopleTitle, body, path: "/app/people", signedIn: state.user.email });
}

export function messagePage(input: { locale: AppLocale; nonce: string; message: string }): string {
  return shell({ locale: input.locale, nonce: input.nonce, title: input.message, body: `<h1>${e(input.message)}</h1><p><a class="tap" href="/app">${e(WORDS[input.locale].back)}</a></p>`, path: "/app" });
}
