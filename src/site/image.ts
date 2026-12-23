// Decides whether some bytes are a picture we're willing to pass on. Everything here comes from a
// stranger's website, so the file's own bytes decide what it is, never its name or content type.

export type ImageType = "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "image/x-icon" | "image/svg+xml";
export interface Picture { type: ImageType; bytes: Uint8Array }

/** A small file can unpack into a huge picture, which could freeze a phone. */
const MAX_SIDE = 4096;
const MAX_PIXELS = 9_000_000;
const fits = (w: number, h: number) => w > 0 && h > 0 && w <= MAX_SIDE && h <= MAX_SIDE && w * h <= MAX_PIXELS;

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const u16 = (b: Uint8Array, at: number) => (b[at]! << 8) | b[at + 1]!;
const u16le = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8);
const u24le = (b: Uint8Array, at: number) => u16le(b, at) | (b[at + 2]! << 16);
const u32 = (b: Uint8Array, at: number) => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
const u32le = (b: Uint8Array, at: number) => ((b[at + 3]! << 24) | (b[at + 2]! << 16) | (b[at + 1]! << 8) | b[at]!) >>> 0;

const isPng = (b: Uint8Array) => b.length >= 24 && u32(b, 0) === 0x89504e47 && u32(b, 4) === 0x0d0a1a0a && ascii(b, 12, 4) === "IHDR";
const pngFits = (b: Uint8Array) => fits(u32(b, 16), u32(b, 20));

function jpegFits(b: Uint8Array): boolean {
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return false;
    const marker = b[i + 1]!;
    if (marker === 0xff) { i++; continue; }
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return fits(u16(b, i + 7), u16(b, i + 5));
    if (marker === 0xda || marker === 0xd9) return false; // the picture starts before its size was given
    const size = u16(b, i + 2);
    if (size < 2) return false;
    i += 2 + size;
  }
  return false;
}

function webpFits(b: Uint8Array): boolean {
  if (b.length < 30) return false;
  const kind = ascii(b, 12, 4);
  if (kind === "VP8X") return fits(u24le(b, 24) + 1, u24le(b, 27) + 1);
  if (kind === "VP8 ") return fits(u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff);
  if (kind === "VP8L") { const n = u32le(b, 21); return b[20] === 0x2f && fits((n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1); }
  return false;
}

/** An icon file is a short list of pictures, and each can be a whole PNG with its own size. */
function icoFits(b: Uint8Array): boolean {
  const n = u16le(b, 4);
  if (n < 1 || n > 32 || b.length < 6 + n * 16) return false;
  for (let i = 0; i < n; i++) {
    const size = u32le(b, 6 + i * 16 + 8), from = u32le(b, 6 + i * 16 + 12);
    if (from < 6 + n * 16 || size < 24 || from + size > b.length) return false;
    const one = b.subarray(from, from + size);
    if (isPng(one)) { if (!pngFits(one)) return false; } // else a bitmap, whose header gives twice the height
    else if (size < 40 || u32le(one, 0) !== 40 || !fits(u32le(one, 4), u32le(one, 8))) return false;
  }
  return true;
}

const SVG_MAX = 64 * 1024;
const SVG_TAGS = new Set(["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "defs", "lineargradient", "radialgradient", "stop", "clippath", "title", "desc", "style"]);
/** The whole file has to be made of these pieces, end to end. Anything else and we refuse it, so there's nothing to misread. */
const SVG_PIECE = /<\?xml[^<>]*\?>|<!DOCTYPE svg[^<>[\]]*>|<!--(?:(?!--)[^])*-->|<\/([A-Za-z]+)\s*>|<([A-Za-z]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"<&]*"|'[^'<&]*'))*)\s*(\/?)>|([^<]+)/y;
const ATTR = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
/** Only a pointer to something in the same file, such as a gradient. */
const farUrl = (v: string) => /url\s*\(\s*(?!['"]?#[\w-]+['"]?\s*\))/i.test(v) || /[\\@]|expression|image\s*\(|image-set|javascript:/i.test(v);

/**
 * An SVG is a document, not just a picture: it can hold scripts, load other files or be built to take for
 * ever to draw. We don't clean them. Either it's plain shapes, or it isn't used.
 */
export function plainSvg(text: string): boolean {
  if (text.length > SVG_MAX) return false;
  let at = 0, tags = 0;
  const open: string[] = [];
  for (const s = text.replace(/^\ufeff/, "").trim(); at < s.length;) {
    SVG_PIECE.lastIndex = at;
    const m = SVG_PIECE.exec(s);
    if (!m) return false;
    at = SVG_PIECE.lastIndex;
    const [, closing, name, attrs = "", self, words] = m;
    if (closing) { if (open.pop() !== closing.toLowerCase()) return false; continue; }
    if (words !== undefined) {
      if (open.at(-1) === "style") { if (words.includes("&") || farUrl(words) || /clip-path|mask|filter|animation/i.test(words)) return false; }
      else if (words.trim() && open.at(-1) !== "title" && open.at(-1) !== "desc") return false;
      continue;
    }
    if (!name) continue;
    const tag = name.toLowerCase();
    if (!SVG_TAGS.has(tag) || ++tags > 1500 || (tags === 1) !== (tag === "svg") || open.length > 40) return false;
    for (const [, key = "", a, b] of attrs.matchAll(ATTR)) {
      const k = key.toLowerCase(), v = a ?? b ?? "";
      if (k.startsWith("on") || farUrl(v)) return false;
      if (/(^|:)href$/.test(k) && !(tag.endsWith("gradient") && /^#[\w-]+$/.test(v))) return false;
      if (/^(mask|filter|marker)/.test(k) || (k === "style" && /mask|filter|marker|clip-path/i.test(v))) return false;
      // One clip inside another can multiply the work each time.
      if (k === "clip-path" && tag !== "g") return false;
    }
    if (!self) open.push(tag);
  }
  return tags > 0 && open.length === 0;
}

/** Each frame has its own size and place, and a big one could stretch the whole picture. */
function gifFits(b: Uint8Array): boolean {
  const w = u16le(b, 6), h = u16le(b, 8), table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  if (!fits(w, h)) return false;
  let at = 13 + table(b[10]!), frames = 0;
  const skip = () => { while (at < b.length && b[at]) at += b[at]! + 1; at++; };
  while (at < b.length) {
    if (b[at] === 0x3b) return frames > 0;
    if (b[at] === 0x21) { at += 2; skip(); continue; }
    if (b[at] !== 0x2c || at + 10 > b.length || ++frames > 500) return false;
    if (u16le(b, at + 1) + u16le(b, at + 5) > w || u16le(b, at + 3) + u16le(b, at + 7) > h) return false;
    at += 11 + table(b[at + 9]!);
    skip();
  }
  return frames > 0; // some files leave off the ending
}

/** Null means we don't recognise it, or it's one we won't pass on. */
export function readPicture(bytes: Uint8Array): Picture | null {
  if (bytes.length < 24) return null;
  const as = (type: ImageType, ok: boolean): Picture | null => (ok ? { type, bytes } : null);
  if (isPng(bytes)) return as("image/png", pngFits(bytes));
  if (u16(bytes, 0) === 0xffd8) return as("image/jpeg", jpegFits(bytes));
  if (/^GIF8[79]a$/.test(ascii(bytes, 0, 6))) return as("image/gif", gifFits(bytes));
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return as("image/webp", webpFits(bytes));
  if (u32(bytes, 0) === 0x00000100) return as("image/x-icon", icoFits(bytes));
  if (bytes.length > SVG_MAX) return null;
  try {
    return as("image/svg+xml", plainSvg(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch {
    return null;
  }
}

export function base64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
