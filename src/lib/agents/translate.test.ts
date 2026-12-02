/** Translating the missing texts: what is sent, what is kept, what is taken. Every name, address and number is invented. */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { companySpec, companySpecInTwoLanguages } from "@/lib/site-spec/test-helpers";
import { missingTranslations } from "@/lib/site-spec/translations";
import type { SiteSpec } from "@/lib/site-spec/schema";
import { applyTranslations, buildTranslatePlan, normalizeTranslations, textLimits, translateModelOutput, type TranslatePlan } from "./translate";
import { buildTranslateMessage } from "./translate-prompt";

const CLIENT = { name: "Snickeri Testvik (TEST)", contactPerson: "Saga Testsson" };

/** `companySpec` (Swedish) with Finnish and English added and not yet written. */
function spec(): SiteSpec {
  const s = companySpec();
  s.locales = { available: ["sv", "fi", "en"], default: "sv" };
  return s;
}

const contact = (s: SiteSpec) => {
  const p = s.pages.findIndex((page) => page.sections.some((section) => section.kind === "contact"));
  const i = s.pages[p].sections.findIndex((section) => section.kind === "contact");
  return { path: `pages.${p}.sections.${i}`, section: s.pages[p].sections[i] as Extract<SiteSpec["pages"][number]["sections"][number], { kind: "contact" }> };
};

/** Answers every text with "<language>: <text>", like a stubbed model, then lets a test change some. */
function answer(plan: TranslatePlan, change: Record<string, string> = {}) {
  return { translations: plan.input.texts.map((t) => ({ path: t.path, text: change[t.path] ?? `${t.language.slice(0, 2)} ${t.text}`, note: "" })) };
}

describe("what a translation pass sends", () => {
  it("asks for every missing text in every other language, with the field's own limit from the schema", () => {
    const s = spec();
    const plan = buildTranslatePlan(s, CLIENT);
    expect(plan.input.texts).toHaveLength(missingTranslations(s, "fi").length + missingTranslations(s, "en").length);
    expect(plan.input.texts.every((t) => /\.(fi|en)$/.test(t.path))).toBe(true);
    expect(plan.input.from).toBe("Swedish");
    const byPath = new Map(plan.input.texts.map((t) => [t.path, t]));
    expect(byPath.get("pages.0.title.fi")).toMatchObject({ language: "Finnish", maxLength: 80 });
    expect(byPath.get("pages.0.seo.title.en")?.maxLength).toBe(60);
    expect(byPath.get("pages.0.sections.0.heading.fi")?.maxLength).toBe(120);
    expect(textLimits(s, ["pages.0.seo.description.fi"]).get("pages.0.seo.description.fi")).toBe(160);
  });

  it("never sends the contact person's name, an email address or a phone number, and puts them back after", () => {
    const s = spec();
    const { path, section } = contact(s);
    section.body = { sv: "Fråga Saga Testsson, eller Saga direkt: info@example.fi, 040 123 4567. Öppet 9–17." };
    const plan = buildTranslatePlan(s, CLIENT);
    const sent = JSON.stringify(plan.input) + buildTranslateMessage(plan.input);
    for (const secret of ["Saga", "Testsson", "info@example.fi", "040 123 4567"]) expect(sent).not.toContain(secret);
    const text = plan.input.texts.find((t) => t.path === `${path}.body.fi`)!;
    expect(text.text).toBe("Fråga {{P3}}, eller {{P4}} direkt: {{P1}}, {{P2}}. Öppet 9–17.");
    // The model is told a limit that leaves room for what the stand-ins hide.
    expect(text.maxLength).toBe(600 - (plan.originals.get(text.path)!.length - text.text.length));

    const result = normalizeTranslations(answer(plan, { [text.path]: "Kysy {{P3}} tai {{P4}}: {{P1}}, {{P2}}. Auki 9–17." }), plan, { id: "spec-1", version: 2, spec: s });
    expect(result.suggestions.find((x) => x.path === text.path)?.text).toBe("Kysy Saga Testsson tai Saga: info@example.fi, 040 123 4567. Auki 9–17.");
    // A note that names a stand-in shows the studio the name, not the stand-in.
    const withNote = answer(plan, { [text.path]: "Kysy {{P3}} tai {{P4}}: {{P1}}, {{P2}}. Auki 9–17." });
    withNote.translations.find((t) => t.path === text.path)!.note = "Assumed {{P3}} is the owner.";
    expect(normalizeTranslations(withNote, plan, { id: "spec-1", version: 2, spec: s }).suggestions.find((x) => x.path === text.path)?.note).toBe("Assumed Saga Testsson is the owner.");
  });

  it("hides the contact person's name inside the business name too, as a sole trader's often is", () => {
    const plan = buildTranslatePlan(spec(), { name: "Snickeri Saga Testsson (TEST)", contactPerson: "Saga Testsson" });
    expect(plan.input.client.name).toMatch(/^Snickeri \{\{P\d+\}\} \(TEST\)$/);
    expect(buildTranslateMessage(plan.input)).not.toContain("Testsson");
  });

  it("shows the studio's earlier translations as examples", () => {
    const s = companySpecInTwoLanguages();
    (s.pages[1].title as Record<string, string>).fi = "";
    const plan = buildTranslatePlan(s, CLIENT);
    expect(plan.input.texts.map((t) => t.path)).toEqual(["pages.1.title.fi"]);
    expect(plan.input.examples.length).toBeGreaterThan(0);
    expect(plan.input.examples[0]).toMatchObject({ language: "Finnish", translation: expect.stringMatching(/^FI /) });
  });

  it("uses a strict output format, because its schema is small (a large one is refused by the API)", () => {
    expect(JSON.stringify(z.toJSONSchema(translateModelOutput)).length).toBeLessThan(1_000);
  });
});

describe("what is kept of the answer", () => {
  it("drops what is too long, loses a stand-in, breaks the schema or splits a hero heading, and says why", () => {
    const s = spec();
    const { path } = contact(s);
    s.pages[0].sections[0] = { ...s.pages[0].sections[0], heading: { sv: "Vi bygger kök som håller" }, emphasis: { sv: "som håller" } } as SiteSpec["pages"][number]["sections"][number];
    s.pages[1].slug = { sv: "om-oss" };
    const plan = buildTranslatePlan(s, CLIENT);
    const output = answer(plan, {
      "pages.0.title.fi": "x".repeat(81),
      [`${path}.body.fi`]: "Kirjoita meille.",
      "pages.1.slug.fi": "meistä",
      "pages.0.sections.0.heading.en": "We build kitchens that last",
      "pages.0.sections.0.emphasis.en": "that endure",
      "pages.0.sections.0.heading.fi": "Rakennamme kestäviä keittiöitä",
      "pages.0.sections.0.emphasis.fi": "keittiöitä",
    });
    output.translations.push({ path: "pages.0.title.fi", text: "Toinen", note: "" }, { path: "pages.9.title.fi", text: "Ei", note: "" });
    output.translations = output.translations.filter((t) => t.path !== "pages.0.seo.title.en");
    const result = normalizeTranslations(output, plan, { id: "spec-1", version: 2, spec: s });
    const reasons = Object.fromEntries(result.dropped.map((d) => [d.path, d.reason]));
    expect(reasons["pages.0.title.fi"]).toBe("It is 81 characters; the field takes 80.");
    expect(reasons[`${path}.body.fi`]).toMatch(/lost or added a name, email address or phone number/);
    expect(reasons["pages.1.slug.fi"]).toMatch(/lower-case/);
    expect(reasons["pages.0.sections.0.emphasis.en"]).toBe("The words to set apart are not the end of the translated heading.");
    expect(result.suggestions.map((x) => x.path)).toContain("pages.0.sections.0.emphasis.fi");
    // A second answer for the same text and one for a text not asked for are ignored; one not answered is counted.
    expect(result.suggestions.some((x) => x.path === "pages.9.title.fi")).toBe(false);
    expect(result.unanswered).toBe(1);
    expect(result.suggestions.length + result.dropped.length).toBe(plan.input.texts.length - 1);
  });

  it("asks a person to check a translation whose numbers differ, and keeps the model's note", () => {
    const s = spec();
    s.pages[0].sections[0] = { ...s.pages[0].sections[0], subheading: { sv: "Sedan 1998, över 1 500 kök." } } as SiteSpec["pages"][number]["sections"][number];
    const plan = buildTranslatePlan(s, CLIENT);
    const output = answer(plan, { "pages.0.sections.0.subheading.en": "Since 1998, over 1,500 kitchens.", "pages.0.sections.0.subheading.fi": "Vuodesta 1989, yli 1 500 keittiötä." });
    output.translations.find((t) => t.path === "pages.0.title.fi")!.note = "Kept the business name as it is.";
    const byPath = new Map(normalizeTranslations(output, plan, { id: "spec-1", version: 2, spec: s }).suggestions.map((x) => [x.path, x]));
    expect(byPath.get("pages.0.sections.0.subheading.en")?.note).toBe("");
    expect(byPath.get("pages.0.sections.0.subheading.fi")?.note).toBe("Check the numbers: the original has 1500 1998.");
    expect(byPath.get("pages.0.title.fi")?.note).toBe("Kept the business name as it is.");
  });
});

describe("taking translations", () => {
  it("fills only empty fields whose original is unchanged, so a text the studio wrote is never overwritten", () => {
    const s = spec();
    const plan = buildTranslatePlan(s, CLIENT);
    const { suggestions } = normalizeTranslations(answer(plan), plan, { id: "spec-1", version: 2, spec: s });
    const title = suggestions.find((x) => x.path === "pages.0.title.fi")!;
    const seo = suggestions.find((x) => x.path === "pages.0.seo.title.fi")!;
    const heading = suggestions.find((x) => x.path === "pages.0.sections.0.heading.en")!;

    const now = structuredClone(s);
    (now.pages[0].title as Record<string, string>).fi = "Studion oma otsikko";
    (now.pages[0].seo.title as Record<string, string>).sv = "Ny söktitel";
    const outcome = applyTranslations(now, [title, seo, heading]);
    expect(outcome).toEqual({ taken: 1, writtenSince: 1, changedSince: 1 });
    expect(now.pages[0].title.fi).toBe("Studion oma otsikko");
    expect(now.pages[0].seo.title.fi).toBeUndefined();
    expect(now.pages[0].sections[0]).toMatchObject({ heading: { en: heading.text } });
    expect(missingTranslations(now, "en")).not.toContain("pages.0.sections.0.heading");
  });
});
