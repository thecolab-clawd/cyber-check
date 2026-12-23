// Decides what counts as news. No network and no clock, so every case can be tested.
import type { Report } from "../checks/run.ts";
import type { Area, CheckId } from "../checks/types.ts";
import { ALERTS } from "./settings.ts";

/** The least we need to notice a change. No evidence, versions or wording. */
export interface Watch {
  rules: string;
  /** 0 passed, 1 nice to have, 2 fix soon, 3 fix first. The last clear answer for each. */
  checks: Partial<Record<CheckId, number>>;
  /** Notices already counted. */
  notices: string[];
  /** Notices older than this were there before the sign-up. */
  since: string;
  /** Seen once, waiting for a second look. */
  pending: string[]; rounds: number;
  /** When each check last set off an email. */
  told: Partial<Record<string, number>>;
}
export interface Change { key: string; area: Area | "software" | "notice" }
export interface Outcome { watch: Watch; tell: Change[]; nextIn: number }

const RANK = { low: 1, medium: 2, high: 3 } as const;
const ranks = (r: Report): Partial<Record<CheckId, number>> =>
  Object.fromEntries(r.results.filter((x) => x.status === "pass" || x.status === "fix").map((x) => [x.id, x.status === "pass" ? 0 : RANK[x.priority ?? "medium"]]));

/** Notices about something the site seems to run, where the newest version isn't already in place. */
function relevant(r: Report): { url: string; published: string }[] {
  const state = new Map((r.software?.items ?? []).map((i) => [i.id, i.state]));
  return r.news.related.filter((n) => {
    const s = state.get(n.product ?? "");
    return n.newerThanYours || s === "hidden";
  });
}

export function firstLook(r: Report, today: string): Watch {
  return { rules: r.rulesVersion, checks: ranks(r), notices: relevant(r).map((n) => n.url).slice(0, 100), since: today, pending: [], rounds: 0, told: {} };
}

/** `last` is the day we last looked. */
export function lookAgain(old: Watch, r: Report, now: number, last: string): Outcome {
  const seen = ranks(r), changes: Change[] = [];
  // New rules can give a new answer to an unchanged site. That's our change, not theirs.
  const sameRules = old.rules === r.rulesVersion;
  const checks = { ...old.checks };
  for (const x of r.results) {
    const is = seen[x.id], was = old.checks[x.id];
    if (is === undefined) continue; // no clear answer, so remember the last one
    if (!sameRules || was === undefined || is <= was) checks[x.id] = is;
    // Something we told them about lately, broken again. The old answer stays, so if it's still broken after the quiet time we say so.
    else if (now - (old.told[x.id] ?? 0) >= ALERTS.quiet) changes.push({ key: x.id, area: x.id === "software" ? "software" : x.area });
  }
  const fresh = relevant(r).filter((n) => n.published >= old.since && !old.notices.includes(n.url));
  // New rules can recognise more software, which brings its older notices with it. Those aren't news either.
  const caughtUp = fresh.filter((n) => !sameRules && n.published < last && !old.pending.includes(n.url));
  for (const n of fresh) if (!caughtUp.includes(n)) changes.push({ key: n.url, area: "notice" });

  const tell = changes.filter((c) => old.pending.includes(c.key)), waiting = changes.filter((c) => !old.pending.includes(c.key));
  const told = Object.fromEntries(Object.entries(old.told).filter(([, at]) => now - at! < ALERTS.quiet));
  for (const c of tell) {
    if (c.area === "notice") continue;
    checks[c.key as CheckId] = seen[c.key as CheckId]!;
    told[c.key] = now;
  }
  const notices = [...tell.filter((c) => c.area === "notice").map((c) => c.key), ...caughtUp.map((n) => n.url), ...old.notices].slice(0, 100);
  // Something that keeps coming and going shouldn't have us back every few hours.
  const rounds = waiting.length ? old.rounds + 1 : 0, soon = waiting.length > 0 && rounds <= 3;
  return {
    watch: { rules: r.rulesVersion, checks, notices, since: old.since, pending: waiting.map((c) => c.key), rounds: soon ? rounds : 0, told },
    tell, nextIn: soon ? ALERTS.again : ALERTS.every,
  };
}
