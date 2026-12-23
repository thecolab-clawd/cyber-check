import type { ScanEvent } from "../../../src/checks/events.ts";
import type { Report, Result } from "../../../src/checks/run.ts";
import { develop, type Shot, type Shots } from "./pictures.ts";
import type { CheckId } from "../../../src/checks/types.ts";

type Plan = Extract<ScanEvent, { t: "plan" }>;
export type RequestLine = Extract<ScanEvent, { t: "request" }>;

/** Turns the event stream into things the animation can wait for. Nothing moves until the real event has arrived. */
export class Feed {
  plan = later<Plan>();
  software = later<Extract<ScanEvent, { t: "software" }>["software"] | null>();
  news = later<Extract<ScanEvent, { t: "news" }>["news"] | null>();
  done = later<Report>();
  private readonly results = new Map<CheckId, Later<Result>>();
  requests: RequestLine[] = [];
  /** What the site calls itself and looks like. Extras: nothing ever waits for these. */
  site: { name: string | null; title: string | null } | null = null;
  shots: Shots = {};
  /** What the 3D scene is already showing. */
  up: { logo?: Shot; page?: Shot } = {};
  private closed = false;
  private checked = false;
  /** Real time taken, in milliseconds. */
  took = 0;

  constructor(private readonly changed: () => void) {
    // Nobody may be waiting for some of these when a check fails.
    for (const l of [this.plan, this.software, this.news, this.done]) l.promise.catch(() => {});
  }

  result(id: CheckId): Later<Result> {
    let l = this.results.get(id);
    if (!l) { l = later<Result>(); l.promise.catch(() => {}); this.results.set(id, l); }
    return l;
  }

  push(e: ScanEvent) {
    // Pictures can still be on their way after the report, and they aren't part of the checking.
    if ("ms" in e && !this.checked) this.took = Math.max(this.took, e.ms);
    if (e.t === "done") this.checked = true;
    switch (e.t) {
      case "plan": this.plan.resolve(e); if (!e.softwareRuns) this.software.resolve(null); break;
      case "request": {
        const i = this.requests.findIndex((r) => r.n === e.n);
        if (i < 0) this.requests = [...this.requests, e]; else this.requests = this.requests.with(i, e);
        break;
      }
      case "site": this.site = { name: e.name, title: e.title }; break;
      case "picture": void develop(e).then((s) => this.add(s)); break;
      case "result": this.result(e.result.id).resolve(e.result); break;
      case "software": this.software.resolve(e.software); break;
      case "news": this.news.resolve(e.news); break;
      case "done": this.done.resolve(e.report); break;
      case "error": this.fail(new Error(e.error)); break;
    }
    this.changed();
  }

  private add(s: Shot | null) {
    if (!s) return;
    if (this.closed) return URL.revokeObjectURL(s.url);
    this.shots = { ...this.shots, [s.kind]: s };
    this.changed();
  }
  /** Lets go of the pictures when another check starts or the page goes back to the beginning. */
  close() {
    this.closed = true;
    for (const s of Object.values(this.shots)) URL.revokeObjectURL(s.url);
    this.shots = {};
  }

  fail(e: Error) {
    for (const l of [this.plan, this.software, this.news, this.done, ...this.results.values()]) l.reject(e);
    // Anything asked for after this has to fail as well, or it would wait for ever.
    this.result = () => { const l = later<Result>(); l.promise.catch(() => {}); l.reject(e); return l; };
    this.changed();
  }
}

interface Later<T> { promise: Promise<T>; resolve: (v: T) => void; reject: (e: Error) => void }
const later = <T,>(): Later<T> => {
  let resolve!: (v: T) => void, reject!: (e: Error) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
};

const LOST = "We lost the connection to the checker. Check your internet and try again.";

/** Reads one JSON object per line as they arrive. */
export async function runLive(address: string, feed: Feed, signal: AbortSignal): Promise<void> {
  let finished = false;
  try {
    const res = await fetch("/api/check", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address, permission: true }), signal,
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
      return feed.fail(new Error(typeof body?.error === "string" ? body.error : "The checker isn't available right now. Try again in a few minutes."));
    }
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (rest + value).split("\n");
      rest = lines.pop()!;
      for (const line of lines) {
        if (!line) continue;
        const e = JSON.parse(line) as ScanEvent;
        if (e.t === "done" || e.t === "error") finished = true;
        feed.push(e);
      }
    }
    if (!finished) feed.fail(new Error(LOST));
  } catch {
    if (!finished) feed.fail(new Error(LOST));
  }
}

/** The example is a recording of the real rules run against a made-up organisation. See scripts/make-example.ts. */
export async function runExample(feed: Feed, signal: AbortSignal): Promise<void> {
  try {
    const res = await fetch("/example.json", { signal });
    if (!res.ok) throw new Error();
    for (const e of (await res.json()) as ScanEvent[]) feed.push(e);
  } catch {
    feed.fail(new Error("We couldn't load the example. Try again in a moment."));
  }
}
