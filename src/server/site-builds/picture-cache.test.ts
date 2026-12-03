import { beforeEach, describe, expect, it, vi } from "vitest";

const made = vi.hoisted(() => ({ calls: 0, fail: false, size: 1000 }));
vi.mock("./images", async (original) => ({
  ...(await original<typeof import("./images")>()),
  webpPictures: vi.fn(async (body: Uint8Array, options: { icon?: boolean } = {}) => {
    made.calls++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    if (made.fail) throw new Error("Not a picture.");
    return { width: 10, height: 10, variants: [{ width: 10, height: 10, body: new Uint8Array(made.size).fill(body[0]) }], ...(options.icon ? { icon: new Uint8Array(4) } : {}) };
  }),
}));

import { cachedWebpPictures, pictureCacheCounts, resetPictureCache } from "./picture-cache";

const bytes = (n: number) => new Uint8Array([n, n, n, n]);

beforeEach(() => {
  resetPictureCache();
  Object.assign(made, { calls: 0, fail: false, size: 1000 });
});

describe("the pictures a build made, kept in memory", () => {
  it("makes a picture once: the same bytes again come from memory, the same result", async () => {
    const first = await cachedWebpPictures(bytes(1));
    const again = await cachedWebpPictures(new Uint8Array(bytes(1)));
    expect(made.calls).toBe(1);
    expect(again).toBe(first);
    expect(pictureCacheCounts()).toMatchObject({ hits: 1, made: 1, kept: 1, bytes: 1000 });
  });

  it("keeps the logo apart from the same bytes as a picture, and other bytes apart", async () => {
    await cachedWebpPictures(bytes(1));
    const logo = await cachedWebpPictures(bytes(1), { icon: true });
    await cachedWebpPictures(bytes(2));
    expect(made.calls).toBe(3);
    expect(logo.icon).toBeDefined();
  });

  it("shares one making between two builds that want the same picture at once", async () => {
    const [a, b] = await Promise.all([cachedWebpPictures(bytes(3)), cachedWebpPictures(bytes(3))]);
    expect(made.calls).toBe(1);
    expect(a).toBe(b);
  });

  it("does not keep a picture that could not be made: the next build tries again", async () => {
    made.fail = true;
    await expect(cachedWebpPictures(bytes(4))).rejects.toThrow("Not a picture.");
    await Promise.resolve();
    made.fail = false;
    await expect(cachedWebpPictures(bytes(4))).resolves.toMatchObject({ width: 10 });
    expect(made.calls).toBe(2);
  });

  it("holds at most its limit: the least recently used go first, and one too large is not kept", async () => {
    resetPictureCache(4000);
    for (const n of [1, 2, 3, 4]) await cachedWebpPictures(bytes(n));
    await cachedWebpPictures(bytes(1)); // 1 used again: now the newest.
    await cachedWebpPictures(bytes(5)); // over the limit: 2, the least recently used, goes.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(pictureCacheCounts().bytes).toBeLessThanOrEqual(4000);
    const before = made.calls;
    await cachedWebpPictures(bytes(1));
    expect(made.calls).toBe(before);
    await cachedWebpPictures(bytes(2));
    expect(made.calls).toBe(before + 1);

    made.size = 2000; // more than a quarter of the room
    await cachedWebpPictures(bytes(9));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await cachedWebpPictures(bytes(9));
    expect(made.calls).toBe(before + 3);
  });
});
