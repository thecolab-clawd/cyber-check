import type { Report } from "../../../src/checks/run.ts";
import { AREAS, CAUTION, count, CONFIDENCE, KIND, noticeLink, nzDate, nzTime, stateLabel, statusLabel, verdict } from "../lib/copy.ts";

/** Only appears on paper or in a saved PDF. Everything is written out in full. */
export function PrintReport({ report: d, example }: { report: Report; example: boolean }) {
  const v = verdict(d), { fixes, nice } = count(d);
  return (
    <div className="print-only text-ink">
      <img src="/assets/logo-320.png" width="110" height="38" alt="The Colab" />
      {example && <p className="mt-4 text-lg font-bold">EXAMPLE REPORT: a made-up organisation, not a live result</p>}
      <h1 className="mt-4 text-3xl [overflow-wrap:anywhere]">Free cyber check: {d.host}</h1>
      <p className="mt-1">{v.title} {v.line}</p>
      <p className="text-sm">Checked {nzTime(d.checkedAt)}, New Zealand time. Rules version {d.rulesVersion}.</p>
      {!d.adviceReviewed && <p className="mt-2 text-sm">A security specialist hasn't reviewed the fix advice yet. Talk to whoever runs your website or email before changing anything.</p>}
      {([["To fix, in this order", fixes, 1], ["Nice to have, if you have time", nice, fixes.length + 1]] as const).map(([title, list, start]) => list.length > 0 && (
        <section key={title} className="mt-5"><h2 className="text-xl">{title}</h2><ol start={start} className="mt-1 list-decimal pl-7">{list.map((r) => <li key={r.id}><strong>{r.title}.</strong> {r.advice?.seriousness}</li>)}</ol></section>
      ))}
      {(fixes.length > 0 || nice.length > 0) && <p className="mt-3 text-sm">Stuck? Ask the Colab: https://thecolab.ai/contact</p>}
      {AREAS.map((a) => (
        <section key={a.id} className="mt-6">
          <h2 className="border-b border-ink pb-1 text-xl">{a.name}</h2>
          {d.results.filter((r) => r.area === a.id).map((r) => (
            <article key={r.id} className="mt-3">
              <h3 className="font-sans text-base font-bold">[{statusLabel(r)}] {r.title}</h3>
              <p>{r.summary}</p>
              {r.evidence && <p className="whitespace-pre-wrap font-mono text-xs [overflow-wrap:anywhere]">What we saw: {r.evidence}</p>}
              {r.advice && <><p className="mt-1">{r.advice.why}</p><p className="mt-1">How serious: {r.advice.seriousness}</p><ol className="mt-1 list-decimal pl-5">{r.advice.steps.map((s) => <li key={s}>{s}</li>)}</ol><p className="mt-1">Who: {r.advice.who}. Check it worked: {r.advice.recheck}</p>{r.advice.guide && <p className="text-xs">{r.advice.guide}</p>}</>}
            </article>
          ))}
        </section>
      ))}
      {d.software && d.software.items.length > 0 && (
        <section className="mt-6"><h2 className="border-b border-ink pb-1 text-xl">Software we could see</h2><p className="mt-1 text-sm">{CAUTION}</p>
          {d.software.items.map((s) => <article key={s.id} className="mt-2"><p><strong>{s.name} {s.version}</strong> ({KIND[s.kind].toLowerCase()}): {stateLabel(s)}. {s.note}</p><p className="font-mono text-xs [overflow-wrap:anywhere]">{CONFIDENCE[s.confidence]}: {s.evidence[0]}{s.source && `. Compared with ${s.source.name}, ${nzDate(s.source.fetchedAt)}`}</p></article>)}
        </section>
      )}
      {d.news.related.length > 0 && <section className="mt-6"><h2 className="border-b border-ink pb-1 text-xl">Recent notices about that software</h2>{d.news.related.map((n) => <p key={n.url + n.title} className="mt-2">{nzDate(n.published)}, {n.source}: {n.title}{noticeLink(n) && <><br /><span className="text-xs [overflow-wrap:anywhere]">{noticeLink(n)}</span></>}</p>)}</section>}
      <p className="mt-6 border-t border-ink pt-2 text-sm">These checks cover public settings only. They don't prove a website or organisation is secure. General information, not professional advice. Something wrong with this report? Tell us: https://thecolab.ai/contact</p>
    </div>
  );
}
