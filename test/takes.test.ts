// Catches and pick-ups: the hands are at the ball when it arrives, feet on the ground stay where they are, joints stay human.
import { describe, expect, it } from 'vitest';
import { V3, v3 } from '../src/core/math';
import { Bn, Sd } from '../src/players/rig';
import { Character } from '../src/players/character';
import { Case, cases, perform } from '../src/dev/takeplay';
import { bodies, DT, man, ok } from './man';
/** plays one take without a picture */
export function play(c: Case, B = bodies[0], seed = 1) {
  const { a, m } = man(false, B); let gap = 9, skate = 0, hand = 0, root = 0, sk = '', hk = '', rk = '', G!: Parameters<Parameters<typeof perform>[4]>[2]; const hold = v3(), was = [v3(), v3()], old = [v3(), v3()], palm = v3(), up = [9, 9], C = Object.assign(Object.create(Character.prototype), a.ch) as { -readonly [K in keyof Character]: Character[K] }; let from: V3 = [0, 0, 0], first = true;
  perform(a, c, seed, DT, (T, _ball, g, it, begun) => {
    G = g; m.add(B, a.ch.pose, DT, ' ' + T.toFixed(2)); C.yaw = a.yaw; C.pos = a.pos; C.pose = a.ch.pose;
    if (Math.abs(T) < DT * .6) { if (g.both) C.hold(hold, true); else C.palm(hold, a.reachSide >= 0); gap = Math.hypot(hold[0] - it.p[0], hold[1] - it.p[1], hold[2] - it.p[2]); }
    for (let i = 0; i < 2; i++) { const O = i ? Bn.R : Bn.L, f = a.ch.pose.p[O + Sd.Toe], c0 = Math.cos(a.yaw), s0 = Math.sin(a.yaw), w: V3 = [a.pos[0] + c0 * f[0] + s0 * f[2], f[1], a.pos[2] - s0 * f[0] + c0 * f[2]]; if (begun && !g.m && T > -g.lead + .2 && w[1] < .05 && up[i] < .05) { const v = Math.hypot(w[0] - was[i][0], w[2] - was[i][2]) / DT; if (v > skate) { skate = v; sk = (i ? 'R ' : 'L ') + T.toFixed(2); } } up[i] = w[1]; was[i] = w; C.palm(palm, i === 1); const v = Math.hypot(palm[0] - old[i][0], palm[1] - old[i][1], palm[2] - old[i][2]) / DT; if (!first && T > -.6 && T < .6 && v > hand) { hand = v; hk = (i ? 'R ' : 'L ') + T.toFixed(2); } old[i] = [...palm]; }
    const v = Math.hypot(a.pos[0] - from[0], a.pos[2] - from[2]) / DT; if (!first && v > root) { root = v; rk = T.toFixed(2); } from = [...a.pos]; first = false;
  });
  return { g: G, gap, skate, sk, hk, rk, hand, root, m };
}
describe('taking the ball', () => {
  for (const [n, c] of Object.entries(cases)) it(n, () => { bodies.forEach((B, i) => { const q = play(c, B, i + 1); if ((globalThis as never as { process: { env: Record<string, string> } }).process.env.SHOW && i === 0) (globalThis as never as { process: { stderr: { write(s: string): void } } }).process.stderr.write([n.padEnd(10), q.g.name.padEnd(8), 'lead', q.g.lead.toFixed(2), 'gap', q.gap.toFixed(3), 'skate', q.skate.toFixed(2), q.sk, 'hand', q.hand.toFixed(1), q.hk, 'root', q.root.toFixed(1), q.rk, q.m.bad().join(' | '), '\n'].join(' ')); expect(q.gap, 'hands to ball').toBeLessThan(.10); expect(q.skate, 'foot slides').toBeLessThan(1.5); expect(q.hand, 'hand speed').toBeLessThan(22); expect(q.root, 'run').toBeLessThan(8); ok(q.m); }); });
});
