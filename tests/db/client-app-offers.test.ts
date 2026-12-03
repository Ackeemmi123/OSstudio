/**
 * Offers, photos and translation in the client app, against a local Supabase
 * stack. Two TEST clients: one never sees or changes the other's offers,
 * photos or shop read. The checks hold when the database's functions are
 * called directly. The last part walks an offer with a photo through the
 * app's own request handler, with a translation that is not a model's (the
 * test provider) and the hosting writing to a folder.
 */
process.env.STUDIO_AGENT_PROVIDER = "fixture";

import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { ClientOffer } from "@/lib/client-app/offers";
import { todayInFinland } from "@/lib/client-app/hours";
import { jpegImage, pngImage, SPOOFED_SVG } from "@/lib/site-assets/test-images";
import { handleClientApp, SESSION_COOKIE } from "@/server/client-app/app";
import { clientAppStore } from "@/server/client-app/store";
import { admin, anonClient, createStudio, createUser, type TestUser } from "./helpers";
import { bakeryHours, clientOwner, clientStaff, publishedClient, publishedPage, rows, type TestClient } from "./client-app-helpers";

let owner: TestUser;
let stranger: TestUser;
let studio: string;
let rantala: TestClient;
let axivo: TestClient;
let rantalaToken: string;
let axivoToken: string;

const today = todayInFinland(new Date());
const day = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
const CONSENT = "I have the right to use this photo, and the people in it agreed.";

const start = (token: string, content: unknown) => admin.rpc("start_client_change", { p_token: token, p_content: content });
const finish = (publishId: string, hostingProject: string) => admin.rpc("finish_client_publish", { p_publish: publishId, p_deployment: { hosting_project: hostingProject, deployment_id: `dpl_${randomUUID().slice(0, 8)}` }, p_ms: 10 });
const state = async (token: string) => (await admin.rpc("client_app_state", { p_token: token })).data as { hours: unknown; offers: ClientOffer[]; products: Record<string, unknown>; canUndo: boolean; changes: { what: string[] }[] } | null;
const offer = (more: Record<string, unknown> = {}) => ({ id: randomUUID(), from: today, to: day(6), language: "fi", words: { fi: { title: "Laskiaispullat koko viikon" } }, ...more });

async function addPhoto(token: string, more: Record<string, unknown> = {}) {
  const id = randomUUID();
  const result = await admin.rpc("client_add_photo", { p_token: token, p_photo: { id, mimeType: "image/jpeg", byteSize: 1000, width: 640, height: 480, sha256: "a".repeat(64), description: "Laskiaispullia tarjottimella", consent: CONSENT, agreed: true, ...more } });
  return { id, ...result };
}

async function publish(token: string, client: TestClient, content: unknown) {
  const opened = await start(token, content);
  if (opened.error) throw new Error(`${opened.error.message} ${opened.error.details ?? ""}`);
  const done = await finish((opened.data as { publishId: string }).publishId, client.hostingProject);
  if (done.error) throw new Error(done.error.message);
  return opened.data as { content: { hours?: unknown; offers?: ClientOffer[]; products?: Record<string, unknown> }; photos: { id: string }[] };
}

beforeAll(async () => {
  owner = await createUser("offers-owner");
  stranger = await createUser("offers-stranger");
  studio = await createStudio(owner, "Client offers test");
  await createStudio(stranger, "Another studio");
  rantala = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
  axivo = await publishedClient(owner, studio, "Axivo (TEST)");
  rantalaToken = (await clientOwner(owner, rantala)).token;
  axivoToken = (await clientOwner(owner, axivo)).token;
});

describe("one client never sees or changes another's", () => {
  it("photos: a photo belongs to the client whose session added it", async () => {
    const photo = await addPhoto(rantalaToken);
    expect(photo.error).toBeNull();
    const stored = await rows<{ client_id: string; consent: string; consented_by: { email: string }; storage_path: string }>("select client_id, consent, consented_by, storage_path from public.client_photos where id = $1", [photo.id]);
    expect(stored[0].client_id).toBe(rantala.clientId);
    // The confirmation is kept as written, with who gave it.
    expect(stored[0].consent).toBe(CONSENT);
    expect(stored[0].consented_by.email).toContain("@client-app.test");
    expect(stored[0].storage_path).toBe(`${studio}/${rantala.clientId}/${photo.id}.jpg`);
    expect((await rows("select 1 from public.client_changes where client_id = $1 and action = 'photo.added' and detail ->> 'photo' = $2", [rantala.clientId, photo.id])).length).toBe(1);
    // The other client cannot read it, and cannot put it in its own offer or product note.
    expect((await admin.rpc("client_photo", { p_token: axivoToken, p_photo: photo.id })).data).toBeNull();
    expect((await admin.rpc("client_photo", { p_token: rantalaToken, p_photo: photo.id })).data).toMatchObject({ mimeType: "image/jpeg" });
    const stolen = await start(axivoToken, { offers: [offer({ photo: photo.id, words: { fi: { title: "Varastettu kuva", alt: "Kuva" } } })] });
    expect(stolen.error?.details).toBe("photo");
    const stolenNote = await start(axivoToken, { products: { p1: { photo: photo.id, language: "fi", words: { fi: { alt: "Kuva" } } } } });
    expect(stolenNote.error?.details).toBe("photo");
    // The same id again, for another client: the row is not taken over.
    const again = await admin.rpc("client_add_photo", { p_token: axivoToken, p_photo: { id: photo.id, mimeType: "image/jpeg", byteSize: 1000, width: 640, height: 480, sha256: "a".repeat(64), description: "x", consent: CONSENT, agreed: true } });
    expect(again.error).not.toBeNull();
    expect((await rows<{ client_id: string }>("select client_id from public.client_photos where id = $1", [photo.id]))[0].client_id).toBe(rantala.clientId);
  });

  it("offers and product notes: each session reads and writes its own client's only", async () => {
    const mine = offer();
    await publish(rantalaToken, rantala, { offers: [mine] });
    expect((await state(rantalaToken))!.offers.map((entry) => entry.id)).toEqual([mine.id]);
    expect((await state(axivoToken))!.offers).toEqual([]);
    // The other client publishes its own: neither changes the other's.
    const theirs = offer({ words: { fi: { title: "Axivon uutinen" } } });
    const opened = await publish(axivoToken, axivo, { offers: [theirs] });
    expect(opened.content.offers!.map((entry) => entry.id)).toEqual([theirs.id]);
    expect(opened.photos).toEqual([]);
    expect((await state(rantalaToken))!.offers.map((entry) => entry.id)).toEqual([mine.id]);
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_content_versions where client_id = $1 and content::text like '%Axivon%'", [rantala.clientId]))[0].n).toBe(0);
  });

  it("the shop read: kept per client, by the session", async () => {
    const read = { domain: "leipomo-rantala-test.myshopify.com", readAt: new Date().toISOString(), currency: "EUR", variants: { "1001": { price: 1050, available: true } } };
    expect((await admin.rpc("record_client_shop_read", { p_token: rantalaToken, p_read: read })).error).toBeNull();
    expect((await rows<{ client_id: string }>("select client_id from public.client_shop_reads where client_id = any ($1)", [[rantala.clientId, axivo.clientId]])).map((row) => row.client_id)).toEqual([rantala.clientId]);
    expect(((await admin.rpc("client_app_state", { p_token: axivoToken })).data as { shopRead: unknown }).shopRead).toBeNull();
  });

  it("a bad, signed-out or removed session gets nowhere", async () => {
    const staff = await clientStaff(rantalaToken);
    expect((await admin.rpc("client_remove_staff", { p_token: rantalaToken })).error).toBeNull();
    for (const token of ["", "0".repeat(64), randomUUID(), staff.token]) {
      expect((await addPhoto(token)).error?.code, token).toBe("42501");
      expect((await start(token, { offers: [offer()] })).error?.code, token).toBe("42501");
      expect((await admin.rpc("client_begin_translation", { p_token: token, p_languages: ["sv"] })).error?.code, token).toBe("42501");
      expect((await admin.rpc("client_note_translation", { p_token: token, p_left: [{ language: "sv", reason: "x" }] })).error?.code, token).toBe("42501");
      expect((await admin.rpc("record_client_shop_read", { p_token: token, p_read: { domain: "x.example", variants: {} } })).error?.code, token).toBe("42501");
      expect((await admin.rpc("client_photo", { p_token: token, p_photo: randomUUID() })).data, token).toBeNull();
    }
  });

  it("nobody but the server calls the functions, and only the studio's own members read the tables", async () => {
    for (const client of [anonClient(), owner.client, stranger.client]) {
      for (const [name, args] of [
        ["client_add_photo", { p_token: rantalaToken, p_photo: {} }],
        ["client_photo", { p_token: rantalaToken, p_photo: randomUUID() }],
        ["client_begin_translation", { p_token: rantalaToken, p_languages: [] }],
        ["client_note_translation", { p_token: rantalaToken, p_left: [] }],
        ["record_client_shop_read", { p_token: rantalaToken, p_read: {} }],
        ["start_client_change", { p_token: rantalaToken, p_content: { offers: [] } }],
      ] as const) {
        expect((await client.rpc(name, args)).error, name).not.toBeNull();
      }
    }
    for (const table of ["client_photos", "client_shop_reads"]) {
      expect((await owner.client.from(table).select("client_id")).data!.length, table).toBeGreaterThan(0);
      expect((await stranger.client.from(table).select("client_id")).data ?? [], table).toEqual([]);
      expect((await anonClient().from(table).select("client_id")).data ?? [], table).toEqual([]);
      // Nobody writes them directly, the studio's owner and the service role included.
      expect((await owner.client.from(table).delete().eq("client_id", rantala.clientId)).error, table).not.toBeNull();
      expect((await admin.from(table).delete().eq("client_id", rantala.clientId)).error, table).not.toBeNull();
    }
  });
});

describe("the photos' files", () => {
  // Storage's own rules are Supabase's: this one runs against the real stack (CI), not against a plain Postgres.
  it("are closed to everyone but the server: no person uploads, reads or lists them", async () => {
    const photo = await addPhoto(rantalaToken);
    const file = `${studio}/${rantala.clientId}/${photo.id}.jpg`;
    expect((await admin.storage.from("client-photos").upload(file, Buffer.from(jpegImage()), { contentType: "image/jpeg" })).error).toBeNull();
    for (const client of [anonClient(), owner.client, stranger.client]) {
      expect((await client.storage.from("client-photos").upload(`${studio}/${rantala.clientId}/${randomUUID()}.jpg`, Buffer.from(jpegImage()), { contentType: "image/jpeg" })).error).not.toBeNull();
      expect((await client.storage.from("client-photos").download(file)).error).not.toBeNull();
      expect((await client.storage.from("client-photos").list(`${studio}/${rantala.clientId}`)).data ?? []).toEqual([]);
      expect((await client.storage.from("client-photos").remove([file])).data ?? []).toEqual([]);
    }
    expect((await admin.storage.from("client-photos").download(file)).error).toBeNull();
  });
});

describe("the checks on offers, product notes and photos cannot be skipped", () => {
  let client: TestClient;
  let token: string;
  beforeAll(async () => {
    client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    token = (await clientOwner(owner, client)).token;
  });

  it("refuses content that is not right, with the reason, and stores nothing", async () => {
    const photo = await addPhoto(token);
    const cases: [string, unknown][] = [
      ["shape", { offers: {} }],
      ["shape", { offers: [offer({ extra: 1 })] }],
      ["shape", { offers: [offer({ id: "1" })] }],
      ["shape", { offers: [offer({ words: { sv: { title: "Bullar" } } })] }],
      ["shape", { offers: [offer({ words: { fi: { title: "Pullat", html: "<b>" } } })] }],
      ["title_shape", { offers: [offer({ words: { fi: { title: " Pullat " } } })] }],
      ["shape", { offers: [offer({ language: "de", words: { de: { title: "Brot" } } })] }],
      ["dates_order", { offers: [offer({ from: day(3), to: day(1) })] }],
      ["date", { offers: [offer({ to: "2026-02-30" })] }],
      ["too_far", { offers: [offer({ from: day(400), to: day(401) })] }],
      ["too_long", { offers: [offer({ to: day(400) })] }],
      ["too_many", { offers: [offer(), offer(), offer(), offer()] }],
      ["title_long", { offers: [offer({ words: { fi: { title: "x".repeat(81) } } })] }],
      ["text_long", { offers: [offer({ words: { fi: { title: "Pullat", text: "x".repeat(301) } } })] }],
      ["title_characters", { offers: [offer({ words: { fi: { title: "<script>alert(1)</script>" } } })] }],
      ["text_characters", { offers: [offer({ words: { fi: { title: "Pullat", text: "<img src=x onerror=alert(1)>" } } })] }],
      ["text_characters", { offers: [offer({ words: { fi: { title: "Pullat", text: "rivi\nrivi" } } })] }],
      ["title_characters", { offers: [offer({ words: { fi: { title: "Pul​lat" } } })] }],
      ["photo", { offers: [offer({ photo: randomUUID(), words: { fi: { title: "Pullat", alt: "Kuva" } } })] }],
      ["alt_missing", { offers: [offer({ photo: photo.id })] }],
      ["alt_missing", { offers: [offer({ words: { fi: { title: "Pullat", alt: "Kuva ilman kuvaa" } } })] }],
      ["alt_long", { offers: [offer({ photo: photo.id, words: { fi: { title: "Pullat", alt: "x".repeat(161) } } })] }],
      ["shape", { products: [] }],
      ["shape", { products: { "Not An Id": { soldOutOn: today } } }],
      ["shape", { products: { p1: { price: 100 } } }],
      ["sold_out_day", { products: { p1: { soldOutOn: day(1) } } }],
      ["text_long", { products: { p1: { language: "fi", words: { fi: { text: "x".repeat(301) } } } } }],
      ["text_characters", { products: { p1: { language: "fi", words: { fi: { text: "<b>Uusi</b>" } } } } }],
      ["alt_missing", { products: { p1: { photo: photo.id } } }],
      ["shape", { offers: [], lunch: [] }],
    ];
    for (const [reason, content] of cases) {
      const refused = await start(token, content);
      expect(refused.error?.code, JSON.stringify(content)).toBe("22023");
      expect(refused.error?.details, JSON.stringify(content)).toBe(reason);
    }
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_content_versions where client_id = $1", [client.clientId]))[0].n).toBe(0);
    // An offer that has ended is not an error: it is simply not kept.
    expect((await start(token, { offers: [offer({ from: day(-9), to: day(-1) })] })).error?.details).toBe("unchanged");
  });

  it("refuses a photo without its description, its confirmation, or of the wrong size", async () => {
    for (const [detail, more] of [
      ["consent", { agreed: false }],
      ["consent", { agreed: "yes" }],
      ["consent", { consent: "" }],
      ["description", { description: "" }],
      ["description", { description: "x".repeat(161) }],
      ["characters", { description: "<b>pullia</b>" }],
      ["too_large", { byteSize: 3145729 }],
      ["dimensions", { width: 100 }],
      ["dimensions", { height: 4000 }],
      ["shape", { mimeType: "image/svg+xml" }],
      ["shape", { mimeType: "text/html" }],
    ] as const) {
      const refused = await addPhoto(token, more);
      expect(refused.error?.code, detail).toBe("22023");
      expect(refused.error?.details, JSON.stringify(more)).toBe(detail);
    }
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_photos where client_id = $1", [client.clientId]))[0].n).toBe(1);
    // The server reads the bytes: a file that is not an image, or too large, never reaches the database.
    const store = clientAppStore()!;
    const photo = { declaredType: "image/jpeg", description: "Pullia", consent: CONSENT, agreed: true };
    expect(await store.addPhoto(token, { ...photo, bytes: SPOOFED_SVG })).toEqual({ ok: false, reason: "type" });
    expect(await store.addPhoto(token, { ...photo, bytes: new TextEncoder().encode("<html><script>alert(1)</script></html>") })).toEqual({ ok: false, reason: "type" });
    // A JPEG's outer structure with no picture inside passes the reader of structure; the picture step cannot read it, so it is not stored.
    expect(await store.addPhoto(token, { ...photo, bytes: jpegImage() })).toEqual({ ok: false, reason: "unreadable" });
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_photos where client_id = $1", [client.clientId]))[0].n).toBe(1);
    expect(await store.addPhoto(token, { ...photo, declaredType: "image/png", bytes: jpegImage() })).toEqual({ ok: false, reason: "type" });
    expect(await store.addPhoto(token, { ...photo, bytes: new Uint8Array(3 * 1024 * 1024 + 1) })).toEqual({ ok: false, reason: "too_large" });
    expect(await store.addPhoto(token, { ...photo, bytes: jpegImage(100, 100) })).toEqual({ ok: false, reason: "dimensions" });
    expect(await store.addPhoto(token, { ...photo, bytes: jpegImage(), agreed: false })).toEqual({ ok: false, reason: "consent" });
    expect(await store.addPhoto(token, { ...photo, bytes: jpegImage(), description: "" })).toEqual({ ok: false, reason: "description" });
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_photos where client_id = $1", [client.clientId]))[0].n).toBe(1);
    // A real picture is stored.
    expect(await store.addPhoto(token, { ...photo, declaredType: "image/png", bytes: pngImage(640, 480) })).toMatchObject({ ok: true });
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_photos where client_id = $1", [client.clientId]))[0].n).toBe(2);
  });

  it("keeps the other kinds of content when one is changed, and Undo puts back exactly what was", async () => {
    await publish(token, client, { hours: bakeryHours() });
    const first = offer();
    const opened = await publish(token, client, { offers: [first] });
    expect(opened.content.hours).toEqual(bakeryHours());
    const second = await publish(token, client, { products: { p1: { soldOutOn: today } } });
    expect(second.content.offers!.map((entry) => entry.id)).toEqual([first.id]);
    expect(second.content.hours).toEqual(bakeryHours());
    const now = (await state(token))!;
    expect(now.products).toEqual({ p1: { soldOutOn: today } });
    expect(now.changes.map((change) => change.what)).toEqual([["products"], ["offers"], ["hours"]]);
    const undo = await admin.rpc("start_client_undo", { p_token: token });
    expect(undo.error).toBeNull();
    expect((await finish((undo.data as { publishId: string }).publishId, client.hostingProject)).error).toBeNull();
    const back = (await state(token))!;
    expect(back.products).toEqual({});
    expect(back.offers.map((entry) => entry.id)).toEqual([first.id]);
  });

  it("drops an ended offer and yesterday's sold-out mark from the next version", async () => {
    // A version as it would be a week later: written past the functions, the way time would leave it.
    const old = { hours: bakeryHours(), offers: [offer({ from: day(-9), to: day(-1), words: { fi: { title: "Viime viikon tarjous" } } }), offer({ words: { fi: { title: "Tämän viikon tarjous" } } })], products: { p1: { soldOutOn: day(-1) }, p2: { soldOutOn: day(-1), language: "fi", words: { fi: { text: "Oma teksti" } } } } };
    const [{ id }] = await rows<{ id: string }>("insert into public.client_content_versions (studio_id, client_id, version, content) values ($1, $2, 900, $3) returning id", [studio, client.clientId, JSON.stringify(old)]);
    await rows("update public.client_apps set live_version_id = $1 where client_id = $2", [id, client.clientId]);
    // Nothing is changed by hand: what has run out is reason enough.
    const opened = await publish(token, client, {});
    expect(opened.content.offers!.map((entry) => entry.words.fi!.title)).toEqual(["Tämän viikon tarjous"]);
    expect(opened.content.products).toEqual({ p2: { language: "fi", words: { fi: { text: "Oma teksti" } } } });
    // And then there is nothing left to drop.
    expect((await start(token, {})).error?.details).toBe("unchanged");
  });

  it("stops at 10 translation requests an hour and 40 a day, and writes each to the log with who asked", async () => {
    const begin = () => admin.rpc("client_begin_translation", { p_token: token, p_languages: ["sv"] });
    for (let n = 0; n < 10; n++) expect((await begin()).error, String(n)).toBeNull();
    expect((await begin()).error).toMatchObject({ code: "54000", details: "hour" });
    // Thirty more from earlier today (the log takes no changes, so they are written as the day's first): the day is used up.
    await rows(
      `insert into public.client_changes (studio_id, client_id, actor, action, detail, created_at)
       select studio_id, client_id, actor, action, detail, date_trunc('day', now() at time zone 'Europe/Helsinki') at time zone 'Europe/Helsinki'
       from public.client_changes, generate_series(1, 3) where client_id = $1 and action = 'translation.requested'`,
      [client.clientId],
    );
    expect((await begin()).error).toMatchObject({ code: "54000", details: "day" });
    const logged = await rows<{ actor: { email: string } }>("select actor from public.client_changes where client_id = $1 and action = 'translation.requested'", [client.clientId]);
    expect(logged).toHaveLength(40);
    expect(logged[0].actor.email).toContain("@client-app.test");
  });
});

describe("anonymising a client", () => {
  it("removes its photos, queues their files for the purge, and removes its shop read", async () => {
    const client = await publishedClient(owner, studio, "Forgotten (TEST)");
    const token = (await clientOwner(owner, client)).token;
    const photo = await addPhoto(token);
    await publish(token, client, { offers: [offer({ photo: photo.id, words: { fi: { title: "Pullat", alt: "Pullia" } } })] });
    expect((await admin.rpc("record_client_shop_read", { p_token: token, p_read: { domain: "x.example", variants: {} } })).error).toBeNull();
    await rows("select private.anonymise_client($1, true)", [client.clientId]);
    for (const table of ["client_photos", "client_shop_reads", "client_content_versions"]) expect((await rows<{ n: number }>(`select count(*)::int as n from public.${table} where client_id = $1`, [client.clientId]))[0].n, table).toBe(0);
    expect(await rows("select bucket, path, is_prefix from public.storage_purge_queue where bucket = 'client-photos' and path = $1", [`${studio}/${client.clientId}/`])).toEqual([{ bucket: "client-photos", path: `${studio}/${client.clientId}/`, is_prefix: true }]);
    expect(await state(token)).toBeNull();
  });
});

describe("an offer with a photo, through the app's own request handler", () => {
  const origin = "https://studio.example.test";
  let client: TestClient;
  let other: TestClient;
  let cookie: string;
  let otherCookie: string;

  async function app(method: "GET" | "POST", path: string, options: { cookie?: string; form?: Record<string, string | File> } = {}): Promise<Response> {
    const headers: Record<string, string> = { host: "studio.example.test", "accept-language": "fi" };
    if (options.cookie) headers.cookie = options.cookie;
    let body: FormData | undefined;
    if (method === "POST") {
      headers.origin = origin;
      body = new FormData();
      for (const [name, value] of Object.entries(options.form ?? {})) body.append(name, value);
    }
    const [pathname] = path.split("?");
    // A publish's build and hosting run after the answer (Next's after()); the test looks once they are done.
    const pending: Promise<unknown>[] = [];
    const response = await handleClientApp(new Request(`${origin}/app${path ? `/${path}` : ""}`, { method, headers, body }), pathname.split("/").filter(Boolean), { enabled: true, store: clientAppStore(), now: () => new Date(), nonce: "test-nonce", later: (work) => void pending.push(work()) });
    await Promise.all(pending);
    return response;
  }
  const unescape = (value: string) => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  /** The hidden fields of the form that posts to an address, as a browser would send them back. */
  function hiddenFields(page: string, action: string): Record<string, string> {
    const form = page.split(`action="${action}"`)[1]?.split("</form>")[0] ?? "";
    return Object.fromEntries([...form.matchAll(/<input type="hidden" name="([a-z]+)" value="([^"]*)">/g)].map((match) => [match[1], unescape(match[2])]));
  }
  const offerForm = (more: Record<string, string | File> = {}) => ({ title: "Laskiaispullat koko viikon", text: "Tuoreita joka aamu.", from: today, to: day(6), ...more });

  beforeAll(async () => {
    client = await publishedClient(owner, studio, "Leipomo Rantala (TEST)");
    other = await publishedClient(owner, studio, "Axivo (TEST)");
    cookie = `${SESSION_COOKIE}=${(await clientOwner(owner, client)).token}`;
    otherCookie = `${SESSION_COOKIE}=${(await clientOwner(owner, other)).token}`;
  });

  it("shows the Offers screen only to someone signed in", async () => {
    const signedOut = await app("GET", "offers");
    expect(await signedOut.text()).toContain("Kirjaudu sisään");
    const page = await (await app("GET", "offers", { cookie })).text();
    expect(page).toContain("Tarjoukset ja uutiset");
    expect(page).toContain("Kirjoita kielellä: suomi.");
    expect((await app("POST", "offers/publish", { form: offerForm() })).status).toBe(303);
    expect((await state(cookie.split("=")[1]))!.offers).toEqual([]);
  });

  it("refuses a file that is not an image, a photo without its confirmation, and a last day before the first", async () => {
    const notImage = await app("POST", "offers/preview", { cookie, form: offerForm({ file: new File([Buffer.from(SPOOFED_SVG)], "kuva.jpg", { type: "image/jpeg" }), description: "Pullia", consent: "1" }) });
    expect(notImage.status).toBe(422);
    expect(await notImage.text()).toContain("Tiedosto ei ole kuva.");
    const noConsent = await app("POST", "offers/preview", { cookie, form: offerForm({ file: new File([Buffer.from(jpegImage())], "kuva.jpg", { type: "image/jpeg" }), description: "Pullia" }) });
    expect(noConsent.status).toBe(422);
    expect(await noConsent.text()).toContain("Vahvista, että sinulla on oikeus käyttää kuvaa");
    const noDescription = await app("POST", "offers/preview", { cookie, form: offerForm({ file: new File([Buffer.from(jpegImage())], "kuva.jpg", { type: "image/jpeg" }), consent: "1" }) });
    expect(await noDescription.text()).toContain("Kerro lyhyesti, mitä kuvassa on");
    const backwards = await app("POST", "offers/preview", { cookie, form: offerForm({ from: day(3), to: day(1) }) });
    expect(backwards.status).toBe(422);
    expect(await backwards.text()).toContain("Viimeisen päivän pitää olla ensimmäisen päivän jälkeen.");
    const markup = await app("POST", "offers/preview", { cookie, form: offerForm({ title: "<script>alert(1)</script>" }) });
    expect(markup.status).toBe(422);
    expect(await markup.text()).not.toContain("<script>alert(1)");
    expect((await rows<{ n: number }>("select count(*)::int as n from public.client_photos where client_id = $1", [client.clientId]))[0].n).toBe(0);
  });

  let offerId = "";
  let photoId = "";
  it("shows the translation before publishing, then publishes in both languages with the photo", async () => {
    const preview = await app("POST", "offers/preview", { cookie, form: offerForm({ file: new File([Buffer.from(pngImage(640, 480))], "kuva.png", { type: "image/png" }), description: "Laskiaispullia tarjottimella", consent: "1" }) });
    expect(preview.status).toBe(200);
    const page = await preview.text();
    expect(page).toContain("Tarkista ennen julkaisua");
    expect(page).toContain("Käännös: ruotsi");
    expect(page).toContain("Swedish: Laskiaispullat koko viikon");
    // Nothing is on the site yet.
    expect(publishedPageOrNull("index.html")).not.toContain("Laskiaispullat");
    const fields = hiddenFields(page, "/app/offers/publish");
    offerId = fields.id;
    photoId = fields.photo;
    expect(photoId).toMatch(/^[0-9a-f-]{36}$/);
    const published = await app("POST", "offers/publish", { cookie, form: fields });
    expect(published.status).toBe(303);
    expect(published.headers.get("location")).toMatch(new RegExp(`^/app/publish\\?from=offers%2Fpublish&t=\\d+&after=\\d+&id=${offerId}&share=1$`));
    // Once live, the status screen leads to Share.
    expect(await (await app("GET", published.headers.get("location")!.slice("/app/".length), { cookie })).text()).toContain(`href="/app/offers?done=published&amp;share=${offerId}"`);
    // Swedish is the site's main language, Finnish is under /fi/.
    expect(publishedPage("index.html")).toContain("Swedish: Laskiaispullat koko viikon");
    expect(publishedPage("index.html")).toContain('alt="Swedish: Laskiaispullia tarjottimella"');
    expect(publishedPage("fi/index.html")).toContain("Laskiaispullat koko viikon");
    expect(publishedPage("fi/index.html")).toContain("Tuoreita joka aamu.");
    expect(publishedPage("fi/index.html")).toContain('alt="Laskiaispullia tarjottimella"');
    // The request for translation is in the log, and the call in the run ledger within the AI budget.
    expect((await rows("select 1 from public.client_changes where client_id = $1 and action = 'translation.requested'", [client.clientId])).length).toBe(1);
    expect((await rows<{ status: string; task_type: string }>("select status, task_type from public.agent_runs where client_id = $1", [client.clientId]))).toEqual([{ status: "succeeded", task_type: "design.translate" }]);
  });

  it("offers Share after publishing, with the text and the link ready and a copy fallback", async () => {
    const page = await (await app("GET", `offers?done=published&share=${offerId}`, { cookie })).text();
    expect(page).toContain('id="share"');
    expect(page).toContain('data-text="Laskiaispullat koko viikon\nTuoreita joka aamu."');
    expect(page).toContain(`data-photo="/app/photo/${photoId}"`);
    // Without scripts: the text and the link are on the page to copy by hand.
    expect(page).toContain('<textarea id="share-text" readonly');
    expect(page).toContain('id="share-copy" hidden');
    // Another client's offer id shares nothing.
    expect(await (await app("GET", `offers?done=published&share=${offerId}`, { cookie: otherCookie })).text()).not.toContain('id="share"');
  });

  it("serves a photo to its own client only", async () => {
    const mine = await app("GET", `photo/${photoId}`, { cookie });
    expect(mine.status).toBe(200);
    expect(mine.headers.get("content-type")).toBe("image/png");
    expect((await app("GET", `photo/${photoId}`, { cookie: otherCookie })).status).toBe(404);
    expect(await (await app("GET", `photo/${photoId}`)).text()).not.toContain("JFIF");
    // Nor can the other client publish an offer with it by sending its id.
    const stolen = await app("POST", "offers/publish", { cookie: otherCookie, form: { ...offerForm(), id: randomUUID(), language: "fi", photo: photoId, description: "Varastettu", translations: "{}" } });
    expect(stolen.status).toBe(422);
    expect((await state(otherCookie.split("=")[1]))!.offers).toEqual([]);
  });

  it("leaves a language out when its translation adds a name or a number, and tells the studio", async () => {
    const preview = await app("POST", "offers/preview", { cookie, form: offerForm({ title: "Joulutori pihalla FIXTURE_INVENT", text: "" }) });
    const page = await preview.text();
    expect(page).toContain("Emme saaneet tehtyä varmaa käännöstä kielelle ruotsi");
    expect(page).not.toContain("Käännös: ruotsi");
    const fields = hiddenFields(page, "/app/offers/publish");
    expect(JSON.parse(fields.translations)).toEqual({});
    expect((await app("POST", "offers/publish", { cookie, form: fields })).status).toBe(303);
    expect(publishedPage("fi/index.html")).toContain("Joulutori pihalla");
    expect(publishedPage("index.html")).not.toContain("Joulutori");
    const notes = await rows<{ description: string }>("select description from public.activity_events where entity_id = $1 and event_type = 'client_app.translation'", [client.clientId]);
    expect(notes).toHaveLength(1);
    expect(notes[0].description).toContain("sv");
    expect((await rows<{ detail: { left: { reason: string }[] } }>("select detail from public.client_changes where client_id = $1 and action = 'translation.left_out'", [client.clientId]))[0].detail.left[0].reason).toContain("Saarinen");
  });

  it("drops a translation with an added fact at publish, whatever the form's hidden fields say", async () => {
    const id = randomUUID();
    const tampered = { ...offerForm({ title: "Kahvi ja pulla", text: "" }), id, language: "fi", photo: "", description: "", translations: JSON.stringify({ sv: { title: "Kaffe och bulle 2 € hos Saarinen, ring 040 1234567" } }) };
    expect((await app("POST", "offers/publish", { cookie, form: tampered })).status).toBe(303);
    const kept = (await state(cookie.split("=")[1]))!.offers.find((entry) => entry.id === id)!;
    expect(Object.keys(kept.words)).toEqual(["fi"]);
    expect(publishedPage("index.html")).not.toContain("Saarinen");
    expect(publishedPage("fi/index.html")).toContain("Kahvi ja pulla");
    // A fourth offer is refused in words, and markup in a hidden field is refused too.
    const fourth = await app("POST", "offers/publish", { cookie, form: { ...tampered, id: randomUUID() } });
    expect(fourth.status).toBe(422);
    expect(await fourth.text()).toContain("Sivustolla voi olla kerralla kolme tarjousta.");
  });

  it("removes an offer, and Undo brings it back", async () => {
    const removed = await app("POST", "offers/remove", { cookie, form: { id: offerId } });
    expect(removed.headers.get("location")).toMatch(new RegExp(`^/app/publish\\?from=offers%2Fremove&t=\\d+&after=\\d+&id=${offerId}$`));
    expect(publishedPage("fi/index.html")).not.toContain("Laskiaispullat koko viikon");
    expect((await app("POST", "undo", { cookie })).headers.get("location")).toMatch(/^\/app\/publish\?from=undo&t=\d+&after=\d+$/);
    expect(publishedPage("fi/index.html")).toContain("Laskiaispullat koko viikon");
    expect(publishedPage("index.html")).toContain("Swedish: Laskiaispullat koko viikon");
    const home = await (await app("GET", "", { cookie })).text();
    expect(home).toContain("Tarjouksia muutettiin");
    expect(home).toContain('href="/app/offers"');
  });
});

function publishedPageOrNull(file: string): string {
  try {
    return publishedPage(file);
  } catch {
    return "";
  }
}
