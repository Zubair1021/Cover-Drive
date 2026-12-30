// Two players shake hands. They step up to each other, the right hands meet palm to palm at one point between them, thumbs up and thumb webs together,
// close, pump and let go. Both arms are led by that single point, so the hands can neither miss nor pass through each other, whatever the two men's heights are.
import { clamp, smooth, V3 } from '../core/math';
import { SHAKE, SHAKE_BAT, GRASP } from '../players/joy';
import type { Actor } from './actor';

/** metres between the two while they shake */
export const APART = 1.02;
/** palm to palm: how far along the fingers and out of the palm of each hand the middle of the clasp is */
const ALONG = .090, OUT = .013;
export class Handshake {
  t: number; done = false; private y: number;
  /** `wait` seconds until they start; they stand still where they are placed, or step in from further away */
  constructor(private a: Actor, private b: Actor, wait = 0) {
    this.t = -wait; this.y = .555 * (a.ch.body.s + b.ch.body.s); for (const [p, q] of [[a, b], [b, a]]) { p.yaw = p.yawT = Math.atan2(q.pos[0] - p.pos[0], q.pos[2] - p.pos[2]); p.look = [q.pos[0], 1.62 * q.ch.body.s, q.pos[2]]; p.lookW = .85; p.reachSide = 1; p.tipsUp = false; }
    if (wait <= 0) this.start();
  }
  private start() { this.a.act('shake', this.a.bat ? SHAKE_BAT : SHAKE, {}, .2); this.b.act('shake', this.b.bat ? SHAKE_BAT : SHAKE, {}, .2); }
  /** height of the clasp above its middle */
  private pump(t: number) { const u = t - GRASP.shut; return u < 0 ? 0 : .042 * Math.sin(u * Math.PI * 2 / .46) * Math.exp(-u * 1.05) * smooth(0, .12, u) * (1 - smooth(GRASP.open - .22, GRASP.open, t)); }
  /** call before the actors are updated */
  update(dt: number) {
    if (this.done) return; const was = this.t; this.t += dt; const { a, b, t } = this; if (was < 0 && t >= 0) this.start(); if (t < 0) return;
    const A = a.pos, B = b.pos, d = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1, f: V3 = [(B[0] - A[0]) / d, 0, (B[2] - A[2]) / d]; // from a to b
    // they come in to arm's length while the hands go out
    const want = APART, step = clamp((d - want) * (1 - Math.exp(-dt * 7)), -.02, .02) * smooth(.05, .25, t) / 2; A[0] += f[0] * step; A[2] += f[2] * step; B[0] -= f[0] * step; B[2] -= f[2] * step;
    const w = smooth(GRASP.reach, GRASP.shut - .06, t) * (1 - smooth(GRASP.open + .10, GRASP.open + .52, t)), gap = .085 * (1 - smooth(GRASP.shut - .22, GRASP.shut - .02, t)) + .10 * smooth(GRASP.open, GRASP.open + .16, t), back = .10 * (1 - smooth(GRASP.reach, GRASP.shut - .04, t)) + .20 * smooth(GRASP.open + .04, GRASP.open + .30, t), y = this.y + this.pump(t);
    for (const p of [a, b]) {
      const s = p === a ? 1 : -1, cr = .20; // fingers a little across, as the forearm comes from the shoulder
      const F: V3 = [s * (f[0] + f[2] * cr), .10, s * (f[2] - f[0] * cr)], l = Math.hypot(...F); for (let k = 0; k < 3; k++) F[k] /= l; const N: V3 = [F[2], 0, -F[0]], n = Math.hypot(N[0], N[2]); N[0] /= n; N[2] /= n; // the palm looks to the player's left
      p.clasp = p.clasp ?? { palm: N, tips: F }; p.clasp.palm = N; p.clasp.tips = F; const u = .095 - ALONG - back, v = .045 - OUT - gap;
      p.reach = [(A[0] + B[0]) / 2 + F[0] * u + N[0] * v, y + F[1] * u, (A[2] + B[2]) / 2 + F[2] * u + N[2] * v]; p.reachV = null; p.reachW = w; p.reachSide = 1;
    }
    if (t > GRASP.open + .54) this.stop();
  }
  stop() { if (this.done) return; this.done = true; for (const p of [this.a, this.b]) { p.reach = null; p.reachW = 0; p.clasp = null; p.reachSide = 0; } }
}
