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

describe("api", () => {
  it("returns a report and tells caches not to keep it", async () => {
    const res = await handle(post(good), env, world({}).fetcher);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(((await res.json()) as any).results.length).toBe(13);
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
  it("stays shut if the limits aren't set up", async () => expect((await handle(post(good), { MODE: "production" })).status).toBe(503));
  it("treats one IPv6 network as one caller", () => {
    expect(callerKey("2606:4700:1:2::1")).toBe(callerKey("2606:4700:1:2:ffff::9"));
    expect(callerKey("2606:4700:1:3::1")).not.toBe(callerKey("2606:4700:1:2::1"));
    expect(callerKey("8.8.8.8")).toBe("8.8.8.8");
  });
  it("says so when a domain doesn't exist", async () => {
    const res = await handle(post(good), env, world({ "good.nz SOA": "nxdomain" }).fetcher);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("couldn't find that domain");
  });
  it("frees up places held by checks that never finished", async () => {
    vi.useFakeTimers();
    try {
      const stuck = () => new Promise<Response>(() => {});
      for (let i = 0; i < LIMITS.checksAtOnce; i++) void handle(post(good), env, stuck);
      await vi.advanceTimersByTimeAsync(10);
      expect((await handle(post(good), env, world({}).fetcher)).status).toBe(429);
      vi.setSystemTime(Date.now() + LIMITS.totalMs + 6000);
      expect((await handle(post(good), env, world({}).fetcher)).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
  it("only accepts POST", async () => expect((await handle(new Request("https://check.nz/api/check"), env)).status).toBe(405));
  it("is a preview when the mode is missing", async () => {
    const res = await handle(new Request("https://check.nz/api/config"), {});
    expect(((await res.json()) as any).mode).toBe("preview");
  });
});
