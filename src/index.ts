import { LIMITS, modeFrom, optedOut, PREVIEW_SITES, RULES_VERSION } from "./config.ts";
import { Alerts, type Answer } from "./alerts/service.ts";
import { ALERTS_CRON, alertsReady, alertsSetUp, CONSENT_VERSION, type AlertsEnv } from "./alerts/settings.ts";
import type { ScanEvent } from "./checks/events.ts";
import { runChecks } from "./checks/run.ts";
import { isStale, loadFeeds, refreshAndSave } from "./feeds/store.ts";
import { Client, type FetchLike } from "./net/client.ts";
import { sendPictures, type PictureJob } from "./site/pictures.ts";
import type { ScreenBrowser } from "./site/screen.ts";
import { parseInput } from "./net/hostname.ts";
import { parseIPv6 } from "./net/ip.ts";

export interface Env extends AlertsEnv {
  MODE?: string;
  LIMIT_CLIENT?: RateLimit;
  LIMIT_TARGET?: RateLimit;
  /** Public version data and advisory links. Never anything about a checked site. */
  FEEDS?: KVNamespace;
  /** "on" shows a picture of the homepage during a check. Needs BROWSER as well. See docs/deploy.md. */
  SCREENSHOTS?: string;
  BROWSER?: ScreenBrowser;
}

const HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "referrer-policy": "no-referrer",
  "strict-transport-security": "max-age=31536000",
};
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...HEADERS, ...extra } });

async function readSmallBody(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > LIMITS.bodyBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** One IPv6 connection usually controls a whole /64, so that counts as one caller. */
export function callerKey(address: string | null): string {
  if (!address) return "unknown";
  const groups = address.includes(":") ? parseIPv6(address) : null;
  return groups ? groups.slice(0, 4).map((g) => g.toString(16)).join(":") : address;
}

/** Reads a small JSON object, or says why not. */
async function readJson(request: Request): Promise<Record<string, unknown> | Response> {
  // Requiring JSON means another website can't make a visitor's browser start checks or sign-ups.
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) return json({ error: "Send JSON." }, 415);
  const text = await readSmallBody(request);
  if (text === null) return json({ error: "That's too long." }, 413);
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body === "object" && body !== null && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch { /* falls through */ }
  return json({ error: "Send JSON." }, 400);
}

const ACTIONS = ["confirm", "manage", "verify", "renew", "stop", "block"] as const;

/** What people who signed up can still do if alerts are switched off later. */
const ALWAYS = ["manage", "renew", "stop", "block"];

/** Everything under /api/alerts/. */
async function alerts(request: Request, env: Env, fetcher: FetchLike, later: Later, now: () => number): Promise<Response> {
  const url = new URL(request.url), what = url.pathname.slice("/api/alerts/".length);
  const on = ALWAYS.includes(what) ? alertsSetUp(env) : alertsReady(env);
  if (!on || !env.LIMIT_CLIENT) return json({ error: "Not found." }, 404);
  const service = await Alerts.open({ on, mode: modeFrom(env.MODE), fetcher, feeds: env.FEEDS, now, paused: !alertsReady(env) });
  const reply = (a: Answer) => json(a.body, a.status);
  try {
    // The unsubscribe button built into email apps. It posts a form, and some open the link instead.
    if (what === "stop" && url.searchParams.has("t")) {
      const t = url.searchParams.get("t")!;
      if (request.method === "GET") return new Response(null, { status: 303, headers: { ...HEADERS, location: `${on.origin}/alerts#stop=${encodeURIComponent(t)}` } });
      if (request.method === "POST") return reply(await service.stop(t));
    }
    if (request.method !== "POST") return json({ error: "Use POST." }, 405, { allow: "POST" });
    const caller = callerKey(request.headers.get("cf-connecting-ip"));
    if (!(await env.LIMIT_CLIENT.limit({ key: `alerts:${caller}` })).success) return busy();
    const body = await readJson(request);
    if (body instanceof Response) return body;
    if (what === "signup") {
      const { answer, work } = service.signup(body, caller);
      if (work) later(work().catch(() => {}));
      return reply(answer);
    }
    const action = ACTIONS.find((a) => a === what);
    return action ? reply(await service[action](body.token)) : json({ error: "Not found." }, 404);
  } catch {
    return json({ error: "Something went wrong at our end. Try again in a few minutes." }, 500);
  }
}

/** Checks in progress on this machine. A backstop for when many callers arrive at once. */
let running: number[] = [];
/** The same for homepage pictures, so a slow one never takes a place from somebody's check. */
let taking: number[] = [];
const without = (list: number[], one: number) => { const i = list.indexOf(one); if (i >= 0) list.splice(i, 1); };

const busy = () => json({ error: "That's a lot of checks in a short time. Wait a minute, then try again." }, 429, { "retry-after": "60" });

type Later = (work: Promise<unknown>) => void;
const plainFetch: FetchLike = (u, i) => fetch(u, i);

export async function handle(request: Request, env: Env, fetcher: FetchLike = plainFetch, later: Later = () => {}, now: () => number = Date.now): Promise<Response> {
  const mode = modeFrom(env.MODE);
  const path = new URL(request.url).pathname;

  if (path === "/api/config" && request.method === "GET") {
    // A backup for the timer in wrangler.jsonc. Never held up by it, and never in the middle of a check.
    if (env.FEEDS) later(loadFeeds(env.FEEDS).then((f) => (isStale(f, new Date()) ? refreshAndSave(env.FEEDS, fetcher, new Date()) : null)).catch(() => {}));
    return json({ mode, previewSites: mode === "preview" ? PREVIEW_SITES : [], rulesVersion: RULES_VERSION, screenshots: env.SCREENSHOTS === "on" && !!env.BROWSER, alerts: alertsReady(env) ? { version: CONSENT_VERSION } : null });
  }
  if (path.startsWith("/api/alerts/")) return alerts(request, env, fetcher, later, now);
  if (path !== "/api/check") return json({ error: "Not found." }, 404);
  if (request.method !== "POST") return json({ error: "Use POST." }, 405, { allow: "POST" });
  // Without limits the checker could be used to pester other sites, so it stays shut.
  if (!env.LIMIT_CLIENT || !env.LIMIT_TARGET) return json({ error: "The checker isn't available right now." }, 503);
  const caller = callerKey(request.headers.get("cf-connecting-ip"));
  if (!(await env.LIMIT_CLIENT.limit({ key: caller })).success) return busy();

  const body = await readJson(request);
  if (body instanceof Response) return body;
  const target = parseInput(body.address);
  if (!target.ok) return json({ error: target.reason }, 400);
  if (optedOut(target.host)) return json({ error: "The owner of this address has asked us not to check it." }, 403);
  if (body.permission !== true) {
    return json({ error: "Tick the box to confirm this is your organisation's address, or that you have permission to check it." }, 400);
  }
  // This limit protects other people's sites. In preview the only site we open is our own, so it doesn't need it.
  const ours = mode === "preview" && PREVIEW_SITES.includes(target.host);
  if (!ours && !(await env.LIMIT_TARGET.limit({ key: target.domain })).success) return busy();

  // Kept as start times, because a check may never finish if the visitor leaves.
  const started = Date.now();
  running = running.filter((t) => started - t < LIMITS.totalMs + 5000);
  if (running.length >= LIMITS.checksAtOnce) return busy();
  running.push(started);

  // One JSON object per line, sent as each thing really happens.
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  const gone = new AbortController();
  writer.closed.catch(() => gone.abort());
  const send = (e: ScanEvent) => void writer.write(encoder.encode(`${JSON.stringify(e)}\n`)).catch(() => {});
  let finished = false, taken = 0;
  const work = (async () => {
    try {
      const feeds = await loadFeeds(env.FEEDS).catch(() => null);
      const t0 = Date.now();
      const client = new Client(mode, fetcher, LIMITS.totalMs, (n) => send({ t: "request", ...n, ms: Date.now() - t0 }), gone.signal);
      let job: PictureJob | null = null as PictureJob | null;
      const report = await runChecks(client, target.host, target.domain, { mode, shared: target.shared, feeds, emit: send, seen: (j) => { job = j; } });
      if (!report) send({ t: "error", error: "We couldn't find that domain. Check the spelling." });
      else if (job) {
        finished = true;
        without(running, started); // the check is done, so the next person can start
        const at = Date.now();
        taking = taking.filter((t) => at - t < LIMITS.totalMs + LIMITS.screenMs);
        const browser = env.SCREENSHOTS === "on" && taking.length < LIMITS.screensAtOnce ? env.BROWSER : undefined;
        if (browser) { taking.push(at); taken = at; }
        await sendPictures(client, job, { ...(browser ? { browser } : {}), preview: mode === "preview", emit: send, since: t0, gone: gone.signal });
      }
    } catch {
      if (!finished) send({ t: "error", error: "Something went wrong at our end. Try again in a few minutes." });
    } finally {
      if (!finished) without(running, started);
      without(taking, taken);
      await writer.close().catch(() => {});
    }
  })();
  later(work);
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", ...HEADERS } });
}

export async function runAlerts(env: Env, fetcher: FetchLike, now: () => number = Date.now) {
  const on = alertsSetUp(env);
  if (!on) return null;
  const service = await Alerts.open({ on, mode: modeFrom(env.MODE), fetcher, feeds: env.FEEDS, now });
  if (alertsReady(env)) return service.run();
  await service.tidy();
  return null;
}

export default {
  fetch: (request, env, ctx) => handle(request, env, plainFetch, (p) => ctx.waitUntil(p)),
  scheduled: (event, env, ctx) => ctx.waitUntil(event.cron === ALERTS_CRON ? runAlerts(env, plainFetch) : refreshAndSave(env.FEEDS, plainFetch, new Date())),
} satisfies ExportedHandler<Env>;
