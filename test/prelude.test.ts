import { describe, expect, it } from 'vitest';
import { coinAt, CUTS, theirChoice } from '../src/match/prelude';
import { venueOf, VENUES } from '../src/match/teams';
import { Match } from '../src/match/score';

describe('the toss', () => {
  it('sends the coin up, brings it down and leaves the right face up', () => {
    for (const side of ['Heads', 'Tails'] as const) {
      let top = 0, was = coinAt(0, side); for (let t = 0; t < 4; t += 1 / 60) { const c = coinAt(t, side); expect(c.y).toBeGreaterThan(0); expect(Math.abs(c.y - was.y)).toBeLessThan(.25); expect(c.a).toBeGreaterThanOrEqual(was.a); top = Math.max(top, c.y); was = c; }
      expect(top).toBeGreaterThan(3); expect(top).toBeLessThan(3.6); expect(was.still).toBe(true); expect(Math.cos(was.a)).toBeCloseTo(side === 'Heads' ? 1 : -1, 5);
    }
  });
  it('is over within a quarter of a minute, in order', () => { expect(CUTS[CUTS.length - 1]).toBeLessThanOrEqual(15); CUTS.reduce((a, b) => { expect(b).toBeGreaterThan(a); return b; }); });
  it('captains read the pitch', () => { const bats = (p: string) => Array.from({ length: 100 }, (_, i) => theirChoice(venueOf(VENUES[0].id, p), i / 100)).filter(Boolean).length; expect(bats('Dry')).toBeGreaterThan(bats('True')); expect(bats('Green')).toBeLessThan(bats('True')); });
});
describe('pitch choice', () => { it('changes the strip and nothing else', () => { const a = venueOf('harbour'), b = venueOf('harbour', 'Green'); expect(venueOf('harbour', 'own')).toBe(a); expect(b.name).toBe(a.name); expect(b.mow).toEqual(a.mow); expect(b.surface.seam).toBeGreaterThan(a.surface.seam); }); });
describe('chance of winning', () => {
  const T = (n: string) => ({ name: n, short: n, players: Array.from({ length: 11 }, (_, i) => n + i), bowlers: [6, 7, 8, 9, 10] });
  const chase = (target: number, runs: number, balls: number, wkts: number, overs = 20) => { const m = new Match([T('A'), T('B')], overs, 0); m.i.runs = target - 1; m.nextInnings(); Object.assign(m.i, { runs, balls, wkts }); return m.chance; };
  it('is certain when it is all over', () => { expect(chase(100, 100, 60, 3)).toBe(1); expect(chase(100, 90, 120, 3)).toBe(0); expect(chase(100, 50, 60, 10)).toBe(0); });
  it('moves the right way', () => { expect(chase(160, 80, 60, 2)).toBeGreaterThan(chase(160, 80, 60, 7)); expect(chase(160, 100, 60, 3)).toBeGreaterThan(chase(160, 60, 60, 3)); expect(chase(60, 48, 18, 2, 5)).toBeGreaterThan(.75); expect(chase(200, 60, 72, 5)).toBeLessThan(.1); const m = new Match([T('A'), T('B')], 20, 0); expect(m.chance).toBeGreaterThan(.4); expect(m.chance).toBeLessThan(.6); });
  it('a super over ends at two wickets', () => { const m = new Match([T('A'), T('B')], 1, 0, 2); m.ball({ runs: 0, bat: false, wicket: { how: 'bowled', striker: true } }); expect(m.ball({ runs: 0, bat: false, wicket: { how: 'bowled', striker: true } }).inningsEnd).toBe(true); });
});
