import { ArrowDown, ArrowRight, Check, Play } from "lucide-react";
import { useInView } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Station } from "../scene.ts";
import { Button, cn } from "./ui.tsx";

export interface Config { mode: string; previewSites: string[]; screenshots?: boolean; alerts?: { version: string } | null }

/** "How it works" is part of the landing page, so it only appears there. */
export function Header({ home }: { home: boolean }) {
  return (
    <header className="screen shell relative z-20 flex items-center justify-between py-5">
      <a href="https://thecolab.ai/" className="block rounded-lg"><img src="/assets/logo-320.png" width="122" height="42" alt="The Colab" /></a>
      <nav aria-label="Main" className="flex items-center gap-1 text-[.95rem] font-medium text-ink sm:gap-2">
        {home && <a className="hidden rounded-full px-4 py-2.5 hover:bg-white sm:block" href="#how">How it works</a>}
        <a className="rounded-full px-4 py-2.5 hover:bg-white" href="#questions">Ten questions</a>
        <a className="hidden rounded-full px-4 py-2.5 hover:bg-white sm:block" href="https://thecolab.ai/for-good/">For Good</a>
      </nav>
    </header>
  );
}

export function CheckForm({ address, setAddress, allowed, setAllowed, onStart, onExample, error, config }: {
  address: string; setAddress: (s: string) => void; allowed: boolean; setAllowed: (on: boolean) => void; onStart: () => void; onExample?: () => void; error: string; config: Config | null;
}) {
  const [problem, setProblem] = useState<{ field: "address" | "permission"; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null), tick = useRef<HTMLInputElement>(null);
  const shown = problem?.text ?? error, wrongAddress = problem ? problem.field === "address" : error !== "";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!address.trim()) { setProblem({ field: "address", text: "Enter your website address first." }); return input.current?.focus(); }
    if (!/^\S+\.\S+$/.test(address.trim())) { setProblem({ field: "address", text: "That doesn't look like a website address. Try something like yourcharity.org.nz." }); return input.current?.focus(); }
    if (!allowed) { setProblem({ field: "permission", text: "Tick the box to confirm you have permission to check this address." }); return tick.current?.focus(); }
    setProblem(null);
    onStart();
  };
  return (
    <form onSubmit={submit} noValidate className="w-full">
      <div className="rounded-[1.75rem] bg-white p-2.5 shadow-lift ring-1 ring-line/70">
        <div className={cn("rounded-[1.25rem] bg-paper ring-1 transition-shadow has-[#address:focus-visible]:ring-3 has-[#address:focus-visible]:ring-blue", wrongAddress && shown ? "ring-2 ring-[#8C2F1B]" : "ring-line")}>
          <label htmlFor="address" className="block px-4 pt-2 text-[.8125rem] font-semibold text-muted">Your website address</label>
          <input ref={input} id="address" value={address} onChange={(e) => { setAddress(e.target.value); setProblem(null); }} type="text" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false}
            placeholder="yourcharity.org.nz" maxLength={500} aria-describedby="form-error" aria-invalid={(wrongAddress && shown !== "") || undefined}
            className="w-full bg-transparent px-4 pb-2 text-[1.35rem] font-medium text-ink outline-none placeholder:text-[#6B7683] focus-visible:shadow-none focus-visible:outline-none" />
        </div>
        <p id="form-error" role="alert" className={cn("px-3 text-base font-semibold text-[#8C2F1B]", shown && "pt-2.5")}>{shown}</p>
        <div className="flex flex-col gap-3 pt-3 sm:flex-row sm:items-center">
      <label className="flex min-h-11 flex-1 items-center gap-3 px-3 text-[.98rem] leading-snug text-ink">
        <span className="relative grid size-6 shrink-0 place-items-center">
          <input ref={tick} type="checkbox" checked={allowed} onChange={(e) => { setAllowed(e.target.checked); setProblem(null); }} aria-describedby="form-error" aria-invalid={problem?.field === "permission" || undefined}
            className="peer absolute inset-0 size-6 appearance-none rounded-lg border-2 border-[#7D8996] bg-white transition checked:border-blue checked:bg-blue" />
          <Check aria-hidden className="pointer-events-none relative size-4 text-white opacity-0 peer-checked:opacity-100" strokeWidth={3.5} />
        </span>
        <span>This is my organisation's address, or I have permission to check it.</span>
      </label>
          <Button type="submit" className="min-h-14 shrink-0 rounded-[1.25rem] px-7 text-lg">Check it<ArrowRight aria-hidden className="size-5" /></Button>
        </div>
      </div>
      {onExample && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 px-1">
          <Button type="button" kind="quiet" onClick={onExample}><Play aria-hidden className="size-4 fill-current" />Watch an example</Button>
          <p className="text-[.95rem] text-muted">Free. No sign-up. A check saves nothing.</p>
        </div>
      )}
      {config?.mode === "preview" && (
        <p className="mt-4 max-w-lg px-2 text-[.9rem] leading-snug text-muted"><strong className="font-semibold text-ink">Preview:</strong> email and domain checks work for any address. Website and software checks only run on {config.previewSites[0]} for now.</p>
      )}
    </form>
  );
}

export function Hero({ children, onSeen }: { children: ReactNode; onSeen: (s: Station) => void }) {
  const ref = useRef<HTMLElement>(null);
  const seen = useInView(ref, { amount: 0.55 });
  useEffect(() => { if (seen) onSeen("home"); }, [seen]);
  return (
    <section ref={ref} className="screen relative z-10 min-h-[calc(100svh-5.25rem)] pb-14 lg:flex lg:items-center lg:pb-16">
      <div className="shell">
        <div className="pt-[13.4rem] stubby:pt-[9.2rem] lg:max-w-[37rem] lg:pt-0">
          <h1 className="rise text-[clamp(2.1rem,9.6vw,5rem)] stubby:text-[1.9rem] lg:text-[clamp(3.4rem,5vw,4.9rem)]">See your website the way a stranger does.</h1>
          <p className="rise mt-3 max-w-lg text-[1.0625rem] leading-relaxed [animation-delay:.08s] sm:mt-4 sm:text-xl"><span className="stubby:hidden max-sm:hidden">We take a careful look from the outside at your email, website, domain and software. Then we tell you</span><span className="sm:hidden stubby:inline">We check your email, website, domain and software from the outside, then tell you</span>, in plain English, what to fix first.</p>
          <div className="rise mt-5 [animation-delay:.16s] sm:mt-6">{children}</div>
        </div>
      </div>
      <a href="#how" className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-muted hover:text-blue lg:flex">See what we look at<ArrowDown aria-hidden className="size-4" /></a>
    </section>
  );
}

const STEPS: { s: Station; name: string; title: string; text: string; points: string[] }[] = [
  { s: "email", name: "The letterbox", title: "Could someone send mail as you?", text: "Scammers love a trusted name. Three public settings help other mail systems spot a fake with your address on it.", points: ["Who's allowed to send as you", "What happens to fakes", "Whether your mail can be signed"] },
  { s: "website", name: "The front door", title: "Is the door shut properly?", text: "We open your homepage the way any visitor would and read the instructions it gives to browsers.", points: ["A secure connection, every time", "Protection from tampering and copycat frames", "Cookies and content kept secure"] },
  { s: "domain", name: "The signpost", title: "Can people trust the sign?", text: "Your domain points people to you. We check whether someone could quietly turn the sign around.", points: ["Tamper protection for your domain", "Who can issue certificates in your name"] },
  { s: "software", name: "The foundations", title: "What is it all built on?", text: "Old software is one of the most common ways in. If your homepage shows what it runs on, we compare the version with published release and support dates.", points: ["Website system, plugins and code libraries", "Whether each version still gets updates", "\"Version not visible\" when we can't tell"] },
  { s: "news", name: "The noticeboard", title: "What's been in the news?", text: "Recent alerts from New Zealand's National Cyber Security Centre and the makers of the software we find, with a link to each one.", points: ["Dated, from official sources", "Matched to what your site runs"] },
];

function Step({ step, i, onSeen }: { step: (typeof STEPS)[number]; i: number; onSeen: (s: Station) => void }) {
  const ref = useRef<HTMLLIElement>(null);
  const seen = useInView(ref, { margin: "-45% 0px -45% 0px" });
  useEffect(() => { if (seen) onSeen(step.s); }, [seen]);
  return (
    <li ref={ref} className="flex min-h-svh items-end pb-8 lg:items-center lg:pb-0">
      <m.div initial={{ opacity: 0, y: 36 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ amount: 0.35 }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
        className="w-full rounded-[1.75rem] bg-white p-6 shadow-lift sm:p-9 stubby:p-5 lg:w-[29rem]">
        <p className="kicker">{step.name}</p>
        <h3 className="mt-2 text-3xl sm:text-[2.6rem] stubby:text-2xl">{step.title}</h3>
        <p className="mt-3 sm:text-lg stubby:mt-2 stubby:text-[.95rem] stubby:leading-snug">{step.text}</p>
        <ul className="mt-5 space-y-2.5 stubby:hidden">
          {step.points.map((p) => <li key={p} className="flex gap-3 text-ink"><Check aria-hidden className="mt-1 size-5 shrink-0 text-blue" strokeWidth={2.4} />{p}</li>)}
        </ul>
        <div aria-hidden className="mt-7 flex gap-1.5 stubby:mt-4">{STEPS.map((_, k) => <span key={k} className={cn("h-1.5 rounded-full", k === i ? "w-8 bg-blue" : "w-1.5 bg-line")} />)}</div>
      </m.div>
    </li>
  );
}

export const Story = ({ onSeen }: { onSeen: (s: Station) => void }) => (
  <section id="how" aria-labelledby="how-title" className="screen relative z-10 scroll-mt-0">
    <div className="shell">
      <h2 id="how-title" className="sr-only">What we look at</h2>
      <ol>{STEPS.map((s, i) => <Step key={s.s} step={s} i={i} onSeen={onSeen} />)}</ol>
    </div>
  </section>
);

export function WeNever({ alerts }: { alerts: boolean }) {
  const never = ["Try passwords", "Scan for open ports", "Hunt for hidden pages", "Test for holes", "Tell anyone else what we found", alerts ? "Save an address, unless you ask for alerts" : "Save the address you checked"];
  return (
    <section className="screen relative z-10 bg-cream py-14 sm:py-24" aria-labelledby="never-title">
      <div className="shell">
        <div className="overflow-hidden rounded-[2rem] bg-night px-6 py-12 text-[#D5DBE1] sm:px-14 sm:py-16">
          <div className="grid gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
            <div>
              <h2 id="never-title" className="text-4xl text-cream sm:text-6xl">We look. We never touch.</h2>
              <p className="mt-6 max-w-md text-lg">Everything here is public: settings your domain publishes, and a few ordinary visits to your homepage and the pictures on it. Fixed rules decide each result, not AI.</p>
              <p className="mt-4 max-w-md text-lg">That has a limit. A clean result doesn't prove you're secure. It means these settings look right.</p>
            </div>
            <div>
              <h3 className="font-sans text-base font-semibold tracking-normal text-cream">Things we never do</h3>
              <ul className="mt-4 divide-y divide-white/12 border-y border-white/12">
                {never.map((n) => <li key={n} className="py-3.5 text-lg text-cream">{n}</li>)}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export const Footer = () => (
  <footer className="screen relative z-10 bg-night text-[#D5DBE1]">
    <div className="shell grid gap-10 py-14 sm:py-20 lg:grid-cols-[1fr_1.4fr]">
      <div>
        <img src="/assets/logo-light-320.png" width="137" height="47" alt="The Colab" />
        <p className="mt-5 max-w-xs">A For Good project, made for New Zealand charities and small businesses. Anyone can use it.</p>
      </div>
      <div>
        <p className="font-serif text-2xl leading-snug text-cream sm:text-3xl">Think you've been hacked? Don't wait for this check. Report it to <a className="text-[#9FDBFA] underline decoration-1 underline-offset-4" href="https://www.ncsc.govt.nz/">New Zealand's National Cyber Security Centre</a>.</p>
        <p className="mt-6 text-[.95rem]">This is general information, not professional security or legal advice.</p>
        <p className="mt-6 flex flex-wrap gap-x-6 gap-y-1 [&_a]:text-[#9FDBFA] [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:underline [&_a]:underline-offset-4"><a href="/privacy">Privacy</a><a href="https://github.com/thecolab-clawd/cyber-check">See the code</a><a href="https://thecolab.ai/contact">Contact</a></p>
      </div>
    </div>
  </footer>
);
