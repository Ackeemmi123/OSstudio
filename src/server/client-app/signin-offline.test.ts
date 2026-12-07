/**
 * The sign-in code page and the no-connection note (design plan v2, medium items):
 * - six digits sign in by themselves; the button stays for typing without the script;
 * - the new-code button sleeps for the minute in which the database would send nothing, and says so;
 * - where a code that seems not to come may be;
 * - with no connection nothing that posts can be pressed, and the page says why: by the bar on an edit screen.
 */
import { describe, expect, it } from "vitest";
import { codePage, NEW_CODE_WAIT, shell } from "./pages";
import { APP_LOCALES, WORDS } from "./words";

const NONCE = "nonce-1";

describe("the code page", () => {
  it.each(APP_LOCALES)("%s: the new-code button waits a minute, counts down and wakes with its own words", (locale) => {
    const w = WORDS[locale];
    const page = codePage({ locale, nonce: NONCE, email: "riitta@leipomo.test" });
    expect(NEW_CODE_WAIT).toBe(60);
    expect(page).toContain(`data-wait="60"`);
    expect(page).toContain(`data-ready="${w.newCode}"`);
    expect(w.newCodeWait).toContain("#");
    expect(page).toContain(`data-waiting="${w.newCodeWait}"`);
    // Without the script the button is awake and says what it does.
    expect(page).toMatch(new RegExp(`data-waiting="[^"]*" aria-describedby="no-code">${w.newCode}</button>`));
    expect(page).toContain(`<p class="hint" id="no-code">${w.noCode}</p>`);
  });

  it("the code field still has its own button, for typing without the script", () => {
    const page = codePage({ locale: "fi", nonce: NONCE, email: "riitta@leipomo.test" });
    expect(page).toContain('autocomplete="one-time-code"');
    expect(page).toContain(`<button>${WORDS.fi.signIn}</button>`);
  });

  it("an address is shown as text, never as markup, in the wait button's form", () => {
    const page = codePage({ locale: "en", nonce: NONCE, email: '"><img src=x onerror=alert(1)>@x.fi' });
    expect(page).not.toContain("<img src=x");
  });
});

describe("no connection", () => {
  it.each(APP_LOCALES)("%s: an edit screen says the changes stay; a screen without the bar says publishing waits", (locale) => {
    const w = WORDS[locale];
    const edit = shell({ locale, nonce: NONCE, title: "t", body: '<form method="post" data-bar><div class="bar"><button class="go">x</button></div></form>', path: "/app/hours" });
    const home = shell({ locale, nonce: NONCE, title: "t", body: "<h1>t</h1>", path: "/app" });
    expect(edit).toContain(`<div id="offline" role="status" data-text="${w.offlineKept}"></div>`);
    expect(home).toContain(`<div id="offline" role="status" data-text="${w.offline}"></div>`);
    // The live region is in the page from the start and empty, so a screen reader hears it when the note comes.
    expect(home).toMatch(/<main id="main"><div id="offline" role="status" data-text="[^"]*"><\/div>/);
  });

  it("the words are each language's own, and none is left empty", () => {
    for (const locale of APP_LOCALES) {
      const w = WORDS[locale];
      for (const text of [w.newCodeWait, w.noCode, w.offline, w.offlineKept]) expect(text.trim().length).toBeGreaterThan(10);
    }
    expect(new Set(APP_LOCALES.map((locale) => WORDS[locale].offlineKept)).size).toBe(APP_LOCALES.length);
  });

  it("the page's script still parses, with the new parts in it", () => {
    const page = shell({ locale: "fi", nonce: NONCE, title: "t", body: "", path: "/app" });
    const script = page.match(/<script nonce="nonce-1">([\s\S]*)<\/script>/)![1];
    expect(() => new Function(script)).not.toThrow();
    expect(script).toContain("addEventListener('offline'");
    expect(script).toContain("replace(/\\D/g,'')");
    expect(script).toContain("go.disabled=n===0||off");
  });
});
