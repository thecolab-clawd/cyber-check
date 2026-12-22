import http from "node:http";
import net from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createProxy } from "../scripts/preview-proxy.mjs";

let proxy, app;
let seen = [];
let port = 0;
const listen = (s) => new Promise((r) => s.listen(0, "127.0.0.1", () => r(s.address().port)));

beforeAll(async () => {
  app = http.createServer((q, s) => {
    seen.push(`${q.method} ${q.url} ${q.headers["cf-connecting-ip"] ?? "-"}`);
    q.resume();
    s.setHeader("x-secret", "path");
    s.end("ok");
  });
  proxy = createProxy({ host: "127.0.0.1", port: await listen(app) });
  port = await listen(proxy);
});
afterAll(() => { proxy.close(); app.close(); });

/** Sends exact bytes, because fetch() would tidy them up. */
const raw = (text) =>
  new Promise((resolve) => {
    seen = [];
    let reply = "";
    const c = net.connect(port, "127.0.0.1", () => c.write(text));
    c.on("data", (d) => (reply += d));
    c.on("error", () => {});
    setTimeout(() => { c.destroy(); resolve({ status: reply.split(" ")[1] ?? "", seen, reply }); }, 120);
  });
const inner = "GET /cdn-cgi/explorer HTTP/1.1\r\nHost: x\r\n\r\n";
const chunked = `Transfer-Encoding: chunked\r\n\r\n${inner.length.toString(16)}\r\n${inner}\r\n0\r\n\r\n`;

it("lets the site through and drops unknown headers", async () => {
  const r = await raw("GET /?x=1 HTTP/1.1\r\nHost: x\r\ncf-connecting-ip: 8.8.8.8\r\n\r\n");
  expect(r.seen).toEqual(["GET / 8.8.8.8"]);
  expect(r.reply).not.toContain("x-secret");
});
it.each([
  ["a debug page", "GET /cdn-cgi/explorer HTTP/1.1\r\nHost: x\r\n\r\n"],
  ["a full address", "GET http://127.0.0.1/cdn-cgi/explorer HTTP/1.1\r\nHost: x\r\n\r\n"],
  ["dot segments", "GET /assets/../cdn-cgi/explorer HTTP/1.1\r\nHost: x\r\n\r\n"],
  ["an encoded path", "GET /%63dn-cgi/explorer HTTP/1.1\r\nHost: x\r\n\r\n"],
  ["CONNECT", "CONNECT 127.0.0.1:80 HTTP/1.1\r\nHost: x\r\n\r\n"],
  ["Upgrade", "GET / HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n"],
  ["a chunked GET", `GET / HTTP/1.1\r\nHost: x\r\n${chunked}`],
  ["a chunked HEAD", `HEAD / HTTP/1.1\r\nHost: x\r\n${chunked}`],
  ["a chunked POST", `POST /api/check HTTP/1.1\r\nHost: x\r\n${chunked}`],
  ["both lengths", `POST /api/check HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\n${chunked}`],
  ["a GET with a body", `GET / HTTP/1.1\r\nHost: x\r\nContent-Length: ${inner.length}\r\n\r\n${inner}`],
  ["a long POST", `POST /api/check HTTP/1.1\r\nHost: x\r\nContent-Length: 99999\r\n\r\n`],
  ["two caller addresses", "GET / HTTP/1.1\r\nHost: x\r\ncf-connecting-ip: 8.8.8.8\r\ncf-connecting-ip: 9.9.9.9\r\n\r\n"],
  ["a made-up caller", "GET / HTTP/1.1\r\nHost: x\r\ncf-connecting-ip: abc\r\n\r\n"],
])("never passes on %s", async (_, text) => expect((await raw(text)).seen).toEqual([]));

it("stops the check when the visitor leaves, and keeps running", async () => {
  let left;
  const gone = new Promise((r) => { left = r; });
  const slow = http.createServer((q, s) => { q.resume(); s.on("close", left); s.writeHead(200, { "content-type": "application/x-ndjson" }); s.write("{}\n"); });
  const front = createProxy({ host: "127.0.0.1", port: await listen(slow) });
  const at = await listen(front);
  const c = net.connect(at, "127.0.0.1", () => c.write("POST /api/check HTTP/1.1\r\nHost: x\r\nContent-Length: 2\r\n\r\n{}"));
  c.once("data", () => c.destroy());
  await gone;
  expect((await fetch(`http://127.0.0.1:${at}/nope`)).status).toBe(404);
  front.close(); slow.close();
});
