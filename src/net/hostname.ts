import { parse } from "tldts";

/** "shared" means the name sits under a service such as github.io, which controls its email and DNS. */
export type HostResult =
  | { ok: true; host: string; domain: string; shared: boolean }
  | { ok: false; reason: string };

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
/** On the public suffix list, but never an ordinary public website. */
const BLOCKED_TLDS = new Set(["arpa", "onion", "local", "localhost", "internal", "test", "example", "invalid", "alt"]);

const GENERIC = "That doesn't look like a website address. Try something like yourcharity.org.nz.";

/** Checks a bare hostname. Used for what people type and again for every redirect. */
export function validateHost(raw: string): HostResult {
  const host = raw.toLowerCase().replace(/\.$/, "");
  const labels = host.split(".");
  if (host.length > 253 || labels.length < 2 || !labels.every((l) => LABEL.test(l))) {
    return { ok: false, reason: GENERIC };
  }
  const tld = labels[labels.length - 1]!;
  if (/^\d/.test(tld)) return { ok: false, reason: "Please enter a name, not an IP address." };
  if (BLOCKED_TLDS.has(tld)) return { ok: false, reason: "That name isn't on the public internet." };
  const info = parse(host, { allowPrivateDomains: true });
  if (info.isIp || !(info.isIcann || info.isPrivate)) {
    return { ok: false, reason: "We don't recognise that ending. Check the spelling of the address." };
  }
  if (!info.domain) return { ok: false, reason: "That's a shared ending, not one organisation's address." };
  return { ok: true, host, domain: info.domain, shared: info.isPrivate === true };
}

/** Accepts what people paste: a name or a full web address. */
export function parseInput(raw: unknown): HostResult {
  if (typeof raw !== "string" || raw.length > 500) return { ok: false, reason: GENERIC };
  let text = raw.trim();
  if (!text) return { ok: false, reason: "Enter your website address first." };
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text);
  if (scheme) {
    if (!/^https?$/i.test(scheme[1]!)) return { ok: false, reason: GENERIC };
    text = text.slice(scheme[0].length);
  }
  text = text.split(/[/?#\\]/)[0]!;
  if (text.includes("@")) {
    return { ok: false, reason: "That looks like an email address. Enter just the part after the @." };
  }
  if (/[\s:%[\]]/.test(text)) return { ok: false, reason: GENERIC };
  let host: string;
  try {
    host = new URL(`http://${text}/`).hostname; // turns macrons and other accents into their DNS form
  } catch {
    return { ok: false, reason: GENERIC };
  }
  return validateHost(host);
}
