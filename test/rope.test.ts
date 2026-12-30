import { describe, expect, it } from 'vitest';
import { newBall } from '../src/sim/ball';
import { lastDitch, LAST, planField } from '../src/match/fielding';
import { ROPE } from '../src/world/field';
/** a hit straight down the ground: elevation in degrees, speed */
const hit = (el: number, v: number) => { const b = newBall(), e = el * Math.PI / 180; b.p = [0, .8, 8.4]; b.v = [0, Math.sin(e) * v, -Math.cos(e) * v]; return b; };
const man = (z: number) => ({ x: 0, z, busy: .12, speed: 6.7, keeper: false });
describe('at the rope', () => {
  const six = [...Array(80)].map((_, i) => hit(42, 24 + i * .15)).map((b) => ({ b, P: planField(b, [man(-63)]) })).filter((q) => q.P.boundary?.six);
  it('reaches some of the balls that only just clear it, not all sixes', () => { const n = six.filter((q) => q.P.best?.take === 'flick').length; expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(six.length); });
  it('jumps from inside, and never further than a man can lean out', () => { for (const { P } of six) if (P.best?.take === 'flick') { const r = Math.hypot(P.best.p[0], P.best.p[2]); expect(r).toBeGreaterThan(LAST - .7); expect(r).toBeLessThan(ROPE + .85); expect(P.best.p[1]).toBeLessThan(2.8); } });
  it('nobody stands behind a catch with his feet over the rope', () => { for (let el = 20; el < 65; el += 5) for (let v = 18; v < 36; v += .5) { const it = planField(hit(el, v), [man(-60)]).best; if (it && /atch/.test(it.take)) expect(Math.hypot(it.p[0], it.p[2])).toBeLessThan(LAST + .01); } });
  it('is out of reach for somebody far away', () => { for (const { b } of six) expect(planField(b, [man(-20)]).best?.take).not.toBe('flick'); });
});

describe('along the ground', () => {
  const at = (x: number, z: number) => ({ x, z, busy: .12, speed: 6.7, keeper: false });
  /** four after four straight down the ground, and one man on the rope further and further away from it */
  const runs = [...Array(24)].map((_, i) => { const b = hit(4, 42), men = [at(3 + i * 1.5, -60)]; return { x: 3 + i * 1.5, P: planField(b, men), men }; });
  it('a man on the rope dives to save what he can reach', () => { expect(runs.some((q) => q.P.best?.take === 'dive')).toBe(true); expect(runs.at(-1)!.P.best).toBeNull(); });
  it('just out of reach he goes full length all the same, far away nobody does', () => { const lost = runs.filter((q) => !q.P.best).map((q) => ({ x: q.x, L: lastDitch(q.P, q.men) })); expect(lost[0].L).not.toBeNull(); expect(lost.at(-1)!.L).toBeNull(); for (const { L } of lost) if (L) { expect(Math.hypot(L.it.p[0], L.it.p[2])).toBeLessThan(ROPE); expect(L.it.take).toBe('dive'); } });
  it('the man beside a slow ball picks it up himself', () => { const b = newBall(); b.p = [0, .04, -20]; b.v = [0, 0, -1.5]; b.bounces = 1; const P = planField(b, [at(1.2, -21), at(0, -25), at(9, -20)]); expect(P.best?.who).toBe(0); });
  it('a man a few steps away goes before one who has to run in from the deep', () => { for (let v = 6; v < 20; v += 2) { const b = hit(1, v); b.p = [0, .04, 0]; b.bounces = 1; const P = planField(b, [at(5, -12), at(0, -40)]); if (P.best && P.best.who === 1) expect(Math.hypot(P.best.p[0], P.best.p[2] + 40)).toBeLessThan(14); } });
});
