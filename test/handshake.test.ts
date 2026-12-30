import { describe, expect, it } from 'vitest';
import { Handshake } from '../src/match/handshake';
import { Bn, Pose, Sd } from '../src/players/rig';
import { bodies, DT, man, ok } from './man';
type M = ReturnType<typeof man>;
/** where the web between thumb and first finger is, in the world */
const palm = ({ a }: M) => { const O = Bn.R, P = a.ch.pose as Pose, w = P.p[O + Sd.Hand], m = P.p[O + Sd.Mid1], x = (w[0] + m[0]) / 2, z = (w[2] + m[2]) / 2, c = Math.cos(a.yaw), s = Math.sin(a.yaw); return [a.pos[0] + c * x + s * z, (w[1] + m[1]) / 2, a.pos[2] - s * x + c * z]; };
const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
describe('shaking hands', () => {
  for (const bat of [false, true]) it(bat ? 'a batter keeps the bat in the other hand' : 'two captains, tall or short', () => bodies.forEach((B, i) => {
    const p = man(bat, B), q = man(false, bodies[(i + 3) % bodies.length]); p.a.place(-.6, 0, 0); q.a.place(.6, 0, 0); const h = new Handshake(p.a, q.a, .2); let was = [0, 0, 0], held = 0, low = 9, high = 0;
    for (let t = 0; t < 3.4; t += DT) { h.update(DT); for (const w of [p, q]) { w.a.update(DT); w.m.add(w.a.ch.body, w.a.ch.pose, DT, ' ' + t.toFixed(2)); } const u = palm(p), v = palm(q), d = dist(u, v);
      if (h.t > .62 && h.t < 1.8) { held++; expect(d, 'hands apart at ' + h.t.toFixed(2)).toBeLessThan(.10); low = Math.min(low, u[1]); high = Math.max(high, u[1]); } if (h.t > 2.45) expect(d, 'let go').toBeGreaterThan(.15); if (t > .1) expect(dist(u, was) / DT, 'hand speed').toBeLessThan(5); was = u; }
    expect(h.done).toBe(true); expect(held).toBeGreaterThan(60); expect(high - low, 'pumped').toBeGreaterThan(.03); expect(p.a.reach).toBe(null); ok(p.m); ok(q.m);
  }));
});
