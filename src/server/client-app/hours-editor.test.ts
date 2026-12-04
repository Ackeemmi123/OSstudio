/**
 * The opening-hours editor and the bottom action bar, at the request handler and as HTML: one row per day with a
 * Closed switch and quarter-hour time fields, "Tue–Fri same as Monday", times read as typed and said back before
 * anything is published, one-tap fixes, exceptions in date order, and the bar on every edit screen naming what it
 * does. The script's behaviour in a browser is not tested here (no DOM); the e2e test and the screenshots are.
 * Every name is an invented TEST one.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { ClientContent, ClientHours } from "@/lib/client-app/hours";
import type { BuiltSite } from "@/server/site-builds/build";
import { handleClientApp, SESSION_COOKIE, type ClientAppDeps } from "./app";
import type { ClientAppState, ClientAppStore } from "./contract";
import { applyFix, changeCount, copyMonday, readHoursForm, rowFix } from "./hours-form";
import { lunchFormFromState, lunchPage } from "./lunch";
import { emptyOfferForm, offersPage } from "./offers";
import { formFromHours, homePage, hoursPage, peoplePage, type HoursForm } from "./pages";
import { productsPage } from "./products";
import type { ClientPublishContext, ClientPublishDeps } from "./publish";
import { APP_LOCALES } from "./words";

const TOKEN = "a".repeat(64);
// Monday 7 December 2026, 10:00 in Finland.
const NOW = "2026-12-07T08:00:00Z";
const TODAY = "2026-12-07";
const seven = { open: "07:00", close: "15:00" };
/** Leipomo Rantala (TEST): Monday 8–16, Tuesday to Friday 7–15, Saturday 9–14, closed on Sunday; closed over Christmas and short hours on New Year's Eve. */
const hours: ClientHours = {
  week: { mon: { open: "08:00", close: "16:00" }, tue: seven, wed: seven, thu: seven, fri: seven, sat: { open: "09:00", close: "14:00" }, sun: null },
  exceptions: [
    { from: "2026-12-24", to: "2026-12-26", hours: null, note: "Joulu" },
    { from: "2026-12-31", to: "2026-12-31", hours: { open: "08:00", close: "12:00" } },
  ],
};

const state = (more: Partial<ClientAppState> = {}): ClientAppState => ({
  user: { email: "omistaja@leipomo.example.test", role: "owner" },
  client: "Leipomo Rantala (TEST)",
  studio: "Studio (TEST)",
  studioEmail: null,
  site: { url: "https://leipomo.example.test", locale: "fi", locales: ["fi", "sv"], specHours: null, industry: "cafe_restaurant", shop: { domain: "leipomo-rantala-test.myshopify.com" }, products: [{ id: "p1", title: { fi: "Joulutorttu (TEST)" }, checkoutId: "1001" }] },
  publishingEnabled: true,
  publishing: false,
  hours,
  offers: [],
  products: {},
  lunch: null,
  shopRead: null,
  canUndo: true,
  changes: [],
  staff: null,
  ...more,
});

/** A whole app in memory whose publishes succeed; `published` is what reached the one way to the site. */
function world(current: ClientAppState = state()) {
  const published: ClientContent[] = [];
  const context = { publishId: "publish-1", studioId: "studio", clientId: "client", clientName: "Leipomo Rantala (TEST)", projectId: "11111111-2222-4333-8444-555555555555", specVersion: 1, spec: {}, content: null, hostingProject: "prj_site", domain: null, address: "https://leipomo.example.test", formKey: "form-key", approval: null, publishedOn: TODAY, images: [], documents: [] } satisfies ClientPublishContext;
  const publishing: ClientPublishDeps = {
    startChange: async (_token, content) => {
      published.push(content);
      return { ok: true, context };
    },
    startUndo: async () => ({ ok: false, reason: "nothing_to_undo" }),
    startRefresh: async () => ({ ok: false, reason: "failed" }),
    build: async () => ({ files: [{ path: "index.html", body: new TextEncoder().encode("<h1>Leipomo</h1>"), contentType: "text/html" }] }) as BuiltSite,
    hosting: { upload: async (body) => ({ sha: `sha-${body.byteLength}`, size: body.byteLength }), deploy: async (_name, _files, projectId) => ({ id: "dpl_new", url: "https://new.example.test", projectId: projectId ?? "", readyState: "READY" }), waitReady: async () => undefined, promote: async () => undefined },
    finish: async () => ({ ok: true }),
    fail: async () => null,
    now: () => Date.parse(NOW),
  };
  const store = { state: async (token: string) => (token === TOKEN ? current : null), publishing: () => publishing } as unknown as ClientAppStore;
  // Work after the answer (the publish's build and hosting) runs before the test looks, as it would on the server.
  const pending: Promise<unknown>[] = [];
  async function ask(method: "GET" | "POST", path: string, form: Record<string, string> = {}, locale = "fi"): Promise<{ status: number; location: string | null; page: string }> {
    const headers: Record<string, string> = { host: "studio.example.test", "accept-language": locale, cookie: `${SESSION_COOKIE}=${TOKEN}` };
    if (method === "POST") Object.assign(headers, { origin: "https://studio.example.test", "content-type": "application/x-www-form-urlencoded" });
    const request = new Request(`https://studio.example.test/app/${path}`, { method, headers, body: method === "POST" ? new URLSearchParams(form).toString() : undefined });
    const deps: ClientAppDeps = { enabled: true, store, now: () => new Date(NOW), nonce: "n", later: (work) => void pending.push(work()), origin: "https://studio.example.test" };
    const response = await handleClientApp(request, path.split("/").filter(Boolean), deps);
    await Promise.all(pending.splice(0));
    return { status: response.status, location: response.headers.get("location"), page: await response.text() };
  }
  return { ask, published };
}

/** The status screen a publish answers with (the publish journey), for one started from the hours form. */
const JOURNEY = /^\/app\/publish\?from=hours&t=\d+&after=\d+$/;

/** The hours form as a browser posts the page it was given: every day, and each live exception with where it came from. */
function posted(h: ClientHours = hours, extra: Record<string, string> = {}): Record<string, string> {
  const form: Record<string, string> = {};
  for (const [day, value] of Object.entries(h.week)) {
    if (value) Object.assign(form, { [`${day}_open`]: value.open, [`${day}_close`]: value.close });
    else Object.assign(form, { [`${day}_closed`]: "1", [`${day}_open`]: "", [`${day}_close`]: "" });
  }
  h.exceptions.forEach((exception, i) => Object.assign(form, { [`ex_from_${i}`]: exception.from, [`ex_to_${i}`]: exception.to === exception.from ? "" : exception.to, [`ex_kind_${i}`]: exception.hours ? "open" : "closed", [`ex_open_${i}`]: exception.hours?.open ?? "", [`ex_close_${i}`]: exception.hours?.close ?? "", [`ex_note_${i}`]: exception.note ?? "", [`ex_was_${i}`]: `${exception.from}|${exception.to}` }));
  return { ...form, ...extra };
}

/** An input's value attribute on a page, by its id. */
const valueOf = (page: string, id: string) => new RegExp(`id="${id}"[^>]*value="([^"]*)"`).exec(page)?.[1];
/** The bottom bar's button: its words, and whether it is off. */
const barOf = (page: string) => {
  const match = /<div class="bar">(?:<p class="note" data-working role="status" hidden>[^<]*<\/p>)?<button class="go"([^>]*)>([^<]*)<\/button><\/div>/.exec(page);
  return match ? { label: match[2], disabled: /\bdisabled\b/.test(match[1]) } : null;
};

describe("one row per day", () => {
  it("has the day's name, a Closed switch that is a checkbox with a label, and two quarter-hour time fields with labels", async () => {
    const { page } = await world().ask("GET", "hours");
    for (const day of ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]) {
      expect(page).toContain(`<div class="day" role="group" aria-labelledby="${day}_name" data-row>`);
      expect(page).toMatch(new RegExp(`<label class="switch"><span id="${day}_closed_text">Suljettu</span><input type="checkbox" id="${day}_closed" aria-labelledby="${day}_name ${day}_closed_text" name="${day}_closed" value="1" data-closes`));
      for (const field of ["open", "close"]) {
        expect(page).toMatch(new RegExp(`<label for="${day}_${field}" class="sr">[^<]+: (aukeaa|sulkeutuu)</label><input id="${day}_${field}" name="${day}_${field}" type="time" value="[^"]*" step="900"`));
      }
    }
    // As the database test and the end-to-end test read them.
    expect(page).toContain('name="mon_open" type="time" value="08:00"');
    expect(page).toContain('name="sun_closed" value="1" data-closes checked');
    expect(page).toContain('<label for="mon_open" class="sr">Maanantai: aukeaa</label>');
  });

  it("labels every field and parses its script, in every language", async () => {
    for (const locale of APP_LOCALES) {
      const { page } = await world().ask("POST", "hours", posted(hours, { tue_close: "03:00", ex_from_2: "2026-12-28", ex_to_2: "2026-12-27" }), locale);
      const script = /<script nonce="n">([\s\S]*?)<\/script>/.exec(page)![1];
      expect(() => new Function(script), locale).not.toThrow();
      const body = page.replace(/<template[\s\S]*?<\/template>/g, "").replace(/<script[\s\S]*?<\/script>/g, "");
      for (const field of body.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
        if (/type="(hidden|checkbox)"/.test(field[2])) continue;
        const id = /\bid="([^"]+)"/.exec(field[2])?.[1];
        expect(id, `${locale}: ${field[0]}`).toBeTruthy();
        expect(body, `${locale}: a label for ${id}`).toContain(`<label for="${id}"`);
      }
      // Every checkbox sits inside its label.
      expect(body.match(/<input type="checkbox"/g)?.length).toBe(body.match(/<label class="(?:switch|check|check remove)">(?:<span[^>]*>[^<]*<\/span>)?<input type="checkbox"/g)?.length);
      expect(body.match(/<h1[ >]/g)).toHaveLength(1);
    }
  });
});

describe("Tue–Fri same as Monday", () => {
  it("copies Monday to Tuesday–Friday and leaves the weekend as it is", () => {
    const form = formFromHours({ ...hours, week: { ...hours.week, mon: { open: "06:30", close: "17:00" }, sat: { open: "10:00", close: "14:00" } } });
    const copied = copyMonday(form);
    for (const day of ["tue", "wed", "thu", "fri"] as const) expect(copied.week[day]).toEqual({ closed: false, open: "06:30", close: "17:00" });
    expect(copied.week.sat).toEqual(form.week.sat);
    expect(copied.week.sun).toEqual(form.week.sun);
    expect(copied.exceptions).toEqual(form.exceptions);
    // A closed Monday is copied as closed (the page hides the button while Monday is closed).
    expect(copyMonday({ ...form, week: { ...form.week, mon: { closed: true, open: "", close: "" } } }).week.wed).toEqual({ closed: true, open: "", close: "" });
  });

  it("works without the script: the form comes back with Tuesday–Friday filled, says so, and publishes nothing", async () => {
    const app = world();
    const { status, page } = await app.ask("POST", "hours", posted(hours, { mon_open: "6", do: "copy_monday" }));
    expect(status).toBe(200);
    expect(app.published).toEqual([]);
    for (const day of ["tue", "wed", "thu", "fri"]) {
      expect(valueOf(page, `${day}_open`)).toBe("06:00");
      expect(valueOf(page, `${day}_close`)).toBe("16:00");
    }
    expect(valueOf(page, "sat_open")).toBe("09:00");
    expect(page).toContain('<p class="note good">Tiistaista perjantaihin on nyt samat ajat kuin maanantaina. Mitään ei ole vielä julkaistu.</p>');
    // Monday and the four copied days: five changes, said on the bar.
    expect(barOf(page)).toEqual({ label: "Julkaise 5 muutosta", disabled: false });
    // The button sits under Monday's row, and is a real submit button for the path without the script.
    expect(page.indexOf('value="copy_monday"')).toBeGreaterThan(page.indexOf('id="mon_close"'));
    expect(page.indexOf('value="copy_monday"')).toBeLessThan(page.indexOf('id="tue_name"'));
    expect(page).toContain('<button type="submit" name="do" value="copy_monday" class="quiet small" data-copy>Ti–Pe kuten maanantaina</button>');
  });
});

describe("times typed otherwise than 07:00", () => {
  it("are read, said back row by row, and published only after the person has seen them", async () => {
    const app = world();
    const first = await app.ask("POST", "hours", posted(hours, { mon_open: "8", mon_close: "16.30", tue_open: "730", wed_open: "7-15", wed_close: "", thu_open: "klo 6.45", thu_close: "1415" }));
    expect(first.status).toBe(200);
    expect(app.published).toEqual([]);
    expect(first.page).toContain("Luimme kirjoittamasi ajat näin. Tarkista ne ja julkaise.");
    expect([valueOf(first.page, "mon_open"), valueOf(first.page, "mon_close")]).toEqual(["08:00", "16:30"]);
    expect([valueOf(first.page, "wed_open"), valueOf(first.page, "wed_close")]).toEqual(["07:00", "15:00"]);
    expect([valueOf(first.page, "thu_open"), valueOf(first.page, "thu_close")]).toEqual(["06:45", "14:15"]);
    expect(first.page).toContain('<p class="hint">Luimme: 8–16.30</p>');
    expect(first.page).toContain('<p class="hint">Luimme: 7.30–15</p>');
    expect(first.page).toContain('<p class="hint">Luimme: 7–15</p>');
    // Monday, Tuesday and Thursday differ from what is live; Wednesday's "7-15" is what it already was.
    expect(barOf(first.page)).toEqual({ label: "Julkaise 3 muutosta", disabled: false });

    // The page posts what it now shows: that is published.
    const again = await app.ask("POST", "hours", posted({ ...hours, week: { ...hours.week, mon: { open: "08:00", close: "16:30" }, tue: { open: "07:30", close: "15:00" }, thu: { open: "06:45", close: "14:15" } } }));
    expect(again.location).toMatch(JOURNEY);
    expect(app.published).toHaveLength(1);
    expect(app.published[0].hours?.week).toMatchObject({ mon: { open: "08:00", close: "16:30" }, tue: { open: "07:30", close: "15:00" }, wed: seven, thu: { open: "06:45", close: "14:15" } });
  });

  it("keep what is not clear as typed, say what is wrong, and offer the likely time with one tap", async () => {
    const app = world();
    const { status, page } = await app.ask("POST", "hours", posted(hours, { thu_open: "7.3", fri_open: "7-15", fri_close: "16" }));
    expect(status).toBe(422);
    expect(app.published).toEqual([]);
    expect(valueOf(page, "thu_open")).toBe("7.3");
    expect(page).toContain('<p class="problem" id="thu_problem" role="alert">Kirjoita kellonaika, esimerkiksi 07:00.</p>');
    expect(page).toContain('<p class="fix"><span>Tarkoititko klo 7.30?</span> <button type="submit" name="fix" value="thu_open=07:30" class="quiet small" data-set="thu_open=07:30" data-done="Muutettu: klo 7.30.">Kyllä, klo 7.30<span class="sr"> (Torstai: aukeaa)</span></button></p>');
    // A range in one field and another closing time in the other: neither is guessed, and there is no fix to offer.
    expect([valueOf(page, "fri_open"), valueOf(page, "fri_close")]).toEqual(["7-15", "16"]);
    expect(page).toContain('id="fri_problem"');
    expect(page.slice(page.indexOf('id="fri_problem"'), page.indexOf('id="sat_name"'))).not.toContain('class="fix"');
  });
});

describe("one-tap fixes", () => {
  it("offer the afternoon for a closing time before the opening, and the button applies it without publishing", async () => {
    const app = world();
    const refused = await app.ask("POST", "hours", posted(hours, { tue_close: "03:00" }));
    expect(refused.status).toBe(422);
    expect(refused.page).toContain('<p class="problem" id="tue_problem" role="alert">Sulkemisajan pitää olla avaamisajan jälkeen.</p><p class="fix"><span>Tarkoititko klo 15.00?</span> <button type="submit" name="fix" value="tue_close=15:00"');
    expect(refused.page).toContain("Kyllä, klo 15.00<span class=\"sr\"> (Tiistai: sulkeutuu)</span>");

    // Without the script the button posts the form with the fix: it comes back fixed, says so, and nothing is published.
    const fixed = await app.ask("POST", "hours", posted(hours, { tue_close: "03:00", fix: "tue_close=15:00" }));
    expect(fixed.status).toBe(200);
    expect(app.published).toEqual([]);
    expect(valueOf(fixed.page, "tue_close")).toBe("15:00");
    expect(fixed.page).toContain("Muutettu. Mitään ei ole vielä julkaistu.");
    expect(fixed.page).not.toContain('id="tue_problem"');
    // Back to what is live: nothing to publish, and the bar says so.
    expect(barOf(fixed.page)).toEqual({ label: "Julkaise muutokset", disabled: false });
  });

  it("swap an exception's dates the wrong way round", async () => {
    const app = world();
    const { page } = await app.ask("POST", "hours", posted(hours, { ex_from_2: "2027-01-06", ex_to_2: "2027-01-05", ex_kind_2: "closed" }));
    expect(page).toContain("Päättymispäivän pitää olla alkamispäivän jälkeen.");
    expect(page).toContain('<span>Tarkoititko 5.–6.1.?</span> <button type="submit" name="fix" value="ex_from_2=2027-01-05 ex_to_2=2027-01-06"');
    const fixed = await app.ask("POST", "hours", posted(hours, { ex_from_2: "2027-01-06", ex_to_2: "2027-01-05", ex_kind_2: "closed", fix: "ex_from_2=2027-01-05 ex_to_2=2027-01-06" }));
    expect([valueOf(fixed.page, "ex_2_from"), valueOf(fixed.page, "ex_2_to")]).toEqual(["2027-01-05", "2027-01-06"]);
    expect(fixed.page).not.toContain("Päättymispäivän pitää olla");
    expect(app.published).toEqual([]);
  });

  it("set only the form's own time and date fields to whole times and dates; anything else changes nothing and publishes nothing", async () => {
    for (const fix of ["tue_close=25:00", "tue_close=7", "evil=1", "ex_from_2=2027-02-30", "ex_note_0=<b>x</b>", "tue_close=15:00 wed_close=15:00 thu_close=15:00", "tue_close", "=15:00"]) {
      const form = new FormData();
      form.set("tue_close", "03:00");
      expect(applyFix(form, fix), fix).toBe(false);
      expect(form.get("tue_close"), fix).toBe("03:00");
      const app = world();
      const { status, page } = await app.ask("POST", "hours", posted(hours, { tue_close: "03:00", fix }));
      expect(status, fix).toBe(422);
      expect(app.published, fix).toEqual([]);
      expect(page, fix).not.toContain("Muutettu. Mitään");
    }
    expect(rowFix("order", { open: "16:00", close: "15:00" }, { open: "x_open", close: "x_close" })).toBeNull();
    expect(rowFix("shape", { open: "07:00", close: "15:00" }, { open: "x_open", close: "x_close" })).toBeNull();
  });
});

describe("exceptions", () => {
  it("are a list in date order, each with Remove and its fields under Change, and a new one is added under its own button", async () => {
    // Stored out of order: the page puts them in date order.
    const { page } = await world(state({ hours: { ...hours, exceptions: [...hours.exceptions].reverse() } })).ask("GET", "hours");
    const list = page.slice(page.indexOf('<ul class="ex-list"'), page.indexOf("</ul>", page.indexOf('<ul class="ex-list"')));
    expect(list.indexOf("Suljettu 24.–26.12.")).toBeGreaterThan(-1);
    expect(list.indexOf("Suljettu 24.–26.12.")).toBeLessThan(list.indexOf("31.12. avoinna 8–12"));
    expect(list).toContain('<label class="check remove"><input type="checkbox" name="ex_remove_0" value="1"> Poista<span class="sr">: Suljettu 24.–26.12.</span></label>');
    expect(list).toContain('<input type="hidden" name="ex_was_0" value="2026-12-24|2026-12-26">');
    expect(list).toContain('<summary>Muuta<span class="sr">: Suljettu 24.–26.12.</span></summary>');
    expect(list).toContain('<span class="when">Joulu</span>');
    // "Add an exception": a date range, closed or other hours; it works without the script (a native disclosure).
    expect(page).toContain('<details class="add"><summary>Lisää poikkeus</summary>');
    expect(page).toMatch(/<fieldset data-row="new">\s*<legend>Uusi poikkeus<\/legend>\s*<div class="times"><div><label for="ex_2_from">Alkaa<\/label><input id="ex_2_from" name="ex_from_2" type="date" value="">/);
    expect(page).toContain('<label for="ex_2_to">Päättyy</label>');
  });

  it("show a new one in date order with the others once it is published, and keep one marked for removal ticked until then", async () => {
    const app = world();
    // Christmas marked for removal, a new closing on 6 January, and a problem elsewhere so the form comes back.
    const back = await app.ask("POST", "hours", posted(hours, { ex_remove_0: "1", ex_from_2: "2027-01-06", ex_kind_2: "closed", tue_close: "03:00" }));
    expect(back.status).toBe(422);
    expect(back.page).toContain('name="ex_remove_0" value="1" checked data-live=""');
    expect(back.page).toContain('<details class="add" open>');
    expect(valueOf(back.page, "ex_2_from")).toBe("2027-01-06");
    // Christmas removed, a new exception, Tuesday: three changes.
    expect(barOf(back.page)?.label).toBe("Julkaise 3 muutosta");

    const done = await app.ask("POST", "hours", posted(hours, { ex_remove_0: "1", ex_from_2: "2027-01-06", ex_kind_2: "closed" }));
    expect(done.location).toMatch(JOURNEY);
    expect(app.published[0].hours?.exceptions).toEqual([{ from: "2026-12-31", to: "2026-12-31", hours: { open: "08:00", close: "12:00" } }, { from: "2027-01-06", to: "2027-01-06", hours: null }]);
  });

  it("say so when a live one's first day is cleared, instead of removing it without a word", async () => {
    const app = world();
    const { status, page } = await app.ask("POST", "hours", posted(hours, { ex_from_0: "" }));
    expect(status).toBe(422);
    expect(page).toContain("Valitse päivämäärä.");
    expect(app.published).toEqual([]);
  });

  it("escape a note as text", async () => {
    const { page } = await world().ask("POST", "hours", posted(hours, { ex_note_0: '<script>alert("x")</script>' }));
    expect(page).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(page).not.toContain('<script>alert("x")');
  });
});

describe("how many changes", () => {
  const live = formFromHours(hours);
  const form = (change: (form: HoursForm) => void) => {
    const copy = structuredClone(live);
    change(copy);
    return copy;
  };
  it("counts a day once whatever changed in it, and not a closed day's hidden times", () => {
    expect(changeCount(live, live)).toBe(0);
    expect(changeCount(form((f) => Object.assign(f.week.tue, { open: "08:00", close: "16:00" })), live)).toBe(1);
    expect(changeCount(form((f) => Object.assign(f.week.sun, { open: "10:00" })), live)).toBe(0);
    expect(changeCount(form((f) => Object.assign(f.week.sat, { closed: true })), live)).toBe(1);
  });
  it("counts an exception changed, added or removed once, and not a one-day exception written with its last day", () => {
    expect(changeCount(form((f) => Object.assign(f.exceptions[0], { note: "Joulu!" })), live)).toBe(1);
    expect(changeCount(form((f) => Object.assign(f.exceptions[1], { to: "2026-12-31" })), live)).toBe(0);
    expect(changeCount(form((f) => Object.assign(f.exceptions[0], { remove: true })), live)).toBe(1);
    expect(changeCount(form((f) => f.exceptions.push({ from: "2027-01-06", to: "", kind: "closed", open: "", close: "", note: "" })), live)).toBe(1);
    expect(changeCount(form((f) => f.exceptions.splice(0, 1)), live)).toBe(1);
    // A closed exception's times are not published, so they are not a change.
    expect(changeCount(form((f) => Object.assign(f.exceptions[0], { open: "09:00" })), live)).toBe(0);
  });
  it("reads before it counts: 7-15 typed for a day that is 7–15 is no change", () => {
    expect(changeCount(readHoursForm(form((f) => Object.assign(f.week.wed, { open: "7-15", close: "" }))), live)).toBe(0);
  });
});

describe("the bottom bar", () => {
  const s = state();
  const screens = {
    hours: hoursPage({ locale: "fi", nonce: "n", state: s, form: formFromHours(hours), canCloseToday: true }),
    offers: offersPage({ locale: "fi", nonce: "n", state: s, today: TODAY, form: emptyOfferForm("fi", TODAY, "44444444-4444-4444-8444-444444444444") }),
    offersPreview: offersPage({ locale: "fi", nonce: "n", state: s, today: TODAY, form: { ...emptyOfferForm("fi", TODAY, "44444444-4444-4444-8444-444444444444"), title: "Joulutortut (TEST)", translations: { sv: { title: "Julstjärnor (TEST)" } } }, preview: { languages: {} } }),
    lunch: lunchPage({ locale: "fi", nonce: "n", state: s, today: TODAY, form: lunchFormFromState(null, "fi", TODAY) }),
    lunchPreview: lunchPage({ locale: "fi", nonce: "n", state: s, today: TODAY, form: { ...lunchFormFromState(null, "fi", TODAY), days: { [TODAY]: "Lohikeitto L, G 12,90" } }, preview: true }),
    productsPreview: productsPage({ locale: "fi", nonce: "n", state: s, today: TODAY, form: { id: "p1", text: "Paistettu tänään.", language: "fi", photo: "", description: "", translations: {} }, preview: { languages: {} } }),
    people: peoplePage({ locale: "fi", nonce: "n", state: s }),
  };
  const expected: Record<keyof typeof screens, { label: string; action: string; slow: boolean; waits: boolean }> = {
    hours: { label: "Julkaise muutokset", action: "/app/hours", slow: true, waits: true },
    offers: { label: "Käännä ja esikatsele", action: "/app/offers/preview", slow: false, waits: true },
    // The preview steps (their own step since round 3) end in "Looks good, publish", in the bar.
    offersPreview: { label: "Näyttää hyvältä, julkaise", action: "/app/offers/publish", slow: true, waits: false },
    lunch: { label: "Käännä ja esikatsele", action: "/app/lunch/preview", slow: false, waits: true },
    lunchPreview: { label: "Näyttää hyvältä, julkaise", action: "/app/lunch/publish", slow: true, waits: false },
    productsPreview: { label: "Julkaise", action: "/app/products/publish", slow: true, waits: false },
    people: { label: "Kutsu", action: "/app/people/invite", slow: false, waits: true },
  };

  it("is on every edit screen once, as the last thing of the form it sends, and names what it does", () => {
    for (const [name, page] of Object.entries(screens) as [keyof typeof screens, string][]) {
      const want = expected[name];
      expect(page.match(/<div class="bar">/g), name).toHaveLength(1);
      expect(page, name).toContain('<html lang="fi" class="has-bar">');
      expect(barOf(page), name).toEqual({ label: want.label, disabled: false });
      // Inside the form it sends, and the form's last thing.
      const form = page.lastIndexOf("<form", page.indexOf('<div class="bar">'));
      expect(page.slice(form, page.indexOf(">", form)), name).toContain(`action="${want.action}"`);
      expect(page.slice(page.indexOf('<div class="bar">'), page.indexOf("</form>", form)).replace(/<div class="bar">[\s\S]*?<\/button><\/div>/, "").trim(), name).toBe("");
      // While a publish runs the bar says so; the form waits for a change unless it is a preview, which is the change.
      expect(page.includes('<div class="bar"><p class="note" data-working role="status" hidden>'), name).toBe(want.slow);
      expect(/<form[^>]* data-bar[ >]/.test(page.slice(form, page.indexOf(">", form) + 1)), name).toBe(want.waits);
    }
  });

  it("is off when publishing is off, and not on a screen that is not for editing", () => {
    const off = state({ publishingEnabled: false });
    expect(barOf(hoursPage({ locale: "fi", nonce: "n", state: off, form: formFromHours(hours), canCloseToday: false }))).toEqual({ label: "Julkaise muutokset", disabled: true });
    expect(barOf(offersPage({ locale: "fi", nonce: "n", state: off, today: TODAY, form: emptyOfferForm("fi", TODAY, "44444444-4444-4444-8444-444444444444") }))?.disabled).toBe(true);
    const home = homePage({ locale: "fi", nonce: "n", state: s, today: TODAY, iPhone: true });
    expect(home).not.toContain('<div class="bar">');
    expect(home).toContain('<html lang="fi">');
    expect(peoplePage({ locale: "fi", nonce: "n", state: state({ staff: { email: "apulainen@leipomo.example.test" } }) })).not.toContain('<div class="bar">');
  });

  it("on the hours says how many changes in each language, and keeps Enter on a field as Publish", async () => {
    const words = { fi: ["Julkaise muutokset", "Julkaise 1 muutos", "Julkaise # muutosta"], sv: ["Publicera ändringarna", "Publicera 1 ändring", "Publicera # ändringar"], en: ["Publish the changes", "Publish 1 change", "Publish # changes"] };
    for (const locale of APP_LOCALES) {
      const { page } = await world().ask("GET", "hours", {}, locale);
      const [none, one, many] = words[locale];
      expect(page).toContain(`<button class="go" data-none="${none}" data-one="${one}" data-many="${many}">${none}</button>`);
      // The first submit button of the form is a hidden Publish, so Enter in a field publishes, not "same as Monday" or a fix.
      const form = page.slice(page.indexOf('<form method="post" action="/app/hours" data-slow data-bar novalidate>'));
      expect(form.match(/<button(?! type="button")[^>]*>/)?.[0]).toBe('<button class="sr" tabindex="-1" aria-hidden="true" data-default>');
    }
    // A form that comes back (here with a mistake on Thursday) is counted on the server, so the number is there without the script too.
    const { page } = await world().ask("POST", "hours", posted(hours, { tue_close: "16:00", wed_close: "16:00", thu_close: "03:00" }), "en");
    expect(barOf(page)).toEqual({ label: "Publish 3 changes", disabled: false });
    expect((await world().ask("POST", "hours", posted(hours, { thu_close: "03:00" }), "sv")).page).toContain(">Publicera 1 ändring</button></div>");
  });

  it("a form that comes back with the person's own changes does not wait for another one", () => {
    const back = offersPage({ locale: "fi", nonce: "n", state: s, today: TODAY, form: { ...emptyOfferForm("fi", TODAY, "44444444-4444-4444-8444-444444444444"), title: "Joulutortut (TEST)" }, problems: [{ code: "date" }] });
    expect(back).toMatch(/<form method="post" action="\/app\/offers\/preview" enctype="multipart\/form-data" novalidate data-bar data-changed>/);
    const lunch = lunchPage({ locale: "fi", nonce: "n", state: s, today: TODAY, form: { ...lunchFormFromState(null, "fi", TODAY), days: { ...lunchFormFromState(null, "fi", TODAY).days, [TODAY]: "Lohikeitto" } } });
    expect(lunch).toContain('action="/app/lunch/preview" novalidate data-bar data-changed>');
    // An invitation refused comes back with the address as typed (to be corrected), and the bar is on for it.
    const people = peoplePage({ locale: "fi", nonce: "n", state: s, problem: "taken", email: "apulainen@leipomo.example.test" });
    expect(people).toContain('action="/app/people/invite" novalidate data-bar data-changed>');
    expect(people).toContain('value="apulainen@leipomo.example.test"');
    expect(peoplePage({ locale: "fi", nonce: "n", state: s })).toContain('action="/app/people/invite" novalidate data-bar>');
  });
});
