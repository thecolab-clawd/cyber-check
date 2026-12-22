import { scanTags } from "../software/html.ts";
import type { Finding } from "./types.ts";

const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g;
const SHOWN = 5;

/** At most five lines, so the evidence limit never cuts one in half. */
const list = (lines: string[]) =>
  [...lines.slice(0, SHOWN), ...(lines.length > SHOWN ? [`and ${lines.length - SHOWN} more`] : [])].join("\n");

// ---------- Cookies ----------

const SIGN_IN = /session|sessid|aspxauth|logged[-_.]?in|login|(?:auth|access)[-_.]?token|remember[-_.]?(?:me|token|web)|(?:^|[^a-z])(?:s?sid|auth|jwt|sess)(?:[^a-z]|$)/i;
/** Page scripts have to read these, so HttpOnly would break them. */
const READ_BY_PAGE = /[cx]srf|consent/i;

interface Cookie { name: string; secure: boolean; httpOnly: boolean; removed: boolean }

function parseCookie(line: string, now: number): Cookie {
  const [pair = "", ...rest] = line.split(";");
  const eq = pair.indexOf("=");
  const attrs = new Map(rest.map((part) => {
    const at = part.indexOf("=");
    return [(at < 0 ? part : part.slice(0, at)).trim().toLowerCase(), at < 0 ? "" : part.slice(at + 1).trim().slice(0, 64)];
  }));
  const age = attrs.get("max-age") ?? "";
  return {
    // Without "=" the whole thing is a value, and we never show values.
    name: eq < 0 ? "" : pair.slice(0, eq).trim().slice(0, 256),
    secure: attrs.has("secure"),
    httpOnly: attrs.has("httponly"),
    removed: /^-?\d+$/.test(age) ? Number(age) <= 0 : Date.parse(attrs.get("expires") ?? "") <= now,
  };
}

export function judgeCookies(headers: Headers, https: boolean): Finding {
  if (!https) return { id: "cookies", status: "unconfirmed", summary: "The page we ended up on isn't secure, so fix that first." };
  const now = Date.now();
  const cookies = headers.getSetCookie().map((line) => parseCookie(line, now)).filter((c) => !c.removed);
  if (!cookies.length) return { id: "cookies", status: "pass", summary: "Your homepage didn't set any cookies on our visit." };
  const exposed = (c: Cookie) => !c.httpOnly && SIGN_IN.test(c.name) && !READ_BY_PAGE.test(c.name);
  const lines = cookies.flatMap((c) => {
    const missing = [...(c.secure ? [] : ["no Secure"]), ...(exposed(c) ? ["no HttpOnly"] : [])];
    return missing.length ? [`${c.name.replace(HIDDEN, "").slice(0, 28) || "(no name)"}: ${missing.join(", ")}`] : [];
  });
  const evidence = list([...new Set(lines)]);
  if (cookies.some((c) => !c.secure)) {
    return { id: "cookies", status: "fix", priority: "low", advice: "cookies-secure", summary: "Your homepage sets a cookie that browsers could also send over a connection that isn't secure.", evidence };
  }
  if (cookies.some(exposed)) {
    return { id: "cookies", status: "fix", priority: "low", advice: "cookies-httponly", summary: "A cookie that looks like it's for signing in can be read by scripts on the page.", evidence };
  }
  return { id: "cookies", status: "pass", summary: "The cookies your homepage set on our visit are kept to secure connections." };
}

// ---------- Things loaded without a secure connection ----------

type Kind = "form" | "active" | "passive";
const HEAD = new Set(["html", "head", "meta", "title", "base", "link", "style", "script", "noscript", "template"]);

const upgrades = (policy: string) => policy.split(/[;,]/).some((d) => /^upgrade-insecure-requests(\s|$)/i.test(d.trim().slice(0, 40)));
/** Browsers treat your own computer as secure. */
const isLocal = (host: string) => host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(host);

function* srcset(value: string): Generator<string> {
  let i = 0;
  while (i < value.length) {
    while (i < value.length && /[\s,]/.test(value[i]!)) i++;
    const start = i;
    while (i < value.length && !/\s/.test(value[i]!)) i++;
    let end = i;
    while (end > start && value[end - 1] === ",") end--;
    if (end > start) yield value.slice(start, end);
    if (end < i) continue;
    const comma = value.indexOf(",", i);
    if (comma < 0) return;
    i = comma + 1;
  }
}

/** Only scripts a browser would run. Consent tools park others under a made-up type. */
const runs = (type: string | undefined) => !type?.trim() || /^\s*(module\s*$|(text|application)\/(x-)?(java|ecma)script)/i.test(type.slice(0, 60));

function* loads(name: string, attrs: Map<string, string>): Generator<[Kind, string, string | undefined]> {
  switch (name) {
    case "script": if (runs(attrs.get("type"))) yield ["active", "script", attrs.get("src")]; break;
    case "iframe": if (!attrs.has("srcdoc")) yield ["active", "frame", attrs.get("src")]; break;
    case "frame": yield ["active", "frame", attrs.get("src")]; break;
    case "embed": yield ["active", "embedded file", attrs.get("src")]; break;
    case "object": yield ["active", "embedded file", attrs.get("data")]; break;
    case "link": if (/(^|\s)stylesheet(\s|$)/i.test(attrs.get("rel") ?? "")) yield ["active", "stylesheet", attrs.get("href")]; break;
    case "form": if (attrs.get("method")?.trim().toLowerCase() !== "dialog") yield ["form", "form", attrs.get("action")]; break;
    case "button": case "input": yield ["form", "form", attrs.get("formaction")]; break;
    case "img": case "source":
      yield ["passive", name === "img" ? "image" : "media", attrs.get("src")];
      for (const url of srcset(attrs.get("srcset") ?? "")) yield ["passive", "image", url];
      break;
    case "video": yield ["passive", "image", attrs.get("poster")]; yield ["passive", "video", attrs.get("src")]; break;
    case "audio": yield ["passive", "audio", attrs.get("src")];
  }
}

/** Far more than any ordinary homepage. Keeps a hostile one from using up our time. */
const MAX_ADDRESSES = 4000;

export function judgeMixed(html: string | null, truncated: boolean, headers: Headers): Finding {
  if (html === null) return { id: "mixed", status: "unconfirmed", summary: "We couldn't read your homepage, so we can't say how its parts load." };
  // The report-only header asks browsers to change nothing, so it doesn't count.
  let upgraded = upgrades(headers.get("content-security-policy") ?? "");
  let base = "https://page.invalid/";
  let baseSet = false;
  let inHead = true;
  let tags = 0;
  let addresses = 0;
  const found: Record<Kind, Set<string>> = { form: new Set(), active: new Set(), passive: new Set() };
  for (const { name, attrs } of scanTags(html)) {
    tags++;
    if (!HEAD.has(name)) inHead = false;
    if (name === "meta" && inHead && attrs.get("http-equiv")?.trim().toLowerCase() === "content-security-policy") {
      upgraded ||= upgrades(attrs.get("content") ?? "");
    }
    if (name === "base" && !baseSet && attrs.has("href")) {
      baseSet = true;
      const to = URL.parse(attrs.get("href")!, base);
      // Only the start matters here. Keeping it short stops a huge one slowing every later address.
      if (to && /^https?:$/.test(to.protocol)) base = `${to.protocol}//${to.hostname.length > 253 ? "page.invalid" : to.host}/`;
    }
    // Browsers with this rule load scripts, frames and images, and send forms, over https instead.
    // It leaves ordinary links to other sites alone, and we don't report those.
    if (upgraded || addresses > MAX_ADDRESSES) continue;
    for (const [kind, what, raw] of loads(name, attrs)) {
      if (!raw?.trim() || ++addresses > MAX_ADDRESSES) continue;
      const url = URL.parse(raw, base);
      if (url?.protocol === "http:" && !isLocal(url.hostname)) found[kind].add(`${what}: http://${url.hostname.slice(0, 36)}`);
    }
  }
  const fix = (kind: Kind, priority: "high" | "medium" | "low", summary: string): Finding =>
    ({ id: "mixed", status: "fix", priority, advice: `mixed-${kind}`, summary, evidence: list([...found[kind]]) });
  if (found.form.size) return fix("form", "high", "A form on your homepage sends what people type over a connection that isn't secure.");
  if (found.active.size) return fix("active", "medium", "Your homepage asks for working parts, such as scripts, over a connection that isn't secure.");
  if (found.passive.size) return fix("passive", "low", "Your homepage asks for pictures, sound or video over a connection that isn't secure.");
  if (truncated || addresses > MAX_ADDRESSES) return { id: "mixed", status: "unconfirmed", summary: "Your homepage is very long. The part we read was fine, but we didn't see all of it." };
  if (!tags) return { id: "mixed", status: "unconfirmed", summary: "Your homepage came back empty, so there was nothing for us to check." };
  return {
    id: "mixed", status: "pass",
    summary: upgraded ? "Your homepage tells browsers to load its parts over a secure connection." : "We didn't find anything in your homepage's code that loads without a secure connection.",
  };
}
