import { describe, expect, it } from "vitest";
import { build } from "../../../design-systems/services";
import { siteContent } from "../../../design-systems/services/content";
import { pageChecks } from "@/server/site-builds/build";
import { siteSpecSchema } from "./schema";
import { companySpec } from "./test-helpers";
import { servicesContent } from "./to-services";

/**
 * A built site is served at /s/<token>/ on Studio OS's own origin, where a signed-in
 * member's session lives. A link a page holds must never run script there.
 */
const P = { prototype: { madeBy: "Axivo" } } as const;
const BAD = ["javascript:alert(document.domain)", "JavaScript:void(0)", "java\tscript:alert(1)", "data:text/html,<p>x</p>", "vbscript:msgbox(1)"];

function withBook(href: string) {
  const spec = companySpec();
  spec.brand.concept = { signature: "books" };
  spec.signature = {
    books: {
      label: { sv: "Verk" },
      heading: { sv: "Huvudverk" },
      items: [
        { title: { sv: "Första boken" }, detail: { sv: "Förlag, 2 uppl." }, year: "2014", href },
        { title: { sv: "Andra boken" }, detail: { sv: "Förlag" }, year: "2020" },
      ],
    },
  };
  return spec;
}

describe("links on a built page", () => {
  it("takes a book's web address only when it is http or https", () => {
    expect(siteSpecSchema.shape.signature.safeParse(withBook("https://example.fi/bok").signature).success).toBe(true);
    for (const href of BAD) expect(siteSpecSchema.shape.signature.safeParse(withBook(href).signature).success, href).toBe(false);
  });

  it("keeps the design's own content check to http and https links too", () => {
    const ok = servicesContent(withBook("https://example.fi/bok"), {}, P);
    if (!ok.ok) throw new Error(ok.missing.join(" "));
    expect(siteContent.safeParse(ok.content).success).toBe(true);
    const book = ok.content.signature?.books?.items[0];
    for (const href of BAD) {
      const content = structuredClone(ok.content);
      content.signature!.books!.items[0] = { ...book!, href };
      expect(siteContent.safeParse(content).success, href).toBe(false);
    }
  });

  it("refuses to store a page whose link would run script, whichever design wrote it", () => {
    const ok = servicesContent(withBook("https://example.fi/bok"), {}, P);
    if (!ok.ok) throw new Error(ok.missing.join(" "));
    const home = build({ content: ok.content, design: ok.design }).find((f) => f.path === "index.html")!.text;
    expect(home).toContain('href="https://example.fi/bok"');
    expect(pageChecks(home, "index.html").filter((c) => c.level === "error")).toEqual([]);
    for (const page of [
      '<a href="javascript:alert(1)">x</a>',
      "<a href=' JAVASCRIPT:alert(1)'>x</a>",
      '<a href="java\tscript:alert(1)">x</a>',
      '<a href="&#106;avascript:alert(1)">x</a>',
      '<form action="javascript:alert(1)"></form>',
      '<iframe src="data:text/html,x"></iframe>',
      '<a href="vbscript:x">x</a>',
    ]) {
      expect(pageChecks(`<h1>Hej</h1>${page}`, "index.html").map((c) => c.message), page).toContain("index.html has a link that would run script.");
    }
    expect(pageChecks('<a href="mailto:info@example.fi">e</a><a href="tel:+358400000000">t</a><a href="/kontakt/">k</a><img src="img/a.webp" alt="A">', "index.html")).toEqual([]);
  });
});
