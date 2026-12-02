/** Taking a client's comment and approval on a preview link. */
import { describe, expect, it } from "vitest";
import { BAR_WORDS, pageLanguage, reviewBar } from "./bar";
import { APPROVAL_STATEMENT, APPROVAL_STATEMENTS, postAnswers, postApproval, postComment, readReview, type ReviewDeps } from "./review";

const TOKEN = "e".repeat(40);

function deps(error: { code?: string } | null = null) {
  const calls: unknown[] = [];
  const d: ReviewDeps = {
    state: async (token) => (token === TOKEN ? { buildId: "b1", studioId: "s1", comments: [], approval: null } : null),
    comment: async (_t, c) => (calls.push(c), { error }),
    approve: async (_t, a) => (calls.push(a), { error }),
    answer: async (_t, a) => (calls.push(a), { error }),
  };
  return { d, calls };
}

describe("client review", () => {
  it("takes a comment with its page and part", async () => {
    const { d, calls } = deps();
    const res = await postComment(TOKEN, { page: "/om-oss/", target: "h2: Om oss", body: " Byt rubriken ", author: "Anna" }, d);
    expect(res.status).toBe(201);
    expect(calls).toEqual([{ page: "/om-oss/", target: "h2: Om oss", body: "Byt rubriken", author: "Anna" }]);
  });

  it("refuses empty comments, bad pages, bad tokens and a filled bot field", async () => {
    const { d, calls } = deps();
    expect((await postComment(TOKEN, { page: "/", body: "", author: "Anna" }, d)).status).toBe(400);
    expect((await postComment(TOKEN, { page: "https://evil.example", body: "x", author: "Anna" }, d)).status).toBe(400);
    expect((await postComment("short", { page: "/", body: "x", author: "Anna" }, d)).status).toBe(404);
    expect((await postComment(TOKEN, { page: "/", body: "x", author: "Anna", website: "spam" }, d)).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("says a closed link is closed, and a busy one to wait", async () => {
    expect((await postComment(TOKEN, { page: "/", body: "x", author: "A" }, deps({ code: "42501" }).d)).status).toBe(404);
    expect((await postComment(TOKEN, { page: "/", body: "x", author: "A" }, deps({ code: "54000" }).d)).status).toBe(429);
    expect((await readReview("f".repeat(40), deps().d)).status).toBe(404);
  });

  it("records an approval with the fixed statement, once", async () => {
    const { d, calls } = deps();
    expect((await postApproval(TOKEN, { name: "Anna", role: "Ordförande", email: "anna@example.fi", agree: true }, d)).status).toBe(201);
    expect(calls).toEqual([{ name: "Anna", role: "Ordförande", email: "anna@example.fi", statement: APPROVAL_STATEMENT }]);
    expect((await postApproval(TOKEN, { name: "Anna", email: "anna@example.fi", agree: false }, d)).status).toBe(400);
    expect((await postApproval(TOKEN, { name: "Anna", email: "anna@example.fi", agree: true }, deps({ code: "23505" }).d)).status).toBe(409);
  });

  it("records an approval only on a link that shows its own build (gap 4)", async () => {
    const { d, calls } = deps();
    const approval = { name: "Anna", email: "anna@example.fi", agree: true };
    // The link was moved on to a newer build: the approval would land on the older one, so none is taken.
    const moved = await postApproval(TOKEN, approval, { ...d, isDraft: async () => false, shows: async () => "f".repeat(40) });
    expect(moved.status).toBe(409);
    expect(await moved.json()).toMatchObject({ draft: true });
    // When it cannot tell which build the link shows, it does not guess.
    expect((await postApproval(TOKEN, approval, { ...d, isDraft: async () => false, shows: async () => { throw new Error("storage down"); } })).status).toBe(500);
    expect(calls).toEqual([]);
    expect((await postApproval(TOKEN, approval, { ...d, isDraft: async () => false, shows: async (token) => token })).status).toBe(201);
  });

  it("never records an approval on a draft link, and does not guess when it cannot tell", async () => {
    const { d, calls } = deps();
    const draft = await postApproval(TOKEN, { name: "Anna", email: "anna@example.fi", agree: true }, { ...d, isDraft: async () => true });
    expect(draft.status).toBe(409);
    expect(await draft.json()).toMatchObject({ draft: true });
    const unknown = await postApproval(TOKEN, { name: "Anna", email: "anna@example.fi", agree: true }, { ...d, isDraft: async () => { throw new Error("down"); } });
    expect(unknown.status).toBe(500);
    expect(calls).toEqual([]);
    expect((await postApproval(TOKEN, { name: "Anna", email: "anna@example.fi", agree: true }, { ...d, isDraft: async () => false })).status).toBe(201);
  });

  it("tells the studio only about what was saved", async () => {
    const told: unknown[] = [];
    const ok = { ...deps().d, notify: (_t: string, event: unknown) => void told.push(event) };
    await postComment(TOKEN, { page: "/om-oss/", target: "", body: "Byt bilden", author: "Anna" }, ok);
    await postApproval(TOKEN, { name: "Anna", role: "", email: "anna@example.fi", agree: true }, ok);
    expect(told).toEqual([{ kind: "comment", author: "Anna", page: "/om-oss/", body: "Byt bilden" }, { kind: "approval", author: "Anna" }]);
    const refused = { ...deps({ code: "23505" }).d, notify: (_t: string, event: unknown) => void told.push(event) };
    await postApproval(TOKEN, { name: "Anna", email: "anna@example.fi", agree: true }, refused);
    expect(told).toHaveLength(2);
  });
});

describe("the review bar in the site's language", () => {
  it("has every word in Finnish, Swedish and English", () => {
    const keys = Object.keys(BAR_WORDS.sv).sort();
    for (const lang of ["fi", "en"] as const) expect(Object.keys(BAR_WORDS[lang]).sort()).toEqual(keys);
    for (const lang of ["fi", "sv", "en"] as const) for (const word of Object.values(BAR_WORDS[lang])) expect(word.trim()).not.toBe("");
  });

  it("reads the language from the built page, and falls back to Swedish", () => {
    expect(pageLanguage('<!doctype html><html lang="fi"><head>')).toBe("fi");
    expect(pageLanguage('<html class="x" lang="en">')).toBe("en");
    expect(pageLanguage('<html lang="sv">')).toBe("sv");
    expect(pageLanguage("<html>")).toBe("sv");
    expect(pageLanguage('<html lang="de">')).toBe("sv");
  });

  it("shows a Finnish site's client only Finnish", () => {
    const html = reviewBar(TOKEN, { name: "Axivo", website: null, email: null, color: "#123456", logoUrl: null }, "fi");
    expect(html).toContain("Kommentoi");
    expect(html).toContain(APPROVAL_STATEMENTS.fi);
    expect(html).not.toMatch(/Kommentera|Godkänn|Välkommen/);
  });

  it("on a draft says it is a draft, in the site's language, and has no approve button", () => {
    const brand = { name: "Axivo", website: null, email: null, color: "#123456", logoUrl: null };
    for (const lang of ["fi", "sv", "en"] as const) {
      const html = reviewBar(TOKEN, brand, lang, true);
      expect(html).toContain('"draft":true');
      expect(html).toContain(BAR_WORDS[lang].draft);
      expect(html).toContain(BAR_WORDS[lang].welcomeDraft);
      // The script only draws the approve button when the link is not a draft.
      expect(html).toContain("else if(C.draft)");
    }
    expect(reviewBar(TOKEN, brand, "fi")).toContain('"draft":false');
    expect(BAR_WORDS.fi.welcomeDraft).not.toMatch(/Hyväksy\./);
  });

  it("shows numbered markers on the page and keeps line breaks", () => {
    const html = reviewBar(TOKEN, { name: "Axivo", website: null, email: null, color: "#123456", logoUrl: null }, "fi", true);
    expect(html).toContain(".rv-pin{");
    expect(html).toContain("white-space:pre-line");
    expect(html).toContain(BAR_WORDS.fi.next);
  });

  it("saves the approval statement in the language the client saw", async () => {
    const { d, calls } = deps();
    expect((await postApproval(TOKEN, { name: "Liisa", email: "liisa@example.fi", agree: true, lang: "fi" }, d)).status).toBe(201);
    expect((await postApproval(TOKEN, { name: "Anna", email: "anna@example.fi", agree: true, lang: "de" }, d)).status).toBe(400);
    expect(calls).toEqual([{ name: "Liisa", role: "", email: "liisa@example.fi", statement: APPROVAL_STATEMENTS.fi }]);
  });
});

describe("the review bar script", () => {
  it("is valid JavaScript", () => {
    const html = reviewBar(TOKEN, { name: "Byrå", website: null, email: null, color: "#123456", logoUrl: null });
    const script = html.slice(html.indexOf("<script>") + 8, html.lastIndexOf("</script>"));
    expect(() => new Function(script)).not.toThrow();
    for (const lang of ["fi", "en"] as const) {
      const other = reviewBar(TOKEN, { name: "Byrå", website: null, email: null, color: "#123456", logoUrl: null }, lang);
      expect(() => new Function(other.slice(other.indexOf("<script>") + 8, other.lastIndexOf("</script>")))).not.toThrow();
    }
    expect(script).toContain(`"token":"${TOKEN}"`);
  });

  it("carries an agency name with $ signs and </script> as plain words", () => {
    // String.replace reads $', $` and $& in a replacement string as parts of the script itself.
    const name = "Kaffe $' & $& $` $$ </script><b>";
    const html = reviewBar(TOKEN, { name, website: null, email: null, color: "#123456", logoUrl: null });
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    const script = html.slice(html.indexOf("<script>") + 8, html.lastIndexOf("</script>"));
    expect(() => new Function(script)).not.toThrow();
    const config = JSON.parse(script.match(/var C=(\{.*?\}),W=C\.words/)![1]) as { name: string };
    expect(config.name).toBe(name);
  });

  it("never takes a click on the bar, its panel or a marker as a part to comment on", () => {
    const html = reviewBar(TOKEN, { name: "Byrå", website: null, email: null, color: "#123456", logoUrl: null }, "en");
    const line = (pattern: RegExp) => html.match(pattern)?.[0] ?? "";
    const pick = new Function(`${line(/^var PICK=.*$/m)}\n${line(/^var OWN=.*$/m)}\n${line(/^function pick\(e\)\{.*$/m)}\nreturn pick;`)() as (e: { target: unknown }) => unknown;
    // A stand-in element: `closest` finds the element itself or one around it that one of the selectors names.
    const element = (...around: string[]) => {
      const self = { closest: (selectors: string) => (selectors.split(",").some((s) => around.includes(s)) ? self : null) };
      return self;
    };
    const heading = element("h2");
    expect(pick({ target: heading })).toBe(heading);
    // A numbered marker is a button in the markers' layer: in comment mode it opens its comment.
    expect(pick({ target: element("button", ".rv-pins") })).toBeNull();
    expect(pick({ target: element("button", "#rv-bar") })).toBeNull();
    expect(pick({ target: element("p", "#rv-panel") })).toBeNull();
  });

  it("takes the client's answers, trimmed, and refuses an empty set", async () => {
    const { d, calls } = deps();
    expect((await postAnswers(TOKEN, { author: " Sara ", answers: [" Vi öppnade 2019. ", ""] }, d)).status).toBe(201);
    expect(calls).toEqual([{ author: "Sara", answers: ["Vi öppnade 2019.", ""] }]);
    expect((await postAnswers(TOKEN, { author: "Sara", answers: ["", " "] }, d)).status).toBe(400);
    expect((await postAnswers(TOKEN, { author: "", answers: ["x"] }, d)).status).toBe(400);
    expect((await postAnswers("short", { author: "Sara", answers: ["x"] }, d)).status).toBe(404);
  });

  it("says when the answers are already in, or do not match the questions", async () => {
    expect((await postAnswers(TOKEN, { author: "Sara", answers: ["x"] }, deps({ code: "23505" }).d)).status).toBe(409);
    expect((await postAnswers(TOKEN, { author: "Sara", answers: ["x"] }, deps({ code: "22023" }).d)).status).toBe(400);
    expect((await postAnswers(TOKEN, { author: "Sara", answers: ["x"] }, deps({ code: "42501" }).d)).status).toBe(404);
  });
});
