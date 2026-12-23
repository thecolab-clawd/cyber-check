import { StrictMode, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { post } from "./components/SignUp.tsx";
import { Button, cn } from "./components/ui.tsx";
import { nzDate } from "./lib/copy.ts";
import "./styles.css";

interface State { token: string; state: "dns" | "active"; paused: boolean; host: string; email: string; consentAt: number; domain: string; proof: "mailbox" | "dns" | null; lastLook: number | null; renewBy: number | null; askRenew: boolean; record?: { name: string; value: string }; expires?: number }
type Kind = "confirm" | "manage" | "renew" | "stop" | "block";

/** Links carry their secret after the #, which browsers never send to a server. */
function fromAddress(): { kind: Kind; token: string } | null {
  const m = /^#(confirm|manage|renew|stop|block)=([\w.%-]+)$/.exec(location.hash);
  return m ? { kind: m[1] as Kind, token: m[2]! } : null;
}
const date = (n: number) => nzDate(new Date(n).toISOString());

/** Nothing happens just because a link was opened. Email scanners open links too, so each one needs a press. */
const ASK: Record<Exclude<Kind, "manage">, { title: string; text: string; button: string; done: string; after: string }> = {
  confirm: { title: "Turn on your alerts?", text: "Press the button to confirm this is your email address.", button: "Yes, it was me", done: "", after: "" },
  renew: { title: "Do you still want these alerts?", text: "Keep them on for another six months if you still look after the domain. If you do nothing, we'll delete your details 30 days after we emailed you.", button: "Yes, keep them on", done: "", after: "" },
  stop: { title: "Stop your alerts?", text: "We'll stop checking and delete your email address and domain. Copies in our database backups go within 30 days.", button: "Stop and delete", done: "Done. Your details are deleted.", after: "You won't get any more alerts. Email that's already on its way could still arrive." },
  block: { title: "Block this email address?", text: "Nobody will be able to sign it up for cyber check alerts again. Any alerts it has now will stop.", button: "Block it", done: "Done. That address is blocked.", after: "We keep a scrambled fingerprint of it, so we can tell if someone tries again. We don't keep the address." },
};

function Copy({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="rounded-2xl bg-paper p-4 ring-1 ring-line">
      <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold text-muted">{label}</p>
        <button className="min-h-11 rounded-lg px-3 font-semibold text-blue" onClick={() => navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 2500); }, () => {})}>{done ? "Copied" : "Copy"}<span className="sr-only"> {label}</span></button></div>
      <p className="font-mono text-[.98rem] text-ink [overflow-wrap:anywhere]">{value}</p>
    </div>
  );
}

function Page() {
  const [link, setLink] = useState(fromAddress), [data, setData] = useState<State | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState<"stop" | "block" | null>(null), [note, setNote] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { const f = () => { setLink(fromAddress()); setData(null); setDone(null); setError(""); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const took = (r: { ok: boolean; body: any }) => {
    setBusy(false);
    if (!r.ok) return setError(r.body.error);
    setError("");
    if (r.body.state) {
      setData(r.body as State);
      // The one-time link is spent, so a reload shows the alerts instead of an error.
      history.replaceState(null, "", `#manage=${r.body.token}`);
    }
    return true;
  };
  const act = async (what: string, token: string) => { setBusy(true); setError(""); setNote(""); return took(await post(what, { token })); };
  useEffect(() => { if (link?.kind === "manage") void act("manage", link.token); }, [link]);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, [data?.state, done]);

  let heading = "This link isn't complete.", body: ReactNode = <p>Copy the whole link from the email and try again.</p>;
  if (done) {
    heading = ASK[done].done;
    body = <><p>{ASK[done].after}</p><p className="mt-7"><Button asChild kind="quiet"><a href="/">Back to the check</a></Button></p></>;
  } else if (data?.state === "dns" && data.record) {
    heading = "One more step.";
    body = (
      <>
        <p>Your email, <span className="[overflow-wrap:anywhere]">{data.email}</span>, is confirmed. Now show that you look after <b className="font-semibold text-ink">{data.domain}</b>, by adding this TXT record to its DNS settings. Whoever set up your domain or email will know where.</p>
        <div className="mt-5 space-y-3"><Copy label="Name" value={data.record.name} /><Copy label="Value" value={data.record.value} /></div>
        <p className="mt-4 text-[.95rem] text-muted">Some providers add your domain to the name for you. If so, enter only _colab-check. We've emailed you these details too. {data.paused ? "Alerts are switched off for now, so we aren't looking for it." : "We'll keep looking."} We delete the request on {date(data.expires!)} if we haven't found it.</p>
        <div className="mt-6 flex flex-wrap gap-3">{!data.paused && <Button disabled={busy} onClick={() => void act("verify", data.token)}>{busy ? "Looking" : "I've added it. Check now"}</Button>}<StopButton /></div>
      </>
    );
  } else if (data) {
    heading = `Alerts are ${data.paused ? "paused" : "on"} for ${data.host}.`;
    body = (
      <>
        <p>{data.paused ? "We've switched alerts off for everyone for now, so we aren't checking. If they're off for about two months, we delete your details." : "We look about once a week, and email you only if something new needs a look."}</p>
        <dl className="mt-6 divide-y divide-line border-y border-line [&>div]:flex [&>div]:flex-wrap [&>div]:justify-between [&>div]:gap-x-6 [&>div]:py-3 [&_dd]:font-semibold [&_dd]:text-ink">
          <div><dt>Emails go to</dt><dd className="[overflow-wrap:anywhere]">{data.email}</dd></div>
          <div><dt>You agreed on</dt><dd>{date(data.consentAt)}</dd></div>
          <div><dt>Last looked</dt><dd>{data.lastLook ? date(data.lastLook) : "Not yet. The first look is within a few hours"}</dd></div>
          <div><dt>How you showed it's yours</dt><dd>{data.proof === "dns" ? "A TXT record. Leave it in place" : "An email address at the domain"}</dd></div>
          {data.renewBy && <div><dt>{data.askRenew ? "Keep them on by" : "We'll ask if you still want these"}</dt><dd>{data.askRenew ? `${date(data.renewBy + 30 * 86400_000)}, using the link we emailed` : date(data.renewBy)}</dd></div>}
        </dl>
        <div className="mt-7 flex flex-wrap gap-3">
          <StopButton />
        </div>
        <p role="status" className={cn("font-semibold text-verified", note && "mt-4")}>{note}</p>
        <p className="mt-6 text-[.95rem] text-muted">This page's address works like a key to these alerts, so don't share it.</p>
      </>
    );
  } else if (link && link.kind !== "manage") {
    const a = ASK[link.kind], kind = link.kind;
    heading = a.title;
    body = <><p>{a.text}</p><Button className="mt-7" disabled={busy} onClick={async () => { if (await act(kind, link.token) && (kind === "stop" || kind === "block")) setDone(kind); else if (kind === "renew") setNote("Kept on for another six months."); }}>{busy ? "One moment" : a.button}</Button></>;
  } else if (link) {
    heading = error ? "We couldn't open this." : "Opening your alerts.";
    body = null;
  }
  function StopButton() {
    return <Button kind="quiet" disabled={busy} onClick={() => { location.hash = `#stop=${data!.token}`; }}>Stop and delete</Button>;
  }
  return (
    <>
      <header className="shell flex items-center justify-between py-5"><a href="/"><img src="/assets/logo-320.png" width="122" height="42" alt="The Colab" /></a><a href="/" className="link">Back to the check</a></header>
      <main className="shell max-w-2xl py-10 text-lg sm:py-20">
        <h1 ref={title} tabIndex={-1} className="mb-5 text-4xl outline-none [overflow-wrap:anywhere] sm:text-6xl">{heading}</h1>
        {body}
        <p role="alert" className={cn("font-semibold text-[#8C2F1B]", error && "mt-5")}>{error}</p>
        <p className="mt-12 text-[.95rem] text-muted"><a className="link" href="/privacy#alerts">What we keep</a> <span aria-hidden>·</span> <a className="link" href="https://thecolab.ai/contact">Contact us</a></p>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><Page /></StrictMode>);
