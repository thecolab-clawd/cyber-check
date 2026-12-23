import type { Result } from "../../../src/checks/run.ts";
import type { Area, CheckId } from "../../../src/checks/types.ts";
import type { SoftwareReport } from "../../../src/software/types.ts";
import type { Diorama, Layer, Mark, Station } from "../scene.ts";
import { STATE, topFixes } from "./copy.ts";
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

/**
 * Walks through the real results in a fixed order, waiting for each one to arrive. Rejects if the check fails.
 * Skipping leaves nothing out: the scene still ends up showing every result, just without the wait.
 */
export async function direct({ feed, scene, show, skipped, reduced, signal }: Direct): Promise<void> {
  const pause = (ms: number) => (skipped() || signal.aborted ? Promise.resolve() : new Promise<void>((r) => {
    const end = () => { clearInterval(poll); clearTimeout(t); r(); };
    const t = setTimeout(end, reduced ? ms * 0.5 : ms);
    const poll = setInterval(() => { if (skipped() || signal.aborted) end(); }, 40);
  }));
  const stop = () => { if (signal.aborted) throw new DOMException("Stopped", "AbortError"); };
  const act = async (run: (d: Diorama) => Promise<unknown>) => { const d = scene(); if (d) await run(d); };

  /** Puts up the site's own front page and logo once they've arrived. Whatever hasn't is left for the next stop. */
  const dress = async (beat: boolean) => {
    const d = scene(), { sign, page } = waiting(feed);
    if (!d || (!sign && !page)) return;
    if (!beat) return void hang(feed, d);
    if (page) {
      show({ caption: page.kind === "screen" ? "Here's the page our browser saw" : "Here's the picture this page asks others to share", current: null });
      feed.up.page = page;
      await Promise.all([d.front("page"), d.board(page.canvas)]);
      await pause(1300);
    }
    if (sign) {
      show({ caption: sign.kind === "icon" ? "The site's icon goes up over the door" : sign.sure ? "The site's logo goes up over the door" : "This looks like the site's logo, so up it goes", current: null });
      feed.up.logo = sign;
      await Promise.all([d.front("logo"), d.logo(sign.canvas, sign.back)]);
      await pause(800);
    }
    stop();
  };

  const revealed = new Map<CheckId, Result>();
  const plan = await feed.plan.promise;
  scene()?.address(plan.host);

  for (const { area, caption } of STOPS) {
    const checks = plan.checks.filter((c) => c.area === area && c.runs && c.id !== "software");
    if (!checks.length) continue; // not running, so not acted out
    await dress(true);
    show({ station: area as Station, caption, current: checks[0]!.id });
    await Promise.all([act((d) => d.go(area as Station)), pause(500)]);
    void act((d) => d.sweep(area as Station));
    await pause(400);
    for (const [i, c] of checks.entries()) {
      show({ current: c.id });
      const r = await feed.result(c.id).promise;
      stop();
      revealed.set(c.id, r);
      show({ revealed: new Map(revealed) });
      void act((d) => d.mark(area as Station, r.status as Mark, i, checks.length));
      // Passes go by quickly. Anything to fix gets its own moment and its own words.
      if (r.status === "fix") { show({ caption: `To fix: ${r.title}` }); await pause(r.priority === "low" ? 620 : 1000); }
      else await pause(r.status === "pass" ? 130 : 320);
    }
    show({ current: null });
    if (area === "email") {
      const end = mailEnd(revealed.get("dmarc"), revealed.get("spf")), real = revealed.get("mx")?.facts?.receives === true;
      if (end !== "unknown") {
        if (real) {
          show({ caption: "To show what that means: here comes a real letter for you" });
          await act((d) => d.letters("real"));
        }
        show({ caption: "Now a fake one, with your name on it. (We don't send any email.)" });
        await act((d) => d.letters(ACT[end]));
        show({ caption: LETTERS[end] });
        await pause(1500);
      }
    }
    if (area === "website") {
      const https = revealed.get("https")!, passes = checks.filter((c) => revealed.get(c.id)?.status === "pass").length;
      const locked = https.status === "pass" ? true : https.status === "fix" ? false : null;
      show({ caption: locked ? "The connection is secure, so the door shuts and locks" : locked === false ? "The secure address doesn't stay secure, so the door stays open" : "We couldn't tell if the door locks" });
      await act((d) => Promise.all([d.door(locked), d.windows(passes)]));
      await pause(700);
    }
    if (area === "domain") {
      await act((d) => d.seal(revealed.get("dnssec")?.status === "pass"));
      await pause(400);
    }
    stop();
  }

  await dress(true);
  if (plan.softwareRuns) {
    show({ station: "software", caption: "Software: what is it built on?" });
    await act((d) => d.go("software"));
    const s = await feed.software.promise;
    const r = await feed.result("software").promise;
    stop();
    const layers = s ? layersFrom(s) : [];
    show({ software: s, caption: s?.items.length ? `We could see signs of ${s.items.length} ${s.items.length === 1 ? "product" : "products"}` : s?.pageRead ? "The page didn't show what it runs on" : "We couldn't read the homepage" });
    await act((d) => d.lift(layers));
    revealed.set("software", r);
    show({ revealed: new Map(revealed) });
    await act((d) => d.mark("software", r.status as Mark));
    await pause(1400);
    await act((d) => d.lower());
  } else show({ software: null });

  const news = await feed.news.promise;
  stop();
  const n = news ? news.related.length + news.general.length : 0;
  show({ station: "news", caption: n ? (n > 5 ? `Pinning up the first 5 of ${n} security notices` : `Pinning up ${n} recent security ${n === 1 ? "notice" : "notices"}`) : "No security notices to show right now", news: n });
  if (n) { await act((d) => d.go("news")); await act((d) => d.pin(n)); await pause(700); }

  await dress(false);
  const report = await feed.done.promise, first = topFixes(report)[0];
  // The lamps only come on when there was something good to say and nothing we had to leave open.
  const clear = report.results.some((r) => r.status === "pass") && report.results.every((r) => r.status === "pass");
  stop();
  show({ station: "home", caption: first ? "Done. The kea has found where to start." : "Done. Here's what we found." });
  await act((d) => d.go("home"));
  await act((d) => d.finish(first ? (first.id === "software" ? "software" : (first.area as Station)) : null, clear));
  await pause(500);
}
