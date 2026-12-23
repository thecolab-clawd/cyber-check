import { LIMITS, RULES_VERSION, type Mode } from "../config.ts";
import { pickNews } from "../feeds/news.ts";
import type { Feeds, News } from "../feeds/types.ts";
import type { Client, DnsAnswer } from "../net/client.ts";
import { tidy } from "../net/tidy.ts";
import { readIdentity } from "../site/identity.ts";
import type { PictureJob } from "../site/pictures.ts";
import { detectSoftware } from "../software/detect.ts";
import type { SoftwareReport } from "../software/types.ts";
import { assess, softwareFinding } from "../software/versions.ts";
import { ADVICE, ADVICE_REVIEWED, type Advice } from "./advice.ts";
import { checkCaa, checkDnssec } from "./domain.ts";
import { checkMtaSts, checkTlsRpt } from "./email-extra.ts";
import { checkDkim, checkDmarc, checkMx, checkSpf } from "./email.ts";
import type { ScanEvent } from "./events.ts";
import { EXPLAIN } from "./explain.ts";
import { CHECKS, type Area, type CheckId, type Facts, type Finding, type Priority, type Status } from "./types.ts";
import { checkWebsite, usablePage, WEBSITE_CHECKS } from "./website.ts";

export interface Result {
  id: CheckId; area: Area; title: string; status: Status; summary: string;
  evidence: string | null; priority: Priority | null; advice: Advice | null;
  facts: Facts | null;
  explain: { what: string; pass: string; limits: string; analogy: string };
}
export interface Report {
  host: string; domain: string; checkedAt: string; rulesVersion: string;
  /** The address belongs to a shared service, such as github.io, so its settings aren't the visitor's. */
  shared: boolean;
  mode: Mode; adviceReviewed: boolean; results: Result[];
  software: SoftwareReport | null; news: News; requests: number;
}

const ORDER = Object.keys(CHECKS) as CheckId[];
const STATUS_RANK: Record<Status, number> = { fix: 0, unconfirmed: 1, pass: 2, not_available: 3 };
const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export function present(f: Finding): Result {
  return {
    id: f.id, ...CHECKS[f.id], status: f.status, summary: tidy(f.summary, LIMITS.evidenceChars), evidence: f.evidence ? tidy(f.evidence, LIMITS.evidenceChars) : null,
    priority: f.status === "fix" ? (f.priority ?? "medium") : null,
    advice: f.status === "fix" && f.advice ? ADVICE[f.advice] : null,
    facts: f.facts ?? null,
    explain: EXPLAIN[f.id],
  };
}

/** Fixed order: fixes first by priority, then the order the checks are listed in. */
export const sortResults = (results: Result[]): Result[] =>
  [...results].sort((a, b) =>
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    PRIORITY_RANK[a.priority ?? "low"] - PRIORITY_RANK[b.priority ?? "low"] ||
    ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

const NOT_YOURS: CheckId[] = ["spf", "dmarc", "mx", "mtasts", "tlsrpt", "dkim", "dnssec", "caa"];
const records = (a: DnsAnswer) => (a.kind === "ok" ? a.records : []);

export interface RunOptions {
  mode: Mode; shared?: boolean; feeds: Feeds | null; now?: Date;
  /** Told about each thing as it happens, so the page can show real progress. */
  emit?: (e: ScanEvent) => void;
  /** Told what the homepage calls itself, for fetching its pictures once the checks are done. */
  seen?: (job: PictureJob) => void;
}

/** Null means the domain doesn't exist, so there is nothing to report on. */
export async function runChecks(c: Client, host: string, domain: string, opts: RunOptions): Promise<Report | null> {
  const { mode, shared = false, feeds, now = new Date(), emit = () => {} } = opts;
  const t0 = Date.now();
  const ms = () => Date.now() - t0;
  const exists = await c.dns(domain, "SOA");
  if (exists.kind === "none" && !exists.nameExists) return null;

  const canVisit = c.canVisit(host);
  emit({
    t: "plan", host, domain, softwareRuns: canVisit,
    checks: ORDER.map((id) => {
      const web = CHECKS[id].area === "website";
      return { id, ...CHECKS[id], runs: web ? canVisit : !shared, ...(web ? (canVisit ? {} : { why: "preview" as const }) : shared ? { why: "shared" as const } : {}) };
    }),
  });

  const results: Result[] = [];
  const found = (f: Finding) => {
    const result = present(f);
    results.push(result);
    emit({ t: "result", result, ms: ms() });
  };

  // The website goes first so a long SPF record can't use up its share of requests.
  const site = canVisit ? checkWebsite(c, host, found) : null;
  if (!site) for (const id of WEBSITE_CHECKS) found({ id, status: "not_available", summary: "Not available in this preview." });
  void site?.then((v) => {
    if (!usablePage(v) || v.html === null) return;
    const identity = readIdentity(v.last.url, v.html);
    emit({ t: "site", name: identity.name, title: identity.title, ms: ms() });
    opts.seen?.({ url: v.last.url, identity });
  }).catch(() => {});
  const settings = shared
    ? NOT_YOURS.map((id) => found({ id, status: "unconfirmed", summary: "This address belongs to a shared service, so these settings are the service's, not yours. If you have your own domain, check that." }))
    : [checkSpf(c, domain), checkDmarc(c, domain), checkMx(c, domain), checkMtaSts(c, domain), checkTlsRpt(c, domain),
        checkDnssec(c, domain), checkCaa(c, host, domain), checkDkim(c, domain)].map((p) => p.then(found));

  const software = async (): Promise<SoftwareReport | null> => {
    if (!site) return null;
    const visit = await site;
    const [mx, ns, txt, cname] = await Promise.all(
      [c.dns(domain, "MX"), c.dns(domain, "NS"), c.dns(domain, "TXT"), c.dns(host, "CNAME")].map((p) => p.then(records)));
    const page = usablePage(visit) ? { url: visit.last.url, headers: visit.last.headers, html: visit.html } : null;
    const seen = detectSoftware(page, shared ? { mx: [], ns: [], txt: [], cname: cname! } : { mx: mx!, ns: ns!, txt: txt!, cname: cname! });
    const pageRead = page !== null && page.html !== null;
    const report = {
      items: seen.found.map((raw) => assess(raw, feeds, now)), thirdParties: seen.thirdParties,
      pageRead, truncated: usablePage(visit) && visit.truncated,
    };
    emit({ t: "software", software: report, ms: ms() });
    found(softwareFinding(report.items, pageRead));
    return report;
  };
  const [stack] = await Promise.all([software(), ...settings]);

  const news: News = feeds ? pickNews(stack?.items ?? [], feeds) : { related: [], general: [], sources: [] };
  emit({ t: "news", news, ms: ms() });
  const report: Report = {
    host, domain, checkedAt: now.toISOString(), rulesVersion: RULES_VERSION, shared, mode,
    adviceReviewed: ADVICE_REVIEWED, results: sortResults(results), software: stack, news, requests: c.requests,
  };
  emit({ t: "done", report, ms: ms() });
  return report;
}
