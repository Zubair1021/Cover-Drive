// Development only: one ball and one fielder, from the run to the ball in the hand. Shared by the tests and the lab page.
import { Rng, V3 } from '../core/math';
import type { Actor } from '../match/actor';
import { begin, choose, Meet, run } from '../match/gather';
export interface Case { h: number; take: Meet['take']; /** where the ball comes from relative to the run, degrees */ ang: number; v: number; d: number; t: number; margin?: number; keeper?: boolean }
export const cases: Record<string, Case> = {
  high: { h: 1.6, take: 'catchHigh', ang: 20, v: 18, d: 6, t: 1.8 }, skier: { h: 1.75, take: 'catchHigh', ang: 40, v: 7, d: 5, t: 3 }, chest: { h: 1.2, take: 'catchHigh', ang: 0, v: 25, d: .8, t: .8 }, waist: { h: .85, take: 'catchLow', ang: 30, v: 24, d: 3, t: 1.2 }, shin: { h: .3, take: 'catchLow', ang: 10, v: 22, d: 4, t: 1.3 },
  scoop: { h: .04, take: 'pickup', ang: 10, v: 12, d: 9, t: 2.0 }, hop: { h: .4, take: 'pickup', ang: 30, v: 16, d: 5, t: 1.4 }, barrier: { h: .05, take: 'pickup', ang: 60, v: 18, d: 3, t: 1.8, margin: 1 }, swoop: { h: .04, take: 'pickup', ang: 85, v: 14, d: 9, t: 1.9 }, chase: { h: .04, take: 'pickup', ang: 170, v: 5, d: 14, t: 2.8 },
  gloveLow: { h: .3, take: 'catchLow', ang: 0, v: 32, d: .6, t: .5, keeper: true }, gloveHigh: { h: 1.5, take: 'catchLow', ang: 0, v: 34, d: .7, t: .5, keeper: true }, gloveSide: { h: .8, take: 'catchLow', ang: 70, v: 30, d: 1.0, t: .55, keeper: true },
};
/** plays the take from start to finish; `frame` gets the time relative to the catch and the real ball */
export function perform(a: Actor, c: Case, seed: number, dt: number, frame: (t: number, ball: V3, g: ReturnType<typeof choose>, it: Meet, begun: boolean) => void, after = 1.1) {
  const s = a.ch.body.s, r = new Rng(seed); a.place(0, 0, 0); const an = c.ang / 57.3, vy = c.take === 'pickup' ? 0 : c.h > 1.4 ? -6 : -3, it: Meet = { t: c.t, p: [0, c.h * s, c.d], v: [Math.sin(an) * c.v, vy, -Math.cos(an) * c.v], take: c.take, margin: c.margin ?? 0 }, ball: V3 = [0, 0, 0]; a.look = ball; a.lookW = 1; a.yaw = a.yawT = Math.atan2(-it.v[0], -it.v[2]); const g = choose(a, it, r, c.keeper); let begun = false;
  for (let i = 0; i < 20; i++) a.update(dt); run(a, g, it.t); a.ready = 1; const n0 = Math.round(c.t / dt);
  for (let n = 0; n < n0 + after / dt; n++) { const t = n * dt, k = Math.min(n * dt, c.t) - c.t; for (let i = 0; i < 3; i++) ball[i] = it.p[i] + it.v[i] * k; if (c.take !== 'pickup') ball[1] = it.p[1] + it.v[1] * k - 4.9 * k * k; if (!begun && t >= c.t - g.lead - 1e-6) { begun = true; begin(a, g, it, () => { a.hasBall = true; return true; }); } a.update(dt); frame((n + 1) * dt - c.t, ball, g, it, begun); }
}
