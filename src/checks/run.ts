import { LIMITS, RULES_VERSION, type Mode } from "../config.ts";
import type { Client } from "../net/client.ts";
import { ADVICE, ADVICE_REVIEWED, type Advice } from "./advice.ts";
import { checkCaa, checkDnssec } from "./domain.ts";
import { checkDkim, checkDmarc, checkMx, checkSpf } from "./email.ts";
import { CHECKS, type Area, type CheckId, type Finding, type Priority, type Status } from "./types.ts";
import { checkWebsite } from "./website.ts";

export interface Result {
  id: CheckId; area: Area; title: string; status: Status; summary: string;
  evidence: string | null; priority: Priority | null; advice: Advice | null;
}
export interface Report {
  host: string; domain: string; checkedAt: string; rulesVersion: string;
  mode: Mode; adviceReviewed: boolean; results: Result[];
}

const ORDER = Object.keys(CHECKS) as CheckId[];
const STATUS_RANK: Record<Status, number> = { fix: 0, unconfirmed: 1, pass: 2, not_available: 3 };
const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export function present(f: Finding): Result {
  const evidence = f.evidence && f.evidence.length > LIMITS.evidenceChars ? `${f.evidence.slice(0, LIMITS.evidenceChars)}...` : f.evidence;
  return {
    id: f.id, ...CHECKS[f.id], status: f.status, summary: f.summary, evidence: evidence ?? null,
    priority: f.status === "fix" ? (f.priority ?? "medium") : null,
    advice: f.status === "fix" && f.advice ? ADVICE[f.advice] : null,
  };
}

/** Fixed order: fixes first by priority, then the order the checks are listed in. */
export const sortResults = (results: Result[]): Result[] =>
  [...results].sort((a, b) =>
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    PRIORITY_RANK[a.priority ?? "low"] - PRIORITY_RANK[b.priority ?? "low"] ||
    ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

const NOT_YOURS: CheckId[] = ["spf", "dmarc", "mx", "dkim", "dnssec", "caa"];

/** Null means the domain doesn't exist, so there is nothing to report on. */
export async function runChecks(c: Client, host: string, domain: string, mode: Mode, shared = false): Promise<Report | null> {
  const exists = await c.dns(domain, "SOA");
  if (exists.kind === "none" && !exists.nameExists) return null;
  // The website goes first so a long SPF record can't use up its share of requests.
  const website = checkWebsite(c, host);
  const rest: Promise<Finding>[] = shared ? NOT_YOURS.map(async (id): Promise<Finding> => ({
    id, status: "unconfirmed", summary: "This address belongs to a shared service, so these settings are the service's, not yours. If you have your own domain, check that.",
  })) : [checkSpf(c, domain), checkDmarc(c, domain), checkMx(c, domain), checkDnssec(c, domain), checkCaa(c, host, domain), checkDkim(c, domain)];
  const findings = [...(await website), ...(await Promise.all(rest))];
  return {
    host, domain, checkedAt: new Date().toISOString(), rulesVersion: RULES_VERSION, mode,
    adviceReviewed: ADVICE_REVIEWED, results: sortResults(findings.map(present)),
  };
}
