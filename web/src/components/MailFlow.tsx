import { CircleHelp, Inbox, Mail, RotateCcw, ShieldCheck, Trash2, Undo2, VenetianMask, X } from "lucide-react";
import * as m from "motion/react-m";
import { useState } from "react";
import type { Result } from "../../../src/checks/run.ts";
import { askedFor, mailEnd, type End } from "../lib/mail.ts";
import { Button, Card, cn } from "./ui.tsx";

const ENDS: Record<End, { label: string; Icon: typeof Inbox; line: string }> = {
  inbox: { label: "Probably delivered", Icon: Inbox, line: "Nothing asks other mail systems to stop it. Some will still catch it with their own filters, but you're relying on luck." },
  anyone: { label: "Could look genuine", Icon: Inbox, line: "Your sender list lets far too many senders through, so a fake can pass the first test and your DMARC policy may never apply. Fix the list first." },
  partly: { label: "Only sometimes stopped", Icon: CircleHelp, line: "Your settings ask other mail systems to act on some fakes, or only to test the rule. Some will still get through." },
  junk: { label: "Sent to junk", Icon: Trash2, line: "Your settings ask other mail systems to treat it as suspicious, so it should land in junk." },
  refused: { label: "Turned away", Icon: Undo2, line: "Your settings ask other mail systems to refuse it, so it shouldn't arrive at all." },
  unknown: { label: "We couldn't tell", Icon: CircleHelp, line: "We couldn't read the setting that decides this, so we won't guess." },
};

/** Follows one fake email through the three settings, using this report's real results. */
export function MailFlow({ results, reduced }: { results: Result[]; reduced: boolean }) {
  const get = (id: string) => results.find((r) => r.id === id);
  const [spf, dkim, dmarc] = [get("spf"), get("dkim"), get("dmarc")];
  const now = mailEnd(dmarc, spf);
  const [fixed, setFixed] = useState(false);
  const [run, setRun] = useState(0);
  const end = fixed ? "refused" : now;
  const E = ENDS[end];
  // The main address can be covered while subdomains are left open. Say so, because the picture only follows the main one.
  const gap = !fixed && (now === "junk" || now === "refused") && dmarc?.status === "fix" ? (dmarc.facts?.gap === "made-up" ? " Fakes using a made-up subdomain, such as accounts.yourdomain, aren't covered yet." : " Fakes using a subdomain, such as news.yourdomain, aren't covered yet.") : "";
  const gates = [
    { name: "Is the sender on your list?", code: "SPF", r: spf, bad: "Not on it" , none: "No working list", ok: fixed || spf?.status === "pass", open: !fixed && spf?.facts?.anyone },
    { name: "Is it signed by you?", code: "DKIM", r: dkim, bad: "Not signed with your key", none: "Not signed with your key", ok: true, open: false },
    { name: "What should happen to fakes?", code: "DMARC", r: dmarc, bad: fixed ? "Refuse it" : askedFor(dmarc), none: askedFor(dmarc), ok: end === "refused" || end === "junk", open: false },
  ];
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-4 p-5 sm:p-9 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-xl">
          <h3 className="text-2xl sm:text-4xl">Follow a fake email</h3>
          <p className="mt-2">If someone faked your exact address, this is what your settings ask the other mail system to do. It's an illustration. We don't send any email.</p>
        </div>
        <div role="group" aria-label="Which settings to show" className="flex w-fit shrink-0 rounded-full bg-cream p-1">
          {[false, true].map((v) => (
            <button key={String(v)} aria-pressed={fixed === v} onClick={() => { setFixed(v); setRun(run + 1); }} className={cn("min-h-11 rounded-full px-4 text-[.95rem] font-semibold transition", fixed === v ? "bg-white text-ink shadow-card" : "text-muted hover:text-ink")}>{v ? "Fully set up" : "Your settings"}</button>
          ))}
        </div>
      </div>
      <div className="relative bg-paper px-5 py-5 sm:px-9 sm:py-8" key={`${run}${fixed}`}>
        <ol className="relative grid gap-2 lg:grid-cols-[.8fr_1fr_1fr_1fr_.95fr] lg:gap-4">
          <li className="flex items-center gap-4 rounded-2xl bg-ink px-4 py-3 text-white lg:flex-col lg:items-start lg:justify-between lg:p-5">
            <span className="relative grid size-11 place-items-center rounded-xl bg-white/12"><Mail aria-hidden className="size-6" /><VenetianMask aria-hidden className="absolute -right-2 -top-2 size-6 rounded-full bg-sky p-1" /></span>
            <span className="text-[.95rem] font-medium leading-snug">A fake email with your name on it</span>
          </li>
          {gates.map((g, i) => (
            <m.li key={g.code} initial={reduced ? false : { opacity: 0.25, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.35 + i * 0.55, duration: 0.35 }} className="rounded-2xl bg-white px-4 py-3 shadow-card lg:p-5">
              <p className="font-medium leading-snug text-ink"><span className="mr-2 text-[.8125rem] font-semibold text-muted lg:block">{g.code}</span>{g.name}</p>
              <p className={cn("mt-1 flex items-center gap-2 text-[.95rem] lg:mt-3 font-semibold", g.ok ? "text-ink" : "text-blue")}>
                {!fixed && g.r?.status === "unconfirmed" && g.code !== "DKIM" ? <><CircleHelp aria-hidden className="size-4" />We couldn't tell</> : g.open ? <><CircleHelp aria-hidden className="size-4" />It could pass. The list lets far too many in</> : g.ok ? <>{g.code === "DMARC" ? <ShieldCheck aria-hidden className="size-4 text-verified" /> : <X aria-hidden className="size-4" strokeWidth={3} />}{g.bad}</> : <><CircleHelp aria-hidden className="size-4" />{g.none}</>}
              </p>
            </m.li>
          ))}
          <m.li initial={reduced ? false : { opacity: 0, scale: 0.9 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={{ delay: 2.05, type: "spring", stiffness: 300, damping: 20 }}
            className={cn("flex items-center gap-4 rounded-2xl p-4 lg:flex-col lg:items-start lg:justify-between lg:p-5", end === "inbox" || end === "anyone" ? "bg-blue text-white" : end === "unknown" ? "bg-[#ECEEF0] text-ink" : "bg-verified-pale text-verified")}>
            <E.Icon aria-hidden className="size-8" /><span className="text-lg font-semibold leading-tight">{E.label}</span>
          </m.li>
        </ol>
      </div>
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-9">
        <p className="flex max-w-2xl gap-3 text-ink" aria-live="polite"><ShieldCheck aria-hidden className="mt-0.5 size-6 shrink-0 text-blue" />{fixed && now !== "refused" ? "With all three set up and DMARC on \"reject\", other mail systems are asked to refuse it. Most big providers do."  : E.line + gap} It doesn't stop lookalike addresses.</p>
        <Button kind="quiet" className="shrink-0" onClick={() => setRun(run + 1)}><RotateCcw aria-hidden className="size-4" />Replay</Button>
      </div>
    </Card>
  );
}
