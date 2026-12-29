import { describe, expect, it } from 'vitest';
import { batterMood, bowlerMood, Form, greenZone, windows, type Mood } from '../src/match/mood';
import { WINDOWS } from '../src/sim/shot';
const Z = { lo: .80, hi: .90 };
describe('aggression', () => {
  it('gives an attacking batter less time and a careful one more', () => { const p = ([0, 1, 2] as Mood[]).map((m) => windows(WINDOWS.normal, m, .5).perfect); expect(p[0]).toBeGreaterThan(p[1]); expect(p[1]).toBeGreaterThan(p[2]); for (const m of [0, 1, 2] as Mood[]) for (const c of [0, .5, 1]) { const w = windows(WINDOWS.hard, m, c); expect(w.perfect).toBeLessThan(w.good); expect(w.good).toBeLessThan(w.poor); } });
  it('keeps the green on the gauge clear of the no-ball mark', () => { for (const m of [0, 1, 2] as Mood[]) for (const e of [.15, 1]) { const z = greenZone(Z, m, e); expect(z.hi - z.lo).toBeGreaterThan(.02); expect(z.hi).toBeLessThan(.975); expect((z.lo + z.hi) / 2).toBeCloseTo(.85); } });
  it('settles a batter who scores, shakes one who is beaten, and tires the bowler', () => {
    const f = new Form(), c0 = f.confidence(0, .8); for (let i = 0; i < 8; i++) f.ball({ runs: 2, bat: true }, 0, .8, 9, 2, false); const c1 = f.confidence(0, .8), e1 = f.energy(9); expect(c1).toBeGreaterThan(c0 + .2); expect(e1).toBeLessThan(.6);
    f.ball({ runs: 0, bat: false }, 0, .8, 9, 0, true); expect(f.confidence(0, .8)).toBeLessThan(c1); f.rest(8); expect(f.energy(9)).toBeGreaterThan(e1 + .05); for (let i = 0; i < 99; i++) f.ball({ runs: 0, bat: false }, 0, .8, 9, 2, true); expect(f.confidence(0, .8)).toBeGreaterThan(0); expect(f.energy(9)).toBeGreaterThan(0);
  });
  it('the computer attacks a new batter and tightens up at the end', () => { const s = { conf: .5, energy: .9, ballsLeft: 40, powerplay: false, justOut: false, lastTwo: 1 }; expect(bowlerMood(s)).toBe(1); expect(bowlerMood({ ...s, justOut: true })).toBe(2); expect(bowlerMood({ ...s, ballsLeft: 6 })).toBe(0); expect(bowlerMood({ ...s, energy: .2, justOut: true })).toBe(0); expect([.1, .4, .9].map(batterMood)).toEqual([0, 1, 2]); });
});
