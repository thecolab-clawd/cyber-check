import { describe, expect, it } from "vitest";
import example from "../web/public/example.json" with { type: "json" };
import type { ScanEvent } from "../src/checks/events.ts";
import { present, type Report, type Result } from "../src/checks/run.ts";
import { checkCaa } from "../src/checks/domain.ts";
import { checkDmarc, checkMx, checkSpf } from "../src/checks/email.ts";
import { judgeHeaders } from "../src/checks/website.ts";
import { optedOut } from "../src/config.ts";
import { Client } from "../src/net/client.ts";
import { tidy } from "../src/net/tidy.ts";
import { pickNews } from "../src/feeds/news.ts";
import { detectSoftware, isPlatform } from "../src/software/detect.ts";
import { asText, noticeLink, onlySmall, topFixes, verdict } from "../web/src/lib/copy.ts";
import { askedFor, mailEnd } from "../web/src/lib/mail.ts";

const report = ((example as unknown as ScanEvent[]).find((e) => e.t === "done") as { report: Report }).report;
/** Answers from a small table. Anything else doesn't exist. */
const dns = (table: Record<string, string[]>) => new Client("preview", async (u) => {
  const q = new URL(u).searchParams, name = q.get("name")!, type = q.get("type")!;
  const n = { TXT: 16, MX: 15, A: 1, CAA: 257 }[type] ?? 99, data = table[`${name} ${type}`] ?? [];
  return new Response(JSON.stringify({ Status: 0, Answer: data.map((d) => ({ type: n, data: type === "TXT" ? `"${d}"` : d })) }));
});
const dmarc = async (...records: string[]) => present(await checkDmarc(dns({ "_dmarc.good.nz TXT": records }), "good.nz"));
const spf = async (table: Record<string, string>) => present(await checkSpf(dns(Object.fromEntries(Object.entries(table).map(([k, v]) => [`${k} TXT`, [v]]))), "good.nz"));

describe("what happens to a fake email", () => {
  const long = Array.from({ length: 8 }, (_, i) => `mailto:reports${i}@a-rather-long-name-for-reports.example.nz`).join(",");
  it.each([
    [["v=DMARC1; p=none"], "inbox"], [["v=DMARC1; p=quarantine"], "junk"], [["v=DMARC1; p=reject"], "refused"], [["v=DMARC1; p=REJECT; sp=none"], "refused"],
    [["v=DMARC1; p=reject; pct=20"], "partly"], [["v=DMARC1; p=quarantine; t=y"], "inbox"], [["v=DMARC1; p=reject; t=y"], "partly"], [["v=DMARC1; p=quarantine; pct=0"], "inbox"], [["v=DMARC1; p=reject; np=rejct"], "inbox"], [["v=dmarc1; p=reject"], "inbox"], [["v=DMARC1 p=reject"], "inbox"],
    [["v=DMARC1; p=reject", "v=DMARC1; p=none"], "inbox"], [["v=DMARC1; p=rejct"], "inbox"], [["v=DMARC1; p=reject; sp=rejct"], "inbox"], [[], "inbox"],
    [[`v=DMARC1;p=quarantine;rua=${long};pct=25`], "partly"], [[`v=DMARC1; rua=${long}; p=reject`], "refused"],
  ])("%j", async (records, end) => expect(mailEnd(await dmarc(...records))).toBe(end));
  it("agrees with the finding", async () => {
    expect(await dmarc("v=DMARC1; p=reject; sp=rejct")).toMatchObject({ status: "fix", priority: "high" });
    expect(await dmarc("v=DMARC1; p=reject; np=none")).toMatchObject({ status: "fix", priority: "medium" });
    expect(await dmarc("v=DMARC1 p=reject")).toMatchObject({ status: "fix", evidence: "v=DMARC1 p=reject" });
    expect(askedFor(await dmarc("v=DMARC1; p=none"))).toBe("Do nothing, just watch");
    expect(askedFor(await dmarc())).toBe("No instruction");
    expect(mailEnd(undefined)).toBe("unknown");
  });
  it("a sender list that lets everyone in beats any DMARC policy", async () => {
    const strict = await dmarc("v=DMARC1; p=reject");
    for (const table of [
      { "good.nz": "v=spf1 +all" }, { "good.nz": "v=spf1 ip4:0.0.0.0/0 -all" }, { "good.nz": "v=spf1 ip6:::/0 -all" },
      { "good.nz": "v=spf1 include:x.nz ~all", "x.nz": "v=spf1 +all" }, { "good.nz": "v=spf1 include:x.nz ~all", "x.nz": "v=spf1 include:y.nz -all", "y.nz": "v=spf1 all" },
      { "good.nz": "v=spf1 redirect=x.nz", "x.nz": "v=spf1 +all" }, { "good.nz": "v=spf1 ip4:0.0.0.0/1 ip4:128.0.0.0/1 -all" },
      { "good.nz": "v=spf1 a/0//64 -all" }, { "good.nz": "v=spf1 a//0 -all" }, { "good.nz": "v=spf1 ip6:2000::/3 -all" },
    ] as Record<string, string>[]) {
      const r = await spf(table);
      expect(r, JSON.stringify(table)).toMatchObject({ status: "fix", priority: "high", facts: { anyone: true } });
      expect(mailEnd(strict, r)).toBe("anyone");
    }
    for (const table of [{ "good.nz": "v=spf1 ip4:192.0.2.0/24 -all" }, { "good.nz": "v=spf1 include:x.nz ~all", "x.nz": "v=spf1 ip4:192.0.2.1 ~all" }, { "good.nz": "v=spf1 -ip4:0.0.0.0/0 -all" },
      { "good.nz": "v=spf1 ?include:x.nz -all", "x.nz": "v=spf1 ip4:0.0.0.0/0" }, { "good.nz": "v=spf1 ip6:2404::/16 ip4:10.0.0.0/8 a/24//64 -all" }] as Record<string, string>[]) {
      const r = await spf(table);
      expect(r.status, JSON.stringify(table)).toBe("pass");
      expect(mailEnd(strict, r)).toBe("refused");
    }
  });
  it("names the entry in the visitor's own record, and keeps other lists' redirects out of it", async () => {
    expect((await spf({ "good.nz": "v=spf1 include:x.nz -all", "x.nz": "v=spf1 ip4:0.0.0.0/0" })).summary).toContain("include:x.nz");
    const r = await spf({ "good.nz": "v=spf1 include:x.nz ?all", "x.nz": "v=spf1 redirect=y.nz", "y.nz": "v=spf1 -all" });
    expect(r.summary).toContain("doesn't say what to do");
  });
  it("says how much a wide list lets in, and names every wide entry once", async () => {
    const half = await spf({ "good.nz": "v=spf1 ip4:0.0.0.0/2 include:x.nz ip4:64.0.0.0/2 -all", "x.nz": "v=spf1 ip4:192.0.2.0/24 -all" });
    expect(half.summary).toContain("millions of unrelated addresses");
    const two = await spf({ "good.nz": "v=spf1 ip4:17.0.0.0/8 ip4:0.0.0.0/1 ip4:128.0.0.0/1 -all" });
    expect(two.summary).toContain("anyone at all send email as you: ip4:0.0.0.0/1 ip4:128.0.0.0/1");
    const many = (n: number) => spf({ "good.nz": `v=spf1 ${Array.from({ length: n }, (_, i) => `ip4:${i + 20}.0.0.0/8`).join(" ")} -all` });
    expect((await many(3)).status).toBe("pass");
    expect((await many(16)).status).toBe("fix");
    expect((await spf({ "good.nz": "v=spf1 ip4:17.0.0.0/8 ip4:17.0.0.0/8 -all" })).status).toBe("pass");
    for (const wide of ["ip6:2000::/4", "ip6:2400::/6", "ip6:2400::/12", "ip4:48.0.0.0/5"]) expect((await spf({ "good.nz": `v=spf1 ${wide} -all` })).summary, wide).toContain(`millions of unrelated addresses send email as you: ${wide}`);
    expect((await spf({ "good.nz": "v=spf1 ip4:0.0.0.0/0 -all" })).summary).toContain("anyone at all");
    expect((await spf({ "good.nz": "v=spf1 ip4:192.0.2.0/24 include:x.nz -all", "x.nz": "v=spf1 +all" })).summary).toContain("anyone at all");
  });
  it("treats a fixed exists: name as open to everyone, and admits what it can't read", async () => {
    const at = async (record: string, extra: Record<string, string[]> = {}) => checkSpf(dns({ "good.nz TXT": [record], ...extra }), "good.nz");
    expect(await at("v=spf1 exists:x.nz -all", { "x.nz A": ["192.0.2.1"] })).toMatchObject({ status: "fix", priority: "high", advice: "spf-open", facts: { anyone: true } });
    expect((await at("v=spf1 exists:x.nz -all")).status).toBe("pass");
    expect((await at("v=spf1 -exists:x.nz -all", { "x.nz A": ["192.0.2.1"] })).status).toBe("pass");
    expect((await at("v=spf1 exists:%{d} -all", { "good.nz A": ["192.0.2.1"] })).status).toBe("fix");
    for (const own of ["fe80::/10", "fc00::/7", "fd00::/8"]) expect((await at(`v=spf1 mx ip6:${own} -all`)).status, own).toBe("pass");
    for (const all of ["fd00::/0", "fe80::/0", "fc00::/6"]) expect((await at(`v=spf1 ip6:${all} -all`)).status, all).toBe("fix");
    for (const part of ["exists:%{i}.x.nz", "include:%{i}.x.nz", "a:%{i}.x.nz"]) expect((await at(`v=spf1 ${part} -all`)).summary, part).toContain("couldn't read that part");
  });
  it("sends people to the other list when a redirect leads somewhere too open", async () => {
    for (const x of ["v=spf1 ip4:0.0.0.0/0 -all", "v=spf1 include:y.nz -all", "v=spf1 +all"]) {
      expect(await spf({ "good.nz": "v=spf1 redirect=x.nz", "x.nz": x, "y.nz": "v=spf1 +all" })).toMatchObject({ status: "fix", priority: "high", advice: { seriousness: expect.stringContaining("Raise it this week") } });
    }
    expect(await spf({ "good.nz": "v=spf1 redirect=x.nz", "x.nz": "v=spf1 ?all" })).toMatchObject({ advice: { seriousness: expect.stringContaining("Worth raising soon") } });
  });
  it("only calls made-up subdomains open when that's all np leaves out", async () => {
    const d = async (r: string) => (await checkDmarc(dns({ "_dmarc.good.nz TXT": [r] }), "good.nz")).facts?.gap;
    expect(await d("v=DMARC1; p=reject; sp=reject; np=none")).toBe("made-up");
    expect(await d("v=DMARC1; p=reject; sp=none")).toBe("all");
  });
  it("knows when a domain takes no email", async () => {
    expect((await checkMx(dns({ "good.nz MX": ["0 ."] }), "good.nz")).facts).toEqual({ receives: false });
    expect((await checkMx(dns({}), "good.nz")).facts).toBeUndefined();
  });
});

describe("smaller rules from the second review", () => {
  const page = (headers: Record<string, string>, html: string | null) => {
    const last = { url: "https://good.nz/", status: 200, headers: new Headers(headers) };
    return judgeHeaders({ kind: "page", hops: [last], last, html, truncated: false });
  };
  const one = (id: string, headers: Record<string, string>, html: string | null = "<p>") => page(headers, html).find((f) => f.id === id)!;
  it("doesn't claim a page has no limits when it couldn't be read", () => {
    expect(one("csp", {}, null).status).toBe("unconfirmed");
    expect(one("csp", {}).status).toBe("fix");
    expect(one("csp", { "content-security-policy": "default-src 'self'" }, null).status).toBe("pass");
    expect(one("csp", {}, `<meta http-equiv="Content-Security-Policy" content="default-src 'self'">`).status).toBe("pass");
  });
  it("reads an empty frame-ancestors as nobody", () => {
    for (const v of ["frame-ancestors", "frame-ancestors;", "default-src 'self'; frame-ancestors ; img-src *"]) expect(one("framing", { "content-security-policy": v }).status, v).toBe("pass");
    expect(one("framing", { "content-security-policy": "frame-ancestors *" }).status).toBe("fix");
  });
  it("tells a ban on certificates from a list of who may issue them", async () => {
    const caa = async (...r: string[]) => (await checkCaa(dns({ "good.nz CAA": r }), "good.nz", "good.nz")).summary;
    expect(await caa('0 issue ";"')).toContain("not to issue");
    expect(await caa('0 issue ""')).toContain("not to issue");
    expect(await caa("0 issue ;")).toContain("not to issue");
    expect(await caa('0 issue ";"', '0 issue "letsencrypt.org"')).toContain("named who can issue");
  });
  it("refuses opted-out names and everything under them", () => {
    const list = ["shop.example.nz", "good.nz"];
    expect(["shop.example.nz", "a.shop.example.nz", "good.nz", "www.good.nz"].map((h) => optedOut(h, list))).toEqual([true, true, true, true]);
    expect(["example.nz", "notgood.nz"].map((h) => optedOut(h, list))).toEqual([false, false]);
  });
  it("one borrowed file doesn't hand a site's own PHP to someone else", () => {
    const find = (html: string) => detectSoftware({ url: "https://good.nz/", headers: new Headers({ "x-powered-by": "PHP/7.4.33" }), html }, { mx: [], ns: [], txt: [], cname: [] }).found.find((d) => d.id === "php")!;
    expect(find(`<link rel="stylesheet" href="https://cdn.shopify.com/s/files/1/a.css">`).managed).toBe(false);
    expect(find(`<!-- This is Squarespace. --><link rel="stylesheet" href="/wp-content/themes/x/style.css">`).managed).toBe(false);
  });
  it("recognises a platform by more than a borrowed file", () => {
    const look = (headers: Record<string, string>, html: string, cname: string[] = []) => detectSoftware({ url: "https://good.nz/", headers: new Headers(headers), html }, { mx: [], ns: [], txt: [], cname }).found.filter(isPlatform).map((d) => d.id);
    const file = `<link rel="stylesheet" href="https://cdn.shopify.com/s/files/1/a.css">`;
    expect(look({}, file)).toEqual([]);
    expect(look({ "powered-by": "Shopify" }, file)).toEqual(["shopify"]);
    expect(look({}, file, ["shops.myshopify.com."])).toEqual(["shopify"]);
    expect(look({}, `<script src="https://cdn2.editmysite.com/js/site/main.js"></script>`)).toEqual(["weebly"]);
  });
  it("takes a CVE number out of an alert that names the site's software, without renaming the alert", () => {
    const article = { title: "CVE-2026-1234 affecting Elementor plugin", url: "https://www.ncsc.govt.nz/x", source: "NCSC New Zealand", published: "2026-12-20", product: null, fixedIn: [] };
    const news = (name: string) => pickNews([{ id: "elementor", name, confidence: "likely", version: null } as never], { articles: [article], products: {}, sources: [] } as never, new Date("2026-12-22")).general[0]!.title;
    expect(news("Elementor")).toBe("Security notice affecting Elementor plugin");
    expect(news("Drupal")).toBe(article.title);
    article.title = "CVE-2026-1111, CVE-2026-2222, and CVE-2026-33333 affecting Elementor";
    expect(news("Elementor")).toBe("Security notice affecting Elementor");
    article.title = "CVE-2026-1111 in Elementor (CVE-2026-2222 and CVE-2026-3333)";
    expect(news("Elementor")).toBe("Security notice in Elementor");
    article.title = "CVE-2026-1111 in Elementor (CVE-2026-2222 and CVE-2026-3333) exploited";
    expect(news("Elementor")).toBe("Security notice in Elementor exploited");
    article.title = "CVE-2026-1111 in WordPress and CVE-2026-2222 in Elementor";
    expect(news("Elementor")).toBe("Security notice in WordPress and in Elementor");
  });
  it("masks an email address in a generator tag", () => {
    const { found } = detectSoftware({ url: "https://good.nz/", headers: new Headers(), html: `<meta name="generator" content="Joomla! jane@example.org">` }, { mx: [], ns: [], txt: [], cname: [] });
    expect(JSON.stringify(found)).toContain("Joomla!");
    expect(JSON.stringify(found)).not.toContain("jane");
  });
  it("cleans names from other people's records before showing them", async () => {
    const seen: string[] = [];
    const c = new Client("preview", async () => new Response("{}"), 1000, (n) => seen.push(n.what));
    await c.dns("jane@bad\u202Eexample.org", "TXT");
    expect(seen[0]).toBe("TXT ***@badexample.org");
    expect((await c.dns("a.".repeat(200) + "nz", "TXT")).kind).toBe("none");
    expect(seen).toHaveLength(2);
  });
});

describe("the headline", () => {
  const made = (...r: [Result["status"], Result["priority"]][]): Report => ({ ...report, results: r.map(([status, priority], i) => ({ ...report.results[i]!, status, priority })) });
  it("counts by priority and never says a site is secure or that nothing is urgent", () => {
    const all = [
      made(["fix", "high"], ["fix", "low"]), made(["fix", "medium"], ["pass", null]), made(["fix", "low"], ["pass", null]),
      made(["pass", null], ["unconfirmed", null]), made(["pass", null]), made(["unconfirmed", null]),
    ].map((r) => verdict(r));
    expect(all.map((v) => v.title)).toEqual(["One thing to fix first.", "One thing to fix soon.", "Only small things to improve.", "Nothing to fix in what we could see.", "Everything we checked looks right.", "We couldn't check this address properly."]);
    for (const v of all) expect(`${v.title} ${v.line}`).not.toMatch(/\bsecure\b|\bsafe\b|urgent/i);
  });
  it("always says what it couldn't check", () => {
    expect(verdict(made(["fix", "low"], ["unconfirmed", null])).line).toContain("couldn't confirm 1 check.");
    expect(verdict(made(["pass", null], ["not_available", null])).line).toContain("weren't run in this preview");
    expect(asText(made(["pass", null], ["not_available", null]), false)).toContain("weren't run in this preview");
    expect(verdict({ ...made(["unconfirmed", null]), shared: true }).title).toBe("This address belongs to a shared service.");
    expect(verdict({ ...made(["unconfirmed", null], ["pass", null]), shared: true }).line).toContain("belong to the shared service");
  });
  it("puts unsupported software ahead of other fixes with the same priority", () => {
    expect(topFixes(report)[0]!.id).toBe("software");
    expect(topFixes(report)).toHaveLength(3);
  });
});

describe("when nothing is pressing", () => {
  it("doesn't push small things as the place to start", () => {
    const small = (...ids: string[]): Report => ({ ...report, software: null, results: report.results.map((r) => ({ ...r, status: ids.includes(r.id) ? "fix" as const : "pass" as const, priority: ids.includes(r.id) ? "low" as const : null })) });
    expect(topFixes(small("dnssec", "tlsrpt", "mtasts")).map((r) => r.id)).toEqual(["mtasts", "tlsrpt", "dnssec"]);
    expect(topFixes(small("dnssec"))).toHaveLength(1);
    expect(onlySmall(small("mtasts"))).toBe(true);
    expect(onlySmall(report)).toBe(false);
    expect(asText(small("mtasts", "tlsrpt"), false)).toContain("IF YOU HAVE TIME");
    expect(asText(small("mtasts", "tlsrpt"), false)).not.toMatch(/to fix/i);
  });
});

describe("evidence and copied text", () => {
  it("hides email addresses, hidden characters and very long values", () => {
    expect(tidy("mailto:jane.doe@example.org", 500)).not.toContain("jane.doe");
    expect(tidy("cdn.example/npm/bootstrap@4.6.2/x.js", 500)).toContain("bootstrap@4.6.2");
    expect(tidy("jane@m\u0101ori.nz", 500)).toBe("***@m\u0101ori.nz");
    expect(tidy("a\u202Eb\u200Bc", 500)).toBe("abc");
    expect(tidy("x".repeat(900), 300).length).toBeLessThanOrEqual(303);
  });
  it("never puts a CVE number next to a named site", () => {
    const out = asText(report, true) + JSON.stringify(report.news.related.map((n) => [n.title, noticeLink(n)]));
    expect(out).not.toMatch(/CVE-\d{4}-\d+/i);
    expect(noticeLink({ url: "https://www.php.net/x/cve-2026-1234" })).toBeNull();
    expect(noticeLink({ url: "https://www.php.net/archive/2026.php" })).toBe("https://www.php.net/archive/2026.php");
    expect(asText(report, true)).toContain("EXAMPLE REPORT");
  });
});
