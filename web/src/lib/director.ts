import type { Result } from "../../../src/checks/run.ts";
import type { Area, CheckId } from "../../../src/checks/types.ts";
import type { SoftwareReport } from "../../../src/software/types.ts";
import type { Diorama, Layer, Mark, Station } from "../scene.ts";
import { onlySmall, STATE, topFixes } from "./copy.ts";
import { mailEnd, type End } from "./mail.ts";
import type { Feed } from "./scan.ts";

export interface Shown {
  station: Station;
  caption: string;
  /** Results the animation has reached, in the order it reached them. */
  revealed: Map<CheckId, Result>;
  current: CheckId | null;
  software: SoftwareReport | null | undefined;
  news: number | null;
}
export const NOTHING: Shown = { station: "home", caption: "Getting ready", revealed: new Map(), current: null, software: undefined, news: null };

const STOPS: { area: Area; caption: string }[] = [
  { area: "email", caption: "Email: could someone send a letter in your name?" },
  { area: "website", caption: "Website: is the front door shut properly?" },
  { area: "domain", caption: "Domain: can people trust the sign?" },
];

const LETTERS: Record<End, string> = {
  anyone: "A fake could look genuine, because your sender list lets far too many senders through.",
  inbox: "A fake would probably get through. Nothing asks other mail systems to stop it.",
  partly: "Some fakes would be stopped. Your settings are only partly switched on.",
  junk: "A fake would probably go to junk. Your settings ask for that.",
  refused: "A fake would probably be turned away. Your settings ask for that.",
  unknown: "We couldn't tell what would happen to a fake.",
};
const ACT = { inbox: "in", anyone: "in", partly: "unsure", junk: "junk", refused: "stopped", unknown: "unsure" } as const;

const RANK = { cms: 0, builder: 0, shop: 0, plugin: 1, theme: 1, language: 2, framework: 2, library: 3, server: 4, cdn: 5, hosting: 5 } as Record<string, number>;
export function layersFrom(s: SoftwareReport): Layer[] {
  return s.items
    .filter((i) => i.confidence !== "hint" && i.kind in RANK)
    .sort((a, b) => Number(STATE[b.state].tone === "act") - Number(STATE[a.state].tone === "act") || RANK[a.kind]! - RANK[b.kind]!)
    .slice(0, 5)
    .sort((a, b) => RANK[a.kind]! - RANK[b.kind]!)
    .map((i) => ({ name: i.name, detail: i.version ?? (i.managed ? "provider updates it" : "version hidden"), tone: STATE[i.state].tone === "act" ? "act" : i.state === "current" ? "ok" : "plain", old: i.state === "unsupported" }));
}

/** Pictures that have arrived but aren't in the scene yet. */
function waiting(feed: Feed) {
  const { logo, icon, screen, cover } = feed.shots, sign = logo ?? icon, page = screen ?? cover;
  return { sign: sign === feed.up.logo ? undefined : sign, page: page === feed.up.page ? undefined : page };
}
/** Puts up whatever is waiting without moving the camera. Also used on the results, for pictures that arrive late. */
export function hang(feed: Feed, d: Diorama): void {
  const { sign, page } = waiting(feed);
  if (sign) { feed.up.logo = sign; void d.logo(sign.canvas, sign.back); }
  if (page) { feed.up.page = page; void d.board(page.canvas); }
}

export interface Direct { feed: Feed; scene: () => Diorama | null; show: (s: Partial<Shown>) => void; skipped: () => boolean; reduced: boolean; signal: AbortSignal }

/** The scene's moves run in half their normal time here. The walk-through on the landing page keeps its own speed. */
export const PACE = 0.5;
/** How long to wait for an answer before saying so. */
export const SLOW = 2500;
const WAITING = "Still waiting for an answer. This one is taking a while.";

/**
 * Walks through the real results in a fixed order, waiting for each one to arrive. Rejects if the check fails.
 * A quick check takes about 15 seconds, plus up to 2 for the site's own pictures. Each beat has a set length, so the total doesn't depend on the device.
 * Skipping leaves nothing out: the scene still ends up showing every result, just without the wait.
 */
export async function direct({ feed, scene, show, skipped, reduced, signal }: Direct): Promise<void> {
  // With nothing moving there's less to follow, so it goes by in half the time.
  const pause = (ms: number) => (skipped() || signal.aborted ? Promise.resolve() : new Promise<void>((r) => {
    const end = () => { clearInterval(poll); clearTimeout(t); r(); };
    const t = setTimeout(end, reduced || !scene() ? ms * 0.5 : ms);
    const poll = setInterval(() => { if (skipped() || signal.aborted) end(); }, 40);
  }));
  const stop = () => { if (signal.aborted) throw new DOMException("Stopped", "AbortError"); };
  const act = async (run: (d: Diorama) => Promise<unknown>) => { const d = scene(); if (d && !signal.aborted) { d.pace(PACE); await run(d); } };
  /** At least this long, so the words can be read even when nothing moves. */
  const beat = async (ms: number, run: (d: Diorama) => Promise<unknown> = async () => {}) => { stop(); await Promise.all([act(run), pause(ms)]); stop(); };
  let line = NOTHING.caption;
  const say = (caption: string) => { line = caption; show({ caption }); };
  const arrive = async <T,>(p: Promise<T>): Promise<T> => {
    let late = false;
    const t = setTimeout(() => { late = true; show({ caption: WAITING }); }, SLOW);
    try { return await p; } finally { clearTimeout(t); if (late) show({ caption: line }); }
  };

  /** Puts up the site's own front page and logo once they've arrived. Whatever hasn't is left for the next stop. */
  const dress = async () => {
    const { sign, page } = waiting(feed);
    const d = scene();
    if (!d || (!sign && !page)) return;
    // The real logo can land after the icon is up. It takes the icon's place quietly, so nothing is acted out twice.
    const again = sign && feed.up.logo;
    if (again) { stop(); feed.up.logo = sign; void d.logo(sign.canvas, sign.back); }
    if (again && !page) return;
    show({ current: null });
    if (page) {
      say(page.kind === "screen" ? "Here's the page our browser saw" : "Here's the picture this page asks others to share");
      feed.up.page = page;
      await beat(1000, (d) => Promise.all([d.front("page"), d.board(page.canvas)]));
    }
    if (sign && !again) {
      say(sign.kind === "icon" ? "The site's icon goes up over the door" : sign.sure ? "The site's logo goes up over the door" : "This looks like the site's logo, so up it goes");
      feed.up.logo = sign;
      await beat(950, (d) => Promise.all([d.front("logo"), d.logo(sign.canvas, sign.back)]));
    }
  };

  const revealed = new Map<CheckId, Result>();
  const plan = await arrive(feed.plan.promise);
  stop();
  scene()?.address(plan.host);

  for (const { area, caption } of STOPS) {
    const checks = plan.checks.filter((c) => c.area === area && c.runs && c.id !== "software");
    if (!checks.length) continue; // not running, so not acted out
    await dress();
    show({ station: area as Station, current: checks[0]!.id });
    say(caption);
    await beat(550, (d) => d.go(area as Station));
    void act((d) => d.sweep(area as Station));
    await pause(150);
    for (const [i, c] of checks.entries()) {
      show({ current: c.id });
      const r = await arrive(feed.result(c.id).promise);
      stop();
      revealed.set(c.id, r);
      show({ revealed: new Map(revealed) });
      void act((d) => d.mark(area as Station, r.status as Mark, i, checks.length));
      // Passes go by quickly. A real fix gets longer. The list beside the scene names each one as it lands.
      await pause(r.status === "pass" ? 90 : r.status === "fix" && r.priority !== "low" ? 280 : 150);
    }
    show({ current: null });
    if (area === "email") {
      const end = mailEnd(revealed.get("dmarc"), revealed.get("spf")), real = revealed.get("mx")?.facts?.receives === true;
      if (end !== "unknown") {
        say(`${real ? "First a real letter, then a fake one" : "Here comes a fake letter"} with your name on it. (We don't send any email.)`);
        if (real) await beat(900, (d) => d.letters("real"));
        await beat(real ? 1200 : 1700, (d) => d.letters(ACT[end]));
        say(LETTERS[end]);
        await beat(1700);
      }
    }
    if (area === "website") {
      const https = revealed.get("https")!, passes = checks.filter((c) => revealed.get(c.id)?.status === "pass").length;
      const locked = https.status === "pass" ? true : https.status === "fix" ? false : null;
      say(locked ? "The connection is secure, so the door shuts and locks" : locked === false ? "The secure address doesn't stay secure, so the door stays open" : "We couldn't tell if the door locks");
      await beat(1300, (d) => Promise.all([d.door(locked), d.windows(passes)]));
    }
    if (area === "domain") await beat(400, (d) => d.seal(revealed.get("dnssec")?.status === "pass"));
    stop();
  }

  await dress();
  if (plan.softwareRuns) {
    show({ station: "software" });
    say("Software: what is it built on?");
    await beat(550, (d) => d.go("software"));
    const s = await arrive(feed.software.promise);
    const r = await arrive(feed.result("software").promise);
    stop();
    const layers = s ? layersFrom(s) : [];
    show({ software: s });
    say(s?.items.length ? `We could see signs of ${s.items.length} ${s.items.length === 1 ? "product" : "products"}` : s?.pageRead ? "The page didn't show what it runs on" : "We couldn't read the homepage");
    await beat(1400, (d) => d.lift(layers));
    revealed.set("software", r);
    show({ revealed: new Map(revealed) });
    await beat(500, (d) => d.mark("software", r.status as Mark));
  } else show({ software: null });

  const news = await arrive(feed.news.promise);
  stop();
  const n = news ? news.related.length + news.general.length : 0;
  const lower = (d: Diorama) => (plan.softwareRuns ? d.lower() : undefined);
  show({ station: "news", news: n });
  say(n ? (n > 5 ? `Pinning up the first 5 of ${n} security notices` : `Pinning up ${n} recent security ${n === 1 ? "notice" : "notices"}`) : "No security notices to show right now");
  await beat(550, (d) => Promise.all([lower(d), n && d.go("news")]));
  if (n) await beat(700, (d) => d.pin(n));

  const last = scene();
  if (last) hang(feed, last);
  const report = await arrive(feed.done.promise), first = topFixes(report)[0];
  // The lamps only come on when there was something good to say and nothing we had to leave open.
  const clear = report.results.some((r) => r.status === "pass") && report.results.every((r) => r.status === "pass");
  stop();
  show({ station: "home" });
  say(first && !onlySmall(report) ? "Done. The kea has found where to start." : "Done. Here's what we found.");
  await beat(700, (d) => d.go("home"));
  await beat(750, (d) => d.finish(first ? (first.id === "software" ? "software" : (first.area as Station)) : null, clear));
}
