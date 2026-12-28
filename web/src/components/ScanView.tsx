import { Check, CircleHelp, FastForward, Wrench, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import type { ScanEvent } from "../../../src/checks/events.ts";
import type { Result } from "../../../src/checks/run.ts";
import { AREAS, statusLabel } from "../lib/copy.ts";
import type { Shown } from "../lib/director.ts";
import type { Feed } from "../lib/scan.ts";
import { PageShot, SiteMark, siteName } from "./Site.tsx";
import { Button, cn, Host } from "./ui.tsx";

type Plan = Extract<ScanEvent, { t: "plan" }>;
const DOT = { pass: ["bg-verified text-white", Check], fix: ["bg-blue text-white", Wrench], unconfirmed: ["bg-muted text-white", CircleHelp], not_available: ["bg-line text-muted", CircleHelp] } as const;

function Dot({ r, busy }: { r: Result | undefined; busy: boolean }) {
  if (!r) return <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2 border-line", busy && "border-sky border-t-transparent [animation:spin-slow_.8s_linear_infinite]")} />;
  const [cls, Icon] = DOT[r.status];
  return <m.span initial={{ scale: 0.2 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 520, damping: 20 }} className={cn("grid size-6 shrink-0 place-items-center rounded-full", cls)}><Icon className="size-3.5" strokeWidth={3} /></m.span>;
}

/** The words that go with the moving scene. This list is the real thing for anyone using a screen reader. */
export function ScanView({ feed, tick, shown, host, example, stage, onHeader, onSkip, onCancel }: {
  feed: Feed; tick: number; shown: Shown; host: string; example: boolean; /** The miniature is on screen, so leave room for it. */ stage: boolean; /** How far down the name reaches, so the miniature can start below it. */ onHeader: (px: number) => void; onSkip: () => void; onCancel: () => void;
}) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); scrollTo({ top: 0, behavior: "instant" }); }, []);
  useEffect(() => { let on = true; feed.plan.promise.then((p) => { if (on) setPlan(p); }).catch(() => {}); return () => { on = false; }; }, [feed]);
  useEffect(() => {
    const el = head.current!, tell = () => onHeader(el.getBoundingClientRect().bottom + scrollY);
    const watch = new ResizeObserver(tell);
    watch.observe(el);
    addEventListener("resize", tell);
    return () => { watch.disconnect(); removeEventListener("resize", tell); };
  }, []);
  // Follows along inside the list only. It never moves the page itself.
  useEffect(() => {
    const box = list.current, now = box?.querySelector<HTMLElement>("[data-now]");
    if (box && now) box.scrollTo({ top: now.offsetTop - box.clientHeight / 2, behavior: "instant" });
  }, [shown.current, shown.station]);

  const total = plan?.checks.filter((c) => c.runs).length ?? 0;
  const doneCount = shown.revealed.size;
  const name = plan?.host ?? host;
  const called = siteName(feed.site);
  const lines = feed.requests.slice(-3);
  void tick;

  return (
    <div className="screen relative z-20 flex h-svh flex-col overflow-hidden short:h-auto short:min-h-svh short:overflow-visible lg:block">
      <div className="shell flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-4 lg:flex-nowrap lg:items-start lg:pt-7">
        <div className="order-last w-full min-w-0 lg:order-none lg:w-auto">
          <img src="/assets/logo-320.png" width="122" height="42" alt="The Colab" className="mb-5 hidden lg:block" />
          <div ref={head} className="flex items-center gap-3 sm:gap-4">
            <SiteMark shots={feed.shots} host={name} />
            <div className="min-w-0">
              <h1 ref={title} tabIndex={-1} className={cn("line-clamp-3 pb-0.5 outline-none [overflow-wrap:anywhere]", name.length > 40 ? "text-base sm:text-xl" : name.length > 26 ? "text-lg sm:text-2xl" : "text-[1.4rem] sm:text-4xl")}><Host name={name} /></h1>
              {(example || called) && <p className="flex items-center gap-2 text-[.875rem] leading-snug text-muted sm:text-base">{example && <span className="hidden shrink-0 rounded-full sm:inline bg-ink px-2.5 py-0.5 text-[.8125rem] font-semibold text-white">Example<span className="sr-only">: a made-up organisation</span></span>}<span className="line-clamp-1 [overflow-wrap:anywhere]">{called}</span></p>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 lg:hidden"><img src="/assets/logo-320.png" width="104" height="36" alt="The Colab" />{example && <span className="rounded-full bg-ink px-2.5 py-0.5 text-[.8125rem] font-semibold text-white sm:hidden">Example<span className="sr-only">: a made-up organisation</span></span>}</div>
        <div className="flex shrink-0 gap-2 lg:mr-[25.5rem]">
          <Button kind="quiet" onClick={onSkip} className="min-h-11 px-4 sm:px-5"><FastForward aria-hidden className="size-4" /><span>Skip<span className="hidden sm:inline"> to results</span></span></Button>
          <button onClick={onCancel} aria-label="Stop and go back" className="grid size-11 place-items-center rounded-full bg-white text-ink ring-1 ring-line hover:text-blue"><X className="size-5" /></button>
        </div>
      </div>

      {stage && <div className="min-h-0 flex-[1.15] short:h-28 short:flex-none lg:hidden" />}

      <div className="shell relative z-10 my-3 lg:absolute lg:bottom-9 lg:left-[max(1.25rem,calc((100vw-1240px)/2))] lg:mb-0 lg:w-auto lg:max-w-[calc(100vw-30rem)]">
        <AnimatePresence mode="wait" initial={false}>
          <m.p key={shown.caption} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }}
            className="mx-auto w-fit max-w-xl rounded-2xl bg-ink px-5 py-3 text-center text-base font-medium leading-snug text-white shadow-lift sm:text-lg lg:mx-0 lg:text-left">
            {shown.caption}
          </m.p>
        </AnimatePresence>
      </div>
      <p className="sr-only" role="status">{shown.caption}</p>

      <section aria-label="Checks" className={cn("flex min-h-0 flex-1 flex-col rounded-t-[1.75rem] bg-white shadow-lift short:flex-none lg:absolute lg:inset-y-6 lg:w-96 lg:rounded-[1.75rem]", stage ? "lg:right-6" : "lg:inset-x-0 lg:top-32 lg:mx-auto lg:w-[34rem]")}>
        <div className="px-5 pt-5 relative z-10 pb-3 lg:px-7 lg:pt-7">
          {!stage && <PageShot shots={feed.shots} host={name} className="mb-4 hidden w-48 lg:block" />}
          <div className="flex items-baseline justify-between">
            <h2 className="font-sans text-base font-semibold tracking-normal text-ink">Checking</h2>
            <p className="text-sm tabular-nums text-muted">{total ? `${doneCount} of ${total}` : plan ? "Nothing to check" : "Starting"}</p>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full origin-left rounded-full bg-blue transition-transform duration-500 ease-soft" style={{ transform: `scaleX(${total ? doneCount / total : 0.03})` }} /></div>
        </div>
        <div ref={list} tabIndex={0} role="region" aria-label="Checks so far" className="relative min-h-0 flex-1 overflow-y-auto border-t border-line/70 px-5 py-3 -outline-offset-4 short:overflow-visible lg:px-7">
          {AREAS.map((a) => {
            const checks = plan?.checks.filter((c) => c.area === a.id) ?? [];
            if (!checks.length) return null;
            return (
              <div key={a.id} className="mb-5">
                <h3 className={cn("mb-2 text-xl transition-colors", (shown.station === a.id || (a.id === "website" && shown.station === "software")) && "text-blue")}>{a.name}</h3>
                <ul>
                  {checks.map((c) => {
                    const r = shown.revealed.get(c.id), now = shown.current === c.id || (c.id === "software" && shown.station === "software" && !r);
                    return (
                      <li key={c.id} data-now={now || undefined} className={cn("flex items-center gap-3 py-1.5 text-[.95rem] leading-snug", !c.runs && "opacity-60")}>
                        <Dot r={r} busy={now && c.runs} />
                        <span className={cn("flex-1", r || now ? "text-ink" : "text-muted")}>{c.title}</span>
                        <span className="shrink-0 text-[.8125rem] font-semibold text-muted">{!c.runs ? (c.why === "shared" ? "Not yours to set" : "Not in preview") : r ? statusLabel(r) : ""}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
        <div className="hidden border-t border-line px-7 py-4 sm:block short:hidden">
          <p className="text-[.8125rem] font-semibold text-ink">{example ? "Requests in this recording" : "What we're really asking for"}</p>
          <ul className="mt-1 h-[3.9rem] overflow-hidden text-[.8125rem] leading-[1.3rem] text-muted">
            {lines.map((l) => <li key={l.n} className="truncate">{l.kind === "visit" ? "Opening" : l.kind === "picture" ? "Fetching a picture from" : "Looking up"} {l.what}{l.state === "failed" ? " (no answer)" : ""}</li>)}
          </ul>
          <p className="mt-2 text-[.8125rem] leading-snug text-muted">{feed.took && !example ? `Real checking time: ${(feed.took / 1000).toFixed(1)} seconds. ` : ""}Slowed down here so you can follow it.</p>
        </div>
      </section>
    </div>
  );
}
