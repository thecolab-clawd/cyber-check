import { describe, expect, it } from "vitest";
import { Client } from "../src/net/client.ts";
import { ADVICE } from "../src/checks/advice.ts";
import { checkCaa, checkDnssec } from "../src/checks/domain.ts";
import { checkDkim, checkDmarc, checkMx, checkSpf } from "../src/checks/email.ts";
import { present, runChecks, sortResults } from "../src/checks/run.ts";
import { checkWebsite } from "../src/checks/website.ts";
import { loadFeeds } from "../src/feeds/store.ts";
import type { Finding } from "../src/checks/types.ts";
import { txt, world } from "./helpers.ts";

type Case = [string, Record<string, any>, string, string?];
const D = "good.nz";
const collect = async (c: Client) => { const out: Finding[] = []; await checkWebsite(c, D, (f) => out.push(f)); return out; };

describe("SPF", () => {
  const eleven = Array.from({ length: 11 }, (_, i) => `a:h${i}.nz`).join(" ");
  const cases: Case[] = [
    ["soft fail", { "good.nz TXT": [txt("v=spf1 mx ~all")] }, "pass"],
    ["hard fail, other TXT ignored", { "good.nz TXT": [txt("hello"), txt("v=spf1 -all")] }, "pass"],
    ["via redirect", { "good.nz TXT": [txt("v=spf1 redirect=_s.nz")], "_s.nz TXT": [txt("v=spf1 -all")] }, "pass"],
    ["none", {}, "fix", "spf-add"],
    ["lookalike v=spf10", { "good.nz TXT": [txt("v=spf10 -all")] }, "fix", "spf-add"],
    ["two records", { "good.nz TXT": [txt("v=spf1 -all"), txt("v=spf1 ~all")] }, "fix", "spf-merge"],
    ["+all", { "good.nz TXT": [txt("v=spf1 +all")] }, "fix", "spf-ending"],
    ["bare all", { "good.nz TXT": [txt("v=spf1 all")] }, "fix", "spf-ending"],
    ["neutral", { "good.nz TXT": [txt("v=spf1 ?all")] }, "fix", "spf-ending"],
    ["no ending", { "good.nz TXT": [txt("v=spf1 mx")] }, "fix", "spf-ending"],
    ["too many lookups", { "good.nz TXT": [txt(`v=spf1 ${eleven} -all`)] }, "fix", "spf-lookups"],
    ["missing include", { "good.nz TXT": [txt("v=spf1 include:gone.nz -all")] }, "fix", "spf-broken"],
    ["include loop", { "good.nz TXT": [txt("v=spf1 include:good.nz -all")] }, "fix", "spf-broken"],
    ["stray space", { "good.nz TXT": [txt("v=spf1 include: _spf.nz -all")] }, "fix", "spf-syntax"],
    ["typo", { "good.nz TXT": [txt("v=spf1 inlcude:a.nz -all")] }, "fix", "spf-syntax"],
    ["bad address", { "good.nz TXT": [txt("v=spf1 ip4:300.1.1.1 -all")] }, "fix", "spf-syntax"],
    ["senders after all", { "good.nz TXT": [txt("v=spf1 mx ~all include:b.nz ~all")] }, "fix", "spf-after-all"],
    ["two endings, nothing lost", { "good.nz TXT": [txt("v=spf1 mx ~all -all")] }, "pass"],
    ["open ending first", { "good.nz TXT": [txt("v=spf1 +all -all")] }, "fix", "spf-ending"],
    ["weak ending through a redirect", { "good.nz TXT": [txt("v=spf1 redirect=a.nz")], "a.nz TXT": [txt("v=spf1 ?all")] }, "fix", "spf-redirect"],
    ["macro with an equals sign", { "good.nz TXT": [txt("v=spf1 exists:%{l1r=}._spf.x.nz -all")] }, "pass"],
    ["mistake inside an include", { "good.nz TXT": [txt("v=spf1 include:a.nz -all")], "a.nz TXT": [txt("v=spf1 ip4:nope -all")] }, "fix", "spf-broken"],
    ["every kind of valid term", { "good.nz TXT": [txt("v=spf1 a mx/24 a:x.nz/24//64 ip4:1.2.3.0/24 ip4:1.2.3.4 ip6:2606:4700::/32 ip6:::1 exists:%{i}.x.nz ptr exp=e.nz foo=bar -all")] }, "pass"],
    ["lookup failed", { "good.nz TXT": "timeout" }, "unconfirmed"],
    ["refused", { "good.nz TXT": "refused" }, "unconfirmed"],
    ["include lookup failed", { "good.nz TXT": [txt("v=spf1 include:a.nz -all")], "a.nz TXT": "servfail" }, "unconfirmed"],
  ];
  it.each(cases)("%s", async (_, dns, status, advice) => {
    const f = await checkSpf(world(dns).client(), D);
    expect([f.status, f.advice]).toEqual([status, advice]);
  });
});

describe("DMARC", () => {
  const rec = (s: string) => ({ "_dmarc.good.nz TXT": [txt(s)] });
  const cases: Case[] = [
    ["reject", rec("v=DMARC1; p=reject"), "pass"],
    ["quarantine, pct 100", rec("v=DMARC1;p=quarantine;pct=100"), "pass"],
    ["none", {}, "fix", "dmarc-add"],
    ["two", { "_dmarc.good.nz TXT": [txt("v=DMARC1; p=reject"), txt("v=DMARC1; p=none")] }, "fix", "dmarc-merge"],
    ["watching", rec("v=DMARC1; p=none"), "fix", "dmarc-enforce"],
    ["no policy", rec("v=DMARC1; rua=mailto:a@b.nz"), "fix", "dmarc-policy"],
    ["partial", rec("v=DMARC1; p=reject; pct=20"), "fix", "dmarc-partial"],
    ["testing", rec("v=DMARC1; p=reject; t=y"), "fix", "dmarc-partial"],
    ["subdomains open", rec("v=DMARC1; p=reject; sp=none"), "fix", "dmarc-subdomains"],
    ["capital V", rec("V=DMARC1; p=reject"), "pass"],
    ["wrong case", rec("v=dmarc1; p=reject"), "fix", "dmarc-policy"],
    ["lookup failed", { "_dmarc.good.nz TXT": "servfail" }, "unconfirmed"],
  ];
  it.each(cases)("%s", async (_, dns, status, advice) => {
    const f = await checkDmarc(world(dns).client(), D);
    expect([f.status, f.advice]).toEqual([status, advice]);
  });
});

describe("DKIM", () => {
  const key = (n: number) => "A".repeat(n);
  const cases: Case[] = [
    ["2048-bit", { "google._domainkey.good.nz TXT": [txt(`v=DKIM1; k=rsa; p=${key(392)}`)] }, "pass"],
    ["1024-bit", { "k1._domainkey.good.nz TXT": [txt(`k=rsa; p=${key(216)}`)] }, "pass"],
    ["ed25519", { "s1._domainkey.good.nz TXT": [txt(`v=DKIM1; k=ed25519; p=${key(44)}`)] }, "pass"],
    ["512-bit", { "mail._domainkey.good.nz TXT": [txt(`v=DKIM1; p=${key(128)}`)] }, "fix", "dkim-weak"],
    ["wildcard DMARC record", { "google._domainkey.good.nz TXT": [txt("v=DMARC1; p=reject")] }, "unconfirmed"],
    ["wildcard junk", { "google._domainkey.good.nz TXT": [txt("p=reject")] }, "unconfirmed"],
    ["switched off", { "google._domainkey.good.nz TXT": [txt("v=DKIM1; p=")] }, "unconfirmed"],
    ["not found is never a fix", {}, "unconfirmed"],
    ["lookup failed", { "google._domainkey.good.nz TXT": "timeout" }, "unconfirmed"],
  ];
  it.each(cases)("%s", async (_, dns, status, advice) => {
    const f = await checkDkim(world(dns).client(), D);
    expect([f.status, f.advice]).toEqual([status, advice]);
  });
});

describe("MX", () => {
  const cases: Case[] = [
    ["found", { "good.nz MX": ["10 mx.nz."], "mx.nz A": ["93.184.216.34"] }, "pass"],
    ["says no email", { "good.nz MX": ["0 ."] }, "pass"],
    ["not there", { "good.nz MX": ["10 gone.nz."], "gone.nz A": "nxdomain", "gone.nz AAAA": "nxdomain" }, "fix", "mx-broken"],
    ["an IP address", { "good.nz MX": ["10 93.184.216.34."] }, "fix", "mx-broken"],
    ["none listed", {}, "unconfirmed"],
    ["lookup failed", { "good.nz MX": "timeout" }, "unconfirmed"],
    ["server lookup failed", { "good.nz MX": ["10 mx.nz."], "mx.nz A": "timeout" }, "unconfirmed"],
  ];
  it.each(cases)("%s", async (_, dns, status, advice) => {
    const f = await checkMx(world(dns).client(), D);
    expect([f.status, f.advice]).toEqual([status, advice]);
  });
});

describe("DNSSEC", () => {
  it.each([
    ["signed", { "good.nz DS": ["1 13 2 ab"], "good.nz SOA": ["x"] }, true, "pass", undefined],
    ["off", { "good.nz SOA": ["x"] }, false, "fix", "dnssec-add"],
    ["broken", { "good.nz DS": ["1 13 2 ab"], "good.nz SOA": "badsig", "good.nz SOA cd": ["x"] }, false, "fix", "dnssec-broken"],
    ["failing for some other reason", { "good.nz DS": ["1 13 2 ab"], "good.nz SOA": "servfail", "good.nz SOA cd": ["x"] }, false, "unconfirmed", undefined],
    ["down altogether", { "good.nz DS": ["1 13 2 ab"], "good.nz SOA": "servfail", "good.nz SOA cd": "servfail" }, false, "unconfirmed", undefined],
    ["on but not validated", { "good.nz DS": ["1 13 2 ab"], "good.nz SOA": ["x"] }, false, "unconfirmed", undefined],
    ["no such domain", { "good.nz DS": "nxdomain", "good.nz SOA": "nxdomain" }, false, "unconfirmed", undefined],
    ["lookup failed", { "good.nz DS": "timeout", "good.nz SOA": ["x"] }, false, "unconfirmed", undefined],
  ] as const)("%s", async (_, dns, ad, status, advice) => {
    const f = await checkDnssec(world(dns as any, {}, { ad }).client(), D);
    expect([f.status, f.advice]).toEqual([status, advice]);
  });
});

it("names the visitor's own entry when a provider's list is broken", async () => {
  const f = await checkSpf(world({ "good.nz TXT": [txt("v=spf1 include:a.nz -all")], "a.nz TXT": [txt("v=spf1 include:b.nz -all")], "b.nz TXT": [txt("v=spf1 ip4:nope -all")] }).client(), D);
  expect(f.summary).toContain("include:a.nz");
});

it("doesn't blame DNSSEC when the name servers didn't answer", async () => {
  const c = new Client("production", async (url) => {
    const q = new URL(url).searchParams;
    if (q.get("type") === "DS") return Response.json({ Status: 0, Answer: [{ type: 43, data: "1 13 2 ab" }] });
    if (q.has("cd")) return Response.json({ Status: 0, Answer: [{ type: 6, data: "x" }] });
    return Response.json({ Status: 2, Comment: ["EDE(9): DNSKEY Missing", "EDE(23): Network Error"] });
  });
  expect((await checkDnssec(c, D)).status).toBe("unconfirmed");
});

it("doesn't call DNSSEC broken after a single failure", async () => {
  let soa = 0;
  const c = new Client("production", async (url) => {
    const q = new URL(url).searchParams;
    if (q.get("type") === "DS") return Response.json({ Status: 0, Answer: [{ type: 43, data: "1 13 2 ab" }] });
    if (!q.has("cd") && soa++ === 0) return Response.json({ Status: 2, Comment: ["EDE(7): Signature Expired"] });
    return Response.json({ Status: 0, AD: true, Answer: [{ type: 6, data: "x" }] });
  });
  expect((await checkDnssec(c, D)).status).toBe("unconfirmed");
});

describe("CAA", () => {
  const cases: Case[] = [
    ["on the domain above", { "good.nz CAA": ['0 issue "letsencrypt.org"'] }, "pass"],
    ["none", {}, "fix", "caa-add"],
    ["names nobody", { "good.nz CAA": ['0 iodef "mailto:a@good.nz"'] }, "fix", "caa-add"],
    ["unreadable", { "good.nz CAA": ["\\# 19 00"] }, "unconfirmed"],
    ["lookup failed", { "good.nz CAA": "timeout" }, "unconfirmed"],
  ];
  it.each(cases)("%s", async (_, dns, status, advice) => {
    const f = await checkCaa(world(dns).client(), "www.good.nz", D);
    expect([f.status, f.advice]).toEqual([status, advice]);
  });
});

describe("website", () => {
  const dns = { "good.nz A": ["93.184.216.34"], "www.good.nz A": ["93.184.216.34"] };
  const toHttps = { status: 301, headers: { location: "https://good.nz/" } };
  const strong = { "strict-transport-security": "max-age=31536000", "x-frame-options": "DENY", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'self'" };
  const run = async (sites: any, d: any = dns, mode: "production" | "preview" = "production") =>
    Object.fromEntries((await collect(world(d, sites).client(mode))).map((f) => [f.id, f.advice ?? f.status]));

  it("passes a well set up site", async () => {
    expect(await run({ "https://good.nz/": { headers: { ...strong, "content-type": "text/html" }, body: "<p>Hi" }, "http://good.nz/": toHttps })).toEqual({ https: "pass", redirect: "pass", hsts: "pass", framing: "pass", nosniff: "pass", csp: "pass", cookies: "pass", mixed: "pass" });
  });
  it("finds every gap on a bare site", async () => {
    expect(await run({ "https://good.nz/": { headers: { "content-type": "text/html" }, body: "<img src=http://good.nz/a.png>" }, "http://good.nz/": {} })).toEqual({ https: "pass", redirect: "redirect-add", hsts: "hsts-add", framing: "framing-add", nosniff: "nosniff-add", csp: "csp-add", cookies: "pass", mixed: "mixed-passive" });
  });
  it.each([["PHP/7.4.33", "software-unsupported"], ["Express", "unconfirmed"]])("software %s, all the way through", async (v, want) => {
    const r = (await runChecks(world(dns, { "https://good.nz/": { headers: { "content-type": "text/html", "x-powered-by": v }, body: "<p>Hi" }, "http://good.nz/": toHttps }).client(), D, D, { mode: "production", feeds: await loadFeeds(undefined) }))!;
    const f = r.results.find((x) => x.id === "software")!;
    expect(f.advice === null ? f.status : f.advice === ADVICE["software-unsupported"] ? "software-unsupported" : "other").toBe(want);
  });
  it.each([
    ["max-age=300", "hsts-longer"], ["max-age=0", "hsts-add"], ["includeSubDomains", "hsts-add"], ['max-age="31536000"; preload', "pass"],
  ])("HSTS %s", async (v, want) => {
    expect((await run({ "https://good.nz/": { headers: { "strict-transport-security": v } }, "http://good.nz/": toHttps })).hsts).toBe(want);
  });
  it.each([
    [{ "content-security-policy": "frame-ancestors 'none'" }, "pass"],
    [{ "content-security-policy": "frame-ancestors *", "x-frame-options": "DENY" }, "framing-add"],
    [{ "x-frame-options": "SAMEORIGIN, SAMEORIGIN" }, "pass"],
    [{ "x-frame-options": "DENY, SAMEORIGIN" }, "framing-add"],
    [{ "x-frame-options": "ALLOW-FROM https://a.nz" }, "framing-add"],
  ])("framing %j", async (headers, want) => {
    expect((await run({ "https://good.nz/": { headers }, "http://good.nz/": toHttps })).framing).toBe(want);
  });
  it("spots https sending people back to http", async () => {
    expect((await run({ "https://good.nz/": { status: 302, headers: { location: "http://good.nz/" } }, "http://good.nz/": {} })).https).toBe("https-downgrade");
  });
  it("doesn't pass https when the visit fails after a redirect", async () => {
    const r = await run({ "https://good.nz/": { status: 301, headers: { location: "https://www.good.nz/" } }, "https://www.good.nz/": { fail: true }, "http://good.nz/": toHttps });
    expect(r).toMatchObject({ https: "unconfirmed", redirect: "unconfirmed", hsts: "unconfirmed" });
  });
  it("judges the redirect by where it ends", async () => {
    const r = await run({ "http://good.nz/": toHttps, "https://good.nz/": { status: 302, headers: { location: "http://www.good.nz/" } }, "http://www.good.nz/": {} });
    expect(r).toMatchObject({ https: "https-downgrade", redirect: "redirect-add" });
  });
  it("never turns a failed visit into pass or fix", async () => {
    expect(new Set(Object.values(await run({})))).toEqual(new Set(["unconfirmed"]));
    expect(new Set(Object.values(await run({}, {})))).toEqual(new Set(["unconfirmed"]));
  });
  it("doesn't judge headers on an error page", async () => {
    const r = await run({ "https://good.nz/": { status: 403 }, "http://good.nz/": { status: 403 } });
    expect(r).toMatchObject({ https: "pass", redirect: "unconfirmed", hsts: "unconfirmed", csp: "unconfirmed", cookies: "unconfirmed", mixed: "unconfirmed" });
  });
  it("says preview checks weren't run, and makes no visit", async () => {
    const w = world(dns, { "https://good.nz/": {} });
    const r = (await runChecks(w.client("preview"), D, D, { mode: "preview", feeds: null }))!;
    expect(new Set(r.results.filter((x) => x.area === "website").map((x) => x.status))).toEqual(new Set(["not_available"]));
    expect(r.software).toBeNull();
    expect(w.visited).toEqual([]);
  });
});

describe("report", () => {
  it("covers all 17 checks, even when everything fails", async () => {
    const r = (await runChecks(new Client("production", async () => { throw new Error("down"); }), D, D, { mode: "production", feeds: null }))!;
    expect(r.results.length).toBe(17);
    expect(new Set(r.results.map((x) => x.status))).toEqual(new Set(["unconfirmed"]));
  });
  it("doesn't give email advice for a shared service's address", async () => {
    const r = (await runChecks(world({}).client("preview"), "a.github.io", "a.github.io", { mode: "preview", shared: true, feeds: null }))!;
    expect(new Set(r.results.map((x) => x.status))).toEqual(new Set(["not_available", "unconfirmed"]));
  });
  it("puts high priority fixes first", () => {
    const r = sortResults([
      present({ id: "mx", status: "pass", summary: "" }), present({ id: "caa", status: "fix", priority: "low", advice: "caa-add", summary: "" }),
      present({ id: "spf", status: "fix", priority: "high", advice: "spf-add", summary: "" }), present({ id: "dkim", status: "unconfirmed", summary: "" }),
    ]);
    expect(r.map((x) => x.id)).toEqual(["spf", "caa", "dkim", "mx"]);
  });
  it("has steps for every piece of advice", () => {
    for (const a of Object.values(ADVICE)) expect(a.why && a.who && a.steps.length).toBeTruthy();
  });
});
