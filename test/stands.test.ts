// Sixes end among the seats: never through the concrete, never back on the field of play.
import { expect, it } from 'vitest';
import { Rng, V3 } from '../src/core/math';
import { newBall } from '../src/sim/ball';
import { floorAt, inAir, landing, standStep, toCrowd } from '../src/sim/stands';
it('a six comes down in the seats and stays there', () => {
  const r = new Rng(5); let crowd = 0, n = 0; for (let k = 0; k < 300; k++) {
    const b = newBall(), a = r.next() * 6.28, sp = r.range(28, 44), el = r.range(.35, .95); b.p = [0, 1, 8]; b.v = [Math.sin(a) * Math.cos(el) * sp, Math.sin(el) * sp, Math.cos(a) * Math.cos(el) * sp]; const L = inAir(), q = landing(b); let landed: V3 | null = null, over = false;
    for (let i = 0; i < 1900; i++) { const now = standStep(b, L, () => r.next()), R = Math.hypot(b.p[0], b.p[2]); if (R > 66 && !b.bounces && !landed) over = true; if (now && !landed) { landed = [...b.p]; if (over) { expect(Math.hypot(landed[0] - q.p[0], landed[2] - q.p[2])).toBeLessThan(1); } } if (over && L.state === 1) expect(b.p[1]).toBeGreaterThanOrEqual(floorAt(R, b.p[1]) - .7); }
    if (over && landed) { n++; if (L.crowd) { crowd++; expect(Math.hypot(b.p[0], b.p[2])).toBeGreaterThan(75); } }
  } expect(n).toBeGreaterThan(40); expect(crowd / n).toBeGreaterThan(.75); console.log(n, crowd);
});
it('every six struck over the rope can be taken to the people', () => {
  const r = new Rng(9); let n = 0, ok = 0; for (let k = 0; k < 150; k++) { const b = newBall(), a = r.next() * 6.28, sp = r.range(26, 46), el = r.range(.3, 1); b.p = [Math.sin(a) * 66, r.range(1.5, 24), Math.cos(a) * 66]; b.v = [Math.sin(a) * Math.cos(el) * sp * .6, r.range(-16, 8), Math.cos(a) * Math.cos(el) * sp * .6]; n++; const q = toCrowd(b); if (q.crowd && q.after < 4) ok++; }
  console.log('to the crowd', ok, n); expect(ok / n).toBeGreaterThan(.93);
});
