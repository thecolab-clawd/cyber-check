import { LIMITS, modeFrom, optedOut, PREVIEW_SITES, RULES_VERSION } from "./config.ts";
import type { ScanEvent } from "./checks/events.ts";
import { runChecks } from "./checks/run.ts";
import { isStale, loadFeeds, refreshAndSave } from "./feeds/store.ts";
import { Client, type FetchLike } from "./net/client.ts";
import { parseInput } from "./net/hostname.ts";
import { parseIPv6 } from "./net/ip.ts";

export interface Env {
  MODE?: string;
  LIMIT_CLIENT?: RateLimit;
  LIMIT_TARGET?: RateLimit;
  /** Public version data and advisory links. Never anything about a checked site. */
  FEEDS?: KVNamespace;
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

/** Checks in progress on this machine. A backstop for when many callers arrive at once. */
let running: number[] = [];

const busy = () => json({ error: "That's a lot of checks in a short time. Wait a minute, then try again." }, 429, { "retry-after": "60" });

type Later = (work: Promise<unknown>) => void;
const plainFetch: FetchLike = (u, i) => fetch(u, i);

export async function handle(request: Request, env: Env, fetcher: FetchLike = plainFetch, later: Later = () => {}): Promise<Response> {
  const mode = modeFrom(env.MODE);
  const path = new URL(request.url).pathname;

  if (path === "/api/config" && request.method === "GET") {
    // A backup for the timer in wrangler.jsonc. Never held up by it, and never in the middle of a check.
    if (env.FEEDS) later(loadFeeds(env.FEEDS).then((f) => (isStale(f, new Date()) ? refreshAndSave(env.FEEDS, fetcher, new Date()) : null)).catch(() => {}));
    return json({ mode, previewSites: mode === "preview" ? PREVIEW_SITES : [], rulesVersion: RULES_VERSION });
  }
  if (path !== "/api/check") return json({ error: "Not found." }, 404);
  if (request.method !== "POST") return json({ error: "Use POST." }, 405, { allow: "POST" });
  // Requiring JSON means another website can't make a visitor's browser start checks.
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) return json({ error: "Send JSON." }, 415);

  // Without limits the checker could be used to pester other sites, so it stays shut.
  if (!env.LIMIT_CLIENT || !env.LIMIT_TARGET) return json({ error: "The checker isn't available right now." }, 503);
  const caller = callerKey(request.headers.get("cf-connecting-ip"));
  if (!(await env.LIMIT_CLIENT.limit({ key: caller })).success) return busy();

  const text = await readSmallBody(request);
  if (text === null) return json({ error: "That's too long." }, 413);
  let body: { address?: unknown; permission?: unknown } | null;
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return json({ error: "Send JSON." }, 400);
  }
  if (typeof body !== "object" || body === null) return json({ error: "Send JSON." }, 400);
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
  const work = (async () => {
    try {
      const feeds = await loadFeeds(env.FEEDS).catch(() => null);
      const t0 = Date.now();
      const client = new Client(mode, fetcher, LIMITS.totalMs, (n) => send({ t: "request", ...n, ms: Date.now() - t0 }), gone.signal);
      const report = await runChecks(client, target.host, target.domain, { mode, shared: target.shared, feeds, emit: send });
      if (!report) send({ t: "error", error: "We couldn't find that domain. Check the spelling." });
    } catch {
      send({ t: "error", error: "Something went wrong at our end. Try again in a few minutes." });
    } finally {
      const i = running.indexOf(started);
      if (i >= 0) running.splice(i, 1);
      await writer.close().catch(() => {});
    }
  })();
  later(work);
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", ...HEADERS } });
}

export default {
  fetch: (request, env, ctx) => handle(request, env, plainFetch, (p) => ctx.waitUntil(p)),
  scheduled: (_event, env, ctx) => ctx.waitUntil(refreshAndSave(env.FEEDS, plainFetch, new Date())),
} satisfies ExportedHandler<Env>;
