import { describe, expect, it } from "vitest";
import { modeFrom, LIMITS } from "../src/config.ts";
import { Client, decodeTxt } from "../src/net/client.ts";
import { parseInput, validateHost } from "../src/net/hostname.ts";
import { isPublicAddress } from "../src/net/ip.ts";
import { world } from "./helpers.ts";

describe("addresses", () => {
  it.each(["8.8.8.8", "1.1.1.1", "172.15.0.1", "172.32.0.1", "100.63.0.1", "2606:4700::1111", "2400:cb00::1", "2001:4860:4860::8888"])("allows %s", (a) => expect(isPublicAddress(a)).toBe(true));
  it.each([
    "0.0.0.0", "10.1.2.3", "100.64.0.1", "100.127.255.255", "127.0.0.1", "127.9.9.9", "169.254.169.254", "172.16.0.1", "172.31.255.255",
    "192.0.0.1", "192.0.2.1", "192.88.99.1", "192.168.0.1", "198.18.0.1", "198.19.255.255", "198.51.100.1", "203.0.113.1", "224.0.0.1", "255.255.255.255",
    "::", "::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "::ffff:7f00:1", "::127.0.0.1", "fe80::1", "fe80::1%eth0", "fc00::1", "fd00:ec2::254", "ff02::1",
    "64:ff9b::7f00:1", "64:ff9b:1::1", "2001::1", "2001:db8::1", "2002:7f00:1::", "3fff::1", "100::1", "fec0::1",
    "", "abc", "1.2.3", "1.2.3.4.5", "01.2.3.4", "256.1.1.1", "0x7f.0.0.1", "2130706433", "1::2::3", "2606:4700:::1", "2606:1:2:3:4:5:6:7:8",
  ])("blocks %s", (a) => expect(isPublicAddress(a)).toBe(false));
});

describe("what people type", () => {
  it.each([
    ["Example.co.nz", "example.co.nz", "example.co.nz"],
    ["https://www.charity.org.nz/about?x=1#y", "www.charity.org.nz", "charity.org.nz"],
    ["  shop.example.nz. ", "shop.example.nz", "example.nz"],
    ["tōtara.nz", "xn--ttara-g9a.nz", "xn--ttara-g9a.nz"],
    ["foo.github.io", "foo.github.io", "foo.github.io"],
  ])("accepts %s", (i, host, domain) => expect(parseInput(i)).toMatchObject({ ok: true, host, domain }));
  it.each([
    "", "   ", "localhost", "printer", "router.local", "db.internal", "metadata.google.internal", "x.home.arpa", "1.0.0.127.in-addr.arpa", "abc.onion",
    "a.test", "a.invalid", "a.example", "server.lan", "box.corp", "co.nz", "māori.nz", "nz", "github.io",
    "127.0.0.1", "http://127.0.0.1/", "0x7f.1", "2130706433", "0177.0.0.1", "127.1", "[::1]", "http://[::1]/", "[::ffff:7f00:1]", "１２７.0.0.1", "127。0。0。1",
    "example.nz:8080", "https://user:pw@example.nz", "me@example.nz", "ftp://example.nz", "file:///etc/passwd", "javascript:alert(1)",
    "exa mple.nz", "example.nz\r\nHost: x", "ex%61mple.nz", "-bad.nz", "bad-.nz", "_dmarc.example.nz", "a..nz", `${"a".repeat(64)}.nz`, `${"a.".repeat(130)}nz`,
    null, 42, {}, ["example.nz"],
  ])("refuses %j", (i) => expect(parseInput(i).ok).toBe(false));
  it("knows a shared service from your own domain", () => {
    expect(parseInput("foo.github.io")).toMatchObject({ shared: true });
    expect(parseInput("good.org.nz")).toMatchObject({ shared: false });
  });
  it("treats a backslash as the end of the name, as browsers do", () => expect(parseInput("example.nz\\@127.0.0.1")).toMatchObject({ ok: true, host: "example.nz" }));
  it("checks redirect hosts with the same rules", () => expect(validateHost("[::1]").ok).toBe(false));
});

describe("mode", () => {
  it("is preview unless it says exactly production", () => {
    for (const v of [undefined, "", "Production", "prod", "true", null]) expect(modeFrom(v)).toBe("preview");
    expect(modeFrom("production")).toBe("production");
  });
});

const PUBLIC = { "good.nz A": ["93.184.216.34"], "www.good.nz A": ["93.184.216.34"] };

describe("visiting a site", () => {
  it.each([
    ["private IPv4", { "good.nz A": ["10.0.0.1"] }],
    ["private IPv6", { "good.nz AAAA": ["fd00::1"] }],
    ["one private address among public ones", { "good.nz A": ["93.184.216.34", "127.0.0.1"] }],
    ["public IPv4 with loopback IPv6", { "good.nz A": ["93.184.216.34"], "good.nz AAAA": ["::1"] }],
  ])("never contacts a name with %s", async (_, dns) => {
    const w = world(dns, { "https://good.nz/": {} });
    expect((await w.client().visit("https://good.nz/")).kind).toBe("refused");
    expect(w.visited).toEqual([]);
  });

  it("does not go ahead when only half of the address lookup worked", async () => {
    const w = world({ "good.nz A": ["93.184.216.34"], "good.nz AAAA": "timeout" }, { "https://good.nz/": {} });
    expect((await w.client().visit("https://good.nz/")).kind).toBe("error");
    expect(w.visited).toEqual([]);
  });

  it.each([
    "http://127.0.0.1/", "http://169.254.169.254/latest/", "http://[::1]/", "http://localhost/", "http://2130706433/", "https://good.nz:8443/",
    "https://u:p@good.nz/", "file:///etc/passwd", "http://inside.good.nz/",
  ])("does not follow a redirect to %s", async (location) => {
    const w = world({ ...PUBLIC, "inside.good.nz A": ["192.168.1.1"] }, { "https://good.nz/": { status: 302, headers: { location } } });
    expect((await w.client().visit("https://good.nz/")).kind).toBe("refused");
    expect(w.visited).toEqual(["https://good.nz/"]);
  });

  it("stops at a different organisation", async () => {
    const w = world(PUBLIC, { "https://good.nz/": { status: 301, headers: { location: "https://other.nz/delete" } } });
    expect(await w.client().visit("https://good.nz/")).toMatchObject({ kind: "elsewhere" });
    expect(w.visited).toEqual(["https://good.nz/"]);
  });

  it("gives up on a redirect loop", async () => {
    const w = world(PUBLIC, { "https://good.nz/": { status: 302, headers: { location: "/" } } });
    expect((await w.client().visit("https://good.nz/")).kind).toBe("error");
    expect(w.visited.length).toBe(LIMITS.redirects + 1);
  });

  it.each([520, 522, 525, 526, 530])("treats Cloudflare's own %i as a failed visit", async (status) => {
    const w = world(PUBLIC, { "https://good.nz/": { status } });
    expect((await w.client().visit("https://good.nz/")).kind).toBe("error");
  });
});

describe("preview", () => {
  it("contacts nothing but the listed sites", async () => {
    const w = world(PUBLIC, { "https://good.nz/": {} });
    expect((await w.client("preview").visit("https://good.nz/")).kind).toBe("refused");
    expect(w.visited).toEqual([]);
  });
  it.each(["evil-thecolab.ai", "thecolab.ai.evil.nz", "x.thecolab.ai"])("is not fooled by %s", (h) => expect(world({}).client("preview").canVisit(h)).toBe(false));
  it.each(["https://other.nz/", "https://x.thecolab.ai/"])("refuses a redirect off the list to %s", async (location) => {
    const w = world({ "thecolab.ai A": ["93.184.216.34"], "x.thecolab.ai A": ["93.184.216.34"] }, { "https://thecolab.ai/": { status: 302, headers: { location } } });
    await w.client("preview").visit("https://thecolab.ai/");
    expect(w.visited).toEqual(["https://thecolab.ai/"]);
  });
});

describe("limits", () => {
  it("stops after the request limit", async () => {
    const w = world({});
    const c = w.client();
    const out = await Promise.all(Array.from({ length: 60 }, (_, i) => c.dns(`n${i}.nz`, "A")));
    expect(w.looked.length).toBe(LIMITS.requests);
    expect(out.filter((o) => o.kind === "error").length).toBe(60 - LIMITS.requests);
  });
  it("keeps to the connection limit", async () => {
    let now = 0, most = 0;
    const c = new Client("production", async () => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 5));
      now--;
      return Response.json({ Status: 0 });
    });
    await Promise.all(Array.from({ length: 20 }, (_, i) => c.dns(`n${i}.nz`, "A")));
    expect(most).toBe(LIMITS.concurrency);
  });
  it("stops when time runs out", async () => {
    const w = world({});
    expect((await new Client("production", w.fetcher, 0).dns("a.nz", "A")).kind).toBe("error");
    expect(w.looked).toEqual([]);
  });
  it("throws away a huge DNS answer", async () => {
    const c = new Client("production", async () => new Response("x".repeat(LIMITS.dnsResponseBytes + 1)));
    expect((await c.dns("a.nz", "TXT")).kind).toBe("error");
  });
  it.each(["not json", "null", "[]", "{}"])("treats a garbled DNS answer (%s) as failed", async (body) => {
    expect((await new Client("production", async () => new Response(body)).dns("a.nz", "TXT")).kind).toBe("error");
  });
});

it("joins split TXT records", () => {
  expect(decodeTxt('"v=spf1 inc" "lude:a.nz \\"q\\" \\059 -all"')).toBe('v=spf1 include:a.nz "q" ; -all');
});
