import { hideEmails } from "../net/tidy.ts";
import { decode, scanTokens } from "../software/html.ts";

/** What the homepage says about itself. Only ever shown to the person running the check. */
export interface Identity {
  /** The name it gives itself, or null. */
  name: string | null;
  title: string | null;
  /** Best first. */
  icons: string[];
  /** `sure` means the page names this picture as its logo. Otherwise we worked it out from how it's labelled. */
  logos: { url: string; sure: boolean }[];
  /** The picture it asks others to show when the page is shared. */
  cover: string | null;
  /** Every other address the page loads pictures, styles, scripts or fonts from. */
  hosts: string[];
}

const words = (s: string | null | undefined, max: number): string | null => {
  const t = hideEmails((s ?? "").slice(0, max * 4).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "")).replace(/\s+/g, " ").trim();
  return t ? (t.length > max ? `${t.slice(0, max - 3).trimEnd()}...` : t) : null;
};

/** Finds the logo an organisation names in its own structured data. */
function namedLogo(json: string): string | null {
  if (json.length > 64 * 1024) return null;
  let data: unknown;
  try { data = JSON.parse(json); } catch { return null; }
  const queue: unknown[] = [data];
  for (let i = 0; i < queue.length && i < 400; i++) {
    const n = queue[i];
    if (Array.isArray(n)) { queue.push(...n.slice(0, 50)); continue; }
    if (typeof n !== "object" || n === null) continue;
    const o = n as Record<string, unknown>;
    const logo = Array.isArray(o.logo) ? o.logo[0] : o.logo;
    // Other organisations a page mentions, such as sponsors, sit deeper. Reading in order finds the page's own first.
    if (typeof logo === "string") return logo;
    if (typeof logo === "object" && logo !== null) {
      const { url, contentUrl } = logo as Record<string, unknown>;
      if (typeof url === "string") return url;
      if (typeof contentUrl === "string") return contentUrl;
    }
    for (const key of ["@graph", "publisher", "mainEntity", "isPartOf", "about"]) if (o[key]) queue.push(o[key]);
  }
  return null;
}

const LOGO = /(?:^|[^a-z])(?:site|custom|brand|header|navbar|main)?[-_ ]?logo(?:[^a-z]|$)/i;
const NOT_THEIRS = /partner|sponsor|client|footer|funder|member|payment|award|accredit|supporter|badge|visa|facebook|instagram/i;

/** Every address is kept until the page is read, so a page of icon links can't use up our memory. */
const MAX_ICONS = 40;

export function readIdentity(pageUrl: string, html: string): Identity {
  const link = (raw: string | undefined): string | null => {
    if (!raw || raw.length > 2000) return null;
    try {
      const u = new URL(raw.trim(), base);
      return u.protocol === "https:" ? u.href.split("#")[0]! : null;
    } catch { return null; }
  };
  let base = pageUrl, baseSeen = false;
  let title: string | null = null, siteName: string | null = null, cover: string | null = null, named: string | null = null;
  const icons: { url: string; score: number }[] = [], guesses: { url: string; score: number }[] = [];
  const hosts = new Set<string>();
  let nextRaw = "", pictures = 0;
  const host = (u: string | null) => { if (u && hosts.size < 60) hosts.add(new URL(u).hostname); };

  for (const t of scanTokens(html)) {
    if (t.kind === "raw") {
      if (t.name === "title") title ??= words(decode(t.text), 90);
      else if (nextRaw === "ld") named ??= link(namedLogo(t.text) ?? undefined);
      nextRaw = "";
      continue;
    }
    if (t.kind !== "tag") continue;
    const a = t.attrs;
    nextRaw = "";
    switch (t.name) {
      case "base":
        if (!baseSeen && a.has("href")) { baseSeen = true; try { const b = new URL(a.get("href")!, pageUrl).href; if (b.length <= 1024) base = b; } catch { /* keep the page's own */ } }
        break;
      case "meta": {
        const key = (a.get("property") ?? a.get("name") ?? "").toLowerCase(), value = a.get("content");
        if (key === "og:site_name") siteName ??= words(value, 60);
        if (key === "og:image" || key === "og:image:secure_url") cover ??= link(value);
        break;
      }
      case "link": {
        const rel = (a.get("rel") ?? "").toLowerCase().split(/\s+/), url = link(a.get("href"));
        if (!url) break;
        if (icons.length < MAX_ICONS && (rel.includes("icon") || rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed"))) {
          const size = Math.max(0, ...(a.get("sizes") ?? "").split(/\s+/).map((s) => parseInt(s, 10) || 0));
          const svg = /svg/i.test(a.get("type") ?? "") || /\.svg(\?|$)/i.test(url);
          // Big enough to stay sharp, small enough to load fast.
          icons.push({ url, score: rel.includes("icon") ? (svg ? 60 : size >= 96 && size <= 256 ? 90 : size > 256 ? 70 : size >= 48 ? 65 : 40) : 80 });
        }
        if (rel.includes("stylesheet") || rel.includes("preload") || rel.includes("preconnect")) host(url);
        break;
      }
      case "script":
        if (/^application\/ld\+json$/i.test(a.get("type")?.trim() ?? "")) nextRaw = "ld";
        host(link(a.get("src")));
        break;
      case "source": host(link((a.get("src") ?? a.get("srcset"))?.trim().split(/\s/)[0])); break;
      case "img": {
        const real = ["data-src", "data-lazy-src", "src"].map((k) => a.get(k)).find((v) => v && !v.trim().startsWith("data:"));
        const url = link(real);
        host(url);
        host(link(a.get("srcset")?.trim().split(/\s/)[0]));
        if (!url || pictures++ > 40) break;
        const label = `${a.get("class") ?? ""} ${a.get("id") ?? ""} ${a.get("alt") ?? ""}`, file = new URL(url).pathname.split("/").pop() ?? "";
        if ((LOGO.test(label) || LOGO.test(file)) && !NOT_THEIRS.test(`${label} ${file}`)) {
          guesses.push({ url, score: (LOGO.test(label) ? 10 : 6) - pictures * 0.2 - (/light|white|invert|sticky|mobile/i.test(`${label} ${file}`) ? 3 : 0) });
        }
        break;
      }
    }
  }
  const best = <T extends { score: number }>(l: T[]) => [...l].sort((x, y) => y.score - x.score);
  const guess = best(guesses)[0];
  hosts.delete(new URL(pageUrl).hostname);
  return {
    name: siteName, title,
    icons: [...new Set(best(icons).map((i) => i.url))].slice(0, 2),
    logos: [...(named ? [{ url: named, sure: true }] : []), ...(guess && guess.url !== named ? [{ url: guess.url, sure: false }] : [])],
    cover, hosts: [...hosts],
  };
}
