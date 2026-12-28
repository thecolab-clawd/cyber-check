import { describe, expect, it } from "vitest";
import type { FetchLike } from "../src/net/client.ts";
import { pickNews } from "../src/feeds/news.ts";
import { cleanTitle, decodeEntities, htmlTitle, isoDate, readFeed, readNcscCards, safeLink, stripTags } from "../src/feeds/parse.ts";
import { productInTitle, refreshFeeds } from "../src/feeds/refresh.ts";
import { FEED_URLS, LIFECYCLES, SOURCES } from "../src/feeds/sources.ts";
import { isStale, loadFeeds, refreshAndSave } from "../src/feeds/store.ts";
import type { Article, Feeds } from "../src/feeds/types.ts";
import { validFeeds } from "../src/feeds/validate.ts";
import type { Detected } from "../src/software/types.ts";
import snapshot from "../src/data/snapshot.json";

const NOW = new Date("2026-12-22T09:00:00Z");
const rss = (items: string) => `<?xml version="1.0"?><rss><channel><title>Feed</title>${items}</channel></rss>`;
const item = (title: string, link: string, date = "Wed, 16 Dec 2026 18:32:08 +0000", body = "") =>
  `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate><description>${body}</description></item>`;
const card = (title: string, href: string, date: string) =>
  `<a href="${href}" class="card__link"><h3 class="card__title">${title}</h3><p class="card__date">${date}</p></a>`;
const kevRow = (o: object) => ({ cveID: "CVE-2026-1000", vendorProject: "Drupal", product: "Core", dateAdded: "2026-12-17", notes: "", ...o });
const advisory = (o: object) => ({
  summary: "Next.js: a bug", html_url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc", severity: "high", published_at: "2026-11-19T00:00:00Z",
  withdrawn_at: null, vulnerabilities: [{ package: { ecosystem: "npm", name: "next" }, first_patched_version: "16.4.5" }], ...o,
});

const GOOD: Record<string, string> = {
  [FEED_URLS.ncsc]: card("CVE-2026-1 affecting PHP", "/alerts/php/", "22 December 2026") + card("Phishing on the rise", "/alerts/phish/", "1 December 2026"),
  [FEED_URLS.kev]: JSON.stringify({ vulnerabilities: [kevRow({}), kevRow({ vendorProject: "Apache", product: "Tomcat" })] }),
  [FEED_URLS.wordpress]: rss(item("WordPress 7.1.5 Release", "https://wordpress.org/news/a/") + item("WP23", "https://wordpress.org/news/b/")),
  [FEED_URLS.drupal]: rss(item("Drupal core - Critical", "https://www.drupal.org/sa-core-1", undefined, "&lt;a href=&quot;https://www.drupal.org/project/drupal/releases/11.5.1&quot;&gt;")),
  [FEED_URLS.joomla]: rss(item("[20261201] - Core - A bug", "https://developer.joomla.org/security-centre/1.html", undefined, "<![CDATA[<p>Upgrade to version 5.4.12, 6.2.2</p>]]>")),
  [FEED_URLS.php]: JSON.stringify({ "8.4.29": { date: "17 Dec 2026", tags: ["security"] }, "8.5.14": { date: "17 Dec 2026", tags: ["security"] }, "8.6.0": { date: "19 Nov 2026", tags: [] } }),
  [FEED_URLS.github[0]]: JSON.stringify([advisory({ summary: "jQuery bug", severity: "medium", vulnerabilities: [{ package: { ecosystem: "npm", name: "jquery" }, first_patched_version: "3.8.0" }] })]),
  [FEED_URLS.github[1]]: JSON.stringify([advisory({})]),
};
for (const slug of Object.values(LIFECYCLES)) {
  GOOD[FEED_URLS.lifecycle(slug)] = JSON.stringify({ result: { name: slug, releases: [{ name: "8.2", isEol: false, eolFrom: "2026-12-31", latest: { name: "8.2.37", date: "2026-12-17" } }] } });
}
/** A pretend internet for feeds. Pass overrides to break one source. */
function net(over: Record<string, string | number | "hang"> = {}) {
  const asked: string[] = [];
  const fetcher: FetchLike = async (url, init) => {
    asked.push(url);
    expect(init.redirect).toBe("manual");
    const r = over[url] ?? GOOD[url];
    if (r === undefined || r === "hang") throw new Error("timeout");
    return typeof r === "number" ? new Response("no", { status: r }) : new Response(r);
  };
  return { fetcher, asked };
}
const run = (over = {}, previous: Feeds | null = null, now = NOW) => refreshFeeds(previous, net(over).fetcher, now);
const from = (f: Feeds, id: keyof typeof SOURCES) => f.articles.filter((a) => a.source === SOURCES[id].name);
const stateOf = (f: Feeds, id: string) => f.sources.find((s) => s.id === id)!;

describe("refreshing", () => {
  it("reads every source in under 25 https requests", async () => {
    const { fetcher, asked } = net();
    const f = await refreshFeeds(null, fetcher, NOW);
    expect(f.sources.every((s) => s.ok)).toBe(true);
    expect(asked.length).toBeLessThan(25);
    expect(asked.every((u) => u.startsWith("https://"))).toBe(true);
    expect(Object.keys(f.products).sort()).toEqual(Object.keys(LIFECYCLES).sort());
    expect(f.products.php!.cycles[0]).toEqual({ cycle: "8.2", latest: "8.2.37", latestDate: "2026-12-17", eol: "2026-12-31" });
    expect(from(f, "wordpress").map((a) => [a.title, a.fixedIn])).toEqual([["WordPress 7.1.5 Release", ["7.1.5"]]]);
    expect(from(f, "drupal")[0]!.fixedIn).toEqual(["11.5.1"]);
    expect(from(f, "joomla")[0]).toMatchObject({ title: "Joomla: Core - A bug", fixedIn: ["5.4.12", "6.2.2"] });
    expect(from(f, "php").map((a) => a.title)).toEqual(["PHP security releases: 8.5.14, 8.4.29"]);
    expect(from(f, "ncsc").map((a) => [a.product, a.url])).toEqual([["php", "https://www.ncsc.govt.nz/alerts/php/"], [null, "https://www.ncsc.govt.nz/alerts/phish/"]]);
  });

  it("maps CISA entries by exact product, and links only to known pages", async () => {
    const rows = [
      kevRow({ notes: "https://evil.example/x ; https://www.drupal.org/sa-core-2026-020" }),
      kevRow({ cveID: "CVE-2026-1001", notes: "https://evil.example/exploit" }),
      kevRow({ cveID: "CVE-2026-1002", vendorProject: "Apache", product: "Struts" }),
      kevRow({ cveID: "CVE-2026-1003", vendorProject: "__proto__", product: "x" }),
      kevRow({ cveID: "CVE-2026-1004<script>" }),
    ];
    const got = from(await run({ [FEED_URLS.kev]: JSON.stringify({ vulnerabilities: rows }) }), "kev");
    expect(got.map((a) => a.url)).toEqual([
      "https://www.drupal.org/sa-core-2026-020",
      "https://www.cisa.gov/known-exploited-vulnerabilities-catalog?search_api_fulltext=CVE-2026-1001",
    ]);
    expect(got[0]).toMatchObject({ title: "Actively exploited: Drupal (CVE-2026-1000)", published: "2026-12-17", product: "drupal" });
  });

  it("skips withdrawn, duplicate, minor and test-version GitHub advisories", async () => {
    const rows = [
      advisory({ summary: "Withdrawn", withdrawn_at: "2026-12-01" }), advisory({ summary: "Duplicate Advisory: x" }), advisory({ summary: "Small", severity: "medium" }),
      advisory({ summary: "Alpha", vulnerabilities: [{ package: { ecosystem: "npm", name: "next" }, first_patched_version: "17.0.0-alpha.2" }] }),
      advisory({ summary: "Other", vulnerabilities: [{ package: { ecosystem: "pip", name: "next" }, first_patched_version: "1.0.0" }] }),
      advisory({ summary: "Real" }),
    ];
    expect(from(await run({ [FEED_URLS.github[1]]: JSON.stringify(rows) }), "github").map((a) => a.title)).toEqual(["jQuery bug", "Real"]);
  });

  it.each([
    ["an error page", 503], ["a redirect", 302], ["a timeout", "hang"], ["an oversized file", "x".repeat(3 * 1024 * 1024)],
    ["a block page", "<html><script src=/_Incapsula_Resource></script></html>"], ["an empty body", ""],
  ])("keeps older data after %s", async (_, bad) => {
    const first = await run();
    const later = new Date(NOW.getTime() + 6 * 3600_000);
    const second = await run({ [FEED_URLS.drupal]: bad, [FEED_URLS.lifecycle("php")]: bad }, first, later);
    expect(from(second, "drupal")).toEqual(from(first, "drupal"));
    expect(stateOf(second, "drupal")).toMatchObject({ ok: false, fetchedAt: NOW.toISOString() });
    expect(stateOf(second, "joomla")).toMatchObject({ ok: true, fetchedAt: later.toISOString() });
    expect(second.products.php!.fetchedAt).toBe(NOW.toISOString());
    expect(second.products.jquery!.fetchedAt).toBe(later.toISOString());
    expect(stateOf(second, "endoflife").ok).toBe(false);
  });

  it("copes with everything failing and nothing saved", async () => {
    const f = await refreshFeeds(null, async () => { throw new Error("offline"); }, NOW);
    expect(f).toMatchObject({ products: {}, articles: [] });
    expect(f.sources.every((s) => !s.ok && s.fetchedAt === null)).toBe(true);
  });

  it("drops bad links and dates but keeps the good items", async () => {
    const link = "https://www.drupal.org/ok";
    const bad = [
      item("js", "javascript:alert(1)"), item("host", "https://evil.example/"), item("lookalike", "https://www.drupal.org.evil.example/"),
      item("login", "https://www.drupal.org@evil.example/"), item("port", "https://www.drupal.org:8443/x"), item("http", "http://www.drupal.org/x"),
      item("future", link, "Thu, 24 Dec 2026 10:00:00 +0000"), item("nonsense", link, "yesterday"), item("31 Feb", link, "31 Feb 2026"), item("old", link, "1 Jan 2024"),
      item("", link), item("Good", link),
    ];
    expect(from(await run({ [FEED_URLS.drupal]: rss(bad.join("")) }), "drupal").map((a) => a.title)).toEqual(["Good"]);
  });

  it("accepts today's date in New Zealand while it is still yesterday in UTC", async () => {
    const f = await run({ [FEED_URLS.ncsc]: card("Alert", "/alerts/a/", "23 December 2026") }, null, new Date("2026-12-22T20:00:00Z"));
    expect(from(f, "ncsc")).toHaveLength(1);
  });
});

describe("hostile content", () => {
  it("leaves no HTML, control or direction characters in titles", () => {
    for (const raw of ["<script>alert(1)</script>Hi", "&lt;script&gt;alert(1)&lt;/script&gt;Hi", "&#60;img src=x onerror=alert(1)&#62;Hi", "<b>Hi", "H\u202Ei\u0000\u200B", "&#x202e;Hi &#0; &#xD800;"]) {
      const t = htmlTitle(raw);
      expect(t).not.toMatch(/[<>\p{Cc}\p{Cf}\p{Cs}]/u);
      expect(t).not.toContain("onerror");
    }
    expect(htmlTitle("H\u202Ei")).toBe("Hi");
    expect([...cleanTitle("\u{1F600}".repeat(400))].length).toBeLessThanOrEqual(160);
  });

  it("decodes entities once and ignores custom ones", () => {
    expect(decodeEntities("&amp;lt;script&amp;gt; &lol9;")).toBe("&lt;script&gt; &lol9;");
    const bomb = `<!DOCTYPE x [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]>${rss(item("&b;", "https://www.drupal.org/x"))}`;
    expect(readFeed(bomb)[0]!.title).toBe("&b;");
  });

  it("limits item size and count", () => {
    const items = readFeed(rss(item("Huge", "https://x.nz/", undefined, "a".repeat(70_000)) + item("Next", "https://x.nz/").repeat(100)));
    expect(items).toHaveLength(59);
    expect(items[0]!.title).toBe("Next");
  });

  it("stays quick on input built to be slow", () => {
    const n = 200_000;
    const started = performance.now();
    for (const s of ["<item", "<item>", "<item><title", "<entry><link href=\"", "<![CDATA[", "&#", "<a class=\"card__link\""]) {
      const text = s.repeat(Math.floor(n / s.length));
      readFeed(text); readNcscCards(text); stripTags(text); decodeEntities(text); htmlTitle(text); isoDate(text);
    }
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("reads Atom links and dates", () => {
    const xml = '<feed><entry><title type="html">A</title><link rel="alternate" href="https://x.nz/?a=1&amp;b=2"/><updated>2026-12-01T00:00:00Z</updated></entry></feed>';
    expect(readFeed(xml)[0]).toMatchObject({ title: "A", link: "https://x.nz/?a=1&b=2", date: "2026-12-01T00:00:00Z" });
  });

  it("checks links after tidying them", () => {
    expect(safeLink("https://www.ncsc.govt.nz/alerts/../admin/", SOURCES.ncsc.links)).toBeNull();
    expect(safeLink("https://github.com/someone/exploit", SOURCES.github.links)).toBeNull();
  });

  it("doesn't tie plugin alerts or similar names to a product", () => {
    expect(["Flaw in a WordPress plugin", "PHPMailer flaw", "Apache Tomcat flaw", "CVE-1 affecting PHP"].map(productInTitle)).toEqual([null, null, null, "php"]);
  });
});

function kvWith(entries: Record<string, string> = {}) {
  const data = new Map(Object.entries(entries));
  return { data, kv: { get: async (k: string) => data.get(k) ?? null, put: async (k: string, v: string) => void data.set(k, v) } as unknown as KVNamespace };
}

describe("storing", () => {
  const recent = () => new Date(Math.max(Date.now(), Date.parse(snapshot.attemptedAt) + 1000));

  it("ships a snapshot that passes its own checks unchanged", async () => {
    expect(validFeeds(snapshot, new Date(Date.parse(snapshot.attemptedAt)))).toEqual(snapshot);
    expect(await loadFeeds(undefined)).toEqual(snapshot);
    expect(JSON.stringify(snapshot).length).toBeLessThan(80 * 1024);
  });

  it.each(["", "not json", "null", "[]", "{}", '{"version":2}', '{"version":1,"attemptedAt":"2999-01-01T00:00:00Z","products":{}}', "x".repeat(600_000)])(
    "falls back to the snapshot when KV holds junk (%#)", async (junk) => {
      expect(await loadFeeds(kvWith({ "feeds:v1": junk }).kv)).toEqual(snapshot);
    });

  it("falls back when KV itself fails, or holds something older", async () => {
    expect(await loadFeeds({ get: async () => { throw new Error("down"); } } as unknown as KVNamespace)).toEqual(snapshot);
    const old = { ...snapshot, attemptedAt: "2026-01-01T00:00:00.000Z" };
    expect((await loadFeeds(kvWith({ "feeds:v1": JSON.stringify(old) }).kv)).attemptedAt).toBe(snapshot.attemptedAt);
  });

  it("removes unknown products, sources and links from stored data", () => {
    const f = validFeeds({
      ...snapshot, products: { ...snapshot.products, evil: snapshot.products.php },
      articles: [{ ...snapshot.articles[0], url: "https://evil.example/" }, { ...snapshot.articles[0], source: "Evil" }, { ...snapshot.articles[0], title: "<b>x" }],
      sources: [{ id: "evil", name: "Evil", url: "javascript:1", fetchedAt: null, ok: true }],
    }, recent())!;
    expect(f.products.evil).toBeUndefined();
    expect(f.articles.map((a) => a.title)).toEqual(["bx"]);
    expect(f.sources.map((s) => s.id).sort()).toEqual(Object.keys(SOURCES).sort());
    expect(f.sources.some((s) => s.ok)).toBe(false);
  });

  it("is stale at six hours", () => {
    const f = { ...(snapshot as Feeds), attemptedAt: NOW.toISOString() };
    expect(isStale(f, new Date(NOW.getTime() + 6 * 3600_000 - 1))).toBe(false);
    expect(isStale(f, new Date(NOW.getTime() + 6 * 3600_000))).toBe(true);
    expect(isStale({ ...f, attemptedAt: "junk" }, NOW)).toBe(true);
  });

  it("refreshes once however many callers arrive, then saves", async () => {
    const { fetcher, asked } = net();
    const { kv, data } = kvWith();
    const now = recent();
    const all = await Promise.all([1, 2, 3].map(() => refreshAndSave(kv, fetcher, now)));
    expect(asked.length).toBeLessThan(25);
    expect(new Set(all).size).toBe(1);
    expect(JSON.parse(data.get("feeds:v1")!).attemptedAt).toBe(now.toISOString());
    await refreshAndSave(kv, fetcher, now);
    expect(asked.length).toBeLessThan(25);
  });

  it("fetches nothing without KV", async () => {
    const { fetcher, asked } = net();
    expect(await refreshAndSave(undefined, fetcher, NOW)).toEqual(snapshot);
    expect(asked).toEqual([]);
  });
});

describe("choosing news", () => {
  const found = (id: string, version: string | null = null, confidence: Detected["confidence"] = "certain"): Detected => ({
    id, name: id, kind: "cms", confidence, evidence: [], version, managed: false, state: "update", latestInLine: null, latest: null, supportEnds: null, note: "", source: null,
  });
  const art = (product: string | null, published: string, fixedIn: string[] = [], source: keyof typeof SOURCES = "github"): Article =>
    ({ title: `${product} ${published}`, url: `https://github.com/advisories/${product}-${published}-${fixedIn}`, source: SOURCES[source].name, published, product, fixedIn });
  const feeds = (articles: Article[], cycles: Record<string, string[]> = {}): Feeds => ({
    version: 1, attemptedAt: NOW.toISOString(), articles, sources: [],
    products: Object.fromEntries(Object.entries(cycles).map(([id, c]) => [id, {
      source: { name: "", url: "" }, fetchedAt: "", cycles: c.map((cycle) => ({ cycle, latest: null, latestDate: null, eol: null })),
    }])),
  });
  const newer = (id: string, version: string | null, fixedIn: string[], cycles: string[]) =>
    pickNews([found(id, version)], feeds([art(id, "2026-12-01", fixedIn)], { [id]: cycles }), NOW).related[0]!.newerThanYours;

  it("matches only certain or likely products, newest first, with limits", () => {
    const days = ["2026-12-01", "2026-12-04", "2026-12-02", "2026-12-03", "2025-01-01"];
    const f = feeds(["php", "nginx", "drupal", "vue"].flatMap((p) => days.map((d) => art(p, d))));
    const only = pickNews([found("php", null, "likely"), found("nginx", null, "hint")], f, NOW).related;
    expect(only.map((a) => a.title)).toEqual(["php 2026-12-04", "php 2026-12-03", "php 2026-12-02"]);
    expect(pickNews(["php", "nginx", "drupal"].map((p) => found(p)), f, NOW).related).toHaveLength(8);
    expect(pickNews([found("drupal")], feeds([art("drupal", "2025-01-01")]), NOW).related).toEqual([]);
  });

  it("says a fix is newer only within the same release line", () => {
    const php = ["8.4", "8.3"];
    expect(newer("php", "8.3.10", ["8.4.29", "8.3.38"], php)).toBe(true);
    expect(newer("php", "8.3.38", ["8.4.29", "8.3.38"], php)).toBe(false);
    expect(newer("php", "8.2.1", ["8.4.29", "8.3.38"], php)).toBe(false);
    expect(newer("php", null, ["8.3.38"], php)).toBe(false);
    expect(newer("php", "8.3", ["8.3.38"], php)).toBe(false);
    expect(newer("php", "8.3.10", [], php)).toBe(false);
    expect(newer("wordpress", "7.1", ["7.1.5"], ["7.2", "7.1"])).toBe(true);
    expect(newer("wordpress", "7.0.9", ["7.1.5"], ["7.1", "7.0"])).toBe(false);
  });

  it("makes no claim about versions the software rules wouldn't judge", () => {
    const f = feeds([art("php", "2026-12-01", ["8.3.38"])], { php: ["8.3"] });
    expect(pickNews([{ ...found("php", "8.3.10"), state: "unknown" }], f, NOW).related[0]!.newerThanYours).toBe(false);
  });

  it("uses the fix for the visitor's own minor version when there is one", () => {
    expect(newer("nextjs", "16.2.12", ["16.2.11", "16.3.4"], ["16"])).toBe(false);
    expect(newer("nextjs", "16.2.10", ["16.2.11", "16.3.4"], ["16"])).toBe(true);
    expect(newer("ghost", "6.9.0", ["6.67.0"], [])).toBe(true);
  });

  it("shows New Zealand and general alerts from the last year, without repeats", () => {
    const f = feeds([
      ...["01", "02", "03", "04", "05", "06", "07"].map((d) => art(null, `2026-11-${d}`)),
      art(null, "2025-11-01"), art("php", "2026-12-01", [], "ncsc"), art("php", "2026-12-02"),
    ]);
    expect(pickNews([], f, NOW).general.map((a) => a.published)).toEqual(["2026-12-01", "2026-11-07", "2026-11-06", "2026-11-05", "2026-11-04", "2026-11-03"]);
    expect(pickNews([found("php")], f, NOW).general.some((a) => a.product === "php")).toBe(false);
  });
});
