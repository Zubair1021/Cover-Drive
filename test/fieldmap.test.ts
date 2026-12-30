import { describe, expect, it } from 'vitest';
import { offMap, onMap } from '../src/ui/field';
import { FIELDS, fieldProblem, movesFrom, positionName, RING } from '../src/match/teams';

/** where the game puts a fielder, and where the camera behind the bowler sees him: it looks along +z, so +x is on its left */
const world = (deg: number, d: number, hand: number) => { const r = deg * Math.PI / 180; return [Math.sin(r) * d * hand, 8.8 - Math.cos(r) * d]; };
describe('the field map', () => {
  it('shows left and right as the bowling camera does, for both kinds of batter', () => { for (const hand of [1, -1]) for (const F of Object.values(FIELDS)) for (const f of F) { const [x, z] = world(f[0], f[1], hand), [X, Y] = onMap(f, hand); if (Math.abs(x) > 1) expect(X < 50).toBe(x > 0); if (Math.abs(z) > 1) expect(Y < 50).toBe(z > 0); } });
  it('puts slip and point on the left for a right-hander and on the right for a left-hander', () => { expect(onMap([98, 27], 1)[0]).toBeLessThan(50); expect(onMap([98, 27], -1)[0]).toBeGreaterThan(50); });
  it('a man dropped on the map stands exactly there', () => { for (const hand of [1, -1]) for (const [X, Y] of [[20, 40], [80, 40], [30, 85], [70, 12], [62, 60]]) { const f = offMap(X, Y, hand), [x, y] = onMap(f, hand); expect(Math.hypot(x - X, y - Y)).toBeLessThan(.6); } });
  it('no ready-made field breaks the rules once the powerplay is over', () => { for (const F of Object.values(FIELDS)) expect(fieldProblem(F, false)).toBeNull(); expect(fieldProblem(FIELDS.attack, true)).toBeNull(); });
  it('names match the places', () => { for (const F of Object.values(FIELDS)) for (const [a, d] of F) expect(positionName(a, d)).not.toBe(''); });
  it('when the field opens up every man comes from one old place, and more stand deep than before', () => { for (const k of ['balanced', 'defend', 'spin'] as const) { const m = movesFrom(FIELDS.attack, FIELDS[k]); expect(new Set(m).size).toBe(9); const deep = (f: typeof FIELDS.attack) => f.filter(([, d]) => d > RING).length; expect(deep(FIELDS[k])).toBeGreaterThan(deep(FIELDS.attack)); } });
});
