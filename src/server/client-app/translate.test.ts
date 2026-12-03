/**
 * Translating a client's own text: what the check lets through, what it
 * refuses, and that a language whose translation is refused is left out
 * with a note to the studio. The model here is not one: each test says what
 * it "answers".
 */
import { describe, expect, it } from "vitest";
import type { TranslateInput } from "@/lib/agents/translate";
import type { ClientOffer } from "@/lib/client-app/offers";
import { addedFacts, safeOffer, unsafeTranslation } from "@/lib/client-app/translation-check";
import { publishClientContent, type ClientPublishDeps } from "./publish";
import { translateForClient, type TranslateDeps } from "./translate";

describe("what a translation may and may not add", () => {
  it("lets an honest translation through", () => {
    for (const [original, translation] of [
      ["Laskiaispullat koko viikon", "Fastlagsbullar hela veckan"],
      ["Tuoreita joka aamu.", "Nybakade varje morgon."],
      ["Kaksi pullaa yhden hinnalla", "Två bullar till priset av en"],
      ["2 pullaa 5 €", "Två bullar 5 €"],
      ["Avoinna maanantaina 24.12. klo 8–12", "Öppet måndag 24.12 kl. 8–12"],
      ["Joulutori Turussa lauantaina", "Julmarknad i Åbo på lördag"],
      ["Joulutori Turussa lauantaina", "Christmas market in Turku on Saturday"],
      ["Tervetuloa Rantalaan!", "Välkommen till Rantala!"],
      ["Välkommen till Rantala!", "Tervetuloa Rantalaan!"],
      ["Kysy lisää: info@example.fi", "Fråga mer: info@example.fi"],
    ]) {
      expect(addedFacts(original, translation), `${original} → ${translation}`).toEqual([]);
    }
  });

  it("refuses a name, number, e-mail address or web address the client did not write", () => {
    for (const [original, translation, added] of [
      ["Laskiaispullat koko viikon", "Fastlagsbullar hela veckan hos Saarinen", "Saarinen"],
      ["Laskiaispullat koko viikon", "Fastlagsbullar hela veckan, 3 €", "3"],
      ["Laskiaispullat koko viikon", "Fastlagsbullar i tre veckor", "tre"],
      ["Kaksi pullaa", "Tre bullar", "Tre"],
      ["Joulutori lauantaina", "Julmarknad på söndag i Åbo", "Åbo"],
      ["Joulutori lauantaina", "Christmas market on Sunday", "Sunday"],
      ["Kysy lisää meiltä", "Fråga mer: bageri@example.fi", "bageri@example.fi"],
      ["Kysy lisää meiltä", "Läs mer på www.example.fi", "www.example.fi"],
      ["Soita meille", "Ring 040 1234567", "040"],
      ["Tervetuloa", "Välkommen till Café Lyktan", "Café"],
    ]) {
      expect(addedFacts(original, translation), `${original} → ${translation}`).toContain(added);
    }
  });

  it("needs every text translated, and nothing more", () => {
    expect(unsafeTranslation({ title: "Pullat", text: "Tuoreita." }, { title: "Bullar", text: "Nybakade." })).toBeNull();
    expect(unsafeTranslation({ title: "Pullat", text: "Tuoreita." }, { title: "Bullar" })).toContain("missing");
    expect(unsafeTranslation({ title: "Pullat" }, { title: "Bullar", text: "Nybakade." })).toContain("missing");
    expect(unsafeTranslation({ title: "Pullat" }, { title: " " })).toContain("missing");
    expect(unsafeTranslation({ title: "Pullat" }, { title: "Bullar från Lindqvist" })).toContain("Lindqvist");
  });
});

const request = { from: "fi" as const, to: ["fi" as const, "sv" as const, "en" as const], texts: { title: { text: "Laskiaispullat koko viikon", max: 80 }, text: { text: "Tuoreita joka aamu. Kysy: info@example.fi", max: 300 } } };

function deps(answer: (input: TranslateInput) => unknown, more: Partial<TranslateDeps> = {}) {
  const seen: { sent: TranslateInput[]; notes: { language: string; reason: string }[][]; begun: string[][] } = { sent: [], notes: [], begun: [] };
  const made: TranslateDeps = {
    begin: async (languages) => {
      seen.begun.push(languages);
      return { ok: true, client: "Leipomo Rantala (TEST)", industry: null };
    },
    call: async (input) => {
      seen.sent.push(input);
      return answer(input);
    },
    note: async (left) => void seen.notes.push(left),
    ...more,
  };
  return { made, seen };
}
const honest = (input: TranslateInput) => ({ translations: input.texts.map((t) => ({ path: t.path, text: t.text.replace("Laskiaispullat koko viikon", t.language === "Swedish" ? "Fastlagsbullar hela veckan" : "Shrove buns all week").replace("Tuoreita joka aamu. Kysy:", t.language === "Swedish" ? "Nybakade varje morgon. Fråga:" : "Fresh every morning. Ask:"), note: "" })) });

describe("translating a client's text through the translation agent", () => {
  it("sends the texts with contact details as stand-ins, and keeps the translations that pass", async () => {
    const { made, seen } = deps(honest);
    const outcome = await translateForClient(request, made);
    expect(outcome).toEqual({ ok: true, languages: { sv: { ok: true, texts: { title: "Fastlagsbullar hela veckan", text: "Nybakade varje morgon. Fråga: info@example.fi" } }, en: { ok: true, texts: { title: "Shrove buns all week", text: "Fresh every morning. Ask: info@example.fi" } } } });
    expect(seen.begun).toEqual([["sv", "en"]]);
    expect(seen.sent).toHaveLength(1);
    // The e-mail address is never sent.
    expect(JSON.stringify(seen.sent[0])).not.toContain("info@example.fi");
    expect(seen.sent[0].texts.map((t) => t.path)).toEqual(["sv.title", "sv.text", "en.title", "en.text"]);
    expect(seen.sent[0].from).toBe("Finnish");
    expect(seen.notes).toEqual([]);
  });

  it("leaves out the language whose translation adds a fact, keeps the other, and tells the studio", async () => {
    const { made, seen } = deps((input) => {
      const answer = honest(input);
      answer.translations[0].text += " hos Saarinen, 24 st.";
      return answer;
    });
    const outcome = await translateForClient(request, made);
    if (!outcome.ok) throw new Error("not translated");
    expect(outcome.languages.sv).toMatchObject({ ok: false });
    expect(outcome.languages.en).toMatchObject({ ok: true });
    expect(seen.notes).toHaveLength(1);
    expect(seen.notes[0][0].language).toBe("sv");
    expect(seen.notes[0][0].reason).toContain("Saarinen");
  });

  it("leaves a language out when the answer is missing, empty, too long, has markup, loses a stand-in or is not an answer", async () => {
    const broken: [string, (input: TranslateInput) => unknown][] = [
      ["missing", (input) => ({ translations: honest(input).translations.filter((t) => t.path !== "sv.text") })],
      ["empty", (input) => ({ translations: honest(input).translations.map((t) => (t.path === "sv.title" ? { ...t, text: " " } : t)) })],
      ["too long", (input) => ({ translations: honest(input).translations.map((t) => (t.path === "sv.title" ? { ...t, text: "bulle ".repeat(20) } : t)) })],
      ["markup", (input) => ({ translations: honest(input).translations.map((t) => (t.path === "sv.title" ? { ...t, text: "<b>Fastlagsbullar</b> hela veckan" } : t)) })],
      ["stand-in lost", (input) => ({ translations: honest(input).translations.map((t) => (t.path === "sv.text" ? { ...t, text: "Nybakade varje morgon." } : t)) })],
      ["another address", (input) => ({ translations: honest(input).translations.map((t) => (t.path === "sv.text" ? { ...t, text: `${t.text} eller annan@example.fi` } : t)) })],
    ];
    for (const [what, answer] of broken) {
      const outcome = await translateForClient(request, deps(answer).made);
      if (!outcome.ok) throw new Error("not translated");
      expect(outcome.languages.sv, what).toMatchObject({ ok: false });
      expect(outcome.languages.en, what).toMatchObject({ ok: true });
    }
    for (const answer of [() => null, () => "sorry", () => ({ translations: "none" }), () => { throw new Error("down"); }]) {
      const { made, seen } = deps(answer);
      const outcome = await translateForClient(request, made);
      expect(outcome).toMatchObject({ ok: true, languages: { sv: { ok: false }, en: { ok: false } } });
      expect(seen.notes[0].map((entry) => entry.language)).toEqual(["sv", "en"]);
    }
  });

  it("makes no call for a site in one language, or past the day's limit", async () => {
    const one = deps(honest);
    expect(await translateForClient({ ...request, to: ["fi"] }, one.made)).toEqual({ ok: true, languages: {} });
    expect(one.seen.begun).toEqual([]);
    const limited = deps(honest, { begin: async () => ({ ok: false, reason: "limit" }) });
    expect(await translateForClient(request, limited.made)).toEqual({ ok: false, reason: "limit" });
    expect(limited.seen.sent).toEqual([]);
  });
});

describe("the publish checks every translation again", () => {
  const offer: ClientOffer = { id: "33333333-3333-4333-8333-333333333331", from: "2026-12-02", to: "2026-12-08", language: "fi", words: { fi: { title: "Laskiaispullat koko viikon" }, sv: { title: "Fastlagsbullar hela veckan" }, en: { title: "Shrove buns all week, call Saarinen on 040 1234567" } } };

  it("drops a translation that adds a fact before the database sees the offer", async () => {
    expect(safeOffer(offer).left.map((entry) => entry.language)).toEqual(["en"]);
    const started: unknown[] = [];
    const publishDeps = { startChange: async (_token: string, content: unknown) => (started.push(content), { ok: false as const, reason: "failed" as const }), now: () => Date.parse("2026-12-02T10:00:00Z") } as unknown as ClientPublishDeps;
    await publishClientContent("t", { kind: "offers", offers: [offer] }, { origin: "https://studio.example", startedAt: 0 }, publishDeps);
    expect(started).toEqual([{ offers: [{ ...offer, words: { fi: offer.words.fi, sv: offer.words.sv } }] }]);
    // The same for a product note, whose other language then keeps the product's original text.
    await publishClientContent("t", { kind: "products", products: { p1: { language: "fi", words: { fi: { text: "Tuore paahto." }, sv: { text: "Nyrostat, 20 % rabatt hos Lindqvist." } } } } }, { origin: "https://studio.example", startedAt: 0 }, publishDeps);
    expect(started[1]).toEqual({ products: { p1: { language: "fi", words: { fi: { text: "Tuore paahto." } } } } });
    started.pop();
    // An offer the checks refuse opens nothing at all.
    const refused = await publishClientContent("t", { kind: "offers", offers: [{ ...offer, to: "2026-12-01" }] }, { origin: "https://studio.example", startedAt: 0 }, publishDeps);
    expect(refused).toMatchObject({ ok: false, reason: "invalid", contentProblems: [{ code: "dates_order" }] });
    expect(started).toHaveLength(1);
  });
});
