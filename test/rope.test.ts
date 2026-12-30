import { describe, expect, it } from 'vitest';
import { newBall } from '../src/sim/ball';
import { LAST, planField } from '../src/match/fielding';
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
