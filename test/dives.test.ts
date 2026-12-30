import { describe, expect, it } from 'vitest';
// @ts-expect-error node types are not installed for the browser code
import { readFileSync } from 'node:fs';
import { Body, ctlBuf, mirror, Pose, solve } from '../src/players/rig';
import { frontDive, inPlace, leap, lowest, press, sideDive, slide } from '../src/players/dives';
const meta = JSON.parse(readFileSync(new URL('../public/assets/players/players.json', import.meta.url), 'utf8')), body = new Body(meta, meta.looks[0]);
describe('dives', () => {
  const buf = ctlBuf(), pose = new Pose();
  for (const [name, make] of [['side', (v: number, h: number) => sideDive(v, h)], ['one-handed', (v: number, h: number) => sideDive(v, h, true)], ['forward', (v: number, h: number) => frontDive(v, h)], ['forward with one arm', (v: number, h: number) => frontDive(v, h, false, true)], ['slide', (v: number, h: number) => slide(v, h)], ['slide with both hands', (v: number, h: number) => slide(v, h, true)]] as const) it(`${name}: the body lies on the turf, never in it or above it`, () => {
    for (const v of [1.3, 3, 5.6, 6.8]) for (const h of [.08, .4, .9]) for (const mir of [false, true]) {
      const m = make(v, h); let last = -9; for (let t = -.52; t < m.up; t += 1 / 60) { m.clip.sample(t, buf); inPlace(buf, t, m); if (mir) mirror(buf); press(body, buf, t, m); const y = lowest(body, buf); expect(y, `${v} ${h} at ${t.toFixed(2)}`).toBeGreaterThan(-.04); if (t > m.down[0] + .06 && t < m.down[1] - .62) expect(y, `${v} ${h} at ${t.toFixed(2)}`).toBeLessThan(.03); const g = m.go(t); expect(g).toBeGreaterThanOrEqual(last - 1e-6); last = g; }
    }
  });
  it('hands reach the ball and hips never jump', () => {
    for (const [n, m] of [sideDive(4, .5), sideDive(2, .1, true), frontDive(4, .2), leap(2.6), slide(4, .04), slide(2, .2), sideDive(6.8, .08), frontDive(6.8, .08), frontDive(6, .1, false, true), slide(6.8, .04), slide(5, .05, true)].entries()) {
      m.clip.sample(0, buf); inPlace(buf, 0, m); solve(body, buf, pose); const hand = pose.p[6 + 4], b = m.ball; expect(Math.hypot(hand[0] - (b[0] - (m.axis === 0 ? m.go(0) : 0)) * body.s, hand[1] - b[1] * body.s, hand[2] - (b[2] - (m.axis === 2 ? m.go(0) : 0)) * body.s), `${n}: hand to ball`).toBeLessThan(.30);
      let was: number[] | null = null; for (let t = m.clip.start; t < m.up; t += 1 / 60) { m.clip.sample(t, buf); press(body, buf, t, m); solve(body, buf, pose); if (was) expect(Math.abs(pose.hips[1] - was[1]), `${n}: hip height at ${t.toFixed(2)}`).toBeLessThan(.075); was = [...pose.hips]; }
    }
  });
  it('a running dive is a flight: off the ground for a quarter of a second, and longer the faster it is', () => {
    for (const make of [(v: number) => sideDive(v, .08), (v: number) => frontDive(v, .08), (v: number) => frontDive(v, .08, false, true)]) { const m = make(6.5); let air = 0; for (let t = m.clip.start; t < m.up; t += 1 / 60) { m.clip.sample(t, buf); inPlace(buf, t, m); press(body, buf, t, m); if (lowest(body, buf) > .06) air += 1 / 60; } expect(air).toBeGreaterThan(.18); expect(m.go(3) - m.go(m.clip.start)).toBeGreaterThan(make(3).go(3) * 1.8); }
  });
});
