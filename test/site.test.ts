import { describe, expect, it, vi } from "vitest";
import { LIMITS } from "../src/config.ts";
import { handle, type Env } from "../src/index.ts";
import { Client } from "../src/net/client.ts";
import { readIdentity } from "../src/site/identity.ts";
import { plainSvg, readPicture } from "../src/site/image.ts";
import { allowedHosts, allowPattern, takeScreen, type ScreenOptions } from "../src/site/screen.ts";
import { world } from "./helpers.ts";

const png = (w = 64, h = 64, extra = 0) => {
  const b = new Uint8Array(33 + extra), v = new DataView(b.buffer);
  b.set([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  v.setUint32(16, w); v.setUint32(20, h);
  return b;
};
const webp = (w = 1280, h = 800) => {
  const b = new Uint8Array(40);
  b.set(new TextEncoder().encode("RIFF....WEBPVP8X"));
  b.set([(w - 1) & 255, (w - 1) >> 8, 0, (h - 1) & 255, (h - 1) >> 8, 0], 24);
  return b;
};
const jpeg = (w: number, h: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, ...new Array(20).fill(0)]);
const ico = (inner: Uint8Array) => {
  const b = new Uint8Array(22 + inner.length), v = new DataView(b.buffer);
  v.setUint16(2, 1, true); v.setUint16(4, 1, true); v.setUint32(14, inner.length, true); v.setUint32(18, 22, true);
  b.set(inner, 22);
  return b;
};
const svg = (inner: string, attrs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"${attrs}>${inner}</svg>`;
const bytes = (s: string) => new TextEncoder().encode(s);

describe("pictures from strangers", () => {
  it("goes by the bytes, not the name", () => {
    expect(readPicture(png())?.type).toBe("image/png");
    expect(readPicture(webp())?.type).toBe("image/webp");
    expect(readPicture(jpeg(300, 200))?.type).toBe("image/jpeg");
    expect(readPicture(ico(png(32, 32)))?.type).toBe("image/x-icon");
    expect(readPicture(bytes("<!doctype html><script>alert(1)</script>"))).toBeNull();
    expect(readPicture(bytes("GIF89a"))).toBeNull();
    expect(readPicture(new Uint8Array(0))).toBeNull();
    expect(readPicture(crypto.getRandomValues(new Uint8Array(500)))).toBeNull();
  });
  it("refuses pictures that unpack into something huge", () => {
    expect(readPicture(png(60000, 60000))).toBeNull();
    expect(readPicture(png(4000, 4000))).toBeNull();
    expect(readPicture(png(0, 10))).toBeNull();
    expect(readPicture(jpeg(30000, 30000))).toBeNull();
    expect(readPicture(webp(16000, 16000))).toBeNull();
    expect(readPicture(ico(png(60000, 60000)))).toBeNull();
  });
  it("allows an SVG made of plain shapes", () => {
    for (const s of [
      svg('<path d="M0 0h9v9z" fill="#036DA0"/>'),
      `<?xml version="1.0" encoding="utf-8"?>\n<!-- Generator: Adobe Illustrator -->\n${svg('<style type="text/css">.st0{fill:#fff;}</style><g class="st0"><circle cx="1" cy="1" r="1"/></g>')}\n`,
      svg('<defs><linearGradient id="a"><stop offset="0" stop-color="red"/></linearGradient><clipPath id="c"><rect width="9" height="9"/></clipPath></defs><g clip-path="url(#c)"><path fill="url(#a)" d="M0 0"/></g>'),
      svg("<title>Trust</title>"),
    ]) expect(plainSvg(s), s).toBe(true);
  });
  it.each([
    ["a script", "<script>alert(1)</script>"], ["a namespaced script", '<s:script xmlns:s="http://www.w3.org/2000/svg">alert(1)</s:script>'],
    ["an event", '<path onload="alert(1)" d="M0"/>'], ["an event without quotes", "<path onload=alert(1) />"], ["HTML inside", "<foreignObject><p>x</p></foreignObject>"],
    ["another file", '<image href="https://evil.nz/x.png"/>'], ["a far use", '<use href="https://evil.nz/x.svg#a"/>'], ["any use, which can multiply", '<g id="a"/><use href="#a"/>'],
    ["a far fill", '<path fill="url(https://evil.nz/#a)"/>'], ["a far style", '<path style="fill:url(//evil.nz/a)"/>'], ["a style import", "<style>@import 'https://evil.nz/x.css';</style>"],
    ["a coded style", "<style>.a{fill:&#117;rl(https://evil.nz/a)}</style>"], ["an escaped style", "<style>.a{fill:\\75rl(https://evil.nz)}</style>"], ["a hidden comment", "<!-- --!> <style> --> <script>alert(1)</script>"], ["CDATA", "<style><![CDATA[.a{}]]></style>"],
    ["animation", '<animate attributeName="d"/>'], ["a link", '<a href="javascript:alert(1)"><path/></a>'], ["entities", '<path d="&#x6a;"/>'], ["a filter", '<g filter="url(#f)"/>'],
    ["nested clips", '<clipPath id="a" clip-path="url(#b)"><rect/></clipPath>'], ["an unclosed tag", "<g>"], ["a data link", '<linearGradient href="data:image/svg+xml,x"/>'],
  ])("refuses an SVG with %s", (_, inner) => expect(plainSvg(svg(inner))).toBe(false));
  it("refuses other tricky SVG files, quickly", () => {
    expect(plainSvg(`<!DOCTYPE svg [<!ENTITY a "b">]>${svg("")}`)).toBe(false);
    expect(plainSvg(svg("<path/>".repeat(2000)))).toBe(false);
    expect(plainSvg(`<g>${svg("")}</g>`)).toBe(false);
    expect(plainSvg("")).toBe(false);
    const t = Date.now();
    for (const s of [`<svg ${"a ".repeat(30000)}`, `<svg ${' a="b"'.repeat(10000)}!`, `<svg>${" ".repeat(60000)}<`, `<!--${"-".repeat(60000)}`]) expect(plainSvg(s)).toBe(false);
    expect(Date.now() - t).toBeLessThan(1000);
  });
});

describe("what a homepage calls itself", () => {
  const read = (html: string, url = "https://trust.nz/") => readIdentity(url, html);
  it("reads the name, title, icons, logo and share picture", () => {
    const i = read(`<head><title>Home &ndash; Harbour &amp; Co</title><meta property="og:site_name" content="Harbour"><meta property="og:image" content="/share.jpg">
      <link rel="shortcut icon" href="/f.ico"><link rel="icon" sizes="192x192" href="https://cdn.nz/i.png"><script src="https://cdn.nz/a.js"></script>
      <script type="application/ld+json">{"@graph":[{"@type":"Organization","logo":{"url":"/logo.png"}}]}</script></head><img class="custom-logo" src="/head.png"><img alt="Our sponsor logo" src="/s.png">`);
    expect(i).toEqual({
      name: "Harbour", title: "Home \u2013 Harbour & Co", icons: ["https://cdn.nz/i.png", "https://trust.nz/f.ico"], cover: "https://trust.nz/share.jpg",
      logos: [{ url: "https://trust.nz/logo.png", sure: true }, { url: "https://trust.nz/head.png", sure: false }], hosts: ["cdn.nz"],
    });
  });
  it("never picks a sponsor's logo, a script address or a plain http picture", () => {
    const i = read(`<img class="sponsor-logo" src="/s.png"><img class="logo" src="javascript:alert(1)"><img class="logo" src="http://trust.nz/l.png"><img class="logo" src="data:image/png;base64,AA"><link rel="icon" href="data:,">`);
    expect([i.logos, i.icons]).toEqual([[], []]);
  });
  it("survives broken and hostile markup", () => {
    expect(read("").title).toBeNull();
    expect(read(`<title>${"x".repeat(9000)}</title>`).title!.length).toBeLessThanOrEqual(90);
    expect(read("<title>jane@trust.nz \u202egnp.exe</title>").title).toBe("***@trust.nz gnp.exe");
    expect(read(`<script type="application/ld+json">${"[".repeat(20000)}</script>`).logos).toEqual([]);
    expect(read('<base href="https://["><link rel=icon href="//[">').icons).toEqual([]);
  });
  it("ignores a very long base address", () => {
    const base = (n: number) => `https://cdn.nz/${"a".repeat(n - 16)}/`;
    expect(read(`<base href="${base(1024)}"><link rel="icon" href="f.ico">`).icons).toEqual([`${base(1024)}f.ico`]);
    expect(read(`<base href="${base(1025)}"><link rel="icon" href="f.ico">`).icons).toEqual(["https://trust.nz/f.ico"]);
  });
  it("stops keeping icon links after 40", () => {
    const small = (n: number) => Array.from({ length: n }, (_, i) => `<link rel="icon" href="/${i}.png">`).join("");
    const best = '<link rel="icon" sizes="192x192" href="/best.png">';
    expect(read(small(39) + best).icons[0]).toBe("https://trust.nz/best.png");
    expect(read(small(40) + best).icons).toEqual(["https://trust.nz/0.png", "https://trust.nz/1.png"]);
  });
});

describe("fetching pictures", () => {
  const dns = { "good.nz A": ["93.184.216.34"], "cdn.nz A": ["93.184.216.35"], "inside.nz A": ["10.0.0.5"], "meta.nz AAAA": ["fd00::1"] };
  const get = async (url: string, sites = {}) => { const w = world(dns, sites); return { p: await w.client().picture(url), w }; };
  it("fetches from another public host", async () => expect((await get("https://cdn.nz/i.png", { "https://cdn.nz/i.png": { body: png() } })).p?.type).toBe("image/png"));
  it.each([
    "https://inside.nz/i.png", "https://meta.nz/i.png", "https://127.0.0.1/i.png", "https://169.254.169.254/latest", "https://[::1]/", "https://localhost/i.png",
    "http://cdn.nz/i.png", "https://cdn.nz:8443/i.png", "https://user:pass@cdn.nz/i.png", "file:///etc/passwd", "https://nowhere.nz/i.png",
  ])("never opens %s", async (url) => { const { p, w } = await get(url); expect(p).toBeNull(); expect(w.visited).toEqual([]); });
  it("asks Cloudflare not to keep a copy, on every hop", async () => {
    const w = world(dns, { "https://cdn.nz/a": { status: 302, headers: { location: "/b" } }, "https://cdn.nz/b": { body: png() } }), asked: unknown[] = [];
    const client = new Client("production", (url, init) => { if (url.startsWith("https://cdn.nz/")) asked.push(init?.cache); return w.fetcher(url, init); });
    expect((await client.picture("https://cdn.nz/a"))?.type).toBe("image/png");
    expect(asked).toEqual(["no-store", "no-store"]);
  });
  it("checks every redirect again and gives up after two", async () => {
    const hop = (location: string) => ({ status: 302, headers: { location } });
    const bad = await get("https://cdn.nz/a", { "https://cdn.nz/a": hop("https://inside.nz/x") });
    expect([bad.p, bad.w.visited]).toEqual([null, ["https://cdn.nz/a"]]);
    const loop = await get("https://cdn.nz/a", { "https://cdn.nz/a": hop("/a") });
    expect([loop.p, loop.w.visited.length]).toEqual([null, 3]);
  });
  it("drops files that are too big, missing or not pictures", async () => {
    expect((await get("https://cdn.nz/a", { "https://cdn.nz/a": { body: png(64, 64, LIMITS.pictureBytes) } })).p).toBeNull();
    expect((await get("https://cdn.nz/a", { "https://cdn.nz/a": { status: 404, body: png() } })).p).toBeNull();
    expect((await get("https://cdn.nz/a", { "https://cdn.nz/a": { headers: { "content-type": "image/png" }, body: "<html>" } })).p).toBeNull();
    expect((await get("https://cdn.nz/a", { "https://cdn.nz/a": { fail: true } })).p).toBeNull();
  });
  it("in preview only opens our own site", async () => {
    const w = world({ "cdn.nz A": ["93.184.216.35"] }, { "https://cdn.nz/a": { body: png() } });
    expect(await w.client("preview").picture("https://cdn.nz/a")).toBeNull();
    expect(w.visited).toEqual([]);
  });
});

describe("the picture of the homepage", () => {
  it("lets the browser load from checked public hosts only", async () => {
    const w = world({ "good.nz A": ["93.184.216.34"], "cdn.nz A": ["93.184.216.35"], "inside.nz A": ["10.0.0.5"] });
    const hosts = await allowedHosts(w.client(), "good.nz", ["cdn.nz", "inside.nz", "nowhere.nz", "www.googletagmanager.com", "fonts.googleapis.com"], false);
    expect(hosts).toContain("cdn.nz"); expect(hosts).toContain("fonts.gstatic.com");
    for (const h of ["inside.nz", "nowhere.nz", "www.googletagmanager.com"]) expect(hosts).not.toContain(h);
    const ok = new RegExp(allowPattern(hosts));
    for (const u of ["https://good.nz/", "https://cdn.nz/a.js"]) expect(ok.test(u), u).toBe(true);
    for (const u of ["http://good.nz/", "https://good.nz:8443/", "https://goodxnz/", "https://good.nz.evil.nz/", "https://good.nz@evil.nz/", "https://10.0.0.5/", "https://[::1]/", "http://169.254.169.254/", "file:///etc/passwd", "ws://good.nz/", "https://evil.nz/https://good.nz/"]) expect(ok.test(u), u).toBe(false);
  });
  it("on a developer's machine loads only our own site", async () => {
    const w = world({ "thecolab.ai A": ["93.184.216.34"], "cdn.nz A": ["93.184.216.35"] });
    expect(await allowedHosts(w.client("preview"), "thecolab.ai", ["cdn.nz", "fonts.googleapis.com"], true)).toEqual(["thecolab.ai"]);
    expect(await allowedHosts(w.client("preview"), "good.nz", [], true)).toEqual([]);
  });
  it("gives up quietly on errors, wrong files and delays", async () => {
    const shot = (r: () => Promise<Response>) => takeScreen({ quickAction: r }, "https://good.nz/", ["good.nz"]);
    expect((await shot(async () => new Response(webp())))?.type).toBe("image/webp");
    expect(await shot(async () => new Response("no", { status: 429 }))).toBeNull();
    expect(await shot(async () => new Response("<html>"))).toBeNull();
    expect(await shot(async () => { throw new Error("no browser"); })).toBeNull();
    vi.useFakeTimers();
    try {
      const p = shot(() => new Promise(() => {}));
      await vi.advanceTimersByTimeAsync(LIMITS.screenMs + 10);
      expect(await p).toBeNull();
    } finally { vi.useRealTimers(); }
  });
});

describe("pictures in a check", () => {
  const allow = { limit: async () => ({ success: true }) } as RateLimit;
  const env: Env = { MODE: "production", LIMIT_CLIENT: allow, LIMIT_TARGET: allow };
  const dns = { "good.nz A": ["93.184.216.34"] };
  const page = '<title>Good</title><meta property="og:image" content="/share.png"><img class="logo" src="/logo.png">';
  const sites = { "https://good.nz/": { headers: { "content-type": "text/html" }, body: page }, "https://good.nz/logo.png": { body: png() }, "https://good.nz/share.png": { body: png(600, 300) }, "https://good.nz/favicon.ico": { body: ico(png(32, 32)) } };
  const run = async (e: Env, s: Parameters<typeof world>[1] = sites) => {
    const w = world(dns, s);
    const res = await handle(new Request("https://check.nz/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: '{"address":"good.nz","permission":true}' }), e, w.fetcher);
    return { w, all: (await res.text()).trim().split("\n").map((l) => JSON.parse(l)) };
  };
  const kinds = (all: any[]) => all.filter((e) => e.t === "picture").map((e) => e.kind).sort();

  it("sends them only after the report, and falls back to the share picture", async () => {
    const { all } = await run(env);
    expect(kinds(all)).toEqual(["cover", "icon", "logo"]);
    expect(all.findIndex((e) => e.t === "picture")).toBeGreaterThan(all.findIndex((e) => e.t === "done"));
    expect(all.find((e) => e.kind === "logo").sure).toBe(false);
  });
  it("uses the real picture when the switch is on and the browser works", async () => {
    const quickAction = vi.fn(async (_: string, _o: ScreenOptions) => new Response(webp()));
    const { all } = await run({ ...env, SCREENSHOTS: "on", BROWSER: { quickAction } });
    expect(kinds(all)).toEqual(["icon", "logo", "screen"]);
    expect(quickAction).toHaveBeenCalledTimes(1);
    expect(quickAction.mock.calls[0]![1]).toMatchObject({ url: "https://good.nz/", cacheTTL: 0 });
  });
  it.each([["the switch is off", { BROWSER: { quickAction: vi.fn() } }], ["there is no browser", { SCREENSHOTS: "on" }]])("takes no picture when %s", async (_, extra) => {
    const { all } = await run({ ...env, ...(extra as Partial<Env>) });
    expect(kinds(all)).toEqual(["cover", "icon", "logo"]);
    if ("BROWSER" in extra) expect(extra.BROWSER!.quickAction).not.toHaveBeenCalled();
  });
  it("gives the same results when every picture is broken", async () => {
    const strip = (all: any[]) => all.find((e) => e.t === "done").report.results.map((r: any) => [r.id, r.status, r.summary]);
    const good = await run(env), bad = await run(env, { "https://good.nz/": sites["https://good.nz/"] });
    expect(kinds(bad.all)).toEqual([]);
    expect(strip(bad.all)).toEqual(strip(good.all));
    expect(bad.all.some((e) => e.t === "error")).toBe(false);
  });
  it("stays inside the request limit", async () => {
    const { w } = await run(env);
    expect(w.visited.length + w.looked.length).toBeLessThanOrEqual(LIMITS.requests);
  });
});

describe("GIF frames", () => {
  const gif = (w: number, h: number, frame: number[]) => { const u = (n: number) => [n & 255, n >> 8]; return new Uint8Array([...bytes("GIF89a"), ...u(w), ...u(h), 0x80, 0, 0, 0, 0, 0, 255, 255, 255, 0x21, 0xf9, 4, 0, 0, 0, 0, 0, 0x2c, ...frame.flatMap(u), 0, 2, 2, 0x44, 1, 0, 0x3b]); };
  it("must fit inside the picture", () => {
    expect(readPicture(gif(20, 20, [0, 0, 20, 20]))?.type).toBe("image/gif");
    expect(readPicture(gif(20, 20, [0, 0, 60000, 60000]))).toBeNull();
    expect(readPicture(gif(20, 20, [10, 0, 20, 20]))).toBeNull();
  });
});
