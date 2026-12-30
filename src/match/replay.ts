// Compact ring buffer of skeleton poses. Nine seconds of fifteen players fit in under 3 MB.
import * as THREE from 'three';
import { lerp, Q, q4, qslerp, V3, wrapPi } from '../core/math';
import { NB } from '../players/rig';
import type { Wicket } from '../world/field';
import type { Actor } from './actor';

const FPS = 50, SECONDS = 9, N = FPS * SECONDS, MAX = 16, QN = NB * 4, FN = 19, W = 2 * 35;
const a = q4(), b = q4();
const rd = (d: Int16Array, o: number, q: Q) => { for (let k = 0; k < 4; k++) q[k] = d[o + k] / 32000; return q; };

export class Recorder {
  private q = new Int16Array(N * MAX * QN);
  private f = new Float32Array(N * MAX * FN);
  private ball = new Float32Array(N * 8);
  private wk = new Float32Array(N * W);
  private t = new Float32Array(N);
  private head = 0; private count = 0; private acc = 0; time = 0; private actors: Actor[] = [];

  /** call when the cast changes or a camera cut makes older frames useless */
  clear(actors: Actor[]) { this.hold = false; this.actors = actors.slice(0, MAX); this.count = 0; this.head = 0; this.time = 0; this.acc = 1; }

  capture(dt: number, ball: THREE.Object3D, wickets: Wicket[]) {
    this.time += dt; if (this.hold) return; this.acc += dt; if (this.acc < 1 / FPS) return; this.acc = Math.min(this.acc - 1 / FPS, 1 / FPS);
    const i = this.head; this.head = (i + 1) % N; this.count = Math.min(N, this.count + 1); this.t[i] = this.time;
    this.actors.forEach((x, k) => {
      const P = x.ch.pose, o = (i * MAX + k) * QN, g = (i * MAX + k) * FN, B = P.bat;
      for (let j = 0; j < NB; j++) for (let c = 0; c < 4; c++) this.q[o + j * 4 + c] = P.q[j][c] * 32000;
      this.f.set([...P.hips, ...x.pos, x.yaw, ...B.p, ...B.d, ...B.f, B.on, x.ch.mesh.visible ? 1 : 0, 0], g);
    });
    this.ball.set([ball.position.x, ball.position.y, ball.position.z, ball.quaternion.x, ball.quaternion.y, ball.quaternion.z, ball.quaternion.w, ball.visible ? 1 : 0], i * 8);
    wickets[1].snapshot(this.wk, wickets[0].snapshot(this.wk, i * W));
  }
  get oldest() { return this.count ? this.t[(this.head - this.count + N) % N] : 0; }

  /** put every recorded object back to time `time` */
  show(time: number, ball: THREE.Object3D, wickets: Wicket[]) {
    if (this.count < 2) return; let lo = 0, hi = this.count - 1; const at = (k: number) => (this.head - this.count + k + N) % N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.t[at(m)] <= time) lo = m; else hi = m; }
    const i = at(lo), j = at(hi), u = Math.min(1, Math.max(0, (time - this.t[i]) / Math.max(1e-4, this.t[j] - this.t[i]))), F = this.f;
    this.actors.forEach((x, k) => {
      const P = x.ch.pose, oi = (i * MAX + k) * QN, oj = (j * MAX + k) * QN, gi = (i * MAX + k) * FN, gj = (j * MAX + k) * FN, L = (n: number) => lerp(F[gi + n], F[gj + n], u);
      for (let n = 0; n < NB; n++) qslerp(P.q[n], rd(this.q, oi + n * 4, a), rd(this.q, oj + n * 4, b), u);
      for (let n = 0; n < 3; n++) { P.hips[n] = L(n); x.pos[n] = L(3 + n); P.bat.p[n] = L(7 + n); P.bat.d[n] = L(10 + n); P.bat.f[n] = L(13 + n); }
      x.yaw = F[gi + 6] + wrapPi(F[gj + 6] - F[gi + 6]) * u; P.bat.on = F[gi + 16]; x.ch.mesh.visible = F[gi + 17] > .5; P.fk(x.ch.body); x.commit();
    });
    const B = this.ball; ball.position.set(lerp(B[i * 8], B[j * 8], u), lerp(B[i * 8 + 1], B[j * 8 + 1], u), lerp(B[i * 8 + 2], B[j * 8 + 2], u));
    ball.quaternion.set(B[i * 8 + 3], B[i * 8 + 4], B[i * 8 + 5], B[i * 8 + 6]).slerp(new THREE.Quaternion(B[j * 8 + 3], B[j * 8 + 4], B[j * 8 + 5], B[j * 8 + 6]), u); ball.visible = B[i * 8 + 7] > .5;
    wickets[1].restore(this.wk, wickets[0].restore(this.wk, i * W));
  }
  private place(time: number) { let k = this.count - 1; while (k > 0 && this.t[(this.head - this.count + k + N) % N] > time) k--; const i = (this.head - this.count + k + N) % N, j = k < this.count - 1 ? (i + 1) % N : i; return [i, j, j === i ? 0 : Math.min(1, Math.max(0, (time - this.t[i]) / Math.max(1e-4, this.t[j] - this.t[i])))]; }
  /** shoulder and toe of a batter's bat, in the ground's frame */
  batAt(time: number, who: number, neck: V3, toe: V3): boolean {
    if (this.count < 2 || who < 0) return false; const [i, j, u] = this.place(time), F = this.f, a = (i * MAX + who) * FN, b = (j * MAX + who) * FN, L = (n: number) => lerp(F[a + n], F[b + n], u); if (F[a + 16] < .5) return false; const y = F[a + 6] + wrapPi(F[b + 6] - F[a + 6]) * u, c = Math.cos(y), s = Math.sin(y), l = Math.hypot(L(10), L(11), L(12)) || 1;
    for (const [o, k] of [[neck, .27], [toe, .89]] as [V3, number][]) { const x = L(7) + L(10) / l * k, z = L(9) + L(12) / l * k; o[0] = L(3) + c * x + s * z; o[1] = L(4) + L(8) + L(11) / l * k; o[2] = L(5) - s * x + c * z; } return true;
  }
  actorAt(time: number, who: number, o: V3): boolean { if (this.count < 2 || who < 0) return false; const [i] = this.place(time), g = (i * MAX + who) * FN; for (let n = 0; n < 3; n++) o[n] = this.f[g + 3 + n]; return true; }
  /** stop storing so the start of the ball is not overwritten; the clock goes on */ hold = false;
  /** the ball between two pictures as well: at full pace it moves half a metre from one to the next */
  ballOn(time: number, o: V3) { const [i, j, u] = this.place(time), B = this.ball; for (let n = 0; n < 3; n++) o[n] = lerp(B[i * 8 + n], B[j * 8 + n], u); return o; }
  ballAt(time: number, o: V3) { let k = this.count - 1; while (k > 0 && this.t[(this.head - this.count + k + N) % N] > time) k--; const i = (this.head - this.count + k + N) % N; o[0] = this.ball[i * 8]; o[1] = this.ball[i * 8 + 1]; o[2] = this.ball[i * 8 + 2]; return o; }
}
