import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math';
import { pickSpecial, Special, strike, WINDOWS } from '../src/sim/shot';

/** a well-timed one of each, to a ball it suits: [line, height, direction from, to (degrees, off side +), in the air] */
const WANT: Record<Special, [number, number, number, number, boolean]> = { scoop: [0, .5, -185, -150, true], reverse: [.15, .35, 85, 130, false], halfsweep: [-.05, .4, -165, -120, false], upper: [.6, 1.4, 125, 170, true], pull: [0, 1.2, -110, -60, false], sweep: [0, .4, -125, -75, false] };
describe('named strokes', () => {
  for (const [name, [x, h, lo, hi, air]] of Object.entries(WANT) as [Special, (typeof WANT)[Special]][]) it(name, () => {
    const rng = new Rng(7); let hit = 0, up = 0; for (let i = 0; i < 200; i++) { const c = strike(pickSpecial(name), 0, WINDOWS.normal, x, h, 34, .8, rng); if (c.kind === 'miss') continue; hit++; let a = Math.atan2(c.v[0], c.v[2]) * 180 / Math.PI; if (lo < -180 && a > 0) a -= 360; expect(a).toBeGreaterThan(lo); expect(a).toBeLessThan(hi); if (c.v[1] > 6) up++; }
    expect(hit).toBe(200); expect(up / hit > .5).toBe(air);
  });
  it('misses when the ball does not suit the stroke', () => { const rng = new Rng(3); expect(strike(pickSpecial('scoop'), 0, WINDOWS.normal, 0, 1.6, 34, .8, rng).kind).toBe('miss'); expect(strike(pickSpecial('upper'), 0, WINDOWS.normal, 0, .3, 34, .8, rng).kind).toBe('miss'); });
});
