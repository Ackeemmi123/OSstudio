/** Which addresses the read of a shop may ask. Every shop here is an invented TEST one. */
import { describe, expect, it } from "vitest";
import { isPublicAddress, isShopDomain, readShopify } from "./shopify";
import { shopifyFetch, TEST_SHOP_DOMAIN } from "./shopify.fixtures";

describe("a shop's address", () => {
  it("is a public host name", () => {
    for (const domain of [TEST_SHOP_DOMAIN, "shop.example.fi", "kauppa.leipomo-rantala.example.fi", "xn--80ak6aa92e.com", "shop.xn--p1ai", "2130706433.com"]) expect(isShopDomain(domain), domain).toBe(true);
  });

  it("is never an IP address, however it is written, nor a name inside a network", () => {
    for (const domain of [
      "127.0.0.1", "169.254.169.254", "10.0.0.1", "192.168.1.1", "0.0.0.0", "127.1", "0x7f.0.0.1", "0177.0.0.1", "2130706433", "1.1.1.1", "shop.example.123",
      "metadata.google.internal", "db.internal", "printer.local", "kube-dns.kube-system.svc.cluster.local", "router.lan", "nas.home", "intranet.corp", "1.0.0.127.in-addr.arpa", "shop.localhost", "x.onion",
      "localhost", "[::1]", "::1", "shop.example.fi.", "SHOP.example.fi", "shop.example.fi:8080", "shop.example.fi/x", "user@shop.example.fi", "https://shop.example.fi", "", "shop.example.f", "a".repeat(120) + ".fi",
    ]) {
      expect(isShopDomain(domain), domain).toBe(false);
    }
  });
});

describe("an address a shop's name leads to", () => {
  it("is public or it is not read", () => {
    for (const address of ["23.227.38.65", "8.8.8.8", "185.146.173.20", "2620:127:f00f:5::", "2a04:4e42::775"]) expect(isPublicAddress(address), address).toBe(true);
    for (const address of [
      "127.0.0.1", "127.255.255.254", "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.0.10", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "192.0.2.1", "198.18.0.1", "198.51.100.7", "203.0.113.9", "999.1.1.1",
      "::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.0.0.5", "64:ff9b::10.0.0.5", "2001:db8::1", "2002:7f00:1::", "2001::1", "not an address", "",
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    expect(isPublicAddress("::ffff:8.8.8.8")).toBe(true);
  });

  it("stops the read before any request when the name leads into a private network, or nowhere", async () => {
    const fetch = shopifyFetch();
    const { asked } = fetch;
    const read = (addresses: string[]) => readShopify(TEST_SHOP_DOMAIN, { fetch, resolve: async () => addresses, now: () => new Date("2026-12-02T10:00:00Z") });
    for (const addresses of [["10.0.0.5"], ["23.227.38.65", "169.254.169.254"], ["::1"], []]) await expect(read(addresses), JSON.stringify(addresses)).rejects.toThrow();
    await expect(readShopify(TEST_SHOP_DOMAIN, { fetch, resolve: async () => Promise.reject(new Error("no such name")), now: () => new Date() })).rejects.toThrow();
    expect(asked).toEqual([]);
    expect((await read(["23.227.38.65", "2620:127:f00f:5::"])).domain).toBe(TEST_SHOP_DOMAIN);
    expect(asked.length).toBeGreaterThan(0);
  });

  it("fails the read when the shop answers with a redirect, as the real fetch does with redirect: 'error'", async () => {
    const seen: string[] = [];
    await expect(readShopify(TEST_SHOP_DOMAIN, { fetch: async (_url, init) => (seen.push(init.redirect), Promise.reject(new TypeError("fetch failed: unexpected redirect"))), now: () => new Date() })).rejects.toThrow();
    expect(seen).toEqual(["error"]);
  });
});
