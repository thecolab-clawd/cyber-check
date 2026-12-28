import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import example from "../web/public/example.json" with { type: "json" };
import type { ScanEvent } from "../src/checks/events.ts";
import { direct, hang, PACE, type Shown } from "../web/src/lib/director.ts";
import type { Shot, Shots } from "../web/src/lib/pictures.ts";
import { Feed } from "../web/src/lib/scan.ts";
import { createTweens } from "../web/src/lib/tween.ts";
import type { Diorama } from "../web/src/scene.ts";

const events = example as unknown as ScanEvent[];
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** How long each of the scene's moves takes at its own speed, at the most, in seconds. */
const MOVES: Record<string, number> = { go: 1.4, sweep: 1.35, mark: 0.55, letters: 2.5, door: 1.2, windows: 1.1, seal: 0.55, lift: 2.8, lower: 0.8, pin: 0.95, finish: 1.5, front: 1, board: 0.75, logo: 0.6 };
/** A scene that never draws a frame, which is as slow as a device can get. */
function stage(still = false) {
  const tweens = createTweens(() => {}), called: string[] = [], state = { hurry: still };
  const scene = new Proxy({}, { get: (_, k: string) => (k === "address" ? () => {} : k === "pace" ? tweens.pace : () => { called.push(k); return state.hurry ? Promise.resolve() : tweens.add(MOVES[k]!, () => {}); }) }) as Diorama;
  return { scene, called, skip() { state.hurry = true; tweens.finishAll(); } };
}
function run(o: { scene?: Diorama | null; reduced?: boolean; feed?: Feed } = {}) {
  const feed = o.feed ?? new Feed(() => {}), control = new AbortController(), log: Partial<Shown>[] = [], state = { skipped: false, ms: null as number | null, error: null as unknown };
  const from = performance.now();
  void direct({ feed, scene: () => o.scene ?? null, show: (s) => log.push(s), skipped: () => state.skipped, reduced: o.reduced ?? false, signal: control.signal })
    .then(() => { state.ms = performance.now() - from; }, (e) => { state.error = e; });
  return { feed, control, log, state, captions: () => log.flatMap((s) => s.caption ?? []) };
}
const send = (feed: Feed, list = events) => list.forEach((e) => feed.push(e));

describe("how long the show takes", () => {
  it("is about 15 seconds, even when nothing is drawn", async () => {
    const r = run({ scene: stage().scene });
    send(r.feed);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(r.state.ms).toBeGreaterThan(12_000);
    expect(r.state.ms).toBeLessThan(17_500);
  });
  it("stays under 20 seconds when everything needs fixing", async () => {
    const r = run({ scene: stage().scene });
    send(r.feed, events.map((e) => (e.t === "result" && e.result.id !== "mx" ? { ...e, result: { ...e.result, status: "fix", priority: "high" } } : e)));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(r.state.ms).toBeLessThan(20_000);
  });
  it("is quicker with less to watch, but still gives the words some time", async () => {
    for (const o of [{ scene: null }, { scene: stage(true).scene, reduced: true }]) {
      const r = run(o);
      send(r.feed);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(r.state.ms).toBeGreaterThan(5_000);
      expect(r.state.ms).toBeLessThan(12_000);
    }
  });
});

describe("waiting, skipping and stopping", () => {
  it("shows only what has arrived, and says when an answer is slow", async () => {
    const r = run({ scene: stage().scene }), first = events.findIndex((e) => e.t === "result");
    send(r.feed, events.slice(0, first + 1));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(Math.max(...r.log.map((s) => s.revealed?.size ?? 0))).toBeLessThanOrEqual(1);
    expect(r.captions().at(-1)).toContain("Still waiting");
    expect(r.state.ms).toBeNull();
    send(r.feed, events.slice(first + 1));
    await vi.advanceTimersByTimeAsync(100);
    expect(r.captions().at(-1)).not.toContain("Still waiting");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(r.state.ms).toBeLessThan(40_000);
  });
  it("says so when nothing arrives at all, then fails with the reason", async () => {
    const r = run();
    await vi.advanceTimersByTimeAsync(3000);
    expect(r.captions().at(-1)).toContain("Still waiting");
    r.feed.fail(new Error("Lost"));
    await vi.advanceTimersByTimeAsync(10);
    expect(r.state.error).toMatchObject({ message: "Lost" });
  });
  it("skips to the end with every result shown", async () => {
    const s = stage(), r = run({ scene: s.scene });
    send(r.feed);
    await vi.advanceTimersByTimeAsync(2000);
    r.state.skipped = true;
    s.skip();
    await vi.advanceTimersByTimeAsync(1000);
    expect(r.state.ms).toBeLessThan(3000);
    const all = events.filter((e) => e.t === "result").length;
    expect(r.log.filter((x) => x.revealed).at(-1)!.revealed!.size).toBe(all);
  });
  it("leaves the scene alone once stopped", async () => {
    const s = stage(), r = run({ scene: s.scene });
    send(r.feed);
    await vi.advanceTimersByTimeAsync(3000);
    r.control.abort();
    const before = s.called.length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.called).toHaveLength(before);
    expect(r.state.error).toMatchObject({ name: "AbortError" });
  });
});

describe("the site's own pictures", () => {
  // Drawing them needs a real browser, so these are stand-ins.
  const shot = (kind: Shot["kind"]): Shot => ({ kind, canvas: {} as HTMLCanvasElement, url: `blob:${kind}`, w: 640, h: 400, back: "white", sure: true });
  const both: Shots = { logo: shot("logo"), screen: shot("screen") };
  const PICS = ["front", "board", "logo"];
  const hung = (called: string[]) => called.filter((k) => PICS.includes(k));

  it("go up once each and add less than two seconds to the scan", async () => {
    const s = stage(), r = run({ scene: s.scene });
    r.feed.shots = both;
    send(r.feed);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(r.state.ms).toBeLessThan(18_500);
    expect(hung(s.called)).toEqual(["front", "board", "front", "logo"]);
    expect(r.captions()).toContain("Here's the page our browser saw");
    expect(r.captions()).toContain("The site's logo goes up over the door");
  });
  it("move at the scan's pace, so a slow device doesn't take longer", async () => {
    const time = async (shots: Shots) => { const r = run({ scene: stage().scene }); r.feed.shots = shots; send(r.feed); await vi.advanceTimersByTimeAsync(30_000); return r.state.ms!; };
    expect(await time(both) - await time({})).toBeLessThan(2000);
  });
  it("swap a late logo for the icon without acting it out again", async () => {
    const s = stage(), r = run({ scene: s.scene });
    r.feed.shots = { icon: shot("icon") };
    send(r.feed);
    await vi.advanceTimersByTimeAsync(3000);
    r.feed.shots = { icon: shot("icon"), ...both };
    await vi.advanceTimersByTimeAsync(30_000);
    expect(hung(s.called)).toEqual(["front", "logo", "logo", "front", "board"]);
    expect(r.state.ms).toBeLessThan(18_500);
  });
  it("never hold anything up when they don't come", async () => {
    const s = stage(), r = run({ scene: s.scene });
    send(r.feed);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(r.state.ms).toBeLessThan(17_500);
    expect(hung(s.called)).toEqual([]);
  });
  it("wait for the results when they come too late for the scan", async () => {
    const s = stage(), r = run({ scene: s.scene });
    send(r.feed);
    await vi.advanceTimersByTimeAsync(30_000);
    r.feed.shots = both;
    hang(r.feed, s.scene); hang(r.feed, s.scene);
    expect(hung(s.called)).toEqual(["logo", "board"]);
  });
  it("still go up when someone skips, and not once stopped", async () => {
    const s = stage(), r = run({ scene: s.scene });
    r.feed.shots = both;
    send(r.feed);
    await vi.advanceTimersByTimeAsync(300);
    r.state.skipped = true; s.skip();
    await vi.advanceTimersByTimeAsync(1000);
    expect(r.state.ms).toBeLessThan(2000);
    expect(hung(s.called)).toEqual(["front", "board", "front", "logo"]);
    const t = stage(), q = run({ scene: t.scene });
    q.feed.shots = both;
    send(q.feed);
    await vi.advanceTimersByTimeAsync(300);
    q.control.abort();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(hung(t.called)).toEqual(["front", "board"]);
    expect(q.state.error).toMatchObject({ name: "AbortError" });
  });
  it("don't leave their words behind when an answer is slow", async () => {
    const r = run({ scene: stage().scene }), first = events.findIndex((e) => e.t === "result");
    r.feed.shots = both;
    send(r.feed, events.slice(0, first));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(r.captions().at(-1)).toContain("Still waiting");
    send(r.feed, events.slice(first));
    await vi.advanceTimersByTimeAsync(100);
    expect(r.captions().at(-1)).toContain("Email:");
  });
});

describe("the scene's moves", () => {
  it("end on time with no frames, on the last step", async () => {
    const steps: number[] = [], t = createTweens(() => {});
    let done = false;
    void t.add(1, (v) => steps.push(v), undefined, 0.2).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(1199);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(done).toBe(true);
    expect(steps).toEqual([1]);
  });
  it("draws where the clock says, however few frames there are", async () => {
    const steps: number[] = [], t = createTweens(() => {});
    t.pace(PACE);
    void t.add(2, (v) => steps.push(v), (v) => v);
    await vi.advanceTimersByTimeAsync(750);
    t.frame();
    expect(steps[0]).toBeCloseTo(0.75);
  });
  it("finishes or drops everything at once", async () => {
    const t = createTweens(() => {});
    let a = 0, b = 0;
    void t.add(5, (v) => { a = v; });
    t.finishAll();
    expect(a).toBe(1);
    void t.add(1, (v) => { b = v; });
    t.drop();
    await vi.advanceTimersByTimeAsync(3000);
    expect(b).toBe(0);
  });
});
