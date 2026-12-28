import type { FetchLike } from "../net/client.ts";
import {
  cleanTitle, cleanVersion, daysAgo, decodeEntities, htmlTitle, isoDate, latestToday, readFeed, readNcscCards, releaseVersion, safeLink,
  type FeedItem,
} from "./parse.ts";
import { FEED_URLS, KEV_PRODUCTS, kevLink, LIFECYCLES, PACKAGES, PRODUCT_NAMES, SOURCES, type SourceId } from "./sources.ts";
import type { Article, Cycle, Feeds, ProductData } from "./types.ts";

const KB = 1024;
const LIMIT = { timeoutMs: 8000, totalMs: 25000, atOnce: 5, days: 548, perProduct: 6, cycles: 60 } as const;
const AGENT = "cyber-check-feeds/1.0";

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : []);
const own = (map: Record<string, string>, key: string): string | null => (Object.hasOwn(map, key) ? map[key]! : null);

/** Shares one time budget and at most five connections (Workers allows six) across a refresh. */
function reader(fetcher: FetchLike) {
  const deadline = Date.now() + LIMIT.totalMs;
  const waiting: (() => void)[] = [];
  let active = 0;
  return async (url: string, maxBytes: number): Promise<string> => {
    if (active >= LIMIT.atOnce) await new Promise<void>((go) => waiting.push(go));
    else active++;
    try {
      const left = Math.min(LIMIT.timeoutMs, deadline - Date.now());
      if (left <= 0) throw new Error("out of time");
      const res = await fetcher(url, {
        headers: { "user-agent": AGENT, accept: "application/json, application/rss+xml, text/xml, text/html;q=0.8" },
        redirect: "manual",
        signal: AbortSignal.timeout(left),
      });
      if (res.status !== 200 || !res.body) {
        await res.body?.cancel().catch(() => {});
        throw new Error(`status ${res.status}`);
      }
      const body = res.body.getReader();
      const decoder = new TextDecoder();
      let size = 0;
      let text = "";
      for (;;) {
        const { done, value } = await body.read();
        if (done) return text + decoder.decode();
        size += value.byteLength;
        if (size > maxBytes) {
          await body.cancel().catch(() => {});
          throw new Error("too big");
        }
        text += decoder.decode(value, { stream: true });
      }
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}
type Read = ReturnType<typeof reader>;

export function parseLifecycle(text: string, slug: string, fetchedAt: string): ProductData {
  const body = JSON.parse(text) as unknown;
  const result = isObject(body) && isObject(body.result) ? body.result : {};
  if (result.name !== slug) throw new Error("wrong product");
  const cycles = list(result.releases).slice(0, LIMIT.cycles).flatMap((r): Cycle[] => {
    const cycle = cleanVersion(r.name);
    if (!cycle) return [];
    const latest = isObject(r.latest) ? r.latest : {};
    const eol = isoDate(r.eolFrom) ?? (typeof r.isEol === "boolean" ? r.isEol : null);
    return [{ cycle, latest: cleanVersion(latest.name), latestDate: isoDate(latest.date), eol }];
  });
  if (!cycles.length) throw new Error("no releases");
  return { source: { name: SOURCES.endoflife.name, url: `https://endoflife.date/${slug}` }, fetchedAt, cycles };
}

/** Only names that can't mean something else. An alert about a plugin isn't about WordPress itself. */
const TITLE_WORDS: [RegExp, string][] = [
  [/\bWooCommerce\b/i, "woocommerce"], [/\bElementor\b/i, "elementor"], [/\bWordPress\b/i, "wordpress"], [/\bDrupal\b/i, "drupal"],
  [/\bJoomla\b/i, "joomla"], [/\bSilver ?stripe\b/i, "silverstripe"], [/\bASP\.NET\b/i, "aspnet"],
  [/\bInternet Information Services\b|\bMicrosoft IIS\b/i, "iis"], [/\bApache (?:HTTP Server|httpd)\b/i, "apache"], [/\bnginx\b/i, "nginx"],
  [/\bLiteSpeed Web Server\b/i, "litespeed"], [/\bOpenSSL\b/i, "openssl"], [/\bjQuery UI\b/i, "jquery-ui"], [/\bjQuery\b/i, "jquery"],
  [/\bNext\.js\b/i, "nextjs"], [/\bNuxt\b/i, "nuxt"], [/\bVue\.js\b/i, "vue"], [/\bGhost CMS\b/i, "ghost"], [/\bPHP\b/i, "php"],
];
export const productInTitle = (title: string): string | null =>
  /\b(?:plug-?ins?|themes?|extensions?|modules?|add-?ons?)\b/i.test(title) ? null : (TITLE_WORDS.find(([re]) => re.test(title))?.[1] ?? null);

const versionsIn = (text: string, re: RegExp): string[] =>
  [...new Set([...text.matchAll(re)].map((m) => releaseVersion(m[1])).filter((v) => v !== null))].slice(0, 8);

type Draft = Omit<Article, "source" | "published"> & { published: string | null };
const draft = (id: SourceId, i: FeedItem, product: string | null, fixedIn: string[]): Draft => ({
  title: htmlTitle(i.title), url: safeLink(i.link, SOURCES[id].links) ?? "", published: isoDate(i.date), product, fixedIn,
});

const PARSE = {
  wordpress: (text: string) => readFeed(text).map((i) => {
    const title = htmlTitle(i.title);
    const fixedIn = versionsIn(title, /\bWordPress (\d+(?:\.\d+){1,2})\b/g);
    // The security category also holds the odd birthday post.
    return draft("wordpress", /secur|vulnerab/i.test(title) || fixedIn.length ? i : { ...i, title: "" }, productInTitle(title), fixedIn);
  }),
  drupal: (text: string) => readFeed(text).map((i) =>
    draft("drupal", i, "drupal", versionsIn(decodeEntities(i.body), /\/project\/drupal\/releases\/(\d[\d.]{0,15})(?=["'?#])/g))),
  joomla: (text: string) => readFeed(text).map((i) => {
    const at = i.body.indexOf("Upgrade to version");
    const fixedIn = at < 0 ? [] : versionsIn(i.body.slice(at, at + 120), /(\d+\.\d+\.\d+)/g);
    return draft("joomla", { ...i, title: i.title.replace(/^\[\d{8}\] - /, "Joomla: ") }, "joomla", fixedIn);
  }),
  ncsc: (text: string) => readNcscCards(text).map((i) => {
    const link = safeLink(i.link, SOURCES.ncsc.links, SOURCES.ncsc.url) ?? "";
    return draft("ncsc", { ...i, link }, productInTitle(htmlTitle(i.title)), []);
  }),
  /** PHP fixes every supported line on the same day, so that is one entry, not five. */
  php: (text: string): Draft[] => {
    const body = JSON.parse(text) as unknown;
    const days = new Map<string, string[]>();
    for (const [version, r] of Object.entries(isObject(body) ? body : {}).slice(0, 100)) {
      const day = isObject(r) && Array.isArray(r.tags) && r.tags.includes("security") ? isoDate(r.date) : null;
      if (day && releaseVersion(version)) days.set(day, [...(days.get(day) ?? []), version].slice(0, 8));
    }
    const byLine = (a: string, b: string) => b.localeCompare(a, "en", { numeric: true });
    return [...days].map(([published, versions]) => [published, versions.sort(byLine)] as const).map(([published, fixedIn]) => ({
      title: `PHP security release${fixedIn.length > 1 ? "s" : ""}: ${fixedIn.join(", ")}`,
      url: `https://www.php.net/ChangeLog-8.php#${fixedIn[0]}`, published, product: "php", fixedIn,
    }));
  },
  kev: (text: string): Draft[] => {
    const body = JSON.parse(text) as unknown;
    return list(isObject(body) ? body.vulnerabilities : null).flatMap((v): Draft[] => {
      const product = own(KEV_PRODUCTS, `${String(v.vendorProject).trim()}|${String(v.product).trim()}`.toLowerCase());
      const cve = typeof v.cveID === "string" && /^CVE-\d{4}-\d{4,8}$/.test(v.cveID) ? v.cveID : null;
      if (!product || !cve) return [];
      const vendor = (typeof v.notes === "string" ? v.notes.slice(0, 2000) : "").split(/[\s;]+/)
        .map((u) => safeLink(u, SOURCES.kev.links)).find((u) => u !== null);
      return [{ title: `Actively exploited: ${PRODUCT_NAMES[product]} (${cve})`, url: vendor ?? kevLink(cve), published: isoDate(v.dateAdded), product, fixedIn: [] }];
    });
  },
  github: (text: string): Draft[] => list(JSON.parse(text)).flatMap((a): Draft[] => {
    const title = cleanTitle(a.summary);
    if (a.withdrawn_at || /^duplicate advisory/i.test(title)) return [];
    const affected = list(a.vulnerabilities).flatMap((v) => {
      const p = isObject(v.package) ? v.package : {};
      const product = own(PACKAGES, `${String(p.ecosystem)}:${String(p.name)}`.toLowerCase());
      return product ? [{ product, fixed: v.first_patched_version }] : [];
    });
    const product = affected[0]?.product;
    // These three publish many small advisories, so only the serious ones are worth a visitor's time.
    const levels = product === "nextjs" || product === "nuxt" || product === "ghost" ? ["critical", "high"] : ["critical", "high", "medium"];
    if (!product || !levels.includes(String(a.severity))) return [];
    const given = affected.filter((v) => v.product === product && v.fixed);
    const fixedIn = [...new Set(given.map((v) => releaseVersion(v.fixed)).filter((v) => v !== null))].slice(0, 8);
    // Fixed only in a test version, so it was never in a finished release.
    if (given.length && !fixedIn.length) return [];
    // These are module versions, which don't match the Silverstripe version a site shows.
    if (product === "silverstripe") fixedIn.length = 0;
    return [{ title, url: safeLink(a.html_url, SOURCES.github.links) ?? "", published: isoDate(a.published_at), product, fixedIn }];
  }),
};

export const newestFirst = (a: Article, b: Article) => (a.published < b.published ? 1 : a.published > b.published ? -1 : 0);

/** Drops anything incomplete, future-dated or old, then keeps the newest few for each product. */
function finish(id: SourceId, drafts: Draft[], now: Date): Article[] {
  const [oldest, today] = [daysAgo(now, LIMIT.days), latestToday(now)];
  const perProduct = new Map<string | null, number>();
  const seen = new Set<string>();
  return drafts
    .flatMap((d): Article[] => (d.title && d.url && d.published && d.published >= oldest && d.published <= today
      ? [{ title: d.title, url: d.url, source: SOURCES[id].name, published: d.published, product: d.product, fixedIn: d.fixedIn }] : []))
    .sort(newestFirst)
    .filter((a) => {
      const key = `${a.title}|${a.url}`;
      const n = perProduct.get(a.product) ?? 0;
      if (seen.has(key) || n >= (id === "ncsc" ? 12 : LIMIT.perProduct)) return false;
      seen.add(key);
      perProduct.set(a.product, n + 1);
      return true;
    });
}

const FEEDS: { id: Exclude<SourceId, "endoflife">; urls: readonly string[]; max: number }[] = [
  { id: "ncsc", urls: [FEED_URLS.ncsc], max: 512 * KB },
  { id: "kev", urls: [FEED_URLS.kev], max: 6 * 1024 * KB },
  { id: "wordpress", urls: [FEED_URLS.wordpress], max: 1024 * KB },
  { id: "drupal", urls: [FEED_URLS.drupal], max: 2 * 1024 * KB },
  { id: "joomla", urls: [FEED_URLS.joomla], max: 512 * KB },
  { id: "php", urls: [FEED_URLS.php], max: 256 * KB },
  { id: "github", urls: FEED_URLS.github, max: 2 * 1024 * KB },
];

async function readArticles(feed: (typeof FEEDS)[number], read: Read, now: Date): Promise<Article[]> {
  const pages = await Promise.all(feed.urls.map((url) => read(url, feed.max)));
  const drafts = pages.map((text) => PARSE[feed.id](text));
  // Nothing readable usually means a block page or a new layout, not "no news".
  if (drafts.some((d) => !d.some((x) => x.title && x.url && x.published))) throw new Error("nothing readable");
  return finish(feed.id, drafts.flat(), now);
}

/** Reads every source on its own. One that fails keeps its older data, marked ok: false. Never throws. */
export async function refreshFeeds(previous: Feeds | null, fetcher: FetchLike, now: Date): Promise<Feeds> {
  const read = reader(fetcher);
  const at = now.toISOString();
  const products: Record<string, ProductData> = { ...previous?.products };
  const before = (id: SourceId) => previous?.sources.find((s) => s.id === id)?.fetchedAt ?? null;
  const state = (id: SourceId, ok: boolean) =>
    ({ id, name: SOURCES[id].name, url: SOURCES[id].url, fetchedAt: ok ? at : before(id), ok });

  const [articles, lifecycles] = await Promise.all([
    Promise.all(FEEDS.map(async (feed) => {
      try {
        return { articles: await readArticles(feed, read, now), state: state(feed.id, true) };
      } catch {
        const old = (previous?.articles ?? []).filter((a) => a.source === SOURCES[feed.id].name && a.published >= daysAgo(now, LIMIT.days));
        return { articles: old, state: state(feed.id, false) };
      }
    })),
    Promise.all(Object.entries(LIFECYCLES).map(async ([id, slug]) => {
      try {
        products[id] = parseLifecycle(await read(FEED_URLS.lifecycle(slug), 256 * KB), slug, at);
        return true;
      } catch {
        return false;
      }
    })),
  ]);
  return {
    version: 1,
    attemptedAt: at,
    products,
    articles: articles.flatMap((a) => a.articles).sort(newestFirst),
    sources: [...articles.map((a) => a.state), state("endoflife", lifecycles.every(Boolean))],
  };
}
