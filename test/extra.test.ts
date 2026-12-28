import { describe, expect, it } from "vitest";
import { ADVICE, ADVICE_REVIEWED, DKIM_SETUPS } from "../src/checks/advice.ts";
import { checkMtaSts, checkTlsRpt, validMtaSts, validTlsRpt } from "../src/checks/email-extra.ts";
import { EXPLAIN } from "../src/checks/explain.ts";
import { judgeCookies, judgeMixed } from "../src/checks/page.ts";
import { CHECKS } from "../src/checks/types.ts";
import { txt, world } from "./helpers.ts";

const D = "good.nz";
const MX = { "good.nz MX": ["10 mx.good.nz."] };
type Dns = Parameters<typeof world>[0];
const brief = (f: { status: string; advice?: string }) => [f.status, f.advice];

describe.each([
  { name: "MTA-STS", check: checkMtaSts, key: "_mta-sts.good.nz TXT", good: "v=STSv1; id=20260101T000000Z;", bad: ["v=STSv1", "v=STSv1; id=2026-01-01", "v=STSv1; id=", "V=stsv1; id=1", "v=STSv1; id=1; id=2", "v=STSv1 id=1"], add: "mtasts-add", broken: "mtasts-broken" },
  { name: "TLS-RPT", check: checkTlsRpt, key: "_smtp._tls.good.nz TXT", good: "v=TLSRPTv1; rua=mailto:a@good.nz, https://r.nz/x", bad: ["v=TLSRPTv1", "v=TLSRPTv1; rua=a@good.nz", "v=TLSRPTv1; rua=http://r.nz", "v=TLSRPTv1; rua=mailto:a@good.nz,", "v=tlsrptv1; rua=mailto:a@good.nz"], add: "tlsrpt-add", broken: "tlsrpt-broken" },
])("$name", ({ check, key, good, bad, add, broken }) => {
  const run = (dns: Dns) => check(world(dns).client(), D);
  it("passes one valid record, and ignores unrelated ones", async () => {
    const f = await run({ ...MX, [key]: [txt("hello"), txt(good)] });
    expect(brief(f)).toEqual(["pass", undefined]);
    expect(f.evidence).toBe(good);
  });
  it("suggests one when there's none", async () => {
    expect(brief(await run(MX))).toEqual(["fix", add]);
    expect(brief(await run({ ...MX, [key]: [txt("v=spf1 -all")] }))).toEqual(["fix", add]);
    expect((await run({ ...MX, [key]: "nxdomain" })).priority).toBe("low");
  });
  it.each(bad)("spots a mistake: %s", async (r) => expect(brief(await run({ ...MX, [key]: [txt(r)] }))).toEqual(["fix", broken]));
  it("spots two records", async () => expect(brief(await run({ ...MX, [key]: [txt(good), txt(good)] }))).toEqual(["fix", broken]));
  it("doesn't guess when a lookup fails", async () => {
    expect((await run({ ...MX, [key]: "timeout" })).status).toBe("unconfirmed");
    expect((await run({ "good.nz MX": "servfail", [key]: [txt(good)] })).status).toBe("unconfirmed");
  });
  it("isn't needed without email", async () => {
    for (const dns of [{}, { "good.nz MX": ["0 ."] }] as Dns[]) {
      const f = await run(dns);
      expect(f.status).toBe("unconfirmed");
      expect(f.summary).toMatch(/doesn't receive email|don't receive email here/);
    }
  });
  it("tidies hostile records before showing them", async () => {
    const f = await run({ ...MX, [key]: [txt(`${good.slice(0, 8)}\u202e\u0007${"x".repeat(5000)}`)] });
    expect(f.evidence ?? "").not.toMatch(/[\u202e\u0007]/);
    expect((f.evidence ?? "").length).toBeLessThanOrEqual(200);
  });
});

it("is quick on huge records", () => {
  const start = performance.now();
  for (const r of ["v=STSv1;" + " ".repeat(6e4), "v=STSv1;" + ";=".repeat(3e4)]) expect(validMtaSts(r)).toBe(false);
  expect(validTlsRpt("v=TLSRPTv1; rua=mailto:a@" + ".".repeat(6e4) + "@")).toBe(false);
  expect(performance.now() - start).toBeLessThan(200);
});

describe("cookies", () => {
  const judge = (lines: string[], https = true) => {
    const h = new Headers();
    for (const l of lines) h.append("set-cookie", l);
    return judgeCookies(h, https);
  };
  it.each<[string, string[], string, string?]>([
    ["none", [], "pass"],
    ["well set", ["PHPSESSID=abc; Path=/; Secure; HttpOnly"], "pass"],
    ["any case and order", ["sid=1; HTTPONLY; secure"], "pass"],
    ["no Secure", ["theme=dark; Path=/"], "fix", "cookies-secure"],
    ["one of two without Secure", ["a=1; Secure", "b=2"], "fix", "cookies-secure"],
    ["Secure only in the value", ["a=secure"], "fix", "cookies-secure"],
    ["sign-in cookie without HttpOnly", ["wordpress_logged_in_x=1; Secure"], "fix", "cookies-httponly"],
    ["both missing puts Secure first", ["JSESSIONID=1"], "fix", "cookies-secure"],
    ["ordinary cookie without HttpOnly", ["theme=1; Secure"], "pass"],
    ["words that only look close", ["author=1; Secure", "inside=1; Secure"], "pass"],
    ["CSRF tokens are meant to be read", ["XSRF-TOKEN=1; Secure", "session_csrf=1; Secure"], "pass"],
    ["being removed", ["sid=; Max-Age=0", "old=; Expires=Thu, 01 Jan 1970 00:00:00 GMT"], "pass"],
    ["Max-Age beats Expires", ["a=1; Max-Age=60; Expires=Thu, 01 Jan 1970 00:00:00 GMT"], "fix", "cookies-secure"],
  ])("%s", (_, lines, status, advice) => expect(brief(judge(lines))).toEqual([status, advice]));
  it("can't judge a page that isn't secure", () => expect(judge(["a=1"], false).status).toBe("unconfirmed"));
  it("never shows values, and caps what it shows", () => {
    const f = judge(["session=TOPSECRET", "TOPSECRET", ...Array.from({ length: 300 }, (_, i) => `${"n".repeat(500)}${i}=TOPSECRET`), ...Array.from({ length: 9 }, (_, i) => `c${i}=TOPSECRET`)]);
    expect(f.evidence).not.toContain("TOPSECRET");
    expect(f.evidence).toContain("session: no Secure, no HttpOnly");
    expect(f.evidence).toContain("(no name)");
    expect(f.evidence!.length).toBeLessThanOrEqual(300);
  });
  it("strips hidden characters from names", () => {
    const fake = { getSetCookie: () => ["a\u202eb\u0007<b>=1"] } as unknown as Headers;
    expect(judgeCookies(fake, true).evidence).toBe("ab<b>: no Secure");
  });
});

describe("mixed content", () => {
  const judge = (html: string | null, csp?: string, truncated = false, header = "content-security-policy") =>
    judgeMixed(html, truncated, new Headers(csp ? { [header]: csp } : {}));
  const S = '<script src="http://x.nz/a.js"></script>';
  it.each<[string, string, string, string?]>([
    ["all secure", '<script src="https://x.nz/a.js"></script><img src="/a.png"><img src="//y.nz/b.png">', "pass"],
    ["script", S, "fix", "mixed-active"],
    ["odd case, spaces and entities", "<SCRIPT SRC=' HTTP&#58;//x.nz/a.js '></SCRIPT>", "fix", "mixed-active"],
    ["frame", '<iframe src="http://x.nz"></iframe>', "fix", "mixed-active"],
    ["frame with its own content", '<iframe srcdoc="hi" src="http://x.nz"></iframe>', "pass"],
    ["stylesheet", '<link rel="preload stylesheet" href="http://x.nz/a.css">', "fix", "mixed-active"],
    ["other links in the head", '<link rel="canonical" href="http://x.nz/">', "pass"],
    ["object", '<object data="http://x.nz/a"></object>', "fix", "mixed-active"],
    ["form", '<form action="http://x.nz/go">', "fix", "mixed-form"],
    ["form button", '<form><button formaction="http://x.nz/go">', "fix", "mixed-form"],
    ["the worst one wins", `<img src="http://x.nz/a.png">${S}<form action="http://x.nz/go">`, "fix", "mixed-form"],
    ["image", '<img src="http://x.nz/a.png">', "fix", "mixed-passive"],
    ["image set", '<img src="/a" srcset="/a.png 1x,http://x.nz/b.png 2x">', "fix", "mixed-passive"],
    ["image set with an address inside another", '<img srcset="https://p.nz/w_1,http://x.nz/b.png 2x">', "pass"],
    ["video", '<video><source src="http://x.nz/a.mp4"></video>', "fix", "mixed-passive"],
    ["ordinary links are fine", '<a href="http://x.nz">x</a>', "pass"],
    ["comments and text are fine", `<!-- ${S} --><textarea>${S}</textarea><p>http://x.nz</p>`, "pass"],
    ["scripts parked by a consent tool", '<script type="text/plain" src="http://x.nz/a.js"></script>', "pass"],
    ["your own computer", '<script src="http://localhost/a.js"></script><img src="http://127.0.0.1/a">', "pass"],
    ["base makes everything insecure", '<base href="http://x.nz/"><script src="a.js"></script>', "fix", "mixed-active"],
    ["only the first base counts", '<base href="https://x.nz/"><base href="http://x.nz/"><script src="a.js"></script>', "pass"],
    ["broken addresses", '<script src="http://"></script><img src="http://[">', "pass"],
    ["empty form action", '<base href="http://x.nz/"><form action="">', "pass"],
  ])("%s", (_, html, status, advice) => expect(brief(judge(html))).toEqual([status, advice]));

  it("respects upgrade-insecure-requests, for forms too", () => {
    const all = `${S}<img src="http://x.nz/a"><form action="http://x.nz/go">`;
    expect(judge(all, "default-src 'self'; Upgrade-Insecure-Requests").status).toBe("pass");
    expect(judge(all, "script-src 'self', upgrade-insecure-requests").status).toBe("pass");
    expect(judge(all, "report-uri /upgrade-insecure-requests").status).toBe("fix");
    expect(judge(all, "upgrade-insecure-requests", false, "content-security-policy-report-only").status).toBe("fix");
  });
  it("accepts the rule in the page's head only, from that point on", () => {
    const meta = '<meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests">';
    expect(judge(`<head>${meta}${S}</head>`).status).toBe("pass");
    expect(judge(`<head>${S}${meta}</head>`).status).toBe("fix");
    expect(judge(`<body>${meta}${S}`).status).toBe("fix");
  });
  it("never passes what it didn't fully see", () => {
    expect(judge(null).status).toBe("unconfirmed");
    expect(judge("").status).toBe("unconfirmed");
    expect(judge("<p>hi", undefined, true).status).toBe("unconfirmed");
    expect(judge("<p>hi", "upgrade-insecure-requests", true).status).toBe("unconfirmed");
    expect(judge(S, undefined, true).status).toBe("fix");
  });
  it("shows only hostnames, capped", () => {
    const f = judge('<form action="http://user:pw@x.nz/go?token=SECRET">' + Array.from({ length: 50 }, (_, i) => `<form action="http://${"h".repeat(60)}${i}.nz">`).join(""));
    expect(f.evidence).toContain("form: http://x.nz");
    expect(f.evidence).not.toMatch(/SECRET|pw/);
    expect(f.evidence!.length).toBeLessThanOrEqual(300);
  });
  it.each<[string, string]>([
    ["tag openings", "<"], ["unclosed tags", "<script src="], ["commas", '<img srcset="' + ",".repeat(8000) + '">'],
    ["spaces", '<script type="' + " ".repeat(8000) + '" src="a">'], ["long base", `<base href="http://${"a".repeat(8000)}/"><img src=a>`],
    ["many images", "<img src=a>"],
  ])("is quick on 512 KB of %s", (_, piece) => {
    const html = piece.repeat(Math.ceil(524288 / piece.length));
    const start = performance.now();
    judge(html);
    expect(performance.now() - start).toBeLessThan(1500);
  });
  it("is quick when a huge base applies to many images", () => {
    const start = performance.now();
    expect(judge(`<base href="http://${"a.".repeat(4000)}nz/">` + "<img src=a>".repeat(45000)).status).toBe("fix");
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe("words", () => {
  const every = [...Object.values(ADVICE).flatMap((a) => [a.why, a.example, a.seriousness, a.who, a.recheck, ...a.steps, ...(a.setups ?? []).flatMap((s) => [s.name, ...s.steps])]), ...Object.values(EXPLAIN).flatMap((e) => Object.values(e))];
  it.each(Object.entries(ADVICE))("%s is complete", (_, a) => {
    for (const text of [a.why, a.example, a.seriousness, a.who, a.recheck]) expect(text.length).toBeGreaterThan(20);
    expect(a.steps.length).toBeGreaterThan(0);
    for (const url of [a.guide, ...(a.setups ?? []).map((s) => s.url)]) if (url) expect(new URL(url).protocol).toBe("https:");
    for (const s of a.setups ?? []) expect(s.name && s.steps.length && s.steps.every(Boolean)).toBeTruthy();
    const names = (a.setups ?? []).map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
  });
  it("explains every check", () => {
    expect(Object.keys(EXPLAIN)).toEqual(Object.keys(CHECKS));
    for (const e of Object.values(EXPLAIN)) for (const t of [e.what, e.pass, e.limits, e.analogy]) expect(t.length).toBeGreaterThan(20);
  });
  it("keeps to the house style", () => {
    for (const t of every) {
      expect(t).not.toMatch(/[\u2013\u2014]/);
      expect(t).not.toMatch(/\b(your (web)?site is secure|hackers?|act now|vulnerable)\b/i);
    }
  });
  it("still needs a person to review it", () => expect(ADVICE_REVIEWED).toBe(false));
  it("has DKIM help to offer", () => expect(DKIM_SETUPS.length).toBeGreaterThan(0));
});
