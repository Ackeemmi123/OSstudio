/**
 * The Products screen of the client app, against a local Supabase stack,
 * through the app's own request handler: the shop's price and stock are
 * read (from fixture files, not a live shop) and shown but never changed,
 * "Sold out today" marks a product for the day, and the client's own text
 * and photo replace the product's on its page. A client without a shop has
 * no Products screen.
 */
process.env.STUDIO_AGENT_PROVIDER = "fixture";

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { todayInFinland } from "@/lib/client-app/hours";
import { META_JSON, PRODUCTS_JSON, shopSpec, TEST_SHOP_DOMAIN } from "@/lib/client-app/shopify.fixtures";
import { pngImage } from "@/lib/site-assets/test-images";
import { handleClientApp, SESSION_COOKIE } from "@/server/client-app/app";
import { clientAppStore } from "@/server/client-app/store";
import { admin, createStudio, createUser, repositoryFor, type TestUser } from "./helpers";
import { clientOwner, publishAsStudio, publishedClient, publishedPage, rows, testFolder, type TestClient } from "./client-app-helpers";
import { randomUUID } from "node:crypto";

let owner: TestUser;
let studio: string;
let shop: TestClient;
let cookie: string;
let token: string;
const origin = "https://studio.example.test";
const today = todayInFinland(new Date());

/** What the shop "answers" from now on. */
function shopSays(products: unknown, meta: unknown = META_JSON) {
  mkdirSync(path.join(testFolder, "shop"), { recursive: true });
  writeFileSync(path.join(testFolder, "shop", "products.json"), JSON.stringify(products));
  writeFileSync(path.join(testFolder, "shop", "meta.json"), JSON.stringify(meta));
}

async function app(method: "GET" | "POST", route: string, options: { cookie?: string; form?: Record<string, string | File> } = {}): Promise<Response> {
  const headers: Record<string, string> = { host: "studio.example.test", "accept-language": "sv" };
  if (options.cookie) headers.cookie = options.cookie;
  let body: FormData | undefined;
  if (method === "POST") {
    headers.origin = origin;
    body = new FormData();
    for (const [name, value] of Object.entries(options.form ?? {})) body.append(name, value);
  }
  const [pathname] = route.split("?");
  // A publish's build and hosting run after the answer (Next's after()); the test looks once they are done.
  const pending: Promise<unknown>[] = [];
  const response = await handleClientApp(new Request(`${origin}/app${route ? `/${route}` : ""}`, { method, headers, body }), pathname.split("/").filter(Boolean), { enabled: true, store: clientAppStore(), now: () => new Date(), nonce: "test-nonce", later: (work) => void pending.push(work()) });
  await Promise.all(pending);
  return response;
}
const state = async () => (await admin.rpc("client_app_state", { p_token: token })).data as { products: Record<string, { soldOutOn?: string; photo?: string; words?: Record<string, { text?: string; alt?: string }> }>; shopRead: { variants: Record<string, { price: number; available: boolean }> } | null };

beforeAll(async () => {
  owner = await createUser("products-owner");
  studio = await createStudio(owner, "Client products test");
  // Leipomo Rantala (TEST) with a shop on Shopify, in Swedish.
  const repository = repositoryFor(owner, studio);
  await repository.load();
  const client = await repository.createClient({ name: "Leipomo Rantala (TEST)" });
  const project = await repository.createProject(client.id, { name: "Website", projectType: "website" });
  const saved = await repository.saveSiteSpecDraft(await repository.startSiteSpec(project.id), shopSpec());
  const hostingProject = `prj_${randomUUID().slice(0, 8)}`;
  const publicationId = await publishAsStudio({ clientId: client.id, projectId: project.id, specId: saved.id, specVersion: saved.version, hostingProject }, owner, studio);
  expect((await owner.client.rpc("set_client_app", { p_client: client.id, p_enabled: true })).error).toBeNull();
  shop = { clientId: client.id, projectId: project.id, specId: saved.id, specVersion: saved.version, publicationId, hostingProject };
  token = (await clientOwner(owner, shop)).token;
  cookie = `${SESSION_COOKIE}=${token}`;
  shopSays(PRODUCTS_JSON);
});

describe("the Products screen", () => {
  it("is only for a client whose site has a shop", async () => {
    const plain = await publishedClient(owner, studio, "Axivo (TEST)");
    const plainCookie = `${SESSION_COOKIE}=${(await clientOwner(owner, plain)).token}`;
    expect((await app("GET", "products", { cookie: plainCookie })).status).toBe(404);
    expect(await (await app("GET", "", { cookie: plainCookie })).text()).not.toContain('href="/app/products"');
    expect((await app("POST", "products/sold-out", { cookie: plainCookie, form: { id: "p1" } })).status).toBe(404);
    expect(await (await app("GET", "", { cookie })).text()).toContain('href="/app/products"');
    expect(await (await app("GET", "products")).text()).toContain("Logga in");
  });

  it("shows the shop's own price and stock, read when the screen opens, and offers no way to change them", async () => {
    const page = await (await app("GET", "products", { cookie })).text();
    expect(page).toContain("Morgonkaffe (TEST)");
    expect(page).toContain("10,50 € · i lager");
    expect(page).toContain("19,00 € · slut i Shopify");
    expect(page).toContain("Pris och lager kommer från Shopify.");
    expect(page).not.toMatch(/name="(price|amount|stock|available)"/);
    expect((await state()).shopRead!.variants).toEqual({ "1001": { price: 1050, available: true }, "2001": { price: 1900, available: false }, "3001": { price: 2500, available: true } });
    // A price or stock sent by hand is not a field anything reads.
    const forged = await app("POST", "products/sold-out", { cookie, form: { id: "p2", price: "1", available: "true", soldOutOn: "2099-01-01" } });
    expect(forged.status).toBe(303);
    expect((await state()).products).toEqual({ p2: { soldOutOn: today } });
    expect((await state()).shopRead!.variants["2001"]).toEqual({ price: 1900, available: false });
    expect((await app("POST", "products/back", { cookie, form: { id: "p2" } })).status).toBe(303);
  });

  it("marks a product sold out for today on the site, with the shop's price, and takes the mark back", async () => {
    const marked = await app("POST", "products/sold-out", { cookie, form: { id: "p1" } });
    expect(marked.headers.get("location")).toMatch(/^\/app\/publish\?from=products%2Fsold-out&t=\d+&after=\d+&id=p1$/);
    expect((await state()).products.p1).toEqual({ soldOutOn: today });
    const coffee = publishedPage("morgonkaffe-test/index.html");
    expect(coffee).toMatch(/10,50\s€/);
    expect(coffee).toContain("Slut");
    expect(coffee).not.toContain(`https://${TEST_SHOP_DOMAIN}/cart/1001:1`);
    expect(await (await app("GET", "products?done=sold_out", { cookie })).text()).toContain("Markerad som slut i dag.");
    const back = await app("POST", "products/back", { cookie, form: { id: "p1" } });
    expect(back.headers.get("location")).toMatch(/^\/app\/publish\?from=products%2Fback&t=\d+&after=\d+&id=p1$/);
    expect(publishedPage("morgonkaffe-test/index.html")).toContain(`https://${TEST_SHOP_DOMAIN}/cart/1001:1`);
    // A product the site does not have is not something to mark.
    expect((await app("POST", "products/sold-out", { cookie, form: { id: "p9" } })).status).toBe(404);
  });

  it("puts the client's own text and photo on the product's page, after a look at it", async () => {
    const preview = await app("POST", "products/preview", { cookie, form: { id: "p1", text: "Veckans ljusrost, rostad i tisdags.", file: new File([Buffer.from(pngImage(640, 480))], "kaffe.png", { type: "image/png" }), description: "En påse kaffe", consent: "1" } });
    expect(preview.status).toBe(200);
    const page = await preview.text();
    expect(page).toContain("Kontrollera före publicering");
    expect(publishedPage("morgonkaffe-test/index.html")).not.toContain("Veckans ljusrost");
    const form = page.split('action="/app/products/publish"')[1].split("</form>")[0];
    const fields = Object.fromEntries([...form.matchAll(/<input type="hidden" name="([a-z]+)" value="([^"]*)">/g)].map((match) => [match[1], match[2].replace(/&quot;/g, '"').replace(/&amp;/g, "&")]));
    const published = await app("POST", "products/publish", { cookie, form: fields });
    expect(published.headers.get("location")).toMatch(/^\/app\/publish\?from=products%2Fpublish&t=\d+&after=\d+&id=p1&share=1$/);
    // Once live, the status screen leads to Share.
    expect(await (await app("GET", published.headers.get("location")!.slice("/app/".length), { cookie })).text()).toContain('href="/app/products?done=published&amp;share=p1"');
    const coffee = publishedPage("morgonkaffe-test/index.html");
    expect(coffee).toContain("Veckans ljusrost, rostad i tisdags.");
    expect(coffee).toContain('alt="En påse kaffe"');
    expect((await state()).products.p1).toMatchObject({ photo: fields.photo, words: { sv: { text: "Veckans ljusrost, rostad i tisdags.", alt: "En påse kaffe" } } });
    // Share is offered, with the product's name and the client's text.
    const shared = await (await app("GET", "products?done=published&share=p1", { cookie })).text();
    expect(shared).toContain('data-text="Morgonkaffe (TEST)\nVeckans ljusrost, rostad i tisdags."');
    // Markup is refused; an empty form takes the note away again.
    const rude = await app("POST", "products/preview", { cookie, form: { id: "p1", text: "<b>Ny</b>", photo: fields.photo, description: "En påse kaffe" } });
    expect(rude.status).toBe(422);
    expect((await app("POST", "products/preview", { cookie, form: { id: "p1", text: "", nophoto: "1", photo: fields.photo } })).status).toBe(303);
    expect((await state()).products).toEqual({});
    expect(publishedPage("morgonkaffe-test/index.html")).toContain("Ljusrostat kaffe.");
  });

  it("keeps the last read when the shop cannot be read, and uses no price from a shop that is not in euros", async () => {
    shopSays("not json at all");
    const page = await (await app("GET", "products", { cookie })).text();
    expect(page).toContain("10,50 € · i lager");
    shopSays(PRODUCTS_JSON, { ...META_JSON, currency: "SEK" });
    const other = await (await app("GET", "products", { cookie })).text();
    expect(other).not.toContain("10,50 €");
    expect(other).toContain("i lager");
    expect((await app("POST", "products/sold-out", { cookie, form: { id: "p2" } })).status).toBe(303);
    expect(publishedPage("morgonkaffe-test/index.html")).toMatch(/9,90\s€/);
    shopSays(PRODUCTS_JSON);
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_shop_reads where client_id = $1", [shop.clientId]))[0].n).toBe(1);
  });
});
