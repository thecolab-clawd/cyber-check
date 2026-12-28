import type { Result, Report } from "../../../src/checks/run.ts";
import type { Area, Priority, Status } from "../../../src/checks/types.ts";
import type { Confidence, Detected, SoftwareState } from "../../../src/software/types.ts";

export const PRIORITY: Record<Priority, string> = { high: "Fix first", medium: "Fix soon", low: "Nice to have" };
export const STATUS: Record<Status, string> = { fix: "Fix", pass: "Pass", unconfirmed: "Couldn't confirm", not_available: "Not in this preview" };
export const statusLabel = (r: Result) => (r.status === "fix" ? PRIORITY[r.priority ?? "medium"] : STATUS[r.status]);

export const AREAS: { id: Area; name: string; question: string }[] = [
  { id: "email", name: "Email", question: "Can someone pretend to be you?" },
  { id: "website", name: "Website", question: "Is the front door shut properly?" },
  { id: "domain", name: "Domain", question: "Can people trust the sign?" },
];

export const STATE: Record<SoftwareState, { label: string; tone: "ok" | "act" | "soft" }> = {
  current: { label: "Looks current", tone: "ok" },
  update: { label: "Update available", tone: "act" },
  unsupported: { label: "No longer supported", tone: "act" },
  hidden: { label: "Version not visible", tone: "soft" },
  bundled: { label: "Updated with WordPress", tone: "soft" },
  managed: { label: "Provider updates it", tone: "soft" },
  unknown: { label: "Can't compare", tone: "soft" },
};
export const CONFIDENCE: Record<Confidence, string> = {
  certain: "The site says so itself", likely: "Strong signs", hint: "A hint only",
};
export const KIND: Record<Detected["kind"], string> = {
  cms: "Website system", builder: "Website builder", shop: "Online shop", plugin: "Plugin", theme: "Theme", framework: "Framework",
  library: "Code library", language: "Programming language", server: "Web server", hosting: "Hosting", cdn: "Delivery network",
  email: "Email service", dns: "Domain name service", analytics: "Visitor tracking",
};

/** "Looks current" would mislead when a newer line is out. */
export const stateLabel = (s: Detected): string =>
  s.state === "current" && s.latest && s.latest !== s.version ? "Latest in its line" : STATE[s.state].label;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const nzDate = (iso: string) => new Date(iso).toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric", timeZone: "Pacific/Auckland" });
export const nzTime = (iso: string) => new Date(iso).toLocaleString("en-NZ", { dateStyle: "long", timeStyle: "short", timeZone: "Pacific/Auckland" });

export const CAUTION = "We only looked at your homepage. We didn't test for weaknesses, and there may be software we can't see. Back up and talk to whoever looks after your site before you change anything.";

/**
 * Every number and list in the report comes from here, so they can't disagree. `todo` is everything to do, in order:
 * real fixes, then nice-to-haves. Within a rating, software nobody updates any more comes first, because it gets worse
 * with time. DNSSEC comes last among the nice-to-haves, because its own advice says it can wait.
 */
export const count = (r: Report) => {
  const by = (s: Status) => r.results.filter((x) => x.status === s);
  const old = r.software?.items.some((i) => i.state === "unsupported") ?? false;
  const score = (x: Result) => (x.priority === "high" ? 0 : 4) + (old && x.id === "software" ? 0 : x.id === "dnssec" && x.priority === "low" ? 2 : 1);
  const all = by("fix").sort((a, b) => score(a) - score(b));
  const fixes = all.filter((x) => x.priority !== "low"), nice = all.filter((x) => x.priority === "low");
  return { fixes, nice, todo: [...fixes, ...nice], unsure: by("unconfirmed"), passes: by("pass"), missing: by("not_available") };
};
/** The headline is chosen by rule, and never says a site is secure. It always owns up to what we couldn't check. */
export function verdict(r: Report): { title: string; line: string } {
  const { title, line } = headline(r);
  const { unsure, missing, passes, todo } = count(r);
  const own = unsure.filter((x) => !(r.shared && x.area !== "website")); // a shared service's settings aren't a gap in the check
  const gaps = [
    own.length && (todo.length || passes.length) ? `We couldn't confirm ${plural(own.length, "check")}.` : "",
    r.shared && (todo.length || passes.length) ? "The email and domain settings belong to the shared service, so we didn't judge those." : "",
    missing.length ? "The website and software checks weren't run in this preview." : "",
  ];
  return { title, line: [line, ...gaps].filter(Boolean).join(" ") };
}

function headline(r: Report): { title: string; line: string } {
  const { fixes, nice, unsure, passes } = count(r);
  if (r.shared && !fixes.length && !nice.length && !passes.length) return { title: "This address belongs to a shared service.", line: "Its email and domain settings are the service's, not yours. If you have your own domain, check that instead." };
  const high = fixes.filter((f) => f.priority === "high").length;
  const medium = fixes.length - high;
  const then = [medium && `${medium} to fix soon`, nice.length && `${nice.length} nice to have`].filter(Boolean).join(", and ");
  if (high) return { title: high === 1 ? "One thing to fix first." : `${high} things to fix first.`, line: then ? `Then ${then}.` : "Everything else we could see can wait." };
  if (medium) return { title: medium === 1 ? "One thing to fix soon." : `${medium} things to fix soon.`, line: nice.length ? `Then ${nice.length} more that would be nice to have.` : "Plan it for the next few weeks, or sooner if the advice says so." };
  if (nice.length) return { title: "Only small things to improve.", line: `${plural(nice.length, "small improvement")} would be nice to have.` };
  if (!passes.length) return { title: "We couldn't check this address properly.", line: "None of the checks gave a clear answer, so this doesn't tell you whether anything is wrong. Try again later." };
  if (unsure.length) return { title: "Nothing to fix in what we could see.", line: "" };
  return { title: "Everything we checked looks right.", line: "That covers public settings only. The ten questions cover the rest." };
}

export function asText(d: Report, example: boolean): string {
  const out = [`${example ? "EXAMPLE REPORT, not a real organisation\n" : ""}Free cyber check for ${d.host}`, `Checked ${nzTime(d.checkedAt)}, New Zealand time. Rules version ${d.rulesVersion}`, "", `${verdict(d).title} ${verdict(d).line}`, ""];
  const { fixes, nice } = count(d);
  if (fixes.length) out.push("TO FIX, IN THIS ORDER", ...fixes.map((r, i) => `${i + 1}. ${r.title}`), "");
  if (nice.length) out.push("NICE TO HAVE, IF YOU HAVE TIME", ...nice.map((r, i) => `${fixes.length + i + 1}. ${r.title}`), "");
  for (const r of d.results) {
    out.push(`[${statusLabel(r)}] ${r.title}`, r.summary);
    if (r.evidence) out.push(`What we saw: ${r.evidence.replaceAll("\n", " | ")}`);
    if (r.advice) {
      r.advice.steps.forEach((s, i) => out.push(`${i + 1}. ${s}`));
      out.push(`Check it worked: ${r.advice.recheck}`);
      if (r.advice.guide) out.push(`Guide: ${r.advice.guide}`);
    }
    out.push("");
  }
  if (d.software?.items.length) {
    out.push("SOFTWARE WE COULD SEE", CAUTION);
    for (const s of d.software.items) out.push(`${s.name}${s.version ? ` ${s.version}` : ""}: ${stateLabel(s)}. ${s.note} (${CONFIDENCE[s.confidence]}: ${s.evidence[0] ?? ""}${s.source ? `. Compared with ${s.source.name}, ${nzDate(s.source.fetchedAt)}` : ""})`);
    out.push("");
  }
  if (!d.adviceReviewed) out.push("A security specialist hasn't reviewed the fix advice yet.");
  out.push("This covers public settings only. It doesn't prove the site is secure.", "Something wrong with this report? Tell us: https://thecolab.ai/contact");
  return out.join("\n");
}

/** Nothing here needs doing soon, so the report shouldn't push. */
export const onlySmall = (r: Report): boolean => count(r).fixes.length === 0;

/** The three things to start with. The report links to the rest straight after them. */
export const topFixes = (r: Report): Result[] => count(r).todo.slice(0, 3);

/** An address to print next to a named site, or null if it would put a CVE number there. */
export const noticeLink = (a: { url: string }): string | null => (/cve-?\d{4}/i.test(a.url) || !a.url.startsWith("https://") ? null : a.url);
