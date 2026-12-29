// Cricket ball flight and bounce. SI units. +z is the direction the bowler bowls.
import { V3, clamp, len3 } from '../core/math';
export const R = .0362, MASS = .16, G = 9.81; const K = .5 * 1.18 * Math.PI * R * R / MASS; // aerodynamic factor per metre
export const H = 1 / 240, ROPE_R = 66.1;
export interface BallState { p: V3; v: V3; /** spin, rad/s */ w: V3; /** conventional swing -1..1 (+x) */ swing: number; bounces: number; rolling: boolean; t: number }
export interface Surface { bounce: number; grip: number; seam: number }
export const HARD: Surface = { bounce: .60, grip: .38, seam: .0 };
export const newBall = (): BallState => ({ p: [0, 1, 0], v: [0, 0, 0], w: [0, 0, 0], swing: 0, bounces: 0, rolling: false, t: 0 });
export const copyBall = (a: BallState): BallState => ({ p: [...a.p], v: [...a.v], w: [...a.w], swing: a.swing, bounces: a.bounces, rolling: a.rolling, t: a.t });
const onPitch = (x: number, z: number) => Math.abs(x) < 1.55 && Math.abs(z) < 11.6;
/** advance one fixed step; returns true on a bounce */
export function step(b: BallState, h = H, s: Surface = HARD, kick = 0): boolean {
  const { p, v, w } = b; b.t += h;
  if (b.rolling) { const sp = Math.hypot(v[0], v[2]), dec = (1.7 + .035 * sp * sp * .35) * h, k = sp > dec ? (sp - dec) / sp : 0; v[0] *= k; v[2] *= k; p[0] += v[0] * h; p[2] += v[2] * h; p[1] = R; w[0] = v[2] / R; w[2] = -v[0] / R; return false; }
  const V = len3(v[0], v[1], v[2]) || 1e-6, W = len3(w[0], w[1], w[2]);
  const cd = .42 + .06 * clamp((22 - V) / 12, 0, 1); let ax = -K * cd * V * v[0], ay = -G - K * cd * V * v[1], az = -K * cd * V * v[2];
  if (W > 1) { // Magnus: Cl from the spin parameter S = rw/v
    const S = R * W / V, cl = 1 / (2 + 1 / Math.max(S, .01)), m = K * cl * V / W; ax += m * V * (w[1] * v[2] - w[2] * v[1]) / V * 1; ay += m * V * (w[2] * v[0] - w[0] * v[2]) / V; az += m * V * (w[0] * v[1] - w[1] * v[0]) / V; }
  if (b.swing && b.bounces === 0) ax += b.swing * K * .185 * V * V * clamp((V - 18) / 12, 0, 1) * clamp((44 - V) / 6, .25, 1) * clamp(b.t * 3.2, .15, 1);
  v[0] += ax * h; v[1] += ay * h; v[2] += az * h; p[0] += v[0] * h; p[1] += v[1] * h; p[2] += v[2] * h;
  if (p[1] < R && v[1] < 0) {
    p[1] = R; const pit = onPitch(p[0], p[2]), vy = -v[1], e = (pit ? s.bounce : .44) * clamp(1.08 - vy * .012, .6, 1.05), mu = pit ? s.grip : .5;
    // slip of the contact point: v_t + w x (-R n)
    const ux = v[0] + w[2] * R, uz = v[2] - w[0] * R, U = Math.hypot(ux, uz) || 1e-6, jn = (1 + e) * vy, j = Math.min(mu * jn, 2 / 7 * U), jx = -j * ux / U, jz = -j * uz / U;
    v[0] += jx + kick; v[2] += jz; v[1] = e * vy; w[2] += 2.5 * jx / R; w[0] -= 2.5 * jz / R; w[1] *= .8; b.bounces++;
    if (v[1] < .55) { b.rolling = true; v[1] = 0; } return true;
  }
  return false;
}
export interface DeliverySpec { release: V3; /** pitching point */ tx: number; tz: number; speed: number; w: V3; swing: number; kick: number; surface: Surface }
/** aim so that the ball, with drag, swing and spin, pitches on the target */
export function solveDelivery(d: DeliverySpec): V3 {
  const run = (yaw: number, pit: number) => { const b = newBall(); b.p = [...d.release]; b.v = [Math.sin(yaw) * Math.cos(pit) * d.speed, Math.sin(pit) * d.speed, Math.cos(yaw) * Math.cos(pit) * d.speed]; b.w = [...d.w]; b.swing = d.swing; for (let i = 0; i < 700; i++) if (step(b, H, d.surface) || b.p[2] > 24) return b.p; return b.p; };
  let yaw = Math.atan2(d.tx - d.release[0], d.tz - d.release[2]); const D = Math.hypot(d.tx - d.release[0], d.tz - d.release[2]); let lo = -.75, hi = .5;
  for (let k = 0; k < 4; k++) { lo = -.75; hi = .5; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (run(yaw, m)[2] < d.tz) lo = m; else hi = m; } const e = run(yaw, (lo + hi) / 2); yaw += (d.tx - e[0]) / D; }
  const pit = (lo + hi) / 2; return [Math.sin(yaw) * Math.cos(pit) * d.speed, Math.sin(pit) * d.speed, Math.cos(yaw) * Math.cos(pit) * d.speed];
}
export interface Sample { t: number; p: V3; v: V3; bounced: boolean }
/** forward prediction used by the batter, fielders and AI */
export function predict(b0: BallState, dur: number, every = 8, s: Surface = HARD, kick = 0): Sample[] {
  const b = copyBall(b0), t0 = b.t, o: Sample[] = [{ t: 0, p: [...b.p], v: [...b.v], bounced: b.bounces > 0 }]; const n = Math.round(dur / H);
  for (let i = 1; i <= n; i++) { step(b, H, s, b.bounces === 0 ? kick : 0); if (i % every === 0) o.push({ t: b.t - t0, p: [...b.p], v: [...b.v], bounced: b.bounces > 0 }); if (Math.hypot(b.p[0], b.p[2]) > 80) break; } return o;
}
/** time and state when the ball first crosses plane z */
export function atPlane(b0: BallState, z: number, s: Surface = HARD, kick = 0) { const b = copyBall(b0), t0 = b.t; for (let i = 0; i < 900; i++) { step(b, H, s, b.bounces === 0 ? kick : 0); if (b.p[2] >= z) return { t: b.t - t0, p: [...b.p] as V3, v: [...b.v] as V3, bounced: b.bounces > 0 }; } return null; }
/** ballistic throw that arrives at `to`; returns velocity and flight time (flat trajectory preferred) */
export function solveThrow(from: V3, to: V3, speed: number) { const dx = to[0] - from[0], dz = to[2] - from[2], D = Math.hypot(dx, dz) || .01, ux = dx / D, uz = dz / D; let best = .25, bt = 1; let lo = -.3, hi = .75; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2, b = newBall(); b.p = [0, from[1], 0]; b.v = [0, Math.sin(m) * speed, Math.cos(m) * speed]; let y = -9; for (let k = 0; k < 900; k++) { step(b); if (b.bounces) { y = -9; break; } if (b.p[2] >= D) { y = b.p[1]; bt = b.t; break; } } if (y < to[1]) lo = m; else hi = m; best = m; } return { v: [ux * Math.cos(best) * speed, Math.sin(best) * speed, uz * Math.cos(best) * speed] as V3, t: bt }; }
