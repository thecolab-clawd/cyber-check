import type { Detected } from "../software/types.ts";
import { compareVersions } from "../software/versions.ts";
import { daysAgo } from "./parse.ts";
import { newestFirst } from "./refresh.ts";
import { SOURCES } from "./sources.ts";
import type { Article, Cycle, Feeds, News } from "./types.ts";

const RELATED = { max: 8, perProduct: 3, days: 548 } as const;
const GENERAL = { max: 6, days: 365 } as const;

/** The release line a version belongs to: the longest matching one we know of, or its first number. */
function lineOf(version: string, cycles: Cycle[]): string {
  const known = cycles.map((c) => c.cycle).filter((c) => version === c || version.startsWith(`${c}.`));
  return known.sort((a, b) => b.length - a.length)[0] ?? version.split(".")[0]!;
}
const older = (a: string, b: string): boolean => (compareVersions(a, b) ?? 0) < 0;
const minor = (v: string): string => v.split(".").slice(0, 2).join(".");

/**
 * True only when the visible version is older than a fix in its own line. This compares release
 * numbers. It doesn't show that the site is affected.
 */
function fixIsNewer(item: Detected, fixedIn: string[], cycles: Cycle[]): boolean {
  const v = item.version;
  // "unknown" and "managed" cover versions we chose not to judge, such as Linux builds with fixes added.
  if (item.state !== "update" && item.state !== "unsupported") return false;
  // "8.2" could be any 8.2 release. WordPress is the exception: 7.2 is a full version number.
  if (!v || !(item.id === "wordpress" ? /^\d+\.\d+(\.\d+)?$/ : /^\d+\.\d+\.\d+$/).test(v)) return false;
  const line = lineOf(v, cycles);
  const fixes = fixedIn.filter((f) => lineOf(f, cycles) === line);
  // Some makers fix two minor versions of one line, so prefer the fix for the visitor's own.
  const own = fixes.filter((f) => minor(f) === minor(v));
  const candidates = own.length ? own : fixes;
  return candidates.length > 0 && candidates.every((f) => older(v, f));
}

/** An ID for a known weakness beside someone's site reads as "this site has it", which we haven't tested. */
const plainTitle = (title: string, product: string): string => (/\bCVE-\d/i.test(title) ? `Security notice for ${product}` : title);

/** For a title that only mentions a product, so it keeps its meaning. */
const withoutIds = (title: string): string => title.replace(/\s*\((?:CVE-\d{4}-\d+|\s|,|&|\band\b)+\)/gi, "").replace(/\bCVE-\d{4}-\d+(?:(?:\s|,|&|\band\b)+CVE-\d{4}-\d+)*/i, "Security notice").replace(/[\s,&]*\(?\bCVE-\d{4}-\d+\)?/gi, "").replace(/(?:[\s,&(]|\band\b)+$/, "");

/** Chooses articles for one report. Needs no network, so the checked site never affects a request. */
export function pickNews(items: Detected[], feeds: Feeds, now: Date = new Date()): News {
  const found = new Map<string, Detected>();
  for (const i of items) if (i.confidence !== "hint" && (!found.has(i.id) || (i.version && !found.get(i.id)!.version))) found.set(i.id, i);

  const perProduct = new Map<string, number>();
  const related = feeds.articles
    .flatMap((a) => {
      const item = a.product && a.published >= daysAgo(now, RELATED.days) ? found.get(a.product) : undefined;
      // Known-attack lists are about a product in general, so they never sit beside a site's own software.
      return item && a.source !== SOURCES.kev.name ? [{ ...a, title: plainTitle(a.title, item.name), productName: item.name, newerThanYours: fixIsNewer(item, a.fixedIn, feeds.products[item.id]?.cycles ?? []) }] : [];
    })
    .sort((a, b) => newestFirst(a, b) || Number(b.newerThanYours) - Number(a.newerThanYours))
    .filter((a) => {
      const n = (perProduct.get(a.product!) ?? 0) + 1;
      perProduct.set(a.product!, n);
      return n <= RELATED.perProduct;
    })
    .slice(0, RELATED.max);

  const shown = new Set(related.map((a) => a.url));
  const general = feeds.articles
    .filter((a: Article) => (a.product === null || a.source === SOURCES.ncsc.name) && a.published >= daysAgo(now, GENERAL.days) && !shown.has(a.url))
    .sort(newestFirst)
    .slice(0, GENERAL.max)
    .map((a) => { const own = items.find((i) => i.id === a.product); return own ? { ...a, title: plainTitle(a.title, own.name) } : items.some((i) => a.title.toLowerCase().includes(i.name.toLowerCase())) ? { ...a, title: withoutIds(a.title) } : a; });
  return { related, general, sources: feeds.sources };
}
