// A bat swing as one continuous movement. The blade turns on an arc and is quickest at the ball, the hands carry it from the back shoulder
// out in front of the chest, and the body keys of the stroke run underneath. The result is baked into an ordinary clip.
import { at, BASE, Clip, Ctl, ctlBuf } from './rig';
import { V3 } from '../core/math';
type Row = readonly number[];
/** curve through [time, value, ...] rows, smooth in speed, never overshooting */
export function curve(rows: readonly Row[], t: number): number[] {
  const n = rows.length, w = rows[0].length - 1; if (t <= rows[0][0]) return rows[0].slice(1); if (t >= rows[n - 1][0]) return rows[n - 1].slice(1); let i = 0; while (t > rows[i + 1][0]) i++;
  const slope = (k: number, c: number) => { if (k <= 0 || k >= n - 1) return 0; const h0 = rows[k][0] - rows[k - 1][0], h1 = rows[k + 1][0] - rows[k][0], a = (rows[k][c] - rows[k - 1][c]) / h0, b = (rows[k + 1][c] - rows[k][c]) / h1; if (a * b <= 0) return 0; const p = 2 * h1 + h0, q = h1 + 2 * h0; return (p + q) / (p / a + q / b); };
  const h = rows[i + 1][0] - rows[i][0], u = (t - rows[i][0]) / h, u2 = u * u, u3 = u2 * u, out: number[] = []; for (let c = 1; c <= w; c++) out.push((2 * u3 - 3 * u2 + 1) * rows[i][c] + (u3 - 2 * u2 + u) * h * slope(i, c) + (3 * u2 - 2 * u3) * rows[i + 1][c] + (u3 - u2) * h * slope(i + 1, c)); return out;
}
export interface Swing {
  /** time, blade angle from hanging straight down (90 = level, towards the bowler; 180 = straight up; minus = behind the batter), heading of the arc (0 = at the bowler, 90 = off side, -90 = leg side) */ arc: Row[];
  /** time, grip point */ hands: Row[]; /** elbows, front and back */ front: Row[]; rear: Row[]; /** turn of the face about the handle, + closes it */ roll?: Row[];
  /** the blade goes round the body (cut, pull, sweep) instead of past it: 1 towards leg, -1 towards off */ flat?: number;
}
const D = Math.PI / 180, norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/** direction handle -> toe and face of the blade at time t */
export function blade(w: Swing, t: number): { d: V3; f: V3 } {
  const [th, az] = curve(w.arc, t), s = Math.sin(th * D), c = Math.cos(th * D), sa = Math.sin(az * D), ca = Math.cos(az * D), d: V3 = [-sa * s, -c, ca * s]; let f: V3 = w.flat ? [ca * w.flat, 0, sa * w.flat] : [-sa * c, s, ca * c];
  const r = (w.roll ? curve(w.roll, t)[0] : 0) * D; if (r) { const x: V3 = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], cr = Math.cos(r), sr = Math.sin(r); f = [f[0] * cr + x[0] * sr, f[1] * cr + x[1] * sr, f[2] * cr + x[2] * sr]; } return { d, f: norm(f) };
}
/** body keys + swing -> clip. Outside `from`..`to` the bat follows the keys. */
export function swingClip(keys: [number, Partial<Ctl>][], base: Ctl | undefined, w: Swing, from: number, to: number): Clip {
  const body = new Clip(keys, base ?? BASE), times = new Set<number>(keys.map((k) => k[0])); for (let k = Math.ceil(from * 60); k <= to * 60 + 1e-6; k++) times.add(k / 60); const T = [...times].sort((a, b) => a - b).filter((t, i, all) => !i || t - all[i - 1] > .004 || keys.some((k) => k[0] === t)), B = at('bat'), P = at('bd'), F = at('bf'), L = at('el'), R = at('er');
  const v = T.map((t) => { const o = body.sample(t, ctlBuf()); if (t >= from - 1e-6 && t <= to + 1e-6) { const { d, f } = blade(w, t), h = curve(w.hands, t), l = norm(curve(w.front, t) as V3), r = norm(curve(w.rear, t) as V3); for (let i = 0; i < 3; i++) { o[B + i] = h[i]; o[P + i] = d[i]; o[F + i] = f[i]; o[L + i] = l[i]; o[R + i] = r[i]; } } return o; }); return Clip.baked(T, v);
}
