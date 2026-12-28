import { ArrowRight, Check, ChevronDown, Copy, Printer, RefreshCw } from "lucide-react";
import * as m from "motion/react-m";
import { Accordion } from "radix-ui";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Report, Result } from "../../../src/checks/run.ts";
import type { Diorama, Station } from "../scene.ts";
import { AREAS, asText, onlySmall, count, nzTime, PRIORITY, plural, topFixes, verdict } from "../lib/copy.ts";
import type { Shots } from "../lib/pictures.ts";
import { FindingRow } from "./Finding.tsx";
import { MailFlow } from "./MailFlow.tsx";
import { NewsSection } from "./News.tsx";
import { PageSeen, SiteMark, siteName, type SiteInfo } from "./Site.tsx";
import { SignUp } from "./SignUp.tsx";
import { SoftwareSection } from "./Software.tsx";
import { Button, Card, cn, Host, Out } from "./ui.tsx";

const Section = ({ id, title, lead, children, tint }: { id: string; title: string; lead?: string; children: ReactNode; tint?: boolean }) => (
  <section id={id} aria-labelledby={`${id}-title`} className={cn("py-10 sm:py-16", tint && "bg-[#EDE9DF]")}>
    <div className="shell">
      <h2 id={`${id}-title`} className="text-[2rem] sm:text-5xl">{title}</h2>
      {lead && <p className="mt-3 max-w-2xl text-lg">{lead}</p>}
      <div className="mt-6 sm:mt-8">{children}</div>
    </div>
  </section>
);

function Tally({ report }: { report: Report }) {
  const { fixes, nice, passes, unsure, missing } = count(report);
  const parts = [
    { n: fixes.length, label: "to fix", bar: "bg-blue" }, { n: nice.length, label: "nice to have", bar: "bg-[#8CC4E0]" }, { n: unsure.length, label: "couldn't confirm", bar: "bg-[#93A1AD]" }, { n: passes.length, label: "passed", bar: "bg-verified" },
    ...(missing.length ? [{ n: missing.length, label: "not in this preview", bar: "bg-line" }] : []),
  ];
  return (
    <div>
      <div aria-hidden className="flex h-3.5 gap-1 overflow-hidden rounded-full">
        {parts.map((p, i) => p.n > 0 && <m.span key={p.label} initial={{ flexGrow: 0.001 }} animate={{ flexGrow: p.n }} transition={{ duration: 0.9, delay: 0.15 + i * 0.08, ease: [0.2, 0.8, 0.2, 1] }} className={cn("h-full basis-0 rounded-sm", p.bar)} />)}
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-9 gap-y-3">
        {parts.map((p) => <div key={p.label} className="flex flex-row-reverse items-baseline gap-2"><dt className="flex items-center gap-2 text-[.98rem] text-body">{p.label}</dt><dd className="font-sans text-3xl font-semibold tabular-nums tracking-tight text-ink">{p.n}</dd></div>)}
      </dl>
    </div>
  );
}

/** `calm` is for when nothing is pressing: no big blue card. */
function TopFix({ r, i, calm, onOpen }: { r: Result; i: number; calm: boolean; onOpen: () => void }) {
  const first = i === 0 && !calm;
  return (
    <m.li initial={{ opacity: 0, y: 26 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.09, duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }} className={cn("flex", first && "lg:row-span-2")}>
      <button onClick={onOpen} className={cn("group flex w-full gap-5 rounded-[1.75rem] p-5 text-left shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-lift sm:p-8", first ? "bg-blue text-white lg:flex-col lg:p-11" : "bg-white")}>
        <span aria-hidden className={cn("font-serif leading-[.85]", first ? "text-6xl text-white lg:text-[8.5rem]" : "text-5xl text-blue sm:text-6xl")}>{i + 1}</span>
        <span className="flex min-w-0 flex-1 flex-col items-start">
          <span className={cn("rounded-full px-3 py-1 text-[.8125rem] font-semibold", first ? "bg-white text-blue-dark lg:mt-auto" : "bg-pale text-blue-dark")}>{PRIORITY[r.priority!]}</span>
          <span className={cn("mt-3 font-serif", first ? "text-[1.6rem]/[1.15] text-white lg:text-[2.5rem]/[1.12]" : "text-[1.35rem]/[1.2] text-heading sm:text-[1.65rem]/[1.18]")}>{r.summary.split(/(?<=\.)\s/)[0]}</span>
          <span className={cn("mt-3 text-[.98rem]", first ? "text-white/90 lg:text-lg" : "hidden text-body sm:block")}>{r.advice?.seriousness}</span>
          <span className={cn("mt-4 inline-flex items-center gap-2 font-semibold", first ? "text-white" : "text-blue")}>Show me how<ArrowRight aria-hidden className="size-5 transition-transform group-hover:translate-x-1" /></span>
        </span>
      </button>
    </m.li>
  );
}

const PLACES: { s: Station; to: string; name: string }[] = [
  { s: "email", to: "email", name: "Email" }, { s: "website", to: "website", name: "Website" }, { s: "domain", to: "domain", name: "Domain" }, { s: "software", to: "software", name: "Software" }, { s: "news", to: "news", name: "Notices" },
];
/** Which side of its marker a label sits on, so they never cover each other. */
const SIDE: Record<string, string> = { domain: "translate(32px, -30%)", software: "translate(-50%, 28px)", news: "translate(-30%, calc(-100% - 34px))" };
/** Links that stay with the matching places in the miniature. Desktop only, as a phone has the menu right there. */
function Places({ scene, report }: { scene: RefObject<Diorama | null>; report: Report }) {
  const box = useRef<HTMLUListElement>(null);
  useEffect(() => {
    let raf = 0;
    const place = () => {
      raf = requestAnimationFrame(place);
      const d = scene.current, el = box.current;
      if (!d || !el) return;
      const base = el.getBoundingClientRect();
      if (!base.width) return; // not shown at this size
      for (const li of el.children as HTMLCollectionOf<HTMLElement>) {
        const p = d.where(li.dataset.s as Station);
        li.style.transform = `translate(${(p.x - base.left).toFixed(1)}px, ${(p.y - base.top).toFixed(1)}px) ${SIDE[li.dataset.s!] ?? "translate(-50%, calc(-100% - 30px))"}`;
      }
    };
    raf = requestAnimationFrame(place);
    return () => cancelAnimationFrame(raf);
  }, []);
  const says = (s: Station) => {
    const list = report.results.filter((r) => (s === "software" ? r.id === "software" : r.area === s && r.id !== "software"));
    if (s === "news") { const n = report.news.related.length; return n ? `${n} about your software` : "Recent notices"; }
    if (list.every((r) => r.status === "not_available")) return "Not checked";
    const { fixes, nice } = count(report), n = fixes.filter((r) => list.includes(r)).length, extra = nice.filter((r) => list.includes(r)).length, q = list.filter((r) => r.status === "unconfirmed").length;
    if (s === "software") return n ? "Needs a look" : q ? "Couldn't confirm" : "Passed";
    if (n || extra) return [n && `${n} to fix`, extra && `${extra} nice to have`].filter(Boolean).join("\n");
    return q ? `${q} unconfirmed` : "All passed";
  };
  return (
    <ul ref={box} aria-label="Places in the picture" className="pointer-events-none fixed inset-0 hidden lg:block">
      {PLACES.map((p) => (
        <li key={p.s} data-s={p.s} className="absolute left-0 top-0">
          <a href={`#${p.to}`} className="pointer-events-auto block whitespace-pre rounded-xl bg-white px-3.5 py-2 text-[.875rem] leading-tight shadow-lift transition-colors hover:bg-ink hover:text-white [&:hover>b]:text-white"><b className="block font-semibold text-ink">{p.name}</b>{says(p.s)}</a>
        </li>
      ))}
    </ul>
  );
}

/** Passed checks fold away, because the work is in the other ones. */
function Area({ list, ranks }: { list: Result[]; ranks: string[] }) {
  const [all, setAll] = useState(false);
  const todo = list.filter((r) => r.status !== "pass"), good = list.filter((r) => r.status === "pass");
  const row = (r: Result) => <FindingRow key={r.id} r={r} rank={ranks.indexOf(r.id) + 1 || undefined} />;
  return (
    <Card className="divide-y divide-line overflow-hidden">
      {todo.map(row)}
      {good.length > 0 && (
        <button aria-expanded={all} onClick={() => setAll(!all)} className="flex min-h-16 w-full items-center gap-3.5 px-4 text-left font-semibold text-verified transition-colors hover:bg-verified-pale/60 focus-visible:-outline-offset-4 sm:gap-5 sm:px-7">
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-verified-pale sm:size-9"><Check className="size-[1.1rem]" strokeWidth={2.6} /></span>
          <span className="flex-1">{plural(good.length, "check")} passed</span>
          <ChevronDown aria-hidden className={cn("size-5 text-muted transition-transform duration-300", all && "rotate-180")} />
        </button>
      )}
      {all && good.map(row)}
    </Card>
  );
}

function Menu({ items, example }: { items: (readonly [string, string])[]; example: boolean }) {
  const [now, setNow] = useState("");
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setNow(e.target.id); }, { rootMargin: "-25% 0px -65% 0px" });
    for (const [id] of items) { const el = document.getElementById(id); if (el) io.observe(el); }
    return () => io.disconnect();
  }, [items.length]);
  useEffect(() => {
    const el = list.current, a = el?.querySelector<HTMLElement>("[aria-current]");
    if (el && a) el.scrollTo({ left: a.offsetLeft - el.clientWidth / 2 + a.offsetWidth / 2 });
  }, [now]);
  return (
    <nav aria-label="Report sections" className="sticky top-0 z-20 border-y border-line bg-cream/95 backdrop-blur-md">
      <ul ref={list} className="shell relative flex items-center overflow-x-auto py-1.5 [scrollbar-width:none] max-sm:[mask-image:linear-gradient(to_right,transparent,#000_1.25rem,#000_86%,transparent)] max-sm:pl-3 sm:gap-1">
        {example && <li className="mr-1 shrink-0 rounded-full bg-ink px-3 py-1.5 text-[.8125rem] font-semibold text-white">Example</li>}
        {items.map(([id, name]) => <li key={id}><a href={`#${id}`} aria-current={now === id ? "location" : undefined} className="flex min-h-11 items-center whitespace-nowrap rounded-full px-3 text-[.95rem] font-semibold text-ink transition-colors hover:text-blue aria-[current]:bg-white aria-[current]:text-blue aria-[current]:shadow-card sm:px-4">{name}</a></li>)}
        <li aria-hidden className="w-10 shrink-0 sm:hidden" />
      </ul>
    </nav>
  );
}

export function Results({ report, example, took, site, shots, reduced, scene, preview, alerts, onAgain, onHeroSeen }: {
  report: Report; example: boolean; took: number; site: SiteInfo | null; shots: Shots; reduced: boolean; /** Null when the miniature can't run here. */ scene: RefObject<Diorama | null> | null; preview: string | null; /** The wording version, or null when alerts are off or make no sense here. */ alerts: string | null; onAgain: () => void; onHeroSeen: (seen: boolean) => void;
}) {
  const title = useRef<HTMLHeadingElement>(null), hero = useRef<HTMLElement>(null);
  const [open, setOpen] = useState<string[]>([]);
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const v = useMemo(() => verdict(report), [report]);
  const { missing, todo } = count(report);
  const top = topFixes(report), more = todo.slice(top.length), ranks = todo.map((t) => t.id as string), calm = onlySmall(report);
  const email = report.results.filter((r) => r.area === "email" && r.status !== "not_available");
  const ownEmail = email.some((r) => r.status !== "unconfirmed" );

  useEffect(() => { scrollTo({ top: 0, behavior: "instant" }); title.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => onHeroSeen(e!.isIntersecting), { rootMargin: "-10px" });
    io.observe(hero.current!);
    return () => io.disconnect();
  }, []);

  const jump = (id: string) => {
    setOpen((o) => (o.includes(id) ? o : [...o, id]));
    requestAnimationFrame(() => {
      const el = document.getElementById(`check-${id}`);
      el?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "start" });
      el?.querySelector("button")?.focus({ preventScroll: true });
    });
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(asText(report, example)); setCopied("yes"); } catch { setCopied("no"); }
    setTimeout(() => setCopied(""), 3000);
  };
  const nav = [["fix-first", calm ? "If you have time" : "Fix first", top.length > 0], ["email", "Email", true], ["website", "Website", true], ["domain", "Domain", true], ["software", "Software", true], ["news", "Notices", true], ["alerts", "Get alerts", alerts !== null]] as const;

  return (
    <div className="screen relative z-10">
      <section ref={hero} className="shell relative grid min-h-[min(46rem,calc(100svh-5.25rem))] content-start pb-8 lg:grid-cols-[1.05fr_1fr] lg:content-center lg:pt-4">
        <div className={scene ? "pt-[13.4rem] stubby:pt-[9.2rem] lg:pt-0" : "pt-6"}>
          {example && <p className="mb-3 inline-block rounded-full bg-ink px-3.5 py-1.5 text-[.875rem] font-semibold text-white sm:mb-4 sm:px-4 sm:text-[.95rem]">Example: made up, not a live result</p>}
          <div className="flex items-center gap-3">
            <SiteMark small shots={shots} host={report.host} />
            <div className="min-w-0 leading-snug">
              <p className="text-lg font-semibold text-blue [overflow-wrap:anywhere]"><Host name={report.host} /></p>
              {siteName(site) && <p className="line-clamp-2 text-[.95rem] text-muted [overflow-wrap:anywhere]">{siteName(site)}</p>}
            </div>
          </div>
          <h1 ref={title} tabIndex={-1} className="mt-4 text-[clamp(2.4rem,9.6vw,5rem)] outline-none lg:text-[clamp(3.4rem,5.2vw,5rem)]">{v.title}</h1>
          <p className="mt-3 max-w-lg text-lg sm:mt-4 sm:text-xl">{v.line}</p>
          <div className="mt-6 max-w-xl sm:mt-8"><Tally report={report} /></div>
          <div className="mt-6 grid grid-cols-2 gap-2.5 max-sm:[&>button]:whitespace-nowrap max-sm:[&>button]:px-2 max-sm:[&>button]:text-[.95rem] max-sm:[&>button:first-child]:col-span-2 sm:mt-8 sm:flex sm:flex-wrap">
            <Button onClick={copy}>{copied === "yes" ? <Check aria-hidden className="size-4 shrink-0" /> : <Copy aria-hidden className="size-4 shrink-0" />}{copied === "yes" ? "Copied" : copied === "no" ? "Couldn't copy. Try printing" : "Copy for your web person"}</Button>
            <Button kind="quiet" onClick={() => print()}><Printer aria-hidden className="size-4 shrink-0" />Print or save</Button>
            <Button kind="quiet" onClick={onAgain}><RefreshCw aria-hidden className="size-4 shrink-0" />{example ? "Check your own" : "Check again"}</Button>
          </div>
          <p role="status" className="sr-only">{copied === "yes" ? "Copied" : copied === "no" ? "Couldn't copy" : ""}</p>
          <p className="mt-6 max-w-xl text-[.9rem] text-muted">{example ? "Recorded" : "Checked"} {nzTime(report.checkedAt)}, New Zealand time, with {plural(report.requests, "request")}{took && !example ? ` in ${(took / 1000).toFixed(1)} seconds` : ""}. Rules version {report.rulesVersion}.{report.host !== report.domain && ` Email and domain checks are for ${report.domain}.`} <a className="link" href="https://thecolab.ai/contact">Something wrong? Tell us</a></p>
        </div>
        {scene && <Places scene={scene} report={report} />}
      </section>

      <div className="relative bg-cream">
        <Menu items={nav.filter((n) => n[2]).map(([id, name]) => [id, name] as const)} example={example} />

        {(missing.length > 0 || !report.adviceReviewed) && (
          <div className="shell space-y-3 pt-8 [&>p]:rounded-2xl [&>p]:bg-pale [&>p]:px-5 [&>p]:py-4 [&>p]:text-ink">
            {missing.length > 0 && <p><strong className="font-semibold">Website and software checks weren't run.</strong> This preview only opens {preview}.{!report.shared && " Your email and domain results below are real."}</p>}
            {!report.adviceReviewed && <p><strong className="font-semibold">This is an early version.</strong> A security specialist hasn't reviewed the fix advice yet, so talk to whoever runs your website or email before changing anything.</p>}
          </div>
        )}

        {top.length > 0 && (
          <Section id="fix-first" title={calm ? "If you have time" : top.length === 1 ? "Where to start" : "Start here, in this order"}>
            <ol className={cn("grid gap-3 sm:gap-4", top.length === 3 ? (calm ? "lg:grid-cols-3" : "lg:grid-cols-[1.15fr_1fr]") : top.length === 2 ? "lg:grid-cols-2" : "max-w-2xl")}>{top.map((r, i) => <TopFix key={r.id} r={r} i={i} calm={calm} onOpen={() => jump(r.id)} />)}</ol>
            {more.length > 0 && (
              <div className="mt-6 sm:mt-8">
                <h3 className="font-sans text-base font-semibold tracking-normal text-ink">Then {more.length} more</h3>
                <ol start={top.length + 1} className="mt-2 grid list-decimal gap-x-10 pl-7 marker:font-semibold marker:text-muted lg:grid-cols-2">
                  {more.map((r) => <li key={r.id} className="pl-1"><button onClick={() => jump(r.id)} className="inline-flex min-h-11 flex-wrap items-baseline gap-x-2 py-1.5 text-left"><span className="link">{r.title}</span> <span className="text-[.875rem] text-muted">{PRIORITY[r.priority ?? "medium"]}</span></button></li>)}
                </ol>
              </div>
            )}
            <p className="mt-6">Whoever runs your website or email can usually help with these. Stuck? <Out href="https://thecolab.ai/contact">Ask the Colab</Out></p>
          </Section>
        )}

        <Accordion.Root type="multiple" value={open} onValueChange={setOpen}>
          {AREAS.map((a, i) => {
            const list = report.results.filter((r) => r.area === a.id);
            const ran = list.filter((r) => r.status !== "not_available");
            const good = ran.filter((r) => r.status === "pass").length;
            return (
              <Section key={a.id} id={a.id} tint={i % 2 === 0} title={a.question} lead={report.shared && a.id !== "website" ? "This address belongs to a shared service, so these settings are the service's, not yours." : ran.length ? `${a.name}: ${good} of ${ran.length} checks passed.` : undefined}>
                {a.id === "email" && ownEmail && !report.shared && <div className="mb-4"><MailFlow results={report.results} reduced={reduced} /></div>}
                {a.id === "website" && ran.length > 0 && <PageSeen shots={shots} host={report.host} site={site} />}
                {ran.length ? <Area list={ran} ranks={ranks} />
                  : <Card className="p-6 sm:p-9"><h3 className="text-2xl">Not checked in this preview</h3><p className="mt-2 max-w-2xl">These {list.length} checks need us to open the homepage, and this preview only opens {preview}. They'll run for every address once the site is live.</p></Card>}
              </Section>
            );
          })}
        </Accordion.Root>

        <Section id="software" tint={false} title="What is it all built on?" lead="Software we recognised from your homepage and public domain settings, compared with release and support dates from endoflife.date."><SoftwareSection s={report.software} preview={preview} /></Section>
        <Section id="news" tint title="On the noticeboard" lead="Recent security notices from official sources. Each one opens on the source's own website."><NewsSection news={report.news} now={report.checkedAt} checked={report.software !== null} /></Section>
        {alerts && <Section id="alerts" title="Want us to keep an eye on it?" lead="We can look again about once a week and email you if something new needs a look. It's free, and off unless you turn it on."><SignUp host={report.host} domain={report.domain} version={alerts} /></Section>}
      </div>
    </div>
  );
}
