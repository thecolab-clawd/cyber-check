import type { Finding } from "../checks/types.ts";
import type { Cycle, Feeds, ProductData } from "../feeds/types.ts";
import { isPlatform } from "./detect.ts";
import type { Detected, RawDetection } from "./types.ts";

export interface Version { nums: number[]; letters: string; pre: boolean; tail: string; distro: boolean }

const DAY = 86_400_000;
const STALE_DAYS = 14;
const SHAPE = /^v?(\d{1,6}(?:\.\d{1,6}){0,3})([a-z]{1,2}(?![a-z0-9]))?(.*)$/i;
const PRE = /^[-+~_. ]?(?:alpha|beta|rc|dev|preview|canary|nightly|snapshot|next)/i;
const DISTRO = /ubuntu|debian|\+deb|[-~.]deb\d|\.el\d|\.fc\d|\.amzn|\.module|raspbian|\bsury\b|-alpine/i;
/** "-fips" builds of OpenSSL mostly come from Red Hat style systems. */
const DISTRO_EVIDENCE = /\((?:Ubuntu|Debian|Raspbian|CentOS|CloudLinux|Red Hat|Rocky|AlmaLinux|Oracle|Amazon|Fedora|SUSE|openSUSE)|OpenSSL\/[\w.]+-fips/i;
const BACKPORTED = new Set(["php", "nginx", "apache", "openssl", "openresty"]);

/** Null for anything that isn't a dotted number of up to four parts, with an optional ending such as "-rc1". */
export function parseVersion(raw: string): Version | null {
  if (raw.length > 60) return null;
  const m = SHAPE.exec(raw.trim());
  if (!m) return null;
  const tail = m[3]!;
  const pre = PRE.test(tail);
  if (tail && !pre && !/^[-+~_ ]/.test(tail)) return null;
  return { nums: m[1]!.split(".").map(Number), letters: (m[2] ?? "").toLowerCase(), pre, tail: tail.toLowerCase(), distro: DISTRO.test(tail) };
}

function compareNumbers(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** Below 0 when a is older, 0 when the same release, above 0 when newer, null when we can't tell. */
export function compareVersions(a: string, b: string): number | null {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return null;
  const n = compareNumbers(x.nums, y.nums);
  if (n) return n;
  if (x.letters !== y.letters) { // OpenSSL: 1.0.2 < 1.0.2a < 1.0.2z < 1.0.2za
    return x.letters.length - y.letters.length || (x.letters < y.letters ? -1 : 1);
  }
  if (x.pre !== y.pre) return x.pre ? -1 : 1;
  return x.pre && x.tail !== y.tail ? null : 0;
}

const startsWith = (long: number[], short: number[]) => short.length <= long.length && short.every((n, i) => n === long[i]);
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const ended = (c: Cycle, today: string) => c.eol === true || (isDate(c.eol) && c.eol < today);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const plainDate = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ""} ${iso.slice(0, 4)}`;

const dataFor = (feeds: Feeds | null, id: string): ProductData | null =>
  feeds && Object.hasOwn(feeds.products, id) ? feeds.products[id]! : null;

/** The release line a version belongs to, by the product's own numbering: the longest line name it starts with. */
function lineFor(v: Version, cycles: Cycle[]): Cycle | null {
  let best: Cycle | null = null;
  let length = 0;
  for (const c of cycles) {
    const nums = parseVersion(c.cycle)?.nums;
    if (nums && nums.length > length && startsWith(v.nums, nums)) { best = c; length = nums.length; }
  }
  return best;
}

function newest(cycles: Cycle[]): string | null {
  let best: string | null = null;
  for (const { latest } of cycles) if (latest && parseVersion(latest) && (best === null || (compareVersions(latest, best) ?? 0) > 0)) best = latest;
  return best;
}

/** The number after "?ver=" can belong to something else, so on its own it never earns a judgement. */
export function assess(raw: RawDetection, feeds: Feeds | null, now: Date): Detected {
  const d = judge(raw, feeds, now);
  const weak = raw.version !== null && raw.confidence !== "certain" && raw.evidence.some((e) => e.endsWith(`?ver=${raw.version}`));
  if (!weak || !["current", "update", "unsupported"].includes(d.state)) return d;
  return { ...d, state: "unknown", supportEnds: null, note: `An address on your homepage suggests ${raw.name} ${raw.version}, but that number can mean something else. We'd need a second sign to compare it. Ask whoever looks after your site.` };
}

function judge(raw: RawDetection, feeds: Feeds | null, now: Date): Detected {
  const out: Detected = { ...raw, state: "unknown", latestInLine: null, latest: null, supportEnds: null, note: "", source: null };
  const say = (state: Detected["state"], note: string): Detected => ({ ...out, state, note });
  const { id, name, version } = raw;

  if (raw.managed) return say("managed", `The provider normally looks after updates for ${name}, so there is no version for you to manage.`);
  if (version === null) return say("hidden", `Your site doesn't show which version of ${name} it uses. That's normal and not a fault. Whoever looks after your site can tell you.`);

  // WordPress ships its own copies of these, and updating WordPress is the only right way to update them.
  if (/\/wp-includes\//.test(raw.evidence[0] ?? "") && raw.kind === "library") {
    return say("bundled", `This copy of ${name} comes with WordPress and changes when WordPress is updated. Don't update it separately.`);
  }

  const v = parseVersion(version);
  if (!v) return say("unknown", `We couldn't make sense of the version shown for ${name}.`);
  if (id === "iis") return say("unknown", "The version of IIS depends on the version of Windows Server it runs on. Ask your web host whether Microsoft still supports theirs.");
  if (v.distro || (BACKPORTED.has(id) && raw.evidence.some((e) => DISTRO_EVIDENCE.test(e)))) {
    return say("unknown", `This copy of ${name} appears to come from a Linux distribution. Those often keep an old version number while adding security fixes, so the number can't tell us if it's up to date. Ask your web host.`);
  }

  const data = dataFor(feeds, id);
  if (!data || !data.cycles.length) return say("unknown", `Your site shows ${name} ${version}, but we have no release information to compare it with.`);
  out.source = { ...data.source, fetchedAt: data.fetchedAt };
  out.latest = newest(data.cycles);

  const today = now.toISOString().slice(0, 10);
  const age = now.getTime() - Date.parse(data.fetchedAt);
  const stale = !(age <= STALE_DAYS * DAY && age >= -DAY);
  const line = lineFor(v, data.cycles);
  const backport = BACKPORTED.has(id) ? " Some web hosts and Linux distributions keep old version numbers but add security fixes themselves, so ask your web host." : "";

  if (line) {
    out.latestInLine = line.latest;
    out.supportEnds = isDate(line.eol) ? line.eol : null;
  }
  const family = line ? [line] : data.cycles.filter((c) => startsWith(parseVersion(c.cycle)?.nums ?? [], v.nums));
  if (family.length && family.every((c) => ended(c, today))) {
    const when = out.supportEnds ? ` on ${plainDate(out.supportEnds)}` : "";
    return say("unsupported", `The makers' support for ${name} ${version} ended${when}. Ask whoever looks after your site whether anyone still adds fixes to it. This doesn't prove there's a problem.${backport}`);
  }
  if (stale) return say("unknown", `Our release information for ${name} is more than ${STALE_DAYS} days old, so we can't say whether version ${version} is up to date.`);
  if (out.latest && (compareVersions(version, out.latest) ?? 0) > 0) return say("unknown", `Your site shows ${name} ${version}, which is newer than the releases we know about.`);
  if (!line) {
    return say("unknown", family.length
      ? `Your site only shows "${name} ${version}", which isn't exact enough to tell whether it's up to date.`
      : `We couldn't match ${name} ${version} to a release we know about.`);
  }

  const latest = line.latest ? parseVersion(line.latest) : null;
  const order = line.latest ? compareVersions(version, line.latest) : null;
  // WordPress really does name its first release in a line "7.1". Others shorten "5.4.2" to "5.4".
  const shortened = latest !== null && id !== "wordpress" && v.nums.length < latest.nums.length && startsWith(latest.nums, v.nums);
  if (shortened) return say("unknown", `${name} ${version} still gets support, but your site doesn't show the full version, so we can't tell whether it has the latest fixes.`);
  if (order === null || order > 0) return say("unknown", `Your site shows ${name} ${version}, and we can't tell how it compares with the latest release.`);

  const ends = out.supportEnds && Date.parse(out.supportEnds) - now.getTime() < 90 * DAY
    ? ` Support for this version ends on ${plainDate(out.supportEnds)}, so plan to move to a newer one.` : "";
  const behindNewest = out.latest !== null && (compareVersions(version, out.latest) ?? 0) < 0;
  if (id === "wordpress" && order < 0 && behindNewest && out.latest !== line.latest) {
    return say("update", `Your site shows WordPress ${version}. WordPress only actively maintains its newest version, ${out.latest}. If you can't move to that yet, ${line.latest} is the newest release in your own line.`);
  }
  if (order < 0) return say("update", `Your site shows ${name} ${version}. Version ${line.latest} is available and may include security fixes.${ends}${backport}`);
  if (id === "wordpress" && out.latest && (compareVersions(version, out.latest) ?? 0) < 0) {
    return say("update", `This is the latest release of WordPress ${line.cycle}, but WordPress only actively maintains its newest version, ${out.latest}. Older ones may still get some security fixes, with no promise.`);
  }
  return say("current", `This matches the newest release we know of${behindNewest ? ` in this line, which still gets support. The newest overall is ${out.latest}` : ""}. We only see what your site reports, which can be wrong.${ends}`);
}

const list = (items: Detected[], withVersion: boolean) => {
  const names = items.slice(0, 5).map((d) => (withVersion && d.version ? `${d.name} ${d.version}` : d.name));
  if (items.length > 5) names.push(`${items.length - 5} more`);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
};

export function softwareFinding(items: Detected[], pageRead: boolean): Finding {
  const id = "software" as const;
  const inState = (s: Detected["state"]) => items.filter((d) => d.state === s);
  const evidence = (found: Detected[]) => found.slice(0, 5).map((d) => d.evidence[0] ?? d.name).join("\n");

  const old = inState("unsupported");
  if (old.length) {
    return { id, status: "fix", priority: "medium", advice: "software-unsupported", evidence: evidence(old),
      summary: `Your site shows software whose support has ended: ${list(old, true)}. That doesn't prove there's a problem, but it needs checking.` };
  }
  const behind = inState("update");
  if (behind.length) {
    return { id, status: "fix", priority: "medium", advice: "software-update", evidence: evidence(behind),
      summary: `Your site shows software with a newer version available: ${list(behind, true)}.` };
  }

  const yours = items.filter((d) => d.state !== "managed" && d.state !== "bundled");
  const unconfirmed = (summary: string, found: Detected[] = []): Finding => ({ id, status: "unconfirmed", summary, ...(found.length ? { evidence: evidence(found) } : {}) });
  if (!pageRead) return unconfirmed("We couldn't read your homepage, so we can't tell what software your site uses.");
  const hidden = inState("hidden");
  const unknown = inState("unknown");
  if (unknown.length) return unconfirmed(`We can see ${list(unknown, true)}, but can't confirm that everything there is up to date. Ask whoever looks after your website.`, unknown);
  if (hidden.length) return unconfirmed(`We can see ${list(hidden, false)}, but not which version. Hiding it is normal and not a fault. Ask whoever looks after your website whether updates are being installed.`, hidden);
  if (yours.length) {
    return { id, status: "pass", evidence: evidence(yours),
      summary: `The software versions we can see match the newest releases we know of in their lines: ${list(yours, true)}. There may be other software we can't see.` };
  }
  const platforms = items.filter(isPlatform);
  if (platforms.length) {
    return { id, status: "pass", evidence: evidence(platforms),
      summary: `Your website runs on ${list(platforms, false)}, which normally looks after the software updates. We found nothing for you to update.` };
  }
  return unconfirmed("We couldn't tell what software your website is built with, so we can't say whether it's up to date.");
}
