import { describe, expect, it } from 'vitest';
import { judge, linesOf, nerve, onField, stagesOf, sureness, verdict, type Doubt } from '../src/match/review';
import { Rng } from '../src/core/math';
const base = { pitchX: .05, hitX: .02, x: .03, y: .45, shot: true };
describe('leg before', () => {
  it('is out when it pitches in line, hits in line and would hit the stumps', () => expect(judge(base)).toMatchObject({ out: true, close: false }));
  it('is never out when it pitches outside leg', () => expect(judge({ ...base, pitchX: -.2 }).out).toBe(false));
  it('may pitch outside off', () => expect(judge({ ...base, pitchX: .4 }).out).toBe(true));
  it('is not out when struck outside off playing a shot, but can be when leaving it', () => { expect(judge({ ...base, hitX: .25 }).out).toBe(false); expect(judge({ ...base, hitX: .25, shot: false }).out).toBe(true); });
  it('keeps the on-field decision when it only clips the stumps', () => { const j = judge({ ...base, x: .13 }); expect(j.close).toBe(true); expect(verdict(j, true)).toBe(true); expect(verdict(j, false)).toBe(false); });
  it('one clear miss beats an umpire\'s call', () => expect(judge({ ...base, x: .13, pitchX: -.3 })).toMatchObject({ out: false, close: false }));
  it('sails over the top', () => expect(judge({ ...base, y: .9 }).out).toBe(false));
});

const doubt: Doubt = { how: 'lbw', out: true, close: false, by: null, striker: true, tv: false, bat: false, at: 0, short: 0, runner: -1, end: 1 };
describe('the third umpire', () => {
  it('stops looking once there is bat in a leg-before', () => { expect(stagesOf(doubt)).toEqual(['foot', 'edge', 'track']); expect(stagesOf({ how: 'lbw', bat: true })).toEqual(['foot', 'edge']); });
  it('shows one line for each check and three for the ball track', () => { const calls = judge(base).calls; expect(linesOf(doubt, .12, calls)).toHaveLength(5); expect(linesOf({ ...doubt, bat: true }, .12, calls)).toHaveLength(2); expect(linesOf({ ...doubt, how: 'caught' }, .12, [])).toHaveLength(3); });
  it('reads bat as good news for the batter when leg before, bad when caught', () => { expect(linesOf({ ...doubt, bat: true }, .1, [])[1].tone).toBe('green'); expect(linesOf({ ...doubt, bat: true, how: 'caught' }, .1, [])[1].tone).toBe('red'); });
  it('measures the crease', () => { expect(linesOf({ ...doubt, how: 'run out', short: .07 }, .1, [])[0]).toMatchObject({ text: 'Short, 7 cm', tone: 'red' }); expect(linesOf({ ...doubt, how: 'stumped', short: -.12 }, .1, [])[0]).toMatchObject({ text: 'Home, 12 cm', tone: 'green' }); });
});

describe('the fielding side and its reviews', () => {
  const share = (n: number, f: (r: Rng) => boolean) => { const r = new Rng(11); let k = 0; for (let i = 0; i < n; i++) if (f(r)) k++; return k / n; };
  const plumb = { ...base, x: 0 }, clip = { ...base, x: .11 }, wide = { ...base, x: .32 }, lbw = { how: 'lbw', out: true, bat: false } as const;
  it('the umpire gives the plain ones, misses a few, and leaves the doubt with the batter', () => { const p = share(600, (r) => onField(plumb, r)); expect(p).toBeGreaterThan(.75); expect(p).toBeLessThan(.97); expect(share(600, (r) => onField(clip, r))).toBeLessThan(.5); expect(share(600, (r) => onField(wide, r))).toBeLessThan(.01); });
  it('is sure about a plumb one and not about one going past', () => { expect(share(300, (r) => sureness(lbw, plumb, r) >= .7)).toBeGreaterThan(.85); expect(share(300, (r) => sureness({ ...lbw, out: false }, wide, r) >= .5)).toBeLessThan(.02); });
  it('hears a real edge', () => { const r = new Rng(3); for (let i = 0; i < 100; i++) expect(sureness({ how: 'caught', out: true, bat: true }, null, r)).toBeGreaterThan(nerve(1, .2) - 1e-9); });
  it('sends almost every sure one upstairs, is careful with the last review and freer at the end', () => { expect(share(300, (r) => sureness(lbw, plumb, r) >= nerve(2, .3))).toBeGreaterThan(.88); expect(nerve(1, .3)).toBeGreaterThan(nerve(2, .3)); expect(nerve(1, .95)).toBeLessThan(nerve(2, .3)); expect(nerve(0, 1)).toBeGreaterThan(1); });
});
