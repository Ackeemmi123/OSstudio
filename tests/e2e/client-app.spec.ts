import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { SupabaseRepository } from "@/lib/data/supabase-repository";
import { pngImage } from "@/lib/site-assets/test-images";
import { companySpecInTwoLanguages } from "@/lib/site-spec/test-helpers";
import { signIn } from "./helpers";
import { appFetch, fixture, localSupabase, signedInClient } from "./supabase";

/**
 * The client app, end to end: a studio owner turns it on for a TEST client
 * with a published site and invites the client's owner; she signs in on a
 * phone with the e-mailed code, changes Tuesday's hours and publishes; the
 * built site shows the new hours in Swedish and Finnish; she undoes it and
 * the old hours are back.
 *
 * The test server (scripts/e2e-server.mjs) writes sign-in e-mails and
 * published sites to tests/e2e/.state/client-app instead of the mail
 * service and the hosting, which is where this reads them.
 */
const FOLDER = path.join(__dirname, ".state", "client-app");

function lastMail(to: string): { subject: string; text: string } | null {
  const folder = path.join(FOLDER, "mail");
  if (!existsSync(folder)) return null;
  const mails = readdirSync(folder).sort().map((file) => JSON.parse(readFileSync(path.join(folder, file), "utf8")) as { to: string; subject: string; text: string });
  return mails.filter((mail) => mail.to === to).pop() ?? null;
}

/** A page of the site as it was last put on the test hosting for this hosting project. */
function publishedPage(hostingProject: string, file: string): string {
  const sites = path.join(FOLDER, "sites");
  const deployments = readdirSync(sites).filter((name) => name.startsWith("dpl_") && existsSync(path.join(sites, name, ".project")) && readFileSync(path.join(sites, name, ".project"), "utf8") === hostingProject);
  const newest = deployments.map((name) => ({ name, at: Number(readFileSync(path.join(sites, name, ".at"), "utf8")) })).sort((a, b) => a.at - b.at).pop();
  if (!newest) throw new Error(`Nothing was published to ${hostingProject}.`);
  return readFileSync(path.join(sites, newest.name, file), "utf8");
}

/** Leipomo Rantala (TEST): a company site in Swedish and Finnish, published, whose spec says "Mån–fre 8–16". */
async function publishedBakery(industry?: "cafe_restaurant") {
  const { studioA, owner } = fixture();
  const repository = new SupabaseRepository({ client: await signedInClient(owner), studioId: studioA, user: { id: owner.id, email: owner.email }, fetch: appFetch });
  await repository.load();
  const client = await repository.createClient({ name: `Leipomo Rantala (TEST) ${randomUUID().slice(0, 5)}` });
  const project = await repository.createProject(client.id, { name: "Website", projectType: "website" });
  const spec = companySpecInTwoLanguages();
  spec.assets = [];
  if (industry) spec.strategy.industry = industry;
  for (const section of spec.pages.flatMap((page) => page.sections)) {
    if ("mediaAssetId" in section) delete section.mediaAssetId;
    if (section.kind === "contact") section.hours = { sv: "Mån–fre 8–16\nLör–Sön stängt", fi: "Ma–Pe 8–16\nLa–Su suljettu" };
  }
  const saved = await repository.saveSiteSpecDraft(await repository.startSiteSpec(project.id), spec);
  const { url, serviceKey } = localSupabase();
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const hostingProject = `prj_${randomUUID().slice(0, 8)}`;
  const { error } = await admin.rpc("record_site_publication", {
    p_publication: {
      id: randomUUID(), studio_id: studioA, client_id: client.id, project_id: project.id, spec_id: saved.id, spec_version: saved.version, approved_build_id: null,
      hosting_project: hostingProject, deployment_id: `dpl_${randomUUID().slice(0, 8)}`, deployment_url: "https://leipomo-rantala.example.test", domain: "",
      form_key: randomUUID().replace(/-/g, ""), form_recipient: "kontakt@example.test", site_name: "Leipomo Rantala (TEST)", published_by: { kind: "human", name: owner.name, userId: owner.id },
    },
  });
  if (error) throw new Error(error.message);
  return { clientId: client.id, clientName: client.name, hostingProject };
}

test("a client changes Tuesday's hours on her phone, the site shows them in both languages, and she undoes it", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { owner } = fixture();
  const bakery = await publishedBakery();
  const email = `riitta-${randomUUID().slice(0, 8)}@client-app.test`;

  // Studio OS: an owner turns the client app on for the client and invites the client's owner.
  await signIn(page, owner);
  await page.goto(`/clients/${bakery.clientId}`);
  const section = page.getByTestId("client-app");
  await expect(section.getByTestId("client-app-status")).toHaveText("The client app is off for this client.");
  await section.getByRole("button", { name: "Turn on" }).click();
  await expect(section.getByTestId("client-app-status")).toHaveText("The client app is on for this client.");
  await section.getByLabel("The client's owner (e-mail)").fill(email);
  await section.getByRole("button", { name: "Invite by e-mail" }).click();
  // The address shows in the users list and again in the change log ("invited …"): look in the list.
  await expect(section.getByRole("list", { name: "The client's users" }).getByText(email)).toBeVisible();
  await expect.poll(() => lastMail(email)?.subject ?? "").toMatch(/\d{6}/);

  // The client, on a phone: signs in with her e-mail and the code of the invitation.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-GB", baseURL: test.info().project.use.baseURL });
  const app = await phone.newPage();
  await app.goto("/app");
  await expect(app.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await app.getByLabel("E-mail").fill(email);
  await app.getByRole("button", { name: "Send the code" }).click();
  await expect(app.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  // Asking again while the invitation's code is good gives that same code, and no second e-mail within the minute:
  // so the new-code button sleeps for that minute and says how long.
  await expect(app.getByRole("button", { name: /^You can ask for a new code in \d+ s$/ })).toBeDisabled();
  await expect(app.getByText("No code yet? Check your spam folder too.")).toBeVisible();
  const code = lastMail(email)!.text.match(/\b\d{6}\b/)![0];
  // Six digits sign in by themselves, as when the phone fills the code in from the e-mail.
  await app.getByLabel("Code").fill(code);

  // Home: the site is up, with the hours its own text gives.
  await expect(app.getByText("Your site is up")).toBeVisible();
  await expect(app.getByText("Mån–fre 8–16")).toBeVisible();

  // Opening hours: the week starts from what the site says. Tuesday opens at 9 from now on.
  await app.getByRole("link", { name: "Opening hours" }).click();
  await expect(app.locator("#tue_open")).toHaveValue("08:00");
  await expect(app.locator('input[name="sat_closed"]')).toBeChecked();
  // The bottom bar waits for a change, then says how many there are (the page's script, in Chromium and in WebKit).
  await expect(app.getByRole("button", { name: "Publish the changes" })).toBeDisabled();
  await app.locator("#tue_open").fill("09:00");
  // No connection: the bar's button waits, and the page says the change stays here. Back online, it wakes again.
  await phone.setOffline(true);
  await expect(app.getByText("No connection. Your changes stay on this page. Publish them when the connection is back.")).toBeVisible();
  await expect(app.getByRole("button", { name: "Publish 1 change" })).toBeDisabled();
  await phone.setOffline(false);
  await expect(app.getByText(/^No connection/)).toHaveCount(0);
  await app.getByRole("button", { name: "Publish 1 change" }).click();
  // Answered at once with the status screen, which follows the publish by itself to its end.
  await expect(app).toHaveURL(/\/app\/publish\?from=hours&t=\d+&after=\d+$/);
  await expect(app.getByRole("heading", { name: /^Live at \d{2}:\d{2}$/ })).toBeVisible({ timeout: 90_000 });
  await expect(app.getByText("Your site shows the change now.", { exact: true })).toBeVisible();
  await expect(app.getByRole("link", { name: "View the site" })).toBeVisible();
  await expect(app.getByText("Remember Google too")).toBeVisible();

  // The built site shows the new hours in Swedish and in Finnish, and no longer the old text.
  expect(publishedPage(bakery.hostingProject, "kontakt/index.html")).toContain("<dt>Tis</dt><dd>9–16</dd>");
  expect(publishedPage(bakery.hostingProject, "kontakt/index.html")).toContain("<dt>Lör–Sön</dt><dd>stängt</dd>");
  expect(publishedPage(bakery.hostingProject, "fi/yhteystiedot/index.html")).toContain("<dt>Ti</dt><dd>9–16</dd>");
  expect(publishedPage(bakery.hostingProject, "fi/yhteystiedot/index.html")).toContain("<dt>La–Su</dt><dd>suljettu</dd>");
  expect(publishedPage(bakery.hostingProject, "index.html")).toContain("Tis 9–16");

  // Undo, right at the end of the publish: the old hours are back, built from the spec's own text again.
  await app.getByRole("button", { name: "Undo" }).click();
  await expect(app).toHaveURL(/\/app\/publish\?from=undo&t=\d+&after=\d+$/);
  await expect(app.getByRole("heading", { name: /^Live at \d{2}:\d{2}$/ })).toBeVisible({ timeout: 90_000 });
  await expect(app.getByText("Your site shows the earlier version again.", { exact: true })).toBeVisible();
  await expect(app.getByRole("button", { name: "Undo" })).toHaveCount(0);
  expect(publishedPage(bakery.hostingProject, "kontakt/index.html")).toContain("<dt>Mån–fre</dt><dd>8–16</dd>");
  expect(publishedPage(bakery.hostingProject, "kontakt/index.html")).not.toContain("9–16");
  expect(publishedPage(bakery.hostingProject, "fi/yhteystiedot/index.html")).toContain("<dt>Ma–Pe</dt><dd>8–16</dd>");
  await phone.close();

  // Studio OS shows both in the client's change log.
  await page.reload();
  const log = page.getByTestId("client-app-log");
  await expect(log.getByText(/Undid the latest change/)).toBeVisible();
  await expect(log.getByText(/Published new opening hours: Mon 8–16 · Tue 9–16 · Wed–Fri 8–16 · Sat–Sun closed/)).toBeVisible();
});

test("a client adds an offer with a photo, sees the translation, publishes, shares and undoes it", async ({ browser }) => {
  test.setTimeout(180_000);
  const { owner, studioA } = fixture();
  const bakery = await publishedBakery();
  const email = `riitta-${randomUUID().slice(0, 8)}@client-app.test`;
  // The studio's owner turns the client app on and invites the client's owner (the screens for this are walked in the test above).
  const asOwner = await signedInClient(owner);
  expect((await asOwner.rpc("set_client_app", { p_client: bakery.clientId, p_enabled: true })).error).toBeNull();
  expect((await asOwner.rpc("invite_client_owner", { p_client: bakery.clientId, p_email: email })).error).toBeNull();
  expect(studioA).toBeTruthy();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-GB", baseURL: test.info().project.use.baseURL });
  const app = await phone.newPage();
  await app.goto("/app");
  await app.getByLabel("E-mail").fill(email);
  await app.getByRole("button", { name: "Send the code" }).click();
  await expect.poll(() => lastMail(email)?.text ?? "").toMatch(/\b\d{6}\b/);
  await app.getByLabel("Code").fill(lastMail(email)!.text.match(/\b\d{6}\b/)![0]);
  await expect(app.getByText("Your site is up")).toBeVisible();

  // Offers: the site is in Swedish and Finnish and the app in English, so she writes in the site's main language.
  await app.getByRole("link", { name: "Offers and news" }).click();
  await expect(app.getByRole("heading", { name: "Offers and news", level: 1 })).toBeVisible();
  await expect(app.getByText("Write in Swedish.")).toBeVisible();
  await app.getByLabel("Title").fill("Lussekatter hela veckan");
  await app.getByLabel("Short text").fill("Nybakade varje morgon.");
  // Her sign-in ends before she sends it (here its cookie is gone). What she typed is kept on the phone, the sign-in
  // page says so, and once she is signed in again Home takes her back to the form with it. Nothing is published.
  const firstCode = lastMail(email)!.text.match(/\b\d{6}\b/)![0];
  await phone.clearCookies();
  await app.getByRole("button", { name: "Translate and preview" }).click();
  await expect(app.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(app.getByText("Sign in again. What you wrote is kept on this phone.")).toBeVisible();
  await app.getByLabel("E-mail").fill(email);
  await app.getByRole("button", { name: "Send the code" }).click();
  await expect(app.getByText("Sign in again. What you wrote is kept on this phone.")).toBeVisible();
  await expect.poll(() => lastMail(email)?.text.match(/\b\d{6}\b/)?.[0]).not.toBe(firstCode);
  await app.getByLabel("Code").fill(lastMail(email)!.text.match(/\b\d{6}\b/)![0]);
  await expect(app.getByText("Your change is waiting")).toBeVisible();
  await app.getByRole("button", { name: "Continue where you were" }).click();
  await expect(app.getByLabel("Title")).toHaveValue("Lussekatter hela veckan");
  await expect(app.getByLabel("Short text")).toHaveValue("Nybakade varje morgon.");
  expect(publishedPageOrEmpty(bakery.hostingProject, "index.html")).not.toContain("Lussekatter");
  // Gone from the phone once a signed-in screen has it, so Home will not offer it again. She goes on with the photo.
  expect(await app.evaluate(() => localStorage.getItem("client-app-draft"))).toBeNull();
  await app.locator('input[type="file"]').setInputFiles({ name: "lussekatter.png", mimeType: "image/png", buffer: Buffer.from(pngImage(640, 480)) });
  await app.getByLabel("What does the photo show?").fill("Lussekatter på en plåt");
  await app.getByLabel("I have the right to use this photo, and the people in it agreed.").check();
  await app.getByRole("button", { name: "Translate and preview" }).click();

  // The translation is shown before anything is published (the test provider writes the language's name in front).
  await expect(app.getByRole("heading", { name: "Check before publishing" })).toBeVisible();
  await expect(app.getByText("Translation: Finnish")).toBeVisible();
  await expect(app.getByText("Finnish: Lussekatter hela veckan")).toBeVisible();
  expect(publishedPageOrEmpty(bakery.hostingProject, "index.html")).not.toContain("Lussekatter");
  // The preview is its own step: the way back to the form is at the top, and the one action is at the bottom.
  await expect(app.getByRole("button", { name: "Change the text" })).toBeVisible();
  await app.getByRole("button", { name: "Looks good, publish", exact: true }).click();
  await expect(app).toHaveURL(/\/app\/publish\?from=offers%2Fpublish&t=\d+&after=\d+&id=[0-9a-f-]{36}&share=1$/);
  await expect(app.getByRole("heading", { name: /^Live at \d{2}:\d{2}$/ })).toBeVisible({ timeout: 90_000 });
  // Share comes once the offer is live.
  await app.getByRole("link", { name: "Share it on social media too" }).click();
  await expect(app).toHaveURL(/\/app\/offers\?done=published&share=[0-9a-f-]{36}$/);
  await expect(app.getByText("Published. It now shows on your site's home page.")).toBeVisible();

  // The built site shows it in Swedish and in Finnish, with the photo and its description.
  expect(publishedPage(bakery.hostingProject, "index.html")).toContain("Lussekatter hela veckan");
  expect(publishedPage(bakery.hostingProject, "index.html")).toContain('alt="Lussekatter på en plåt"');
  expect(publishedPage(bakery.hostingProject, "fi/index.html")).toContain("Finnish: Lussekatter hela veckan");
  expect(publishedPage(bakery.hostingProject, "fi/index.html")).toContain('alt="Finnish: Lussekatter på en plåt"');

  // Share: the text and the link are ready. This browser has no share sheet, so the fallback shows.
  await expect(app.getByRole("heading", { name: "Share it on social media too" })).toBeVisible();
  await expect(app.locator("#share-text")).toHaveValue(/Lussekatter hela veckan\nNybakade varje morgon\.\nhttps:\/\/leipomo-rantala\.example\.test/);
  const hasShareSheet = await app.evaluate(() => typeof navigator.share === "function");
  if (hasShareSheet) await expect(app.getByRole("button", { name: "Share", exact: true })).toBeVisible();
  else {
    await expect(app.getByRole("button", { name: "Share", exact: true })).toBeHidden();
    await expect(app.getByRole("button", { name: "Copy the text" })).toBeVisible();
    await expect(app.getByRole("link", { name: "Link to your site" })).toBeVisible();
  }
  // With a share sheet, the button opens it with the text, the link and the photo.
  await app.addInitScript(() => {
    const seen = window as unknown as { shared?: { text?: string; url?: string; files?: number } };
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    Object.defineProperty(navigator, "share", { configurable: true, value: async (data: ShareData) => void (seen.shared = { text: data.text, url: data.url, files: data.files?.length ?? 0 }) });
  });
  // The photo is fetched when the page opens, so the sheet can take it at the tap.
  const photoFetched = app.waitForResponse((response) => response.url().includes("/app/photo/") && response.ok());
  await app.reload();
  await photoFetched;
  await expect(app.getByRole("button", { name: "Share", exact: true })).toBeVisible();
  await app.getByRole("button", { name: "Share", exact: true }).click();
  await expect.poll(() => app.evaluate(() => (window as unknown as { shared?: { text?: string } }).shared?.text ?? "")).toBe("Lussekatter hela veckan\nNybakade varje morgon.");
  expect(await app.evaluate(() => (window as unknown as { shared?: { url?: string } }).shared?.url)).toBe("https://leipomo-rantala.example.test");

  // Undo, from Home: the offer is off the site again.
  await app.goto("/app");
  await expect(app.getByText("The offers were changed")).toBeVisible();
  await app.getByRole("button", { name: "Undo" }).click();
  await expect(app).toHaveURL(/\/app\/publish\?from=undo&t=\d+&after=\d+$/);
  await expect(app.getByRole("heading", { name: /^Live at \d{2}:\d{2}$/ })).toBeVisible({ timeout: 90_000 });
  expect(publishedPage(bakery.hostingProject, "index.html")).not.toContain("Lussekatter");
  expect(publishedPage(bakery.hostingProject, "fi/index.html")).not.toContain("Lussekatter");
  await phone.close();
});

/** Every page of the site as it was last put on the test hosting, under a folder ("" for the main language, "fi/" for Finnish). */
function publishedPages(hostingProject: string, folder: "" | "fi/"): string {
  const sites = path.join(FOLDER, "sites");
  const deployments = readdirSync(sites).filter((name) => name.startsWith("dpl_") && existsSync(path.join(sites, name, ".project")) && readFileSync(path.join(sites, name, ".project"), "utf8") === hostingProject);
  const newest = deployments.map((name) => ({ name, at: Number(readFileSync(path.join(sites, name, ".at"), "utf8")) })).sort((a, b) => a.at - b.at).pop();
  if (!newest) return "";
  const root = path.join(sites, newest.name);
  const files = (readdirSync(root, { recursive: true }) as string[]).filter((file) => file.endsWith(".html") && (folder ? file.startsWith(folder) : !file.startsWith("fi/")));
  return files.map((file) => readFileSync(path.join(root, file), "utf8")).join("\n");
}

test("a café writes today's lunch, sees the translation, publishes it in both languages and undoes it", async ({ browser }) => {
  test.setTimeout(180_000);
  const { owner } = fixture();
  const cafe = await publishedBakery("cafe_restaurant");
  const email = `kaisa-${randomUUID().slice(0, 8)}@client-app.test`;
  const asOwner = await signedInClient(owner);
  expect((await asOwner.rpc("set_client_app", { p_client: cafe.clientId, p_enabled: true })).error).toBeNull();
  expect((await asOwner.rpc("invite_client_owner", { p_client: cafe.clientId, p_email: email })).error).toBeNull();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-GB", baseURL: test.info().project.use.baseURL });
  const app = await phone.newPage();
  await app.goto("/app");
  await app.getByLabel("E-mail").fill(email);
  await app.getByRole("button", { name: "Send the code" }).click();
  await expect.poll(() => lastMail(email)?.text ?? "").toMatch(/\b\d{6}\b/);
  await app.getByLabel("Code").fill(lastMail(email)!.text.match(/\b\d{6}\b/)![0]);
  await expect(app.getByText("Your site is up")).toBeVisible();

  // The lunch menu is there for a café. She writes today's dishes in the site's main language, one per line.
  await app.getByRole("link", { name: "Lunch menu" }).click();
  await expect(app.getByRole("heading", { name: "Lunch menu", level: 1 })).toBeVisible();
  await expect(app.getByText("Write in: Swedish.")).toBeVisible();
  await app.locator('textarea[name^="day_"]').first().fill("Laxsoppa L, G 12,90\nVegetarisk lasagne");
  await app.getByRole("button", { name: "Translate and preview" }).click();

  // The translation is shown before anything is published (the test provider writes the language's name in front).
  await expect(app.getByRole("heading", { name: "Check before publishing" })).toBeVisible();
  await expect(app.getByText(/Finnish: Laxsoppa/).first()).toBeVisible();
  expect(publishedPages(cafe.hostingProject, "")).not.toContain("Laxsoppa");
  // The diet marks are chips that say what each means, in the app's language.
  await expect(app.locator(".chip").first()).toHaveText("L lactose-free");
  await app.getByRole("button", { name: "Looks good, publish", exact: true }).click();
  await expect(app).toHaveURL(/\/app\/publish\?from=lunch%2Fpublish&t=\d+&after=\d+&share=1$/);
  await expect(app.getByRole("heading", { name: /^Live at \d{2}:\d{2}$/ })).toBeVisible({ timeout: 90_000 });
  await app.getByRole("link", { name: "Share it on social media too" }).click();
  await expect(app.getByText("Published. The lunch menu is now on your site.")).toBeVisible();

  // The built site shows the lunch in Swedish and in Finnish.
  expect(publishedPages(cafe.hostingProject, "")).toContain("Laxsoppa");
  expect(publishedPages(cafe.hostingProject, "")).toContain("Vegetarisk lasagne");
  expect(publishedPages(cafe.hostingProject, "fi/")).toContain("Finnish: Laxsoppa");

  // Undo, from Home: the lunch is off the site again.
  await app.goto("/app");
  await expect(app.getByText("The lunch menu was changed")).toBeVisible();
  await app.getByRole("button", { name: "Undo" }).click();
  await expect(app).toHaveURL(/\/app\/publish\?from=undo&t=\d+&after=\d+$/);
  await expect(app.getByRole("heading", { name: /^Live at \d{2}:\d{2}$/ })).toBeVisible({ timeout: 90_000 });
  expect(publishedPages(cafe.hostingProject, "")).not.toContain("Laxsoppa");
  expect(publishedPages(cafe.hostingProject, "fi/")).not.toContain("Laxsoppa");
  await phone.close();
});

/** As publishedPage, or "" while nothing has been published to the project yet. */
function publishedPageOrEmpty(hostingProject: string, file: string): string {
  try {
    return publishedPage(hostingProject, file);
  } catch {
    return "";
  }
}

test("the client app says the same to an address it does not know, and nothing without a session", async ({ page }) => {
  await page.goto("/app");
  await page.getByLabel("E-mail").fill(`nobody-${randomUUID().slice(0, 8)}@client-app.test`);
  await page.getByRole("button", { name: "Send the code" }).click();
  await expect(page.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  await page.getByLabel("Code").fill("123456");
  await expect(page.getByRole("alert")).toContainText("The code was not right");
  await page.goto("/app/hours");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  // fixture() seeds this file's studio; this test needs none of it.
  expect(fixture().studioA).toBeTruthy();
});
