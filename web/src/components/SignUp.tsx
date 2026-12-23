import { Check, Mail } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, cn } from "./ui.tsx";

export async function post(what: string, body: unknown): Promise<{ ok: boolean; body: any }> {
  try {
    const res = await fetch(`/api/alerts/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    return res.ok ? { ok: true, body: data } : { ok: false, body: { error: typeof data?.error === "string" ? data.error : "Something went wrong. Try again in a few minutes." } };
  } catch {
    return { ok: false, body: { error: "We couldn't reach the checker. Check your internet and try again." } };
  }
}

/**
 * Only shown when alerts are switched on. Its tick box is separate from the permission one, and starts empty.
 * If the words beside it change, change CONSENT_VERSION in src/alerts/settings.ts as well.
 */
export function SignUp({ host, domain, version }: { host: string; domain: string; version: string }) {
  const [email, setEmail] = useState(""), [yes, setYes] = useState(false), [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ field: "email" | "yes" | null; text: string } | null>(null);
  const [sent, setSent] = useState<{ dns: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null), tick = useRef<HTMLInputElement>(null);
  const next = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (sent) next.current?.focus(); }, [sent]);
  const at = email.trim().toLowerCase().split("@")[1] ?? "";
  const elsewhere = /\.[a-z]{2,}$/.test(at) && at !== domain;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setProblem({ field: "email", text: "Enter your email address." }); return input.current?.focus(); }
    if (!yes) { setProblem({ field: "yes", text: "Tick the box to say you want these emails." }); return tick.current?.focus(); }
    setProblem(null); setBusy(true);
    const r = await post("signup", { address: host, email: email.trim(), consent: true, version });
    setBusy(false);
    if (r.ok) setSent({ dns: r.body?.dns === true }); else setProblem({ field: null, text: r.body.error });
  };

  if (sent) return (
    <div className="max-w-2xl rounded-card bg-white p-6 shadow-card sm:p-9">
      <Mail aria-hidden className="size-8 text-blue" />
      <h3 ref={next} tabIndex={-1} className="mt-4 text-3xl outline-none">Check your inbox.</h3>
      <p className="mt-3 text-lg">If <b className="font-semibold text-ink [overflow-wrap:anywhere]">{email.trim()}</b> can get alerts, a link is on its way. Open it within 24 hours to turn them on.</p>
      {sent.dns && <p className="mt-3">That email doesn't show you look after {domain}, so the next step will ask you to add a DNS record as well.</p>}
      <p className="mt-3 text-[.95rem] text-muted">Nothing there after 10 minutes? Look in junk. We send at most two of these a day to one address.</p>
    </div>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr] lg:gap-12">
      <form onSubmit={submit} noValidate className="rounded-card bg-white p-5 shadow-card sm:p-8">
        <label htmlFor="alert-email" className="block font-semibold text-ink">Your email</label>
        <input ref={input} id="alert-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254} value={email} placeholder={`you@${domain}`}
          onChange={(e) => { setEmail(e.target.value); setProblem(null); }} aria-describedby="alert-hint alert-error" aria-invalid={problem?.field === "email" || undefined}
          className={cn("mt-2 min-h-14 w-full rounded-2xl bg-paper px-4 text-lg text-ink ring-1 placeholder:text-muted", problem?.field === "email" ? "ring-2 ring-[#8C2F1B]" : "ring-[#7D8996]")} />
        <p id="alert-hint" className="mt-2 text-[.95rem] text-muted">{elsewhere ? `That's not an address at ${domain}, so we'll also ask you to add a DNS record. It shows the domain is yours.` : `Use one that ends in @${domain} if you can. It's the quickest way to show the domain is yours.`}</p>
        <label className="mt-5 flex min-h-11 items-start gap-3 text-ink">
          <span className="relative mt-0.5 grid size-6 shrink-0 place-items-center">
            <input ref={tick} type="checkbox" checked={yes} onChange={(e) => { setYes(e.target.checked); setProblem(null); }} aria-describedby="alert-error" aria-invalid={problem?.field === "yes" || undefined}
              className="peer absolute inset-0 size-6 appearance-none rounded-lg border-2 border-[#7D8996] bg-white transition checked:border-blue checked:bg-blue" />
            <Check aria-hidden className="pointer-events-none relative size-4 text-white opacity-0 peer-checked:opacity-100" strokeWidth={3.5} />
          </span>
          <span>Save {host} and my email, check it about once a week, and email me if something new needs a look.</span>
        </label>
        <p id="alert-error" role="alert" className={cn("font-semibold text-[#8C2F1B]", problem && "pt-4 pb-1")}>{problem?.text}</p>
        <Button type="submit" disabled={busy} className="mt-5 min-h-14 w-full text-lg sm:w-auto">{busy ? "Sending" : "Email me the link"}</Button>
      </form>
      <ul className="space-y-4 self-center text-[1.02rem] [&>li]:flex [&>li]:gap-3">
        {["Only emails when there's something new to look at, plus a few about running your alerts. No newsletters and no selling.", "We check twice before we email, to avoid false alarms.", "Every alert email has a link that stops them and deletes your details.", "We ask every six months if you still want them."].map((x) => <li key={x}><Check aria-hidden className="mt-1 size-5 shrink-0 text-blue" strokeWidth={2.4} /><span>{x}</span></li>)}
        <li className="!block text-[.95rem] text-muted">What we keep, and for how long, is on the <a className="link" href="/privacy#alerts">privacy page</a>. A quiet inbox doesn't prove you're secure.</li>
      </ul>
    </div>
  );
}
