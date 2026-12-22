import type { Client } from "../net/client.ts";
import type { AdviceId, CheckId, Finding } from "./types.ts";

const LOOKUP_FAILED = "The lookup didn't work this time, so we can't say either way. Try again in a few minutes.";
const NOT_NEEDED = "This domain says it doesn't receive email, so this isn't needed.";
const NOT_LISTED = "No mail servers are listed for this domain. If you don't receive email here, this isn't needed.";
const LONGEST = 1000;
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g;

/** Records come from strangers, so tidy them before showing them. */
const show = (records: string[]) => records.slice(0, 3).map((r) => r.slice(0, 200).replace(HIDDEN, " ")).join("\n");

/** Splits "v=X; name=value; ..." and returns null if any part is malformed or repeated. */
function fields(record: string): Map<string, string> | null {
  if (record.length > LONGEST) return null;
  const parts = record.split(";").map((p) => p.trim());
  if (parts.at(-1) === "") parts.pop();
  const found = new Map<string, string>();
  for (const part of parts) {
    const eq = part.indexOf("=");
    const name = part.slice(0, eq);
    const value = part.slice(eq + 1);
    if (eq < 1 || !/^[a-z0-9][a-z0-9_.-]{0,31}$/i.test(name) || !value || found.has(name)) return null;
    found.set(name, value);
  }
  return found;
}

/** RFC 8461 section 3.1. */
export function validMtaSts(record: string): boolean {
  return /^[a-z0-9]{1,32}$/i.test(fields(record)?.get("id") ?? "");
}

/** RFC 8460 section 3. Reports go to an email or https address. */
export function validTlsRpt(record: string): boolean {
  const rua = fields(record)?.get("rua");
  return rua !== undefined && rua.split(",").every((raw) => {
    const to = raw.trim();
    if (/\s/.test(to)) return false;
    if (/^https:\/\//i.test(to)) return URL.canParse(to);
    const [user, host, ...extra] = to.replace(/^mailto:/i, "").split("?")[0]!.split("@");
    return /^mailto:/i.test(to) && Boolean(user) && Boolean(host?.includes(".")) && !extra.length;
  });
}

async function receivesEmail(c: Client, domain: string): Promise<boolean | null | "unlisted"> {
  const mx = await c.dns(domain, "MX");
  if (mx.kind === "error") return null;
  if (mx.kind === "none") return "unlisted";
  return mx.records.some((r) => !/^\d+\s+\.?$/.test(r.trim()));
}

interface Kind {
  id: CheckId; name: string; version: string; valid: (record: string) => boolean;
  add: AdviceId; broken: AdviceId; pass: string; none: string; many: string; bad: string;
}

async function check(c: Client, domain: string, k: Kind): Promise<Finding> {
  const [receives, answer] = await Promise.all([receivesEmail(c, domain), c.dns(`${k.name}.${domain}`, "TXT")]);
  if (receives === false) return { id: k.id, status: "unconfirmed", summary: NOT_NEEDED };
  if (receives === "unlisted") return { id: k.id, status: "unconfirmed", summary: NOT_LISTED };
  if (receives === null || answer.kind === "error") return { id: k.id, status: "unconfirmed", summary: LOOKUP_FAILED };
  const all = answer.kind === "ok" ? answer.records : [];
  // Senders skip anything that doesn't start with the exact version, so near misses count only when nothing else does.
  const real = all.filter((r) => r.startsWith(k.version) && /^\s*(;|$)/.test(r.slice(k.version.length, k.version.length + 20)));
  const loose = k.version.slice(2, 5).toLowerCase();
  const near = all.filter((r) => /^[\s"']*v\s*=/i.test(r.slice(0, 40)) && r.slice(0, 40).toLowerCase().includes(loose));
  const fix = (advice: AdviceId, summary: string, records: string[] = []): Finding =>
    ({ id: k.id, status: "fix", priority: "low", advice, summary, ...(records.length ? { evidence: show(records) } : {}) });
  if (real.length > 1) return fix(k.broken, k.many, real);
  if (real.length === 1) return k.valid(real[0]!) ? { id: k.id, status: "pass", summary: k.pass, evidence: show(real) } : fix(k.broken, k.bad, real);
  return near.length ? fix(k.broken, k.bad, near) : fix(k.add, k.none);
}

export const checkMtaSts = (c: Client, domain: string): Promise<Finding> => check(c, domain, {
  id: "mtasts", name: "_mta-sts", version: "v=STSv1", valid: validMtaSts, add: "mtasts-add", broken: "mtasts-broken",
  pass: "Your domain says it has rules for private email delivery. We only read the DNS record, not the rules themselves.",
  none: "Your domain doesn't ask other mail systems to insist on a private connection when they send you email.",
  many: "There is more than one MTA-STS record. Only one is allowed, so mail systems ignore them all.",
  bad: "Your MTA-STS record has a mistake in it, so mail systems are likely to ignore it.",
});

export const checkTlsRpt = (c: Client, domain: string): Promise<Finding> => check(c, domain, {
  id: "tlsrpt", name: "_smtp._tls", version: "v=TLSRPTv1", valid: validTlsRpt, add: "tlsrpt-add", broken: "tlsrpt-broken",
  pass: "Your domain says where to send reports about failed private delivery. We can't see whether anyone reads them.",
  none: "Nobody is told when other mail systems can't deliver to you over a private connection.",
  many: "There is more than one TLS-RPT record. Only one is allowed, so mail systems ignore them all.",
  bad: "Your TLS-RPT record has a mistake in it, so reports may not reach you.",
});
