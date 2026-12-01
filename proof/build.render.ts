import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { it } from "vitest";
import { build as buildAssociation } from "../design-systems/association";
import { build, FONT_FILES } from "../design-systems/services";
import { SITES } from "./sites";
import { SHOP_SITES } from "./sites/kajo";
import { ASSOCIATION_SITES } from "./sites/association";
import { LANGUAGE_SITES, STRESS_SITES } from "./sites/stress";

/**
 * Writes each invented firm's site to proof/out/<name>, as a hosting service
 * would receive it. Run with `npm run proof:build`.
 */
const here = path.dirname(fileURLToPath(import.meta.url));

/** `fonts`: the company design's own font files. The association design uses the visitor's, and has none. */
function write(name: string, files: { path: string; text: string }[], fonts = true) {
  const out = path.join(here, "out", name);
  rmSync(out, { recursive: true, force: true });
  for (const file of files) {
    const target = path.join(out, file.path);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, file.text);
  }
  if (!fonts) return;
  mkdirSync(path.join(out, "fonts"), { recursive: true });
  for (const font of FONT_FILES) copyFileSync(path.join(here, "../design-systems/services/fonts", font), path.join(out, "fonts", font));
}

it("builds every site", () => {
  for (const [name, { site, brief }] of Object.entries(SITES)) {
    write(name, build(site));
    writeFileSync(path.join(here, "out", `${name}.facts.json`), JSON.stringify(brief.confirmedFacts));
  }
  for (const [name, site] of Object.entries(STRESS_SITES)) write(`stress-${name}`, build(site));
  // A site in several languages: every language's files in the one folder, the main language's at its top.
  for (const [name, sites] of Object.entries(LANGUAGE_SITES)) write(`stress-${name}`, sites.flatMap((site) => build(site)));
  // A shop: its pages and its own drawn pictures, with nothing loaded from outside.
  for (const [name, { site, files }] of Object.entries(SHOP_SITES)) write(name, [...build(site), ...files]);
  // The association design's own proof: built from a website spec, its pictures by address.
  for (const [name, { spec, options }] of Object.entries(ASSOCIATION_SITES)) write(name, buildAssociation(spec, options), false);
});
