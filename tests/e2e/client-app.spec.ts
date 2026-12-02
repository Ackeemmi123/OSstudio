import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { SupabaseRepository } from "@/lib/data/supabase-repository";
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
async function publishedBakery() {
  const { studioA, owner } = fixture();
  const repository = new SupabaseRepository({ client: await signedInClient(owner), studioId: studioA, user: { id: owner.id, email: owner.email }, fetch: appFetch });
  await repository.load();
  const client = await repository.createClient({ name: `Leipomo Rantala (TEST) ${randomUUID().slice(0, 5)}` });
  const project = await repository.createProject(client.id, { name: "Website", projectType: "website" });
  const spec = companySpecInTwoLanguages();
  spec.assets = [];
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

  // The client, on a phone: signs in with her e-mail and a new code.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-GB", baseURL: test.info().project.use.baseURL });
  const app = await phone.newPage();
  await app.goto("/app");
  await expect(app.getByRole("heading", { name: "Sign in" })).toBeVisible();
  const before = lastMail(email)!.text;
  await app.getByLabel("E-mail").fill(email);
  await app.getByRole("button", { name: "Send the code" }).click();
  await expect(app.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  await expect.poll(() => lastMail(email)?.text ?? before).not.toBe(before);
  const code = lastMail(email)!.text.match(/\b\d{6}\b/)![0];
  await app.getByLabel("Code").fill(code);
  await app.getByRole("button", { name: "Sign in" }).click();

  // Home: the site is up, with the hours its own text gives.
  await expect(app.getByText("Your site is up")).toBeVisible();
  await expect(app.getByText("Mån–fre 8–16")).toBeVisible();

  // Opening hours: the week starts from what the site says. Tuesday opens at 9 from now on.
  await app.getByRole("link", { name: "Opening hours" }).click();
  await expect(app.locator("#tue_open")).toHaveValue("08:00");
  await expect(app.locator('input[name="sat_closed"]')).toBeChecked();
  await app.locator("#tue_open").fill("09:00");
  await app.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(app).toHaveURL(/\/app\?done=published$/, { timeout: 90_000 });
  await expect(app.getByText("Published. Your site shows the new opening hours.")).toBeVisible();
  await expect(app.getByText("Remember Google too")).toBeVisible();

  // The built site shows the new hours in Swedish and in Finnish, and no longer the old text.
  expect(publishedPage(bakery.hostingProject, "kontakt/index.html")).toContain("<dt>Tis</dt><dd>9–16</dd>");
  expect(publishedPage(bakery.hostingProject, "kontakt/index.html")).toContain("<dt>Lör–Sön</dt><dd>stängt</dd>");
  expect(publishedPage(bakery.hostingProject, "fi/yhteystiedot/index.html")).toContain("<dt>Ti</dt><dd>9–16</dd>");
  expect(publishedPage(bakery.hostingProject, "fi/yhteystiedot/index.html")).toContain("<dt>La–Su</dt><dd>suljettu</dd>");
  expect(publishedPage(bakery.hostingProject, "index.html")).toContain("Tis 9–16");

  // Undo: the old hours are back, built from the spec's own text again.
  await app.getByRole("button", { name: "Undo" }).click();
  await expect(app).toHaveURL(/\/app\?done=undone$/, { timeout: 90_000 });
  await expect(app.getByText("Undone. Your site shows the earlier opening hours again.")).toBeVisible();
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

test("the client app says the same to an address it does not know, and nothing without a session", async ({ page }) => {
  await page.goto("/app");
  await page.getByLabel("E-mail").fill(`nobody-${randomUUID().slice(0, 8)}@client-app.test`);
  await page.getByRole("button", { name: "Send the code" }).click();
  await expect(page.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  await page.getByLabel("Code").fill("123456");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("The code was not right");
  await page.goto("/app/hours");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  // fixture() seeds this file's studio; this test needs none of it.
  expect(fixture().studioA).toBeTruthy();
});
