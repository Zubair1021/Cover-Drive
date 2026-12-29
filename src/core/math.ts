// Allocation-free vector/quaternion helpers on flat arrays. Quaternions are [x, y, z, w].
export type V3 = [number, number, number];
export type Arr = Float32Array | number[];
export const PI = Math.PI, TAU = PI * 2, DEG = PI / 180;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrapPi = (a: number) => { a = (a + PI) % TAU; return a < 0 ? a + PI : a - PI; };
export const len3 = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);

export const v3 = (x = 0, y = 0, z = 0): V3 => [x, y, z];
export const sub = (o: V3, a: V3, b: V3): V3 => { o[0] = a[0] - b[0]; o[1] = a[1] - b[1]; o[2] = a[2] - b[2]; return o; };
export const addS = (o: V3, a: V3, b: V3, s: number): V3 => { o[0] = a[0] + b[0] * s; o[1] = a[1] + b[1] * s; o[2] = a[2] + b[2] * s; return o; };
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (o: V3, a: V3, b: V3): V3 => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; return o; };
export const norm = (o: V3, a: V3 = o): V3 => { const l = len3(a[0], a[1], a[2]) || 1; o[0] = a[0] / l; o[1] = a[1] / l; o[2] = a[2] / l; return o; };
export const set3 = (o: V3, x: number, y: number, z: number): V3 => { o[0] = x; o[1] = y; o[2] = z; return o; };

export type Q = [number, number, number, number];
export const q4 = (): Q => [0, 0, 0, 1];
export const qmul = (o: Q, a: Q, b: Q): Q => {
  const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2];
  o[0] = x; o[1] = y; o[2] = z; o[3] = w; return o;
};
export const qconj = (o: Q, a: Q): Q => { o[0] = -a[0]; o[1] = -a[1]; o[2] = -a[2]; o[3] = a[3]; return o; };
export const qcopy = (o: Q, a: Q): Q => { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; o[3] = a[3]; return o; };
export const qnorm = (o: Q): Q => { const l = Math.hypot(o[0], o[1], o[2], o[3]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; o[3] /= l; return o; };
export const qaxis = (o: Q, x: number, y: number, z: number, a: number): Q => { const s = Math.sin(a / 2); o[0] = x * s; o[1] = y * s; o[2] = z * s; o[3] = Math.cos(a / 2); return o; };
export const qrot = (o: V3, q: Q, v: V3): V3 => {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  const a = v[0] + w * tx + y * tz - z * ty, b = v[1] + w * ty + z * tx - x * tz, c = v[2] + w * tz + x * ty - y * tx; o[0] = a; o[1] = b; o[2] = c; return o;
};
/** yaw (y), pitch (x, positive bends forward for a +z facing body), roll (z), applied Y*X*Z */
export const qeuler = (o: Q, pitch: number, yaw: number, roll: number): Q => {
  const cx = Math.cos(pitch / 2), sx = Math.sin(pitch / 2), cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cz = Math.cos(roll / 2), sz = Math.sin(roll / 2);
  o[0] = sx * cy * cz + cx * sy * sz; o[1] = cx * sy * cz - sx * cy * sz; o[2] = cx * cy * sz - sx * sy * cz; o[3] = cx * cy * cz + sx * sy * sz; return o;
};
export const qslerp = (o: Q, a: Q, b: Q, t: number): Q => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1; if (d < 0) { d = -d; s = -1; }
  let ka = 1 - t, kb = t * s; if (d < .9995) { const h = Math.acos(d), i = 1 / Math.sin(h); ka = Math.sin((1 - t) * h) * i; kb = Math.sin(t * h) * i * s; }
  o[0] = a[0] * ka + b[0] * kb; o[1] = a[1] * ka + b[1] * kb; o[2] = a[2] * ka + b[2] * kb; o[3] = a[3] * ka + b[3] * kb; return qnorm(o);
};
export const qbetween = (o: Q, a: V3, b: V3): Q => { // unit vectors
  const d = dot(a, b); if (d < -.9999) { const ax = Math.abs(a[0]) < .9 ? 1 : 0; const c: V3 = ax ? [0, a[2], -a[1]] : [-a[2], 0, a[0]]; norm(c); o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = 0; return o; }
  o[0] = a[1] * b[2] - a[2] * b[1]; o[1] = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; o[3] = 1 + d; return qnorm(o);
};
const X: V3 = [0, 0, 0], Y: V3 = [0, 0, 0], Z: V3 = [0, 0, 0];
/** rotation whose local x axis is `x` and whose local y axis is as close to `y` as possible */
export const qbasis = (o: Q, x: V3, y: V3): Q => {
  norm(X, x); cross(Z, X, y); norm(Z); cross(Y, Z, X);
  const m00 = X[0], m10 = X[1], m20 = X[2], m01 = Y[0], m11 = Y[1], m21 = Y[2], m02 = Z[0], m12 = Z[1], m22 = Z[2], tr = m00 + m11 + m22;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; o[3] = s / 4; o[0] = (m21 - m12) / s; o[1] = (m02 - m20) / s; o[2] = (m10 - m01) / s; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; o[3] = (m21 - m12) / s; o[0] = s / 4; o[1] = (m01 + m10) / s; o[2] = (m02 + m20) / s; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; o[3] = (m02 - m20) / s; o[0] = (m01 + m10) / s; o[1] = s / 4; o[2] = (m12 + m21) / s; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; o[3] = (m10 - m01) / s; o[0] = (m02 + m20) / s; o[1] = (m12 + m21) / s; o[2] = s / 4; }
  return qnorm(o);
};
/** twist component of q about unit axis a */
export const qtwist = (o: Q, q: Q, a: V3): Q => { const d = q[0] * a[0] + q[1] * a[1] + q[2] * a[2]; o[0] = a[0] * d; o[1] = a[1] * d; o[2] = a[2] * d; o[3] = q[3]; if (Math.abs(o[0]) + Math.abs(o[1]) + Math.abs(o[2]) + Math.abs(o[3]) < 1e-6) { o[0] = o[1] = o[2] = 0; o[3] = 1; } return qnorm(o); };

/** small seeded PRNG so a match can be reproduced in tests */
export class Rng { constructor(public s = (Math.random() * 2 ** 32) >>> 0) {} next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } range(a: number, b: number) { return a + (b - a) * this.next(); } gauss(s = 1) { return s * Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(TAU * this.next()); } pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; } chance(p: number) { return this.next() < p; } }
