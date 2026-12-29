// Measures whether a pose is humanly possible: joint ranges, joint speeds and how well the bat sits in the hands.
import { cross, dot, norm, q4, qconj, qmul, qrot, sub, V3, v3 } from '../core/math';
import { Bn, Body, GRIP, Pose, Sd, wristAngles } from '../players/rig';
const DEG = Math.PI / 180, Q = q4(), P = q4(), a = v3(), b = v3(), c = v3(), h = v3(), n = v3(), w = v3();
const turnOf = (x: number[], y: number[]) => 2 * Math.acos(Math.min(1, Math.abs(x[0] * y[0] + x[1] * y[1] + x[2] * y[2] + x[3] * y[3]))) / DEG;
const local = (o: Pose, i: number, pa: number) => { qconj(Q, o.q[pa]); return qmul(q4(), Q, o.q[i]); };
export type Tops = Record<string, number>;
/** allowed extremes; speeds in degrees per second (m/s for wrist), distances in metres */
export const ALLOWED: Tops = { headYaw: 71, headUp: 41, headDown: 46, headTilt: 26, headSpeed: 420, elbow: 151, hyper: 1, roll: 84, flex: 71, ulnar: 41, radial: 25, upperArm: 3400, foreArm: 4500, bat: 3400, wristPath: 22, fist: .03, hands: .03, tilt: 40, inBody: .05 };
export class Meter {
  top: Tops = {}; at: Record<string, string> = {}; private prev = new Pose(); private has = false;
  private put(k: string, v: number, label: string) { if (!(v <= (this.top[k] ?? -1))) { this.top[k] = v; this.at[k] = label; } }
  cut() { this.has = false; }
  add(B: Body, o: Pose, dt: number, label = '') {
    const C = Bn.Spine2, hd = local(o, Bn.Head, C), [x, y, z, k] = hd, put = (m: string, v: number) => this.put(m, v, label);
    put('headYaw', Math.abs(Math.atan2(2 * (x * z + y * k), 1 - 2 * (x * x + y * y))) / DEG); const pit = Math.asin(Math.max(-1, Math.min(1, -2 * (y * z - x * k)))) / DEG; put('headDown', pit); put('headUp', -pit); put('headTilt', Math.abs(Math.atan2(2 * (x * y + z * k), 1 - 2 * (x * x + z * z))) / DEG);
    for (let si = 0; si < 2; si++) {
      const O = si ? Bn.R : Bn.L, S = B.side[si], sd = si ? 'R' : 'L'; sub(a, o.p[O + Sd.Fore], o.p[O + Sd.Arm]); sub(b, o.p[O + Sd.Hand], o.p[O + Sd.Fore]); norm(a); norm(b); const el = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / DEG; put('elbow', el);
      cross(c, a, b); qrot(n, o.q[O + Sd.Arm], S.n0); put('hyper', dot(c, n) < 0 ? el - 2 : 0);
      qconj(Q, o.q[O + Sd.Fore]); qmul(P, Q, o.q[O + Sd.Hand]); wristAngles(S, P, w); this.put('roll', Math.abs(w[0]) / .7, sd + label); this.put('flex', Math.abs(w[1]), sd + label); this.put('ulnar', w[2], sd + label); this.put('radial', -w[2], sd + label);
      if (o.bat.on && o.bat.at[si] > .98) { qrot(h, o.q[O + Sd.Hand], S.h0); qrot(n, o.q[O + Sd.Hand], S.p0); const f: V3 = [0, 0, 0]; for (let i = 0; i < 3; i++) f[i] = o.p[O + Sd.Hand][i] + h[i] * GRIP.out + n[i] * GRIP.deep - o.bat.p[i]; const al = dot(f, o.bat.d); { const k = Math.hypot(1, GRIP.slant), th = v3(); if (si) cross(th, h, n); else cross(th, n, h); for (let i = 0; i < 3; i++) f[i] += 0; const ca = (dot(th, o.bat.d) + dot(h, o.bat.d) * GRIP.slant) / k; this.put('tilt', Math.acos(Math.max(-1, Math.min(1, ca))) / DEG, sd + label); } this.put('fist', Math.hypot(f[0] - o.bat.d[0] * al, f[1] - o.bat.d[1] * al, f[2] - o.bat.d[2] * al), sd + label); this.put('hands', Math.abs(al - (si === (o.bat.m < 0 ? 1 : 0) ? GRIP.top : GRIP.bottom)), sd + label); }
    }
    if (o.bat.on && o.bat.at[0] > .98 && o.bat.at[1] > .98) for (let k = 0; k < 7; k++) { const g: V3 = [0, 1, 2].map((i) => o.bat.p[i] + o.bat.d[i] * (.3 + k * .09)) as V3; const near = (A: V3, Z: V3, r: number, nm: string) => { sub(a, Z, A); sub(b, g, A); const u = Math.max(0, Math.min(1, dot(a, b) / (dot(a, a) || 1))); this.put('inBody', r - Math.hypot(b[0] - a[0] * u, b[1] - a[1] * u, b[2] - a[2] * u), nm + label); };
      near(o.p[0], o.p[Bn.Neck], .15, 'trunk'); qrot(c, o.q[Bn.Head], [0, .09, 0]); near(o.p[Bn.Head], [0, 1, 2].map((i) => o.p[Bn.Head][i] + c[i]) as V3, .165, 'helmet'); for (const O of [Bn.L, Bn.R]) { near(o.p[O + Sd.UpLeg], o.p[O + Sd.Leg], .09, 'thigh'); near(o.p[O + Sd.Leg], o.p[O + Sd.Foot], .10, 'shin'); } }
    if (this.has && dt > 0) {
      const u = this.prev; put('headSpeed', turnOf(local(u, Bn.Head, C), hd) / dt);
      for (const O of [Bn.L, Bn.R]) { const sd = O === Bn.R ? 'R' : 'L'; this.put('upperArm', turnOf(local(u, O + Sd.Arm, C), local(o, O + Sd.Arm, C)) / dt, sd + label); this.put('foreArm', turnOf(local(u, O + Sd.Fore, C), local(o, O + Sd.Fore, C)) / dt, sd + label); this.put('wristPath', Math.hypot(...this.rel(a, o, O + Sd.Hand).map((v, i) => v - this.rel(b, u, O + Sd.Hand)[i])) / dt, sd + label); }
      if (o.bat.on && u.bat.on) { qconj(Q, u.q[C]); qrot(a, Q, u.bat.d); qconj(Q, o.q[C]); qrot(b, Q, o.bat.d); put('bat', Math.acos(Math.min(1, dot(a, b))) / DEG / dt); }
    }
    this.prev.copy(o); this.has = true;
  }
  private rel(out: V3, o: Pose, i: number) { sub(out, o.p[i], o.p[Bn.Spine2]); qconj(Q, o.q[Bn.Spine2]); return qrot(out, Q, out); }
  /** list of everything outside the allowed range */
  bad(lim = ALLOWED) { return Object.keys(lim).filter((k) => !(this.top[k] === undefined || this.top[k] <= lim[k])).map((k) => `${k} ${this.top[k].toFixed(k === 'fist' || k === 'hands' ? 3 : 0)} at ${this.at[k]}`); }
}
