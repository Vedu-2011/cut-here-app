/**
 * The built site on this computer, the way the host serves it: /test for test.html, and the headers from public/_headers.
 * With --feedback it also answers /api/feedback, with the real code and a folder instead of the store.
 *
 *   npm run build && npm run serve                              flag off, port 3410
 *   npm run build:feedback && npm run serve:feedback            flag on, port 3421. Answers go to .feedback-local/
 *
 * PORT changes the port. Only this computer can reach it.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { parseArgs, promisify } from "node:util";
import { gzip as pack } from "node:zlib";
import { handle } from "../src/feedback/handle.ts";
import { Limit } from "../src/feedback/limit.ts";
import { fileSlots } from "./file-slots.ts";

const gzip = promisify(pack);
const { values } = parseArgs({ options: { dir: { type: "string", default: "dist" }, feedback: { type: "string" } } });
const root = resolve(values.dir);
const port = Number(process.env.PORT ?? 3410);
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json",
  ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8",
};

/** public/_headers: a line with a path, then the headers for it. A path can end in a star. Every block that fits counts. */
const blocks: { path: string; headers: Record<string, string> }[] = [];
for (const l of (await readFile(resolve(root, "_headers"), "utf8")).split("\n")) {
  if (l.startsWith("/")) blocks.push({ path: l.trim(), headers: {} });
  else if (/^\s+[\w-]+:/.test(l)) blocks.at(-1)!.headers[l.slice(0, l.indexOf(":")).trim()] = l.slice(l.indexOf(":") + 1).trim();
}
const headersFor = (path: string): Record<string, string> =>
  Object.assign({}, ...blocks.filter((b) => (b.path.endsWith("*") ? path.startsWith(b.path.slice(0, -1)) : path === b.path)).map((b) => b.headers));

const limit = new Limit();
const store = values.feedback ? fileSlots(resolve(values.feedback)) : null;

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    if (store && url.pathname === "/api/feedback") {
      const body = req.method === "GET" || req.method === "HEAD" ? null : (Readable.toWeb(req) as ReadableStream<Uint8Array>);
      const request = new Request(url, { method: req.method!, headers: req.headers as Record<string, string>, body, duplex: "half" } as RequestInit);
      const answer = await handle(request, { address: req.socket.remoteAddress ?? "", limit, slots: () => store, now: () => new Date() });
      res.writeHead(answer.status, Object.fromEntries(answer.headers)).end();
      return;
    }
    const path = decodeURIComponent(url.pathname);
    const headers = headersFor(path);
    const file = resolve(root, `.${path.endsWith("/") ? `${path}index` : path}`);
    const inside = file.startsWith(root + sep) && !file.endsWith("_headers");
    const found = inside && (await readFile(file).then((data) => ({ data, kind: extname(file) }), () => readFile(`${file}.html`).then((data) => ({ data, kind: ".html" }), () => null)));
    if (!found) {
      res.writeHead(404, { ...headers, "content-type": "text/plain" }).end("Not found");
      return;
    }
    // The host sends its text files packed, so the loading times measured here mean something.
    const packed = found.kind !== ".woff2" && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
    res.writeHead(200, { ...headers, "content-type": TYPES[found.kind] ?? "application/octet-stream", ...(packed ? { "content-encoding": "gzip", vary: "accept-encoding" } : {}) })
      .end(packed ? await gzip(found.data) : found.data);
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port} serves ${values.dir}, feedback ${store ? "ON" : "off"}`));
