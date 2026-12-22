import type { Client, Hop, Visit } from "../net/client.ts";
import { scanTags } from "../software/html.ts";
import { judgeCookies, judgeMixed } from "./page.ts";
import type { CheckId, Finding } from "./types.ts";

export const WEBSITE_CHECKS: CheckId[] = ["https", "redirect", "hsts", "framing", "nosniff", "csp", "cookies", "mixed", "software"];
const HEADER_CHECKS: CheckId[] = ["hsts", "framing", "nosniff", "csp", "cookies", "mixed"];
const HALF_YEAR = 15552000;

const isHttps = (h: Hop) => h.url.startsWith("https:");
const trail = (v: Visit) => v.hops.map((h) => `${h.status} ${h.url.split("?")[0]}`).join("\n");

function why(v: Visit): string {
  if (v.kind === "no-address") return "We couldn't find a website at this address.";
  if (v.kind === "refused" && v.why) {
    return {
      odd: "The site sent us on to an unusual kind of web address, so we didn't follow it.",
      name: "The site sent us on to something that isn't an ordinary website name, so we didn't follow it.",
      "opted-out": "The site sent us on to an address whose owner has asked us not to check it.",
      preview: "The site sent us on to an address this preview doesn't open.",
    }[v.why];
  }
  if (v.kind === "error" && v.loop) return "The site kept sending us from one address to another, so we stopped. Visitors may have the same problem.";
  if (v.kind === "refused") return "The address points somewhere that isn't on the public internet, so we didn't visit it.";
  return "We couldn't connect. The site may be down, slow or blocking automated visits.";
}

export function judgeHttps(v: Visit): Finding {
  const evidence = trail(v);
  if (v.kind === "page" && !isHttps(v.last)) {
    return { id: "https", status: "fix", priority: "high", advice: "https-downgrade", summary: "The secure address sends people back to one that isn't secure.", evidence };
  }
  if (v.kind === "elsewhere" && v.to.protocol === "http:") {
    return { id: "https", status: "fix", priority: "high", advice: "https-downgrade", summary: `The secure address sends people to ${v.to.hostname} without a secure connection.`, evidence };
  }
  if (v.kind === "page" || v.kind === "elsewhere") return { id: "https", status: "pass", summary: "Your website answers over a secure connection. We can't see when its certificate runs out.", evidence };
  return {
    id: "https", status: "unconfirmed", ...(evidence ? { evidence } : {}),
    summary: v.kind === "error" ? `${why(v)} If your own browser shows a warning too, contact your web host.` : why(v),
  };
}

export function judgeRedirect(v: Visit): Finding {
  const evidence = trail(v);
  if ((v.kind === "page" && isHttps(v.last)) || (v.kind === "elsewhere" && v.to.protocol === "https:")) {
    return { id: "redirect", status: "pass", summary: "People who use the old http address are sent to the secure one.", evidence };
  }
  if (v.kind === "page" && v.last.status >= 200 && v.last.status < 300) {
    return { id: "redirect", status: "fix", priority: "high", advice: "redirect-add", summary: "Your website can be opened without a secure connection.", evidence };
  }
  if (v.kind === "page") return { id: "redirect", status: "unconfirmed", summary: `The http address answered with an error (${v.last.status}), so we can't tell where visitors end up.`, evidence };
  if (v.kind === "elsewhere") return { id: "redirect", status: "unconfirmed", summary: `The http address sends people to ${v.to.hostname}. Check that address separately.`, evidence };
  return { id: "redirect", status: "unconfirmed", summary: `The http address: ${why(v)}` };
}

export function judgeHeaders(v: Visit): Finding[] {
  const all = (summary: string): Finding[] => HEADER_CHECKS.map((id) => ({ id, status: "unconfirmed", summary }));
  if (v.kind === "elsewhere") return all(`Your address sends people to ${v.to.hostname}. Check that address separately.`);
  if (v.kind !== "page") return all(why(v));
  if (!isHttps(v.last)) return all("The page we ended up on isn't secure, so fix that first.");
  if (v.last.status < 200 || v.last.status > 299) {
    return all(`The site answered with an error (${v.last.status}), so this may not be your real homepage. It may be blocking automated visits.`);
  }
  const h = v.last.headers;
  return [judgeHsts(h), judgeFraming(h), judgeNosniff(h), judgeCsp(h, v.html), judgeCookies(h, true), judgeMixed(v.html, v.truncated, h)];
}

function judgeHsts(h: Headers): Finding {
  const value = h.get("strict-transport-security");
  const age = value === null ? NaN : Number(/(?:^|;)\s*max-age\s*=\s*"?(\d+)/i.exec(value)?.[1] ?? NaN);
  if (value === null || !(age > 0)) { // max-age=0 switches it off
    return { id: "hsts", status: "fix", priority: "medium", advice: "hsts-add", summary: "Browsers aren't told to always use the secure version.", ...(value ? { evidence: value } : {}) };
  }
  if (age < HALF_YEAR) return { id: "hsts", status: "fix", priority: "low", advice: "hsts-longer", summary: "Browsers are told to stay secure, but only for a short time.", evidence: value };
  return { id: "hsts", status: "pass", summary: "Browsers are told to always use the secure version.", evidence: value };
}

function judgeFraming(h: Headers): Finding {
  const csp = h.get("content-security-policy") ?? "";
  const ancestors = /(?:^|[;,])\s*frame-ancestors(?=[\s;,]|$)([^;,]*)/i.exec(csp)?.[1]?.trim();
  const xfo = h.get("x-frame-options");
  // An empty list means nobody may. Browsers use frame-ancestors and ignore X-Frame-Options when both are present.
  const ok = ancestors !== undefined
    ? !ancestors.split(/\s+/).some((s) => s === "*" || /^https?:$/i.test(s))
    : /^(deny|sameorigin)$/i.test([...new Set((xfo ?? "").toLowerCase().split(",").map((s) => s.trim()))].join());
  const evidence = ancestors !== undefined ? `frame-ancestors ${ancestors || "(empty)"}` : xfo ? `X-Frame-Options: ${xfo}` : undefined;
  if (ok) return { id: "framing", status: "pass", summary: "Other websites can't freely load yours inside theirs.", evidence: evidence! };
  return { id: "framing", status: "fix", priority: "medium", advice: "framing-add", summary: "Any other website can load yours inside theirs.", ...(evidence ? { evidence } : {}) };
}

function judgeNosniff(h: Headers): Finding {
  const value = h.get("x-content-type-options");
  if (/^\s*nosniff\s*(,|$)/i.test(value ?? "")) return { id: "nosniff", status: "pass", summary: "Browsers are told not to guess file types.", evidence: value! };
  return { id: "nosniff", status: "fix", priority: "low", advice: "nosniff-add", summary: "Browsers are left to guess file types.", ...(value ? { evidence: value } : {}) };
}

/** A policy can also be set by a tag in the page itself. */
function pagePolicy(html: string | null): string | null {
  if (html === null) return null;
  for (const { name, attrs } of scanTags(html)) {
    if (name === "body") return null; // browsers ignore one placed after this
    if (name === "meta" && attrs.get("http-equiv")?.trim().toLowerCase() === "content-security-policy") return attrs.get("content") ?? null;
  }
  return null;
}
const limitsLoading = (policy: string | null) => /(?:^|[;,])\s*(default-src|script-src)\s/i.test(policy ?? "");

function judgeCsp(h: Headers, html: string | null): Finding {
  const header = h.get("content-security-policy");
  const value = limitsLoading(header) ? header : (pagePolicy(html) ?? header);
  if (limitsLoading(value)) {
    return { id: "csp", status: "pass", summary: "Your site limits what its pages can load. We don't judge how strict the limits are.", evidence: value! };
  }
  if (html === null) return { id: "csp", status: "unconfirmed", summary: "The page's headers don't set any limits. A page can also set them inside itself, and we couldn't read yours." };
  return { id: "csp", status: "fix", priority: "low", advice: "csp-add", summary: "Your pages don't limit what they can load.", ...(value ? { evidence: value } : {}) };
}

/** The secure homepage if we really reached it, which is the only page software can be read from. */
export const usablePage = (v: Visit): v is Extract<Visit, { kind: "page" }> =>
  v.kind === "page" && isHttps(v.last) && v.last.status >= 200 && v.last.status < 300;

/** Runs both visits and hands over each result as soon as it is known. */
export async function checkWebsite(c: Client, host: string, found: (f: Finding) => void): Promise<Visit> {
  const secure = c.visit(`https://${host}/`, { read: true });
  const plain = c.visit(`http://${host}/`);
  await Promise.all([
    secure.then((v) => { found(judgeHttps(v)); judgeHeaders(v).forEach(found); }),
    plain.then((v) => found(judgeRedirect(v))),
  ]);
  return secure;
}
