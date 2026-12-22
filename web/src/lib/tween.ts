export type Ease = (t: number) => number;
export const inOut: Ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

interface Tween { start: number; dur: number; ease: Ease; step: (v: number) => void; done: () => void; timer: ReturnType<typeof setTimeout> }

/**
 * Moves that keep to the clock. Frames only draw how far each one has got. A timer ends it, so a device that
 * draws slowly sees fewer steps, not a longer show.
 */
export function createTweens(changed: () => void) {
  let list: Tween[] = [], pace = 1;
  const finish = (w: Tween) => {
    if (!list.includes(w)) return;
    list = list.filter((x) => x !== w);
    clearTimeout(w.timer);
    w.step(1);
    changed();
    w.done();
  };
  return {
    /** Seconds in, multiplied by the pace. */
    add(dur: number, step: (v: number) => void, ease: Ease = inOut, delay = 0) {
      return new Promise<void>((done) => {
        const w: Tween = { start: performance.now() + delay * 1000 * pace, dur: dur * 1000 * pace, ease, step, done, timer: setTimeout(() => finish(w), (delay + dur) * 1000 * pace) };
        list.push(w);
        changed();
      });
    },
    frame() {
      const now = performance.now();
      for (const w of [...list]) {
        const t = (now - w.start) / w.dur;
        if (t >= 1) finish(w); else if (t >= 0) w.step(w.ease(t));
      }
    },
    /** 1 is the scene's own speed. Smaller is quicker. */
    pace(p: number) { pace = p; },
    /** Finishing one step can queue another, so stop only when nothing is left. */
    finishAll() { for (let i = 0; i < 50 && list.length; i++) list.forEach(finish); },
    drop() { list.forEach((w) => clearTimeout(w.timer)); list = []; },
  };
}
