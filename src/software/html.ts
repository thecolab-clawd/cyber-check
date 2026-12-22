export interface Tag { name: string; attrs: Map<string, string> }
export type Token =
  | ({ kind: "tag" } & Tag)
  | { kind: "comment"; text: string }
  | { kind: "raw"; name: string; text: string };

/** Far more than a real page of the size we read can hold. Past this we stop. */
const MAX_TOKENS = 20_000;
const MAX_ATTRS = 64;
const MAX_NAME = 64;
const MAX_VALUE = 8192;
/** Their contents aren't tags to a browser running scripts, so nothing inside them loads. */
const RAW = new Set(["script", "style", "title", "textarea", "noscript", "iframe", "noembed", "noframes", "xmp"]);
const COMMENT_END = /--!?>/g;
const ENTITIES: Record<string, string> = {
  amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", colon: ":", sol: "/", period: ".", nbsp: " ", middot: "\u00b7", bull: "\u2022", raquo: "\u00bb", laquo: "\u00ab",
  ndash: "\u2013", mdash: "\u2014", lsquo: "\u2018", rsquo: "\u2019", ldquo: "\u201c", rdquo: "\u201d", hellip: "...", reg: "\u00ae", copy: "\u00a9", trade: "\u2122", eacute: "\u00e9",
};

const isSpace = (c: number) => c === 32 || (c >= 9 && c <= 13);
const isLetter = (c: number) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90);

export function decode(value: string): string {
  if (!value.includes("&")) return value;
  return value.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]{2,6}));?/gi, (all, hex?: string, dec?: string, named?: string) => {
    if (named) return ENTITIES[named] ?? all;
    const n = hex ? parseInt(hex, 16) : Number(dec);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
}

/** Where the closing tag for a script or similar starts, or -1. */
function rawEnd(html: string, name: string, from: number): number {
  for (let i = from; (i = html.indexOf("</", i)) !== -1; i += 2) {
    const after = i + 2 + name.length;
    const c = html.charCodeAt(after);
    if ((isSpace(c) || c === 47 || c === 62) && html.slice(i + 2, after).toLowerCase() === name) return i;
  }
  return -1;
}

/**
 * Reads the page once, left to right, and never goes back, so hostile input can't slow it down.
 * As in a browser, a tag or comment that never closes swallows the rest of the page.
 */
export function* scanTokens(html: string): Generator<Token> {
  const end = html.length;
  let i = 0;
  let tokens = 0;
  while ((i = html.indexOf("<", i)) !== -1 && tokens < MAX_TOKENS) {
    let c: number;
    while ((c = html.charCodeAt(i + 1)) === 60) i++;
    if (c === 33 || c === 63) { // "!" or "?"
      if (html.startsWith("<!--", i)) {
        COMMENT_END.lastIndex = i + 2;
        const close = COMMENT_END.exec(html);
        tokens++;
        yield { kind: "comment", text: html.slice(i + 4, Math.max(i + 4, Math.min(close?.index ?? end, i + 4 + MAX_VALUE))) };
        if (!close) return;
        i = close.index + close[0].length;
      } else {
        const close = html.indexOf(">", i);
        if (close === -1) return;
        i = close + 1;
      }
      continue;
    }
    const closing = c === 47;
    let p = closing ? i + 2 : i + 1;
    if (!isLetter(html.charCodeAt(p))) {
      i++;
      continue;
    }
    let from = p;
    while (p < end && !isSpace((c = html.charCodeAt(p))) && c !== 47 && c !== 62) p++;
    const name = html.slice(from, Math.min(p, from + MAX_NAME)).toLowerCase();
    const attrs = new Map<string, string>();
    let seen = 0;
    for (;;) {
      while (p < end && (isSpace((c = html.charCodeAt(p))) || c === 47)) p++;
      if (p >= end) return;
      if (html.charCodeAt(p) === 62) break;
      from = p++;
      while (p < end && !isSpace((c = html.charCodeAt(p))) && c !== 47 && c !== 62 && c !== 61) p++;
      const keep = attrs.size < MAX_ATTRS && seen++ < MAX_ATTRS * 4;
      const attr = keep ? html.slice(from, Math.min(p, from + MAX_NAME)).toLowerCase() : "";
      while (p < end && isSpace(html.charCodeAt(p))) p++;
      let value = "";
      if (html.charCodeAt(p) === 61) {
        p++;
        while (p < end && isSpace(html.charCodeAt(p))) p++;
        const quote = html[p];
        if (quote === '"' || quote === "'") {
          const close = html.indexOf(quote, p + 1);
          if (close === -1) return;
          if (keep) value = html.slice(p + 1, Math.min(close, p + 1 + MAX_VALUE));
          p = close + 1;
        } else {
          from = p;
          while (p < end && !isSpace((c = html.charCodeAt(p))) && c !== 62) p++;
          if (keep) value = html.slice(from, Math.min(p, from + MAX_VALUE));
        }
      }
      if (keep && !attrs.has(attr)) attrs.set(attr, decode(value));
    }
    i = p + 1;
    if (closing) continue;
    tokens++;
    yield { kind: "tag", name, attrs };
    if (RAW.has(name)) {
      const close = rawEnd(html, name, i);
      yield { kind: "raw", name, text: html.slice(i, close === -1 ? end : close) };
      if (close === -1) return;
      i = close;
    }
  }
}

/**
 * Start tags only, with lower-case names and decoded attribute values (the first of any repeats).
 * Skips comments and anything inside script, style, noscript, iframe and similar tags.
 */
export function* scanTags(html: string): Generator<Tag> {
  for (const t of scanTokens(html)) if (t.kind === "tag") yield { name: t.name, attrs: t.attrs };
}
