/**
 * The client app's Lunch screen, for a café or restaurant: the lunch day by
 * day, one dish per line ("Lohikeitto L, G 12,90"). One address, /app/lunch,
 * in two steps: the form, then how each line was read, with the translations,
 * before anything is published.
 *
 * As on the Offers screen, the second step carries the list and its
 * translations in a hidden field. They are only a proposal: the publish
 * checks the lunch again and drops any translation that adds a fact
 * (publish.ts), whatever the field says.
 */
import { DIET_MARKS, DIET_MEANINGS, MAX_DISH_NAME, checkLunch, dishLine, dishNameProblem, drawnLunch, lunchDayLabel, lunchFormDays, lunchHeading, parseDish, unreadMarks, withDishesFrom, withMarksRead, withoutPastLunch, type ClientLunch, type LunchProblem } from "@/lib/client-app/lunch";
import { dayOf, isDate } from "@/lib/client-app/hours";
import type { ContentLocale } from "@/lib/client-app/offers";
import type { ClientAppState } from "./contract";
import { CHEVRON_LEFT, actionBar, backLink, escapeHtml as e, refusal, shell } from "./pages";
import type { Translated } from "./translate";
import { LUNCH_WORDS } from "./words-lunch";
import { OFFER_WORDS } from "./words-offers";
import { WORDS, type AppLocale } from "./words";

const LOCALES: readonly ContentLocale[] = ["fi", "sv", "en"];
/** A dish's translations by the name the client wrote; a name like "constructor" finds nothing. */
const translationsFor = (translations: LunchForm["translations"], name: string) => (Object.hasOwn(translations, name) ? translations[name] : undefined);
/** A day's text as typed: at most this many characters are read. */
const MAX_DAY_TEXT = 2000;

/** Whether the client has a Lunch screen: a café or restaurant, or a client that already has a lunch on its site. */
export function hasLunch(state: ClientAppState): boolean {
  return Boolean(state.site) && (state.site?.industry === "cafe_restaurant" || Boolean(state.lunch));
}

/** The form as the person filled it in, and what the first step added to it. */
export interface LunchForm {
  language: ContentLocale;
  /** Each day's dishes as typed, one per line, by the day's date. */
  days: Record<string, string>;
  /** Each dish's name in the other languages, as the translation step proposed them, by the name the client wrote. */
  translations: Record<string, Partial<Record<ContentLocale, string>>>;
}

/** The form a stored lunch comes back as. A lunch is edited in the language it was written in. */
export function lunchFormFromState(lunch: ClientLunch | null | undefined, written: ContentLocale, today: string): LunchForm {
  const current = withoutPastLunch(lunch, today);
  const language = current?.language ?? written;
  const days: LunchForm["days"] = {};
  const translations: LunchForm["translations"] = {};
  for (const date of lunchFormDays(today, current)) days[date] = "";
  for (const day of current?.days ?? []) {
    days[day.date] = day.dishes.map((dish) => dishLine(dish, language)).join("\n");
    for (const dish of day.dishes) {
      const name = dish.words[language];
      if (name && name !== "__proto__") translations[name] = Object.fromEntries(Object.entries(dish.words).filter(([locale]) => locale !== language));
    }
  }
  return { language, days, translations };
}

function translationsOf(value: unknown): LunchForm["translations"] {
  const out: LunchForm["translations"] = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [name, words] of Object.entries(value as Record<string, unknown>).slice(0, 200)) {
    if (!words || typeof words !== "object" || name.length > MAX_DISH_NAME * 2 || name === "__proto__") continue;
    const entry: Partial<Record<ContentLocale, string>> = {};
    for (const locale of LOCALES) {
      const text = (words as Record<string, unknown>)[locale];
      if (typeof text === "string" && text) entry[locale] = text.slice(0, MAX_DISH_NAME * 2);
    }
    out[name] = entry;
  }
  return out;
}

/**
 * Reads the form from a request: the first step's fields (one text per day), or the second step's one hidden field.
 * Anything that is not in the expected form is read as empty. Only the days the form offers today are read.
 */
export function lunchFormFrom(form: FormData, written: ContentLocale, today: string, lunch: ClientLunch | null | undefined): LunchForm {
  const value = (name: string, max: number) => {
    const field = form.get(name);
    return typeof field === "string" ? field.slice(0, max) : "";
  };
  const language = value("language", 2) as ContentLocale;
  const out: LunchForm = { language: LOCALES.includes(language) ? language : written, days: {}, translations: {} };
  const offered = lunchFormDays(today, withoutPastLunch(lunch, today));
  let carried: { days?: unknown; translations?: unknown } = {};
  try {
    const parsed = JSON.parse(value("lunch", 120000) || "{}") as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) carried = parsed as typeof carried;
  } catch {
    // Not JSON: nothing was carried.
  }
  const carriedDays = carried.days && typeof carried.days === "object" && !Array.isArray(carried.days) ? (carried.days as Record<string, unknown>) : {};
  for (const date of offered) {
    const typed = form.get(`day_${date}`);
    const text = typeof typed === "string" ? typed : typeof carriedDays[date] === "string" ? (carriedDays[date] as string) : "";
    out.days[date] = text.replace(/\r\n?/g, "\n").slice(0, MAX_DAY_TEXT);
  }
  out.translations = translationsOf(carried.translations);
  return out;
}

/** The lunch a form describes: each line read as a dish, with the translations that are for the site's own languages. Empty days are left out. */
export function lunchFromForm(form: LunchForm, siteLocales: readonly ContentLocale[]): { language: ContentLocale; days: { date: string; dishes: unknown[] }[] } {
  const days = Object.keys(form.days)
    .filter((date) => isDate(date))
    .sort()
    .flatMap((date) => {
      const dishes = form.days[date].split("\n").flatMap((line) => {
        const dish = parseDish(line);
        if (!dish) return [];
        const words: Record<string, string> = { [form.language]: dish.name };
        for (const locale of siteLocales) {
          // A carried translation that could not be a dish's name is left out, so the dish keeps the client's own words.
          const translated = translationsFor(form.translations, dish.name)?.[locale]?.trim();
          if (locale !== form.language && translated && !dishNameProblem(translated)) words[locale] = translated;
        }
        return [{ words, ...(dish.diets ? { diets: dish.diets } : {}), ...(dish.price !== undefined ? { price: dish.price } : {}) }];
      });
      return dishes.length ? [{ date, dishes }] : [];
    });
  return { language: form.language, days };
}

/** What is wrong with the form's own lunch. An empty list is a mistake only when there is no lunch to take away. */
export function lunchFormProblems(form: LunchForm, siteLocales: readonly ContentLocale[], today: string, lunch: ClientLunch | null | undefined): (LunchProblem | { code: "empty" })[] {
  const described = lunchFromForm({ ...form, translations: {} }, siteLocales);
  if (!described.days.length) return withoutPastLunch(lunch, today) ? [] : [{ code: "empty" }];
  const checked = checkLunch(described, today);
  return checked.ok ? [] : checked.problems;
}

/**
 * The dish names to translate: each name once, and only those that do not already have a name in every other language
 * of the site (a dish that was on the list before keeps its translation). `names`: which name each short key stands for.
 */
export function lunchTextsToTranslate(form: LunchForm, siteLocales: readonly ContentLocale[]): { texts: Record<string, { text: string; max: number }>; names: Record<string, string> } {
  const others = siteLocales.filter((locale) => locale !== form.language);
  const texts: Record<string, { text: string; max: number }> = {};
  const names: Record<string, string> = {};
  const seen = new Set<string>();
  for (const day of lunchFromForm({ ...form, translations: {} }, siteLocales).days) {
    for (const dish of day.dishes as { words: Record<string, string> }[]) {
      const name = dish.words[form.language];
      if (seen.has(name)) continue;
      seen.add(name);
      if (others.every((locale) => translationsFor(form.translations, name)?.[locale])) continue;
      const key = `d${Object.keys(texts).length + 1}`;
      texts[key] = { text: name, max: MAX_DISH_NAME };
      names[key] = name;
    }
  }
  return { texts, names };
}

/** The form with the translations that passed added to it. A name that was translated again loses what it had before. */
export function withTranslations(form: LunchForm, languages: Translated, names: Record<string, string>): LunchForm {
  const translations: LunchForm["translations"] = { ...form.translations };
  for (const name of Object.values(names)) if (name !== "__proto__") translations[name] = {};
  for (const [locale, language] of Object.entries(languages) as [ContentLocale, Translated[ContentLocale]][]) {
    if (!language?.ok) continue;
    for (const [key, text] of Object.entries(language.texts)) if (Object.hasOwn(names, key) && names[key] !== "__proto__" && text) translations[names[key]] = { ...translationsFor(translations, names[key]), [locale]: text };
  }
  return { ...form, translations };
}

/** The form with the day before's dishes added to `date`: the copy button, without the page's script. The first day, or a day the form does not offer, stays as it is. */
export function withDayCopied(form: LunchForm, date: string): LunchForm {
  const dates = Object.keys(form.days).sort();
  const index = dates.indexOf(date);
  if (index < 1) return form;
  return { ...form, days: { ...form.days, [date]: withDishesFrom(form.days[date], form.days[dates[index - 1]]) } };
}

/** The form with every dish whose marks were written in small letters written again with them in capitals: the preview's one-tap fix. */
export function withMarksFixed(form: LunchForm): LunchForm {
  return { ...form, days: Object.fromEntries(Object.entries(form.days).map(([date, text]) => [date, withMarksRead(text)])) };
}

function carried(form: LunchForm): string {
  return `<input type="hidden" name="language" value="${form.language}"><input type="hidden" name="lunch" value="${e(JSON.stringify({ days: form.days, translations: form.translations }))}">`;
}

export interface LunchPageInput {
  locale: AppLocale;
  nonce: string;
  state: ClientAppState;
  today: string;
  form: LunchForm;
  problems?: (LunchProblem | { code: "empty" })[];
  refused?: string;
  done?: "published" | "removed";
  /** The second step: how the list was read. */
  preview?: boolean;
  /** The day whose field gets the focus: the one a day's dishes were just copied into (without the page's script). */
  focus?: string;
}

/**
 * "Kopioi maanantain ruoat" without a trip to the server: the day before's dishes are added to the day's field at
 * once, and nothing typed is taken away (as `withDishesFrom`). The button is hidden while the day before is empty.
 * Without this script the same button posts the form to /app/lunch/copy, which does the same.
 */
const COPY_SCRIPT = `(function(){
  function lines(text){return text.split('\\n').map(function(line){return line.trim();}).filter(Boolean);}
  document.querySelectorAll('button[data-copy-from]').forEach(function(button){
    var from=document.getElementById(button.getAttribute('data-copy-from')),to=document.getElementById(button.getAttribute('data-copy-to'));
    if(!from||!to)return;
    function sync(){button.hidden=!lines(from.value).length;}
    sync();from.addEventListener('input',sync);
    button.addEventListener('click',function(event){
      event.preventDefault();
      var have=lines(to.value),added=lines(from.value).filter(function(line){if(have.indexOf(line)>=0)return false;have.push(line);return true;});
      if(added.length){var kept=to.value.replace(/\\s+$/,'');to.value=(kept?kept+'\\n':'')+added.join('\\n');to.dispatchEvent(new Event('input',{bubbles:true}));}
      to.focus();to.setSelectionRange(to.value.length,to.value.length);
    });
  });
})();`;

/** Which line of a day's field a dish is on (1 for the first), counting only lines that are a dish, as `lunchFromForm` reads them. */
function lineOf(text: string, dish: number): number | null {
  let seen = -1;
  for (const [index, line] of text.split("\n").entries()) {
    if (parseDish(line) && ++seen === dish) return index + 1;
  }
  return null;
}

export function lunchPage(input: LunchPageInput): string {
  const { locale, state, today, form } = input;
  const w = WORDS[locale];
  const l = LUNCH_WORDS[locale];
  const o = OFFER_WORDS[locale];
  const site = state.site;
  const siteLocales = site?.locales ?? [];
  const others = siteLocales.filter((entry) => entry !== form.language);
  const canPublish = Boolean(site) && state.publishingEnabled;
  const problems = input.problems ?? [];
  const refused = input.refused === "translation_limit" ? o.translationLimit : input.refused === "translation_limit_hour" ? o.translationLimitHour : refusal(w, input.refused);
  const general = problems.find((problem) => !("day" in problem) || problem.day === undefined);

  // After a publish: today's lunch (or the next day's) ready to share, as the Offers screen does.
  const live = input.done === "published" ? drawnLunch(state.lunch, form.language, today) : null;
  const shareText = live ? [`${lunchHeading(form.language)} – ${live.days[0].label}`, ...live.days[0].dishes.map((dish) => [dish.name, dish.diets, dish.price].filter(Boolean).join(" "))].join("\n") : "";
  const share = live && site
    ? `<section class="card" id="share" aria-labelledby="share-title" data-text="${e(shareText)}" data-url="${e(site.url)}">
<h2 id="share-title" style="margin-top:0">${e(o.shareTitle)}</h2>
<p class="lead">${e(o.shareLead)}</p>
<button type="button" id="share-go" hidden>${e(o.share)}</button>
<label for="share-text">${e(o.shareText)}</label>
<textarea id="share-text" readonly rows="5">${e(`${shareText}\n${site.url}`)}</textarea>
<button type="button" class="quiet" id="share-copy" hidden>${e(o.copy)}</button>
<p class="note good" id="share-done" role="status" hidden>${e(o.copied)}</p>
<p><a class="tap" href="${e(site.url)}" rel="noopener noreferrer" target="_blank">${e(o.shareLink)}</a></p>
</section>`
    : "";

  let step: string;
  if (input.preview) {
    const described = lunchFromForm(form, siteLocales) as ClientLunch;
    let unread = false;
    // Each dish as it was read: its name, its price, and in the client's own language its diet marks as chips that
    // say what each mark means, so a mark that is wrong, or one that was not read, shows before anything is published.
    const card = (language: ContentLocale) => {
      const drawn = drawnLunch(described, language, today);
      if (!drawn) return "";
      const mine = language === form.language;
      return drawn.days
        .map((day) => {
          const source = described.days.find((entry) => entry.date === day.date);
          return `<h3 style="margin:1rem 0 0;font-size:1.05rem">${e(day.label)}</h3><ul class="plain dishes">${day.dishes
            .map((dish, i) => {
              const read = source?.dishes[i];
              const own = !mine && !read?.words[language];
              const marks = mine
                ? read?.diets?.length ? `<span class="chips" lang="${locale}">${read.diets.map((mark) => `<span class="chip"><b>${mark}</b> ${e(DIET_MEANINGS[locale][mark])}</span>`).join("")}</span>` : ""
                : dish.diets ? `<span class="when">${e(dish.diets)}</span>` : "";
              const notRead = mine ? unreadMarks(dish.name) : null;
              if (notRead) unread = true;
              return `<li><span${own ? ` lang="${form.language}"` : ""}>${e(dish.name)}${marks}${own ? `<span class="when" lang="${locale}">${e(l.ownWords)}</span>` : ""}${notRead ? `<span class="problem" lang="${locale}">${e(l.unreadMarks(notRead.marks))}</span>` : ""}</span>${dish.price ? `<span class="price">${e(dish.price)}</span>` : ""}</li>`;
            })
            .join("")}</ul>`;
        })
        .join("");
    };
    const missing = (language: ContentLocale) => described.days.reduce((count, day) => count + day.dishes.filter((dish) => !dish.words[language]).length, 0);
    const ownCard = described.days.length ? `<section class="card" lang="${form.language}"><p class="hint" lang="${locale}">${e(o.yourText)} (${e(o.languages[form.language])})</p>${card(form.language)}</section>` : "";
    // The one-tap fix for marks written in small letters: the same list again, with those marks in capitals.
    const fix = unread ? `<form method="post" action="/app/lunch/preview">${carried(form)}<input type="hidden" name="fix" value="marks"><button class="quiet">${e(l.fixMarks)}</button></form>` : "";
    step = described.days.length
      ? `${ownCard}
${fix}
${others
  .map((entry) => `${missing(entry) ? `<div class="note" role="status">${e(l.notTranslated(missing(entry), o.languages[entry]))}</div>` : ""}<section class="card" lang="${entry}"><p class="hint" lang="${locale}">${e(o.translation(o.languages[entry]))}</p>${card(entry)}</section>`)
  .join("")}`
      : `<div class="note" role="status">${e(l.emptyNow)}</div>`;
    // The one action is the last thing on the page.
    step += `<form method="post" action="/app/lunch/publish" data-slow>${carried(form)}
<p class="hint">${e(w.publishHint)}</p>
${actionBar({ label: described.days.length ? o.looksGood : l.removeAction, disabled: !canPublish, working: w.publishing })}
</form>`;
  } else {
    const marks = DIET_MARKS.map((mark) => `${mark} ${DIET_MEANINGS[locale][mark]}`).join(", ");
    const dates = Object.keys(form.days).sort();
    const days = dates
      .map((date, index) => {
        const problem = problems.find((entry) => "day" in entry && entry.day === date);
        const line = problem && "dish" in problem && problem.dish !== undefined ? lineOf(form.days[date], problem.dish) : null;
        const said = problem ? (line ? l.onLine(line, l.problems[problem.code]) : l.problems[problem.code]) : "";
        // Each day after the first can take the day before's dishes: the form posts to /app/lunch/copy, or the script does it at once.
        const before = index > 0 ? dates[index - 1] : null;
        const copy = before ? `<button type="submit" class="quiet" formaction="/app/lunch/copy" name="copy" value="${date}" data-copy-from="day_${before}" data-copy-to="day_${date}">${e(l.copyFrom(dayOf(before)))}<span class="sr"> ${e(l.copyTo(dayOf(date)))}</span></button>` : "";
        return `<div class="lunch-head"><label for="day_${date}">${e(lunchDayLabel(date, locale))}</label>${copy}</div>
<textarea id="day_${date}" name="day_${date}" rows="4" maxlength="${MAX_DAY_TEXT}" autocapitalize="sentences" lang="${form.language}"${input.focus === date ? " autofocus" : ""}${problem ? ` aria-invalid="true" aria-describedby="day_${date}_problem"` : ""}>${e(form.days[date])}</textarea>
${problem ? `<p class="problem" id="day_${date}_problem" role="alert">${e(said)}</p>` : ""}`;
      })
      .join("");
    // The bar waits for a change, unless the form already differs from the lunch on the site (it came back from a check or from the preview).
    const changed = JSON.stringify(form.days) !== JSON.stringify(lunchFormFromState(state.lunch, form.language, today).days);
    step = `<form method="post" action="/app/lunch/preview" novalidate data-bar${changed ? " data-changed" : ""}>
<input type="hidden" name="language" value="${form.language}"><input type="hidden" name="lunch" value="${e(JSON.stringify({ translations: form.translations }))}">
<p class="hint">${e(l.how)}</p>
<p class="hint">${e(l.marks(marks))}</p>
${others.length ? `<p class="lead">${e(l.writeIn(o.languages[form.language]))}</p>` : ""}
${days}
${general ? `<p class="problem" role="alert">${e(l.problems[general.code])}</p>` : ""}
${others.length ? `<p class="hint">${e(l.aiNote)}</p>` : ""}
${actionBar({ label: others.length ? l.preview : l.previewTitle, disabled: !canPublish })}
</form>
<script nonce="${input.nonce}">${COPY_SCRIPT}</script>`;
  }

  // On the preview the way back is to the form, with everything typed; the link to Home would leave it behind.
  const top = input.preview ? `<form method="post" action="/app/lunch/edit" class="step-back">${carried(form)}<button class="back">${CHEVRON_LEFT}${e(l.edit)}</button></form>` : backLink(w.back);
  const body = `${top}
<h1>${e(input.preview ? l.previewTitle : l.title)}</h1>
<p class="lead">${e(input.preview ? l.previewLead : l.lead)}</p>
${input.done ? `<div class="note good" role="status"><strong>${e(input.done === "removed" ? l.removed : l.published)}</strong></div>` : ""}
${share}
${!state.publishingEnabled ? `<div class="note bad" role="status"><strong>${e(w.publishingOff)}</strong></div>` : ""}
${refused ? `<div class="note bad" role="alert"><strong>${e(refused)}</strong></div>` : ""}
${step}`;
  return shell({ locale, nonce: input.nonce, title: input.preview ? l.previewTitle : l.title, body, path: "/app/lunch", signedIn: state.user.email });
}
