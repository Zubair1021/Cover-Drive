import { describe, expect, it } from 'vitest';
import type { V3 } from '../src/core/math';
import { closest, TOUCH } from '../src/match/tech';

/** a bat held upright and a ball going past it `x` to the side at 35 m/s, level with the blade at t = 1 */
const rec = (x: number) => ({ batAt: (_t: number, who: number, a: V3, b: V3) => { if (who < 0) return false; a.splice(0, 3, 0, 1, 8); b.splice(0, 3, 0, .3, 8); return true; }, ballOn: (t: number, o: V3) => { o[0] = x; o[1] = .6; o[2] = 8 + (t - 1) * 35; return o; } });
describe('the edge picture', () => {
  it('stops at the moment the ball is beside the bat, wherever the search starts', () => { for (const [a, b] of [[.9, 1.09], [.95, 1.2]]) { const n = closest(rec(.2), 0, a, b)!; expect(n.t).toBeCloseTo(1, 2); expect(n.gap).toBeCloseTo(.2, 2); } });
  it('knows on which side the ball is, and how far down the blade', () => { expect(closest(rec(.2), 0, .9, 1.1)!.dir[0]).toBeCloseTo(1); const l = closest(rec(-.05), 0, .9, 1.1)!; expect(l.dir[0]).toBeCloseTo(-1); expect(l.along).toBeCloseTo(.571, 2); expect(l.gap).toBeLessThan(TOUCH); });
  it('has nothing to show when there is no bat', () => { expect(closest(rec(.1), -1, .9, 1.1)).toBeNull(); });
});
