/** Small, linear parsers for other people's content. Nothing here trusts its input. */
const TITLE_MAX = 160;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", hellip: "...", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"' };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** One pass only, so "&amp;lt;" becomes "&lt;" and can't unfold any further. */
export const decodeEntities = (s: string): string =>
  s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi, (whole, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? whole;
    const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
  });

export function stripTags(s: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const open = s.indexOf("<", at);
    if (open < 0) return out + s.slice(at);
    out += `${s.slice(at, open)} `;
    const close = s.indexOf(">", open);
    if (close < 0) return out;
    at = close + 1;
  }
}

/** Plain, single-line text with no angle brackets, control characters or text-direction tricks. */
export function cleanTitle(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.slice(0, 2000).replace(/[<>`]/g, "").replace(/\s/g, " ").replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/gu, "")
    .replace(/ {2,}/g, " ").trim();
  const chars = [...text];
  return chars.length > TITLE_MAX ? `${chars.slice(0, TITLE_MAX - 3).join("").trimEnd()}...` : text;
}

export const htmlTitle = (raw: string): string => cleanTitle(stripTags(decodeEntities(raw.slice(0, 2000))));

/** The address in its normal form, or null unless it starts with one of the allowed prefixes. */
export function safeLink(raw: unknown, allowed: readonly string[], base?: string): string | null {
  if (typeof raw !== "string" || raw.length > 400) return null;
  try {
    const url = new URL(raw.trim(), base);
    // Comparing the normal form means a login, port or lookalike host can't slip past.
    return allowed.some((p) => url.href.startsWith(p)) && url.href.length <= 400 ? url.href : null;
  } catch {
    return null;
  }
}

/** Accepts "2026-12-22...", "22 December 2026" and "Tue, 22 Dec 2026 ...". Returns the date as written. */
export function isoDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().slice(0, 60);
  let y: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?!\d)/.exec(s);
  const words = /^(?:[a-z]{3,9}, ?)?(\d{1,2}) ([a-z]{3,9}) (\d{4})(?!\d)/i.exec(s);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (words) [y, m, d] = [Number(words[3]), MONTHS.indexOf(words[2]!.slice(0, 3).toLowerCase()) + 1, Number(words[1])];
  else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  return y >= 1995 && y <= 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
}

/** Today's date in the earliest time zone, so a New Zealand morning alert isn't "in the future". */
export const latestToday = (now: Date): string => new Date(now.getTime() + 14 * 3600_000).toISOString().slice(0, 10);
export const daysAgo = (now: Date, days: number): string => new Date(now.getTime() - days * 86400_000).toISOString().slice(0, 10);

export const cleanVersion = (v: unknown): string | null =>
  typeof v === "string" && /^\d[0-9a-z.+-]{0,30}$/i.test(v) ? v : null;

/** Finished releases only: no alphas, betas or release candidates. */
export const releaseVersion = (v: unknown): string | null =>
  typeof v === "string" && /^\d{1,4}(\.\d{1,5}){1,3}$/.test(v) ? v : null;

export interface FeedItem { title: string; link: string; date: string; body: string }

function element(xml: string, name: string): { attrs: string; text: string } | null {
  for (let at = 0; ;) {
    const open = xml.indexOf(`<${name}`, at);
    if (open < 0) return null;
    at = open + name.length + 1;
    if (!/[\s/>]/.test(xml[at] ?? "")) continue;
    const end = xml.indexOf(">", at);
    if (end < 0) return null;
    const attrs = xml.slice(at, end);
    if (attrs.endsWith("/")) return { attrs, text: "" };
    const close = xml.indexOf(`</${name}>`, end);
    if (close < 0) return null;
    const text = xml.slice(end + 1, close).trim();
    return { attrs, text: text.startsWith("<![CDATA[") ? text.slice(9).replace(/\]\]>$/, "") : text };
  }
}

/** Reads RSS items or Atom entries. Never expands custom entities. Oversized items are skipped. */
export function readFeed(xml: string, maxItems = 60, maxItem = 64 * 1024): FeedItem[] {
  const tag = xml.includes("<item") ? "item" : "entry";
  const items: FeedItem[] = [];
  for (let at = 0, seen = 0; seen < maxItems; seen++) {
    const open = xml.indexOf(`<${tag}`, at);
    if (open < 0) break;
    const close = xml.indexOf(`</${tag}>`, open);
    if (close < 0) break;
    at = close + tag.length + 3;
    if (close - open > maxItem) continue;
    const item = xml.slice(open, close);
    const link = element(item, "link");
    items.push({
      title: element(item, "title")?.text ?? "",
      link: decodeEntities(link?.text || (/\shref="([^"]{1,400})"/.exec(link?.attrs.slice(0, 1000) ?? "")?.[1] ?? "")),
      date: (element(item, "pubDate") ?? element(item, "published") ?? element(item, "updated"))?.text ?? "",
      body: (element(item, "description") ?? element(item, "summary"))?.text ?? "",
    });
  }
  return items;
}

/** NCSC NZ has no feed, so this reads the cards on its alerts page. */
export function readNcscCards(html: string, maxCards = 24): FeedItem[] {
  const between = (s: string, from: string, to: string) => {
    const a = s.indexOf(from);
    const b = a < 0 ? -1 : s.indexOf(to, a + from.length);
    return b < 0 ? "" : s.slice(a + from.length, b);
  };
  return html.split('class="card__link"', maxCards + 1).flatMap((part, i, parts) => {
    if (i === 0) return [];
    const card = part.slice(0, 8000);
    const before = parts[i - 1]!.slice(-600);
    const tag = before.slice(before.lastIndexOf("<a ") >= 0 ? before.lastIndexOf("<a ") : before.length);
    return [{ title: between(card, 'card__title">', "</h3>"), link: decodeEntities(between(tag, 'href="', '"')), date: between(card, 'card__date">', "</p>"), body: "" }];
  });
}
