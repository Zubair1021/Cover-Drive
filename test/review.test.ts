import { describe, expect, it } from 'vitest';
import { judge, verdict } from '../src/match/review';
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
