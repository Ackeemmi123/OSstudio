import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { sha256 } from "./daily";

/**
 * A built site served from disk on 127.0.0.1, standing in for its hosting in
 * the proof and the tests, with faults that can be switched on. Its form
 * endpoint behaves like proof/publish/api/contact.js: 405 to anything but a post.
 */
export interface Faults {
  /** The whole site stops answering. */
  down?: boolean;
  /** Pages or files that answer 404. */
  missing?: string[];
  /** Pages whose HTML is swapped, as if someone changed the live site outside Studio OS. */
  replace?: Record<string, (html: string) => string>;
  /** What the form endpoint answers; "gone" for a site deployed without it. */
  form?: number | "gone";
}

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".woff2": "font/woff2", ".txt": "text/plain", ".xml": "application/xml", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" };

export async function serveSite(root: string): Promise<{ origin: string; faults: Faults; close: () => Promise<void> }> {
  const faults: Faults = {};
  const server = createServer((request, response) => {
    if (faults.down) return request.socket.destroy();
    const url = new URL(request.url ?? "/", "http://x");
    if (url.pathname === "/api/contact") {
      if (faults.form === "gone") return response.writeHead(404).end();
      if (typeof faults.form === "number") return response.writeHead(faults.form).end();
      return response.writeHead(request.method === "POST" ? 303 : 405, request.method === "POST" ? { location: "/sent/" } : {}).end();
    }
    if (faults.missing?.includes(url.pathname)) return response.writeHead(404).end();
    let file = path.join(root, decodeURIComponent(url.pathname));
    if (!file.startsWith(root)) return response.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!existsSync(file)) return response.writeHead(404).end();
    const type = TYPES[path.extname(file)] ?? "application/octet-stream";
    const swap = faults.replace?.[url.pathname];
    const body = swap ? Buffer.from(swap(readFileSync(file, "utf8"))) : readFileSync(file);
    response.writeHead(200, { "content-type": type, "content-length": body.length });
    response.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    faults,
    close: () => new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}

/** What was published: each page's path as served, and the sha256 of its HTML. Written at publish time in production. */
export function manifestOf(root: string): Record<string, string> {
  const manifest: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith(".html")) {
        const rel = `/${path.relative(root, full).split(path.sep).join("/")}`;
        manifest[rel.endsWith("/index.html") ? rel.slice(0, -"index.html".length) : rel] = sha256(readFileSync(full));
      }
    }
  };
  walk(root);
  return manifest;
}
