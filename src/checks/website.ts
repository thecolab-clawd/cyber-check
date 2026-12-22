import type { Client, Hop, Visit } from "../net/client.ts";
import type { CheckId, Finding } from "./types.ts";

const WEBSITE_CHECKS: CheckId[] = ["https", "redirect", "hsts", "framing", "nosniff", "csp", "software"];
const HEADER_CHECKS: CheckId[] = ["hsts", "framing", "nosniff", "csp", "software"];
const HALF_YEAR = 15552000;

/** Branches whose security support has ended. Reviewed with each rules version, not by the clock. */
const PHP_LAST_UNSUPPORTED: readonly [number, number] = [8, 1];

const isHttps = (h: Hop) => h.url.startsWith("https:");
const trail = (v: Visit) => v.hops.map((h) => `${h.status} ${h.url}`).join("\n");

function why(v: Visit): string {
  if (v.kind === "no-address") return "We couldn't find a website at this address.";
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
  return [judgeHsts(v.last.headers), judgeFraming(v.last.headers), judgeNosniff(v.last.headers), judgeCsp(v.last.headers), judgeSoftware(v.last.headers)];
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
  const ancestors = /(?:^|[;,])\s*frame-ancestors\s+([^;,]+)/i.exec(csp)?.[1]?.trim();
  const xfo = h.get("x-frame-options");
  // Browsers use frame-ancestors and ignore X-Frame-Options when both are present.
  const ok = ancestors !== undefined
    ? !ancestors.split(/\s+/).some((s) => s === "*" || /^https?:$/i.test(s))
    : /^(deny|sameorigin)$/i.test([...new Set((xfo ?? "").toLowerCase().split(",").map((s) => s.trim()))].join());
  const evidence = ancestors !== undefined ? `frame-ancestors ${ancestors}` : xfo ? `X-Frame-Options: ${xfo}` : undefined;
  if (ok) return { id: "framing", status: "pass", summary: "Other websites can't freely load yours inside theirs.", evidence: evidence! };
  return { id: "framing", status: "fix", priority: "medium", advice: "framing-add", summary: "Any other website can load yours inside theirs.", ...(evidence ? { evidence } : {}) };
}

function judgeNosniff(h: Headers): Finding {
  const value = h.get("x-content-type-options");
  if (/^\s*nosniff\s*(,|$)/i.test(value ?? "")) return { id: "nosniff", status: "pass", summary: "Browsers are told not to guess file types.", evidence: value! };
  return { id: "nosniff", status: "fix", priority: "low", advice: "nosniff-add", summary: "Browsers are left to guess file types.", ...(value ? { evidence: value } : {}) };
}

function judgeCsp(h: Headers): Finding {
  const value = h.get("content-security-policy");
  if (/(?:^|[;,])\s*(default-src|script-src)\s/i.test(value ?? "")) {
    return { id: "csp", status: "pass", summary: "Your site limits what its pages can load. We don't judge how strict the limits are.", evidence: value! };
  }
  return { id: "csp", status: "fix", priority: "low", advice: "csp-add", summary: "Your pages don't limit what they can load.", ...(value ? { evidence: value } : {}) };
}

function judgeSoftware(h: Headers): Finding {
  const shown = [h.get("x-powered-by"), h.get("server")].filter((x) => x !== null).join("; ");
  const version = /PHP\/(\d+)(?:\.(\d+))?[\w.+~-]*/i.exec(shown);
  if (!version) return { id: "software", status: "pass", summary: "Your homepage doesn't show a PHP version. We don't look any deeper than that." };
  const major = Number(version[1]);
  const minor = Number(version[2] ?? 0);
  const [m, n] = PHP_LAST_UNSUPPORTED;
  const old = major < m || (major === m && minor <= n);
  return old
    ? { id: "software", status: "fix", priority: "medium", advice: "php-old", summary: "Your site shows a version of PHP that no longer gets updates from its makers. That doesn't prove it's unsafe.", evidence: version[0] }
    : { id: "software", status: "fix", priority: "low", advice: "php-hide", summary: "Your site shows exactly which version of PHP it runs.", evidence: version[0] };
}

export async function checkWebsite(c: Client, host: string): Promise<Finding[]> {
  if (!c.canVisit(host)) {
    return WEBSITE_CHECKS.map((id) => ({ id, status: "not_available", summary: "Not available in this preview." }));
  }
  const [secure, plain] = await Promise.all([c.visit(`https://${host}/`), c.visit(`http://${host}/`)]);
  return [judgeHttps(secure), judgeRedirect(plain), ...judgeHeaders(secure)];
}
