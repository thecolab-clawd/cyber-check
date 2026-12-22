import type { Client } from "../net/client.ts";
import { parseIPv4, parseIPv6 } from "../net/ip.ts";
import type { Finding } from "./types.ts";

const unsure = (id: Finding["id"], summary: string, evidence?: string): Finding => ({
  id, status: "unconfirmed", summary, ...(evidence ? { evidence } : {}),
});
const LOOKUP_FAILED = "The lookup didn't work this time, so we can't say either way. Try again in a few minutes.";

// ---------- SPF ----------

const isSpf = (r: string) => /^v=spf1( |$)/i.test(r);

interface SpfState { lookups: number; broken: string | null; incomplete: boolean; viaRedirect: boolean }

const prefix = (text: string | undefined, max: number) => text === undefined || (/^\d{1,3}$/.test(text) && Number(text) <= max);

/** One mistake makes mail systems reject the whole record, so every term is checked. */
export function validSpfTerm(raw: string): boolean {
  const term = raw.replace(/%(\{[a-z]\d*r?[.\-+,/_=]*\}|[%_-])/gi, "m"); // macros may contain "=" and "/"
  const m = /^[+\-~?]?([a-z][a-z0-9]*)(?::([^/\s]+(?:\/.*)?))?((?:\/.*)?)$/i.exec(term);
  const name = m?.[1]?.toLowerCase();
  if (!m || term.includes("=")) return /^[a-z][a-z0-9_.-]*=/i.test(term) && !/^(redirect|exp)=$/i.test(term);
  const [target, ...rest] = `${m[2] ?? ""}${m[3] ?? ""}`.split("/");
  switch (name) {
    case "all": return term.length <= 4 && !m[2] && !m[3];
    case "include": case "exists": return Boolean(m[2]);
    case "ptr": return !m[3];
    case "ip4": return parseIPv4(target!) !== null && rest.length <= 1 && prefix(rest[0], 32);
    case "ip6": {
      const at = term.indexOf(":") + 1;
      const [address, size, ...extra] = term.slice(at).split("/");
      return at > 0 && parseIPv6(address!) !== null && !extra.length && prefix(size, 128);
    }
    case "a": case "mx": return /^[+\-~?]?(a|mx)(:[^/\s]+)?(\/(\d|[12]\d|3[0-2]))?(\/\/(\d{1,2}|1[01]\d|12[0-8]))?$/i.test(term);
    default: return false;
  }
}

/** Walks includes to count lookups. Returns the qualifier on "all", or null if there isn't one. */
async function walkSpf(c: Client, record: string, s: SpfState, path: string[]): Promise<string | null> {
  let redirect: string | null = null;
  const terms = record.trim().split(/\s+/).slice(1);
  const mistake = terms.find((t) => !validSpfTerm(t));
  if (mistake) { s.broken = mistake; return null; }
  for (const term of terms) {
    if (s.lookups > 10 || s.broken || s.incomplete) return null;
    const all = /^([+\-~?]?)all$/i.exec(term);
    if (all) return all[1] || "+"; // nothing after "all" counts
    const include = /^[+\-~?]?include:(.+)$/i.exec(term);
    const red = /^redirect=(.+)$/i.exec(term);
    if (red) redirect = red[1]!;
    else if (include) await follow(c, include[1]!, term, s, path);
    else if (/^[+\-~?]?(a|mx|ptr)([:/].*)?$/i.test(term) || /^[+\-~?]?exists:/i.test(term)) s.lookups++;
  }
  if (redirect && !s.broken && !s.incomplete) {
    s.viaRedirect = true;
    return follow(c, redirect, `redirect=${redirect}`, s, path);
  }
  return null;
}

async function follow(c: Client, name: string, term: string, s: SpfState, path: string[]): Promise<string | null> {
  s.lookups++;
  if (s.lookups > 10) return null;
  if (name.includes("%")) { // depends on each sender, so it can't be followed
    if (term.startsWith("redirect=")) s.incomplete = true;
    return null;
  }
  const target = name.toLowerCase().replace(/\.$/, "");
  if (path.includes(target)) { s.broken = term; return null; }
  const answer = await c.dns(target, "TXT");
  if (answer.kind === "error") { s.incomplete = true; return null; }
  const found = answer.kind === "ok" ? answer.records.filter(isSpf) : [];
  if (found.length !== 1) { s.broken = term; return null; }
  const result = await walkSpf(c, found[0]!, s, [...path, target]);
  if (s.broken) s.broken = term; // name the entry in the visitor's own record, not one they can't change
  return result;
}

export async function checkSpf(c: Client, domain: string): Promise<Finding> {
  const answer = await c.dns(domain, "TXT");
  if (answer.kind === "error") return unsure("spf", LOOKUP_FAILED);
  const records = answer.kind === "ok" ? answer.records.filter(isSpf) : [];
  if (records.length === 0) {
    return { id: "spf", status: "fix", priority: "high", advice: "spf-add", summary: "There's no list of who is allowed to send email as you." };
  }
  if (records.length > 1) {
    return { id: "spf", status: "fix", priority: "high", advice: "spf-merge", summary: `There are ${records.length} SPF records. Only one is allowed.`, evidence: records.join("\n") };
  }
  const evidence = records[0]!;
  const terms = evidence.trim().split(/\s+/).slice(1);
  const mistake = terms.find((t) => !validSpfTerm(t));
  if (mistake) {
    return { id: "spf", status: "fix", priority: "high", advice: "spf-syntax", summary: `Your list has a mistake in it, near: ${mistake}`, evidence };
  }
  const end = terms.findIndex((t) => /^[+\-~?]?all$/i.test(t));
  const ending = end < 0 ? undefined : terms[end]!.length > 3 ? terms[end]![0] : "+";
  const ignored = end < 0 || ending === "+" ? undefined : terms.slice(end + 1).find((t) => /[:/]|^[+\-~?]?(a|mx|ptr)$/i.test(t) && !/^[a-z][a-z0-9_.-]*=/i.test(t));
  if (ignored) {
    return { id: "spf", status: "fix", priority: "high", advice: "spf-after-all", summary: `Part of your list is ignored because it comes after "all": ${ignored}`, evidence };
  }
  const s: SpfState = { lookups: 0, broken: null, incomplete: false, viaRedirect: false };
  const all = await walkSpf(c, evidence, s, [domain]);
  if (s.broken) {
    return { id: "spf", status: "fix", priority: "medium", advice: "spf-broken", summary: `Part of your list doesn't work: ${s.broken}`, evidence };
  }
  if (s.lookups > 10) {
    return { id: "spf", status: "fix", priority: "medium", advice: "spf-lookups", summary: "Your list needs more than the 10 lookups allowed.", evidence };
  }
  if (s.incomplete) return unsure("spf", "You have a list, but we couldn't read all of it this time.", evidence);
  if (all === "-" || all === "~") {
    return { id: "spf", status: "pass", summary: "You have a list of who can send email as you, and it asks others to be suspicious of anyone else.", evidence };
  }
  if (s.viaRedirect) {
    return { id: "spf", status: "fix", priority: all === "+" ? "high" : "medium", advice: "spf-redirect", evidence, summary: "Your list is kept somewhere else, and that list doesn't ask anyone to be suspicious of other senders." };
  }
  return {
    id: "spf", status: "fix", priority: all === "+" ? "high" : "medium", advice: "spf-ending", evidence,
    summary: all === "+" ? "Your list allows anyone at all to send email as you." : "Your list doesn't say what to do about senders who aren't on it.",
  };
}

// ---------- DMARC ----------

export async function checkDmarc(c: Client, domain: string): Promise<Finding> {
  const answer = await c.dns(`_dmarc.${domain}`, "TXT");
  if (answer.kind === "error") return unsure("dmarc", LOOKUP_FAILED);
  const records = answer.kind === "ok" ? answer.records.filter((r) => /^v\s*=\s*DMARC1\s*(;|$)/i.test(r)) : [];
  if (records.length === 0) {
    return { id: "dmarc", status: "fix", priority: "high", advice: "dmarc-add", summary: "Nothing tells other mail systems what to do with email that pretends to be from you." };
  }
  if (records.length > 1) {
    return { id: "dmarc", status: "fix", priority: "high", advice: "dmarc-merge", summary: `There are ${records.length} DMARC records. Only one is allowed.`, evidence: records.join("\n") };
  }
  const evidence = records[0]!;
  if (!/^[vV]\s*=\s*DMARC1\s*(;|$)/.test(evidence)) {
    return { id: "dmarc", status: "fix", priority: "high", advice: "dmarc-policy", summary: "Your DMARC record has to start with v=DMARC1, in capitals. Mail systems may ignore it as it is.", evidence };
  }
  const tags = new Map<string, string>();
  for (const part of evidence.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) tags.set(part.slice(0, eq).trim().toLowerCase(), part.slice(eq + 1).trim().toLowerCase());
  }
  const policy = tags.get("p");
  if (policy === "none") {
    return { id: "dmarc", status: "fix", priority: "medium", advice: "dmarc-enforce", summary: "Your DMARC record watches for fake email but doesn't ask anyone to stop it.", evidence };
  }
  if (policy !== "quarantine" && policy !== "reject") {
    return { id: "dmarc", status: "fix", priority: "high", advice: "dmarc-policy", summary: "Your DMARC record doesn't have a policy that mail systems will recognise.", evidence };
  }
  const pct = tags.get("pct");
  if (tags.get("t") === "y" || (pct !== undefined && pct !== "100")) {
    return { id: "dmarc", status: "fix", priority: "medium", advice: "dmarc-partial", summary: "Your DMARC policy is only partly switched on.", evidence };
  }
  if (tags.get("sp") === "none") {
    return { id: "dmarc", status: "fix", priority: "medium", advice: "dmarc-subdomains", summary: "Your main domain is covered, but fake email using a subdomain, such as news.yourdomain, isn't stopped.", evidence };
  }
  return {
    id: "dmarc", status: "pass", evidence,
    summary: policy === "reject" ? "Other mail systems are asked to reject email that pretends to be from you." : "Other mail systems are asked to treat email that pretends to be from you as suspicious.",
  };
}

// ---------- DKIM ----------

/** Names published by common providers (Google, Microsoft 365, Mailchimp and similar). */
export const DKIM_SELECTORS = ["google", "selector1", "selector2", "k1", "k2", "k3", "s1", "s2", "default", "mail"] as const;

/** Size of the decoded key in bytes, or 0 if it isn't valid base64. */
function keyBytes(key: string): number {
  try { return atob(key).length; } catch { return 0; }
}
/** A 1024-bit RSA public key is at least 140 bytes in either common format; a 768-bit one is at most 126. */
const SHORT_RSA_BYTES = 135;
/** Anything this small isn't an RSA key at all, so we don't judge it. */
const NOT_RSA_BYTES = 60;

export async function checkDkim(c: Client, domain: string): Promise<Finding> {
  const answers = await Promise.all(DKIM_SELECTORS.map((s) => c.dns(`${s}._domainkey.${domain}`, "TXT")));
  const live: { selector: string; weak: boolean }[] = [];
  answers.forEach((a, i) => {
    if (a.kind !== "ok") return;
    for (const record of a.records) {
      const version = /(?:^|;)\s*v\s*=\s*([^;\s]*)/i.exec(record)?.[1];
      if (version !== undefined && version !== "DKIM1") continue; // some other kind of record
      const key = /(?:^|;)\s*p\s*=\s*([^;]*)/.exec(record)?.[1]?.replace(/\s+/g, "");
      if (!key) continue; // an empty key means it was switched off on purpose
      const type = /(?:^|;)\s*k\s*=\s*([a-z0-9]+)/i.exec(record)?.[1]?.toLowerCase() ?? "rsa";
      const size = keyBytes(key);
      if (size === 0 || (type === "rsa" && size < NOT_RSA_BYTES)) continue;
      live.push({ selector: DKIM_SELECTORS[i]!, weak: type === "rsa" && size < SHORT_RSA_BYTES });
    }
  });
  const weak = live.filter((k) => k.weak);
  if (weak.length) {
    return { id: "dkim", status: "fix", priority: "high", advice: "dkim-weak", summary: "One of your email signing keys is too short to be safe.", evidence: `Short key at: ${weak.map((k) => k.selector).join(", ")}` };
  }
  if (live.length) {
    return { id: "dkim", status: "pass", summary: "We found a signing key, so your email can be signed. We can't see whether every service you use signs with it.", evidence: `Key found at: ${[...new Set(live.map((k) => k.selector))].join(", ")}` };
  }
  if (answers.some((a) => a.kind === "error")) return unsure("dkim", LOOKUP_FAILED);
  return unsure("dkim", "We couldn't find a signing key under the common names. That doesn't mean it's missing, as providers can use any name. Ask your email provider: \"Is DKIM turned on for our domain?\"");
}

// ---------- MX ----------

export async function checkMx(c: Client, domain: string): Promise<Finding> {
  const answer = await c.dns(domain, "MX");
  if (answer.kind === "error") return unsure("mx", LOOKUP_FAILED);
  if (answer.kind === "none") {
    return unsure("mx", "No mail servers are listed. That's fine if you don't receive email at this domain. If you do, ask your email provider to check it.");
  }
  const servers = answer.records
    .map((r) => /^(\d+)\s+(\S+)$/.exec(r.trim()))
    .filter((m) => m !== null)
    .map((m) => ({ rank: Number(m[1]), host: m[2]!.toLowerCase().replace(/\.$/, "") }))
    .sort((a, b) => a.rank - b.rank);
  const evidence = answer.records.join("\n");
  if (!servers.length) return unsure("mx", "We couldn't make sense of the mail server listing.", evidence);
  if (servers.every((s) => s.host === "")) {
    return { id: "mx", status: "pass", summary: "Your domain clearly says it doesn't receive email.", evidence };
  }
  const tried = servers.filter((s) => s.host !== "").slice(0, 3);
  const states = await Promise.all(
    tried.map(async ({ host }) => {
      if (parseIPv4(host) || parseIPv6(host)) return "missing";
      const found = await Promise.all([c.dns(host, "A"), c.dns(host, "AAAA")]);
      if (found.some((f) => f.kind === "ok")) return "found";
      return found.some((f) => f.kind === "error") ? "error" : "missing";
    }),
  );
  if (states.includes("found")) return { id: "mx", status: "pass", summary: "Your domain lists a mail server, and it can be found.", evidence };
  if (states.includes("error") || tried.length < servers.length) return unsure("mx", "Mail servers are listed, but we couldn't look them up this time.", evidence);
  return { id: "mx", status: "fix", priority: "high", advice: "mx-broken", summary: "Your listed mail servers can't be found.", evidence };
}
