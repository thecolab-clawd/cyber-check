import { ArrowRight, ChevronDown } from "lucide-react";
import * as m from "motion/react-m";
import type { ReactNode } from "react";
import type { Detected, SoftwareReport } from "../../../src/software/types.ts";
import { CAUTION, CONFIDENCE, KIND, nzDate, STATE, stateLabel } from "../lib/copy.ts";
import { Badge, Card, cn, Out } from "./ui.tsx";

const TONE = { ok: "ok", act: "act", soft: "soft" } as const;
const mainKinds = new Set(["cms", "builder", "shop", "plugin", "theme", "language", "framework", "library", "server"]);

function Versions({ s }: { s: Detected }) {
  if (!s.version) return null;
  // Point at something that's still looked after: WordPress only maintains its newest line.
  const line = s.id !== "wordpress" && s.state !== "unsupported" && s.latestInLine && s.latestInLine !== s.version;
  const newest = line ? s.latestInLine : s.latest;
  const behind = (s.state === "update" || s.state === "unsupported") && newest && newest !== s.version;
  return (
    <div className="rounded-2xl bg-paper px-4 py-3">
      <div className="flex items-end gap-4">
      <span><span className="block text-[.8125rem] text-muted">Version on show</span><span className="text-xl font-semibold tabular-nums text-ink">{s.version}</span></span>
      {behind && <><ArrowRight aria-hidden className="mb-1.5 size-5 shrink-0 text-blue" /><span><span className="block text-[.8125rem] text-muted">{s.state === "unsupported" ? "Plan to move to" : "Update to"}</span><span className="text-xl font-semibold tabular-nums text-blue">{newest}</span></span></>}
      </div>
      {s.supportEnds && <p className="mt-2 border-t border-line pt-2 text-[.9rem] text-ink">{s.state === "unsupported" ? "Support ended" : "Support ends"} {nzDate(s.supportEnds)}</p>}
    </div>
  );
}

function Product({ s, i }: { s: Detected; i: number }) {
  const st = STATE[s.state];
  return (
    <m.li initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ delay: Math.min(i % 4, 3) * 0.05, duration: 0.4 }}>
      <Card className="flex h-full flex-col gap-3.5 p-5 sm:p-7">
        <div className="flex flex-col-reverse items-start gap-x-3 gap-y-2 min-[26rem]:flex-row min-[26rem]:justify-between">
          <div className="min-w-0"><p className="text-[.875rem] text-muted">{KIND[s.kind]}</p><h3 className="text-2xl [overflow-wrap:anywhere]">{s.name}</h3></div>
          <Badge tone={TONE[st.tone]}>{stateLabel(s)}</Badge>
        </div>
        <Versions s={s} />
        <p className="text-[.98rem]">{s.note}</p>
        <Why s={s} note={false} />
      </Card>
    </m.li>
  );
}

/** Nothing to do here, so one line each. The proof is a tap away. */
function Row({ s }: { s: Detected }) {
  const st = STATE[s.state];
  return (
    <li className="py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
        <p className="min-w-0 [overflow-wrap:anywhere]"><span className="font-semibold text-ink">{s.name}</span>{s.version && <span className="tabular-nums text-ink"> {s.version}</span>} <span className="text-[.875rem] text-muted">{KIND[s.kind]}</span></p>
        <Badge tone={TONE[st.tone]} className="shrink-0">{stateLabel(s)}</Badge>
      </div>
      <Why s={s} />
    </li>
  );
}
const Why = ({ s, note = true }: { s: Detected; note?: boolean }) => (
  <details className="group text-[.9rem]">
    <summary className="-my-1 inline-flex min-h-11 list-none items-center gap-1.5 font-medium text-blue [&::-webkit-details-marker]:hidden">How we know<span className="sr-only"> it uses {s.name}</span><ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" /></summary>
    <div className="pb-2">
      {note && <p>{s.note}</p>}
      <p className="mt-1.5 font-semibold text-ink">{CONFIDENCE[s.confidence]}</p>
      <ul className="mt-1 space-y-1 font-mono text-[.78rem] text-muted [overflow-wrap:anywhere]">{s.evidence.slice(0, 3).map((e) => <li key={e}>{e}</li>)}</ul>
      {s.source && <p className="mt-2 text-muted">Compared with <Out href={s.source.url}>{s.source.name}</Out>, read {nzDate(s.source.fetchedAt)}</p>}
    </div>
  </details>
);
const Fold = ({ title, children }: { title: string; children: ReactNode }) => (
  <details className="group border-t border-line">
    <summary className="flex min-h-16 list-none items-center justify-between gap-4 rounded-lg px-4 font-semibold text-ink hover:text-blue focus-visible:-outline-offset-4 sm:px-7 [&::-webkit-details-marker]:hidden">{title}<ChevronDown aria-hidden className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180" /></summary>
    <div className="px-4 pb-6 sm:px-7">{children}</div>
  </details>
);

const Empty = ({ title, children }: { title: string; children: ReactNode }) => <Card className="p-6 sm:p-9"><h3 className="text-2xl">{title}</h3><p className="mt-2 max-w-2xl">{children}</p></Card>;

export function SoftwareSection({ s, preview }: { s: SoftwareReport | null; preview: string | null }) {
  const main = s?.items.filter((i) => mainKinds.has(i.kind)) ?? [], services = s?.items.filter((i) => !mainKinds.has(i.kind)) ?? [];
  const order = { unsupported: 0, update: 1, unknown: 2, hidden: 3, current: 4, bundled: 5, managed: 6 };
  main.sort((a, b) => order[a.state] - order[b.state]);
  const act = main.filter((i) => STATE[i.state].tone === "act"), rest = main.filter((i) => STATE[i.state].tone !== "act");
  if (!s) return <Empty title="Not checked in this preview">Working out what a site runs on means opening its homepage, and this preview only opens {preview}. Watch the example to see this section filled in.</Empty>;
  return (
    <>
      {!s.items.length ? (
        <Empty title={s.pageRead ? "Your homepage doesn't give much away" : "We couldn't read your homepage"}>{s.pageRead ? "We found no clear signs of what it runs on. That's fine, but it means we can't tell whether anything needs updating. Ask whoever looks after your website." : "So we can't say anything about what it runs on. Try again later, or ask whoever looks after your website."}</Empty>
      ) : (
        <>
          {!s.pageRead && <div className="mb-4"><Empty title="We couldn't read your homepage">This list comes from other public signs only, so it's missing whatever the page would have shown.</Empty></div>}
          {act.length > 0 && <ul className={cn("mb-4 grid gap-4", act.length > 1 && "md:grid-cols-2", act.length % 3 === 0 && "lg:grid-cols-3", "md:max-lg:[&>li:last-child:nth-child(odd)]:col-span-2")}>{act.map((x, i) => <Product key={x.id} s={x} i={i} />)}</ul>}
          <Card className="overflow-hidden">
            {rest.length > 0 && <div className="px-4 pt-5 sm:px-7 sm:pt-7"><h3 className="text-2xl">{act.length ? "Everything else we recognised" : "What we recognised"}</h3><ul className="mt-2 grid gap-x-12 divide-y divide-line lg:grid-cols-2 lg:divide-y-0 lg:[&>li]:border-t lg:[&>li]:border-line">{rest.map((x) => <Row key={x.id} s={x} />)}</ul></div>}
            {services.length > 0 && (
              <Fold title={`Services you rely on (${services.length})`}>
                <p>Their providers keep these up to date. Your job is a strong password and two-step login on each account.</p>
                <ul className="mt-3 grid gap-x-12 sm:grid-cols-2">
                  {services.map((x) => <li key={x.id} className="border-t border-line py-3"><span className="flex items-baseline justify-between gap-3"><span className="font-semibold text-ink">{x.name}</span><span className="text-right text-[.875rem] text-muted">{KIND[x.kind]}</span></span><span className="mt-1 block text-[.875rem] text-muted [overflow-wrap:anywhere]">{CONFIDENCE[x.confidence]}: {x.evidence[0]}</span></li>)}
                </ul>
              </Fold>
            )}
            {s.thirdParties.length > 0 && (
              <Fold title={`Other addresses your page loads from (${s.thirdParties.length})`}>
                <p>Your homepage loads code or frames from these. If you don't recognise one, ask your web person why it's there.</p>
                <ul className="mt-3 flex flex-wrap gap-2">{s.thirdParties.map((t) => <li key={t} className="rounded-lg bg-cream px-3 py-1.5 font-mono text-[.8125rem] text-ink [overflow-wrap:anywhere]">{t}</li>)}</ul>
              </Fold>
            )}
          </Card>
        </>
      )}
      <p className="mt-5 max-w-3xl text-[.95rem] text-muted">
        <strong className="font-semibold text-ink">Read this with care.</strong> {CAUTION}{s.truncated ? " Your homepage was longer than we read, so there may be more." : ""} Sites can show a wrong or old version, and hosts often fix old versions without changing the number. A newer version being out doesn't prove yours is unsafe.
      </p>
    </>
  );
}
