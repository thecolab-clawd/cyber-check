import { ArrowLeft, Check, RotateCcw } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useCallback, useRef, useState } from "react";
import { plural } from "../lib/copy.ts";
import { Button, Card, cn } from "./ui.tsx";

const QUESTIONS: [string, string][] = [
  ["Do you use two-step login on email, banking and admin accounts?", "Turn on two-step login, starting with email. Whoever controls your email can reset most of your other passwords."],
  ["Are your important files backed up somewhere separate?", "Set up automatic backups, with at least one copy that isn't connected to your main system."],
  ["Have you tried restoring a backup in the last six months?", "Restore one file this week. A backup you've never tested might not work."],
  ["Do your computers, phones and website update automatically?", "Turn on automatic updates, and ask who looks after updates for your website and its plugins."],
  ["Do you close accounts when staff or volunteers leave?", "List who has access to what, then remove anyone who has left."],
  ["Do people use an everyday account, not an admin one, for daily work?", "Give people a normal account for daily work and keep admin accounts for changes only."],
  ["Does everyone use a password manager and a different password for each account?", "Choose one password manager for the whole team and move shared passwords into it first."],
  ["Do you phone a known number before paying a new or changed bank account?", "Make it a rule: never change bank details from an email alone. Call a number you already had."],
  ["Do all work devices lock themselves, and can you wipe a lost one?", "Turn on screen locks and the \"find my device\" feature on every phone and laptop used for work."],
  ["Do you know who to call, and what to do first, if you're hacked?", "Write one page: who decides, who to call, how to reach people if email is down. Print it."],
];
type Answer = "yes" | "no" | "unsure";
const LABEL: Record<Answer, string> = { yes: "Yes", no: "No", unsure: "Not sure" };

/** Answers live in this component only. Nothing is sent or stored. */
export function Questions() {
  const [answers, setAnswers] = useState<(Answer | null)[]>(() => QUESTIONS.map(() => null));
  const [at, setAt] = useState(0);
  // Runs when the new heading really appears, which is after the old question has slid away.
  const heading = useCallback((el: HTMLHeadingElement | null) => { if (el && moved.current) el.focus({ preventScroll: true }); }, []);
  const moved = useRef(false);
  const done = at >= QUESTIONS.length;
  const go = (n: number) => { moved.current = true; setAt(n); };
  const answer = (a: Answer | null) => { setAnswers((old) => old.with(at, a)); go(at + 1); };
  const todo = QUESTIONS.filter((_, i) => answers[i] === "no" || answers[i] === "unsure");
  const skipped = answers.filter((a) => a === null).length;

  return (
    <section id="questions" aria-labelledby="questions-title" className="screen relative z-10 bg-pale py-14 sm:py-24">
      <div className="shell grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:items-start lg:gap-20">
        <div>
          <h2 id="questions-title" className="text-4xl sm:text-6xl">Now the part we can't see.</h2>
          <p className="mt-6 max-w-md text-lg">Most trouble starts with passwords, updates and people being tricked. Ten quick questions turn that into a short to-do list.</p>
          <p className="mt-4 max-w-md font-medium text-ink">Your answers stay on this page. They're never sent to us, and they're gone when you close it.</p>
        </div>
        <Card className="relative min-h-[27rem] overflow-hidden p-6 sm:p-10">
          <div aria-hidden className="mb-8 flex gap-1.5">
            {QUESTIONS.map((_, i) => <span key={i} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", i === at ? "bg-sky" : answers[i] ? "bg-blue" : "bg-line")} />)}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <m.div key={at} initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }}>
              {!done ? (
                <>
                  <p aria-hidden className="text-sm font-semibold text-muted">Question {at + 1} of {QUESTIONS.length}</p>
                  <h3 ref={heading} tabIndex={-1} className="mt-3 min-h-[7.2rem] text-[1.75rem] leading-tight outline-none sm:text-[2.3rem]"><span className="sr-only">Question {at + 1} of {QUESTIONS.length}. </span>{QUESTIONS[at]![0]}</h3>
                  <div className="mt-6 grid gap-2.5 sm:grid-cols-3">
                    {(Object.keys(LABEL) as Answer[]).map((a) => (
                      <button key={a} onClick={() => answer(a)} aria-pressed={answers[at] === a}
                        className={cn("min-h-14 rounded-2xl text-lg font-semibold ring-1 transition active:scale-[.98]", answers[at] === a ? "bg-blue text-white ring-blue" : "bg-paper text-ink ring-line hover:bg-pale hover:ring-blue")}>{LABEL[a]}</button>
                    ))}
                  </div>
                  <div className="mt-6 flex justify-between text-base font-semibold text-blue">
                    <button onClick={() => go(at - 1)} disabled={at === 0} className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 disabled:opacity-0"><ArrowLeft aria-hidden className="size-4" />Back</button>
                    <button onClick={() => answer(null)} className="-mr-2 min-h-11 rounded-lg px-2">Skip this one</button>
                  </div>
                </>
              ) : (
                <>
                  <h3 ref={heading} tabIndex={-1} className="text-3xl outline-none sm:text-4xl">
                    {skipped === QUESTIONS.length ? "You skipped them all." : todo.length ? `Your list: ${plural(todo.length, "thing")} to do` : "Nothing to add from your answers."}
                  </h3>
                  {todo.length > 0 && <p className="mt-2">The most useful is first.</p>}
                  {todo.length === 0 && skipped < QUESTIONS.length && <p className="mt-3">Set a reminder to go through these again in six months.</p>}
                  <ol className="mt-5 space-y-3">
                    {todo.map(([q, action], i) => (
                      <li key={q} className="flex gap-4 rounded-2xl bg-paper p-4"><span className="font-serif text-2xl leading-none text-blue">{i + 1}</span><span className="text-ink">{action}</span></li>
                    ))}
                  </ol>
                  {skipped > 0 && skipped < QUESTIONS.length && <p className="mt-4 text-muted">You skipped {plural(skipped, "question")}.</p>}
                  {answers.some((a) => a === "yes") && <p className="mt-4 flex items-center gap-2 font-medium text-verified"><Check aria-hidden className="size-5" />{plural(answers.filter((a) => a === "yes").length, "thing")} already in place, going by your answers.</p>}
                  <Button kind="quiet" className="mt-7" onClick={() => { setAnswers(QUESTIONS.map(() => null)); go(0); }}><RotateCcw aria-hidden className="size-4" />Start again</Button>
                </>
              )}
            </m.div>
          </AnimatePresence>
        </Card>
      </div>
    </section>
  );
}
