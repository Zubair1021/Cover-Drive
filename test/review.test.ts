import { describe, expect, it } from 'vitest';
import { judge, linesOf, stagesOf, verdict, type Doubt } from '../src/match/review';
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
