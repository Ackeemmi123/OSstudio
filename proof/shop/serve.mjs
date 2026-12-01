/**
 * Serves one built site from this machine, with text compressed as a host would send it.
 * For measuring only: node proof/shop/serve.mjs proof/out/kajo 3391
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { gzipSync } from "node:zlib";

const dir = path.resolve(process.argv[2] ?? "proof/out/kajo");
const port = Number(process.argv[3] ?? 3391);
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

createServer((request, response) => {
  let file = path.join(dir, decodeURIComponent(new URL(request.url, "http://localhost").pathname));
  if (!file.startsWith(dir)) return response.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
  const found = existsSync(file);
  if (!found) file = path.join(dir, "404.html");
  const type = TYPES[path.extname(file)] ?? "application/octet-stream";
  const body = readFileSync(file);
  const packed = type.startsWith("font/") || !/gzip/.test(request.headers["accept-encoding"] ?? "") ? body : gzipSync(body);
  response.writeHead(found ? 200 : 404, { "content-type": type, "content-length": packed.length, ...(packed === body ? {} : { "content-encoding": "gzip" }), "cache-control": "public, max-age=3600" });
  response.end(packed);
}).listen(port, "127.0.0.1", () => console.log(`Serving ${dir} at http://127.0.0.1:${port}`));
