import { cleanTitle, cleanVersion, isoDate, latestToday, releaseVersion, safeLink } from "./parse.ts";
import { LIFECYCLES, PRODUCT_NAMES, SOURCES, type SourceId } from "./sources.ts";
import type { Article, Cycle, Feeds, ProductData, SourceState } from "./types.ts";

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown, max: number): Json[] => (Array.isArray(v) ? v.slice(0, max).filter(isObject) : []);

/** Rebuilds stored data field by field, so only known shapes, products and links get through. Null when it isn't usable. */
export function validFeeds(value: unknown, now: Date): Feeds | null {
  if (!isObject(value) || value.version !== 1) return null;
  const time = (v: unknown): string | null => {
    const ms = typeof v === "string" && isoDate(v) ? Date.parse(v) : NaN;
    // A time in the future would stop refreshes, so allow only a little clock drift.
    return Number.isFinite(ms) && ms <= now.getTime() + 5 * 60_000 ? new Date(ms).toISOString() : null;
  };
  const attemptedAt = time(value.attemptedAt);
  if (!attemptedAt || !isObject(value.products)) return null;

  const products: Record<string, ProductData> = {};
  for (const [id, slug] of Object.entries(LIFECYCLES)) {
    const p = Object.hasOwn(value.products, id) ? value.products[id] : null;
    const fetchedAt = isObject(p) ? time(p.fetchedAt) : null;
    if (!isObject(p) || !fetchedAt) continue;
    const cycles = list(p.cycles, 60).flatMap((c): Cycle[] => {
      const cycle = cleanVersion(c.cycle);
      return cycle ? [{ cycle, latest: cleanVersion(c.latest), latestDate: isoDate(c.latestDate), eol: isoDate(c.eol) ?? (typeof c.eol === "boolean" ? c.eol : null) }] : [];
    });
    if (cycles.length) products[id] = { source: { name: SOURCES.endoflife.name, url: `https://endoflife.date/${slug}` }, fetchedAt, cycles };
  }
  if (!Object.keys(products).length) return null;

  const articles = list(value.articles, 300).flatMap((a): Article[] => {
    const source = Object.values(SOURCES).find((s) => s.name === a.source);
    const title = cleanTitle(a.title);
    const url = source && safeLink(a.url, source.links);
    const published = isoDate(a.published);
    const product = typeof a.product === "string" && Object.hasOwn(PRODUCT_NAMES, a.product) ? a.product : null;
    if (!source || !title || !url || !published || published > latestToday(now) || (a.product !== null && !product)) return [];
    const fixedIn = (Array.isArray(a.fixedIn) ? a.fixedIn : []).slice(0, 8).map(releaseVersion).filter((v) => v !== null);
    return [{ title, url, source: source.name, published, product, fixedIn }];
  });

  const states = list(value.sources, 20);
  const sources = (Object.keys(SOURCES) as SourceId[]).map((id): SourceState => {
    const s = states.find((x) => x.id === id);
    const fetchedAt = time(s?.fetchedAt);
    return { id, name: SOURCES[id].name, url: SOURCES[id].url, fetchedAt, ok: s?.ok === true && fetchedAt !== null };
  });
  return { version: 1, attemptedAt, products, articles, sources };
}
