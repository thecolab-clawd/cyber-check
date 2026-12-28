import { describe, expect, it, vi } from "vitest";
import { LIMITS } from "../src/config.ts";
import { callerKey, handle, type Env } from "../src/index.ts";
import { world } from "./helpers.ts";

const allow = { limit: async () => ({ success: true }) } as RateLimit;
const deny = { limit: async () => ({ success: false }) } as RateLimit;
const env: Env = { MODE: "production", LIMIT_CLIENT: allow, LIMIT_TARGET: allow };
const post = (body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request("https://check.nz/api/check", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
const good = { address: "good.nz", permission: true };

const events = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
const report = async (res: Response) => (await events(res)).find((e) => e.t === "done")?.report;

describe("api", () => {
  it("returns a report and tells caches not to keep it", async () => {
    const res = await handle(post(good), env, world({}).fetcher);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect((await report(res)).results.length).toBe(17);
  });
  it.each([
    ["no permission", { address: "good.nz" }, 400], ["permission as text", { address: "good.nz", permission: "true" }, 400],
    ["private name", { address: "localhost", permission: true }, 400], ["bad JSON", "{", 400], ["null", "null", 400],
    ["huge body", { address: "a".repeat(5000), permission: true }, 413],
  ])("refuses %s without any outgoing request", async (_, body, status) => {
    const w = world({});
    expect((await handle(post(body), env, w.fetcher)).status).toBe(status);
    expect([...w.looked, ...w.visited]).toEqual([]);
  });
  it("refuses a form post from another site", async () => expect((await handle(post(good, { "content-type": "text/plain" }), env)).status).toBe(415));
  it("limits by caller and by domain", async () => {
    expect((await handle(post(good), { ...env, LIMIT_CLIENT: deny })).status).toBe(429);
    expect((await handle(post(good), { ...env, LIMIT_TARGET: deny })).status).toBe(429);
  });
  it("skips the domain limit only for our own site in preview", async () => {
    const shut = { ...env, LIMIT_TARGET: deny };
    const status = async (address: string, MODE: string) => (await handle(post({ address, permission: true }), { ...shut, MODE }, world({}).fetcher)).status;
    expect(await status("thecolab.ai", "preview")).toBe(200);
    expect(await status("good.nz", "preview")).toBe(429);
    expect(await status("thecolab.ai", "production")).toBe(429);
  });
  it("stops asking other servers when the visitor leaves", async () => {
    const signals: AbortSignal[] = [];
    const never = (_: string, init: RequestInit) => new Promise<Response>((_ok, no) => { signals.push(init.signal!); init.signal!.addEventListener("abort", () => no(new Error("stopped"))); });
    let work: Promise<unknown> = Promise.resolve();
    const res = await handle(post(good), env, never, (p) => { work = p; });
    const reader = res.body!.getReader();
    await reader.read(); // the first request has started
    await reader.cancel();
    await work;
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((x) => x.aborted)).toBe(true);
  });
  it("stays shut if the limits aren't set up", async () => expect((await handle(post(good), { MODE: "production" })).status).toBe(503));
  it("treats one IPv6 network as one caller", () => {
    expect(callerKey("2606:4700:1:2::1")).toBe(callerKey("2606:4700:1:2:ffff::9"));
    expect(callerKey("2606:4700:1:3::1")).not.toBe(callerKey("2606:4700:1:2::1"));
    expect(callerKey("8.8.8.8")).toBe("8.8.8.8");
  });
  it("says so when a domain doesn't exist", async () => {
    const res = await handle(post(good), env, world({ "good.nz SOA": "nxdomain" }).fetcher);
    expect((await events(res)).at(-1)).toEqual({ t: "error", error: "We couldn't find that domain. Check the spelling." });
  });
  it("frees up places held by checks that never finished", async () => {
    vi.useFakeTimers();
    try {
      const stuck = () => new Promise<Response>(() => {});
      await vi.advanceTimersByTimeAsync(LIMITS.totalMs + LIMITS.screenMs + 6000);
      for (let i = 0; i < LIMITS.checksAtOnce; i++) void handle(post(good), env, stuck);
      await vi.advanceTimersByTimeAsync(10);
      expect((await handle(post(good), env, world({}).fetcher)).status).toBe(429);
      vi.setSystemTime(Date.now() + LIMITS.totalMs + LIMITS.screenMs + 6000);
      expect((await handle(post(good), env, world({}).fetcher)).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
  it("sends the plan first, then real requests and results, then the report, with only pictures after it", async () => {
    const all = await events(await handle(post(good), env, world({ "good.nz A": ["93.184.216.34"] }, { "https://good.nz/": { headers: { "content-type": "text/html" }, body: "<p>x" } }).fetcher));
    expect(all.findIndex((e) => e.t === "plan")).toBeLessThan(all.findIndex((e) => e.t === "result"));
    const after = all.slice(all.findIndex((e) => e.t === "done") + 1);
    expect(after.every((e) => e.t === "picture" || e.kind === "picture" || e.kind === "dns")).toBe(true);
    const sent = all.filter((e) => e.t === "result").map((e) => e.result.id);
    expect(new Set(sent).size).toBe(17);
    expect(sent.length).toBe(17);
    const started = all.filter((e) => e.t === "request" && e.state === "start").map((e) => e.n);
    const ended = all.filter((e) => e.t === "request" && e.state !== "start").map((e) => e.n);
    expect([...ended].sort()).toEqual([...started].sort());
  });
  it("sends nothing from the page except its title", async () => {
    const secret = "Jane Citizen 021 555 0199";
    const text = await (await handle(post(good), env, world({ "good.nz A": ["93.184.216.34"] }, { "https://good.nz/": { headers: { "content-type": "text/html" }, body: `<title>Good Trust</title><p>${secret}</p><img alt="${secret}" src="/a.png">` } }).fetcher)).text();
    expect(text).not.toContain("Jane");
    expect(text).toContain("Good Trust");
  });
  it("only accepts POST", async () => expect((await handle(new Request("https://check.nz/api/check"), env)).status).toBe(405));
  it("is a preview when the mode is missing", async () => {
    const res = await handle(new Request("https://check.nz/api/config"), {});
    expect(((await res.json()) as any).mode).toBe("preview");
  });
});
