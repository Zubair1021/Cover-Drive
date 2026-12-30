import { describe, expect, it } from 'vitest';
import { begin } from '../src/match/gather';
import { frontDive, Move, sideDive, slide } from '../src/players/dives';
import { Character } from '../src/players/character';
import { V3, v3 } from '../src/core/math';
import { bodies, DT, man, ok } from './man';
const kinds: Record<string, Move> = { 'one-handed to the side': sideDive(5, .5, true), 'both hands to the side': sideDive(5, .3), 'one arm ahead': frontDive(5, .1, false, true), 'both arms ahead': frontDive(5, .1), 'one-handed slide': slide(5, .05), 'slide with both hands': slide(5, .05, true) };
describe('the hand that dives is the hand that gets the ball', () => {
  for (const [n, m] of Object.entries(kinds)) for (const mir of [false, true]) it(n + (mir ? ' mirrored' : ''), () => bodies.forEach((B) => {
    const { a, m: M } = man(false, B), sg = mir ? -1 : 1, s = B.s, on = m.go(-.55) * s, p: V3 = [m.ball[0] * s * sg - (m.axis ? 0 : on * sg), m.ball[1] * s, m.ball[2] * s - (m.axis ? on : 0)], C = Object.assign(Object.create(Character.prototype), a.ch), L = v3(), R = v3(), off = (q: V3) => Math.hypot(q[0] - a.reach![0], q[1] - a.reach![1], q[2] - a.reach![2]); let near = 9, other = 9;
    a.place(0, 0, 0); a.speed = 5; begin(a, { kind: 'dive', name: '', T: null, m, x: 0, z: 0, yaw: 0, mir, both: !m.one, lead: .55, free: 1 }, { t: .55, p, v: [0, 0, -6], take: 'dive', margin: 0 }, () => true);
    for (let t = -.55 + DT; t < 1.4; t += DT) { a.update(DT); M.add(B, a.ch.pose, DT, ' ' + t.toFixed(2)); if (!a.reach || t < -.02 || t > .05) continue; C.yaw = a.yaw; C.pos = a.pos; C.pose = a.ch.pose; C.palm(L, false); C.palm(R, true); const lead = mir ? R : L, rest = mir ? L : R; near = Math.min(near, off(lead)); other = Math.min(other, off(rest)); }
    expect(near, 'hand to ball').toBeLessThan(.14); if (m.one) expect(other, 'the other hand stays away').toBeGreaterThan(near + .15); ok(M);
  }));
});
