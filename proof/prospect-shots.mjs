// Screenshots of the three TEST drafts that `npm run proof:prospects` builds, from the files on disk.
// Uses the machine's own Chrome, like proof/qa; every request to the web is refused.
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

const out = resolve(process.argv[2] ?? "proof/out/prospects");
const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
for (const slug of ["ruiskukka", "strandvik", "ledgerline"]) {
  for (const [name, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
    await page.route(/^https?:/, (route) => route.abort());
    await page.goto(`file://${join(out, slug, "index.html")}`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, `${slug}-${name}.png`), fullPage: name === "desktop" });
    await page.close();
  }
}
await browser.close();
console.log(`Screenshots in ${out}`);
