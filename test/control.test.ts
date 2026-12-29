import { describe, expect, it } from 'vitest';
import { chooseStroke, octant, strike, WINDOWS, type Foot, type Mode } from '../src/sim/shot';
import { Rng } from '../src/core/math';
const turn = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
describe('batting controls', () => {
  it('sends the ball close to where the player pointed, whatever the ball, foot or mode', () => {
    let far = 0, n = 0, worst = 0; for (const mode of ['push', 'stroke', 'loft'] as Mode[]) for (const foot of ['auto', 'front', 'back'] as Foot[]) for (const [x, h, len] of [[.05, .35, 4], [.35, .6, 6], [-.2, .5, 5], [.1, 1.2, 9]]) for (let deg = -180; deg < 180; deg += 5) { const p = chooseStroke({ deg, mode, foot }, x, h, len, false), d = turn(p.angle, deg); n++; if (d > 25) far++; worst = Math.max(worst, d); }
    expect(far / n).toBeLessThan(.15); expect(worst).toBeLessThan(75);
  });
  it('push stays down and short, loft goes up and far, a full stroke is in between', () => {
    const rng = new Rng(5), mean = (mode: Mode) => { let v = 0, y = 0; for (let i = 0; i < 200; i++) { const c = strike(chooseStroke({ deg: 20, mode, foot: 'auto' }, .1, .4, 4, false), 0, WINDOWS.normal, .1, .4, 34, .85, rng); v += Math.hypot(...c.v) / 200; y += c.v[1] / 200; } return [v, y]; };
    const p = mean('push'), s = mean('stroke'), l = mean('loft'); expect(p[0]).toBeLessThan(s[0] * .7); expect(s[0]).toBeLessThan(l[0]); expect(p[1]).toBeLessThan(2); expect(l[1]).toBeGreaterThan(10);
  });
  it('defends with a soft push at nothing in particular, and names every octant', () => { expect(chooseStroke({ deg: null, mode: 'push', foot: 'auto' }, 0, .4, 4, false).name).toBe('defend'); expect([0, 45, 90, 135, 180, -45, -90, -135, null].map(octant)).toEqual(['N', 'NE', 'E', 'SE', 'S', 'NW', 'W', 'SW', 'none']); });
});
