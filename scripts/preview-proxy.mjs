// Sits between a temporary Cloudflare Tunnel and `wrangler dev`.
// wrangler dev also serves debugging pages (under /cdn-cgi/) that must never be public,
// so only the exact paths this site needs are let through.
//
// Only use this behind a Cloudflare Tunnel. Cloudflare sets cf-connecting-ip itself;
// behind anything else a caller could make it up and get round the rate limit.
import { readdirSync } from "node:fs";
import http from "node:http";
import { isIP } from "node:net";
import { pipeline } from "node:stream";
import { pathToFileURL } from "node:url";

const MAX_BODY = 1024;
const READ = ["GET", "HEAD"];
const ALLOWED = new Map([
  ...["/", "/index.html", "/privacy", "/privacy.html", "/alerts", "/alerts.html", "/example.json", "/api/config",
    "/assets/logo-320.png", "/assets/logo-light-320.png", "/assets/favicon-32.png", "/assets/favicon-192.png",
    "/assets/apple-touch-icon.png", "/assets/miniature.webp", "/assets/inter-latin.woff2", "/assets/playfair-display-latin.woff2"].map((p) => [p, READ]),
  ["/api/check", ["POST"]],
  ...["signup", "confirm", "manage", "verify", "renew", "stop", "block"].map((p) => [`/api/alerts/${p}`, ["POST"]]),
]);
/** The built scripts and styles, by exact name. Read once, so a rebuild needs a restart. */
export const builtFiles = (dir) => {
  try { return readdirSync(dir).filter((f) => /^[\w-]+(\.[\w-]+)*\.(js|css)$/.test(f)).map((f) => `/app/${f}`); } catch { return []; }
};
const PASS_UP = ["content-type", "accept", "if-none-match"];
const PASS_DOWN = [
  "content-type", "content-length", "content-encoding", "cache-control", "etag", "location", "retry-after", "allow",
  "content-security-policy", "strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy",
];

const refuse = (res, status, text) => {
  if (res.headersSent || res.destroyed) return res.destroy();
  res.writeHead(status, { "content-type": "text/plain", "cache-control": "no-store", connection: "close" });
  res.end(text);
};

/** Reads the whole body first, so nothing is ever streamed through unmeasured. */
const readBody = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) { req.pause(); resolve(null); } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", () => resolve(null));
    req.on("close", () => resolve(null));
  });

export function createProxy(app, files = []) {
  const allowed = new Map([...ALLOWED, ...files.map((f) => [f, READ])]);
  const server = http.createServer((req, res) => { serve(req, res).catch(() => refuse(res, 500, "Something went wrong.")); });
  const serve = async (req, res) => {
    const limit = setTimeout(() => res.destroy(), 90000); // nobody gets to hold a connection open by reading slowly
    res.on("close", () => clearTimeout(limit));
    // Compared exactly, before any decoding. Query strings are dropped.
    const path = (req.url ?? "").split("?")[0];
    if (!allowed.get(path)?.includes(req.method)) return refuse(res, 404, "Not found");
    if (req.headers["transfer-encoding"] !== undefined) return refuse(res, 400, "Bad request");
    const declared = Number(req.headers["content-length"] ?? 0);
    if (!(declared <= (req.method === "POST" ? MAX_BODY : 0))) return refuse(res, 413, "Too long");
    const caller = req.headers["cf-connecting-ip"]; // duplicates arrive joined, so they fail isIP
    if (caller !== undefined && !isIP(caller)) return refuse(res, 400, "Bad request");

    const body = req.method === "POST" ? await readBody(req) : null;
    if (req.method === "POST" && body === null) return refuse(res, 413, "Too long");

    const headers = { host: `${app.host}:${app.port}` };
    for (const name of PASS_UP) if (req.headers[name] !== undefined) headers[name] = req.headers[name];
    if (caller) headers["cf-connecting-ip"] = caller;
    if (body) headers["content-length"] = String(body.length);
    // A fresh connection each time, so one visitor's reply can't reach another.
    const up = http.request({ ...app, path, method: req.method, headers, agent: false, timeout: 40000 }, (reply) => {
      if (res.destroyed) return reply.destroy(); // the visitor has already gone
      const out = {};
      for (const name of PASS_DOWN) if (reply.headers[name] !== undefined) out[name] = reply.headers[name];
      // Wrangler's own error pages can include file paths.
      if (reply.statusCode >= 500 && !/json/.test(out["content-type"] ?? "")) {
        reply.resume();
        return refuse(res, 502, "The preview isn't working right now.");
      }
      res.writeHead(reply.statusCode ?? 502, out);
      pipeline(reply, res, () => {}); // closes both sides if either fails
    });
    up.on("timeout", () => up.destroy());
    up.on("error", () => refuse(res, 502, "The preview isn't running right now."));
    res.on("close", () => up.destroy()); // stop the check when the visitor leaves
    up.end(body ?? undefined);
  };
  server.on("upgrade", (_req, socket) => socket.destroy());
  server.on("connect", (_req, socket) => socket.destroy());
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  server.maxConnections = 200;
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  createProxy({ host: "127.0.0.1", port: Number(process.env.APP_PORT ?? 8787) }, builtFiles(new URL("../dist/web/app", import.meta.url)))
    .listen(Number(process.env.PROXY_PORT ?? 8788), "127.0.0.1");
}
