// Control rig. Poses are world-space "delta from bind" rotations per bone, which makes
// mocap, hand-authored key poses and IK blend in one simple representation.
import { addS, clamp, cross, dot, lerp, norm, Q, q4, qaxis, qbasis, qbetween, qconj, qcopy, qeuler, qmul, qnorm, qrot, qslerp, qtwist, set3, smooth, sub, V3, v3, DEG } from '../core/math';

export interface LookMeta { id: string; height: number; hair: string | null; brow: number; hairColor: V3; joints: V3[]; toe: V3[]; tip: V3[][]; pinky: V3[] }
export interface PlayersMeta { verts: number; indexCount: number; posScale: number; posY: number; bones: [string, number][]; parts: Record<string, { g: number; l: [number, number][] }>; looks: LookMeta[] }

export const NB = 42;
/** bone indices (must match tools/build-assets.mjs) */
export const enum Bn { Hips, Spine, Spine1, Spine2, Neck, Head, L = 6, R = 24 }
/** offsets inside a side block */
export const enum Sd { Shoulder, Arm, Fore, Twist, Hand, Thumb1, Thumb2, Thumb3, Index1, Index2, Index3, Mid1, Mid2, Mid3, UpLeg, Leg, Foot, Toe }

interface SideRest { u0: V3; l0: V3; n0: V3; la: number; lb: number; h0: V3; p0: V3; hq: Q; armQ: Q; foreQ: Q; tw: V3; k: V3; tu: V3; tl: V3; ta: number; tb: number; tn: V3; uq: Q; lq: Q; ball: V3; toeLen: number; curl: V3; thumbAxis: V3; clavDir: V3; /** elbow bend of the bind pose in degrees */ bend: number; /** 1 for the right side */ k0: number }
const qinvb = (x: V3, y: V3): Q => { const q = q4(); qbasis(q, x, y); return qconj(q, q) as Q; };

/** Per-look constants derived from the bind pose. */
export class Body {
  J: V3[]; parent: Int8Array; side: SideRest[]; s: number; legLen: number; meta: LookMeta;
  constructor(m: PlayersMeta, look: LookMeta) {
    this.meta = look; this.J = look.joints; this.parent = Int8Array.from(m.bones, (b) => b[1]); const J = this.J;
    this.side = [Bn.L, Bn.R].map((o, si) => {
      const d = (a: number, b: number) => norm(sub(v3(), J[o + b], J[o + a])), ln = (a: number, b: number) => Math.hypot(...sub(v3(), J[o + b], J[o + a]));
      const u0 = d(Sd.Arm, Sd.Fore), l0 = d(Sd.Fore, Sd.Hand), n0 = norm(cross(v3(), u0, l0)), h0 = d(Sd.Hand, Sd.Mid1);
      const across = sub(v3(), look.pinky[si], J[o + Sd.Index1]); let p0 = norm(cross(v3(), h0, across)); if (p0[0] * (si ? -1 : 1) > 0) p0 = [-p0[0], -p0[1], -p0[2]]; // palm faces the body
      const tu = d(Sd.UpLeg, Sd.Leg), tl = d(Sd.Leg, Sd.Foot), tn = norm(cross(v3(), tu, [0, 0, 1])), ball = v3(J[o + Sd.Toe][0], 0, J[o + Sd.Toe][2]);
      const th = norm(sub(v3(), J[o + Sd.Thumb2], J[o + Sd.Thumb1]));
      return { u0, l0, n0, la: ln(Sd.Arm, Sd.Fore), lb: ln(Sd.Fore, Sd.Hand), h0, p0, hq: qinvb(h0, p0), armQ: qinvb(u0, n0), foreQ: qinvb(l0, n0), tw: l0, k: n0, tu, tl, ta: ln(Sd.UpLeg, Sd.Leg), tb: ln(Sd.Leg, Sd.Foot), tn, uq: qinvb(tu, tn), lq: qinvb(tl, tn), ball, toeLen: .06, curl: norm(cross(v3(), h0, p0)), thumbAxis: norm(cross(v3(), th, p0)), clavDir: d(Sd.Shoulder, Sd.Arm), bend: Math.acos(dot(u0, l0)) / DEG, k0: si };
    });
    this.legLen = this.side[0].ta + this.side[0].tb; this.s = J[Bn.Hips][1] / .994;
  }
}

/** the held bat of a pose. `at` says how firmly each hand holds it, `e` where each elbow points, `m` is -1 for left-handers */
export interface HeldBat { p: V3; d: V3; f: V3; on: number; at: [number, number]; e: [V3, V3]; /** solved elbow direction in chest space and wrist rotation, for continuity */ u: [V3, V3]; w: [Q, Q]; m: number; /** arms worked out beforehand for this moment of a stroke, see trackOf */ lead: Arms | null }
export interface Arms { u: [V3, V3]; w: [Q, Q] }
/** cosine of half the largest turn (130 degrees) a bat is blended straight across */
const STRAIGHT = .42;
export class Pose {
  q: Q[] = Array.from({ length: NB }, q4); p: V3[] = Array.from({ length: NB }, () => v3()); hips: V3 = v3(0, 1, 0);
  /** held bat: grip point, direction handle->toe and face normal, in character space */
  bat: HeldBat = { p: v3(), d: v3(0, -1, 0), f: v3(0, 0, 1), on: 0, at: [0, 0], u: [v3(), v3()], w: [q4(), q4()], e: [v3(.5, -.5, -.5), v3(-.5, -.5, -.5)], m: 1, lead: null };
  copy(o: Pose) {
    for (let i = 0; i < NB; i++) { qcopy(this.q[i], o.q[i]); vcopy(this.p[i], o.p[i]); } vcopy(this.hips, o.hips); const a = this.bat, b = o.bat; vcopy(a.p, b.p); vcopy(a.d, b.d); vcopy(a.f, b.f); a.on = b.on; a.m = b.m; for (let k = 0; k < 2; k++) { a.at[k] = b.at[k]; vcopy(a.e[k], b.e[k]); vcopy(a.u[k], b.u[k]); qcopy(a.w[k], b.w[k]); } return this;
  }
  /** Blend two poses joint by joint. Every joint turns the short way relative to its parent, so limbs cannot swing round the body,
   * and the bat travels relative to the chest. Both inputs must have up-to-date joint positions (fk). */
  blend(a: Pose, b: Pose, t: number, body: Body) {
    qslerp(this.q[0], a.q[0], b.q[0], t); for (let k = 0; k < 3; k++) this.hips[k] = lerp(a.hips[k], b.hips[k], t);
    for (let i = 1; i < NB; i++) { const pa = body.parent[i]; qconj(Q0, a.q[pa]); qmul(Q0, Q0, a.q[i]); qconj(Q1, b.q[pa]); qmul(Q1, Q1, b.q[i]); qslerp(Q0, Q0, Q1, t); qnorm(qmul(this.q[i], this.q[pa], Q0)); }
    this.fk(body); const o = this.bat, x = a.bat, y = b.bat, C = Bn.Spine2; o.on = x.on || y.on; o.m = y.on ? y.m : x.m; if (!o.on) return this; const A = x.on ? x : y, B = y.on ? y : x;
    // both hands on it from start to end: the bat goes the short way across, seen from the chest, and the arms follow it
    if (x.on && y.on && Math.min(x.at[0], x.at[1], y.at[0], y.at[1]) > .98) {
      qconj(Q0, a.q[C]); qconj(Q1, b.q[C]); qbasis(Q2, x.d, x.f); qmul(Q2, Q0, Q2); qbasis(Q3, y.d, y.f); qmul(Q3, Q1, Q3);
      if (Math.abs(Q2[0] * Q3[0] + Q2[1] * Q3[1] + Q2[2] * Q3[2] + Q2[3] * Q3[3]) > STRAIGHT) {
        qslerp(Q2, Q2, Q3, t); qnorm(qmul(Q2, this.q[C], Q2)); sub(T1, x.p, a.p[C]); qrot(T1, Q0, T1); sub(T2, y.p, b.p[C]); qrot(T2, Q1, T2); mix(T1, T1, T2, t); qrot(T1, this.q[C], T1); addS(o.p, this.p[C], T1, 1); qrot(o.d, Q2, XA); qrot(o.f, Q2, YA);
        for (let k = 0; k < 2; k++) { o.at[k] = lerp(x.at[k], y.at[k], t); qrot(T1, Q0, x.e[k]); qrot(T2, Q1, y.e[k]); mix(T1, T1, T2, t); qrot(o.e[k], this.q[C], T1); } return this;
      }
    }
    // the arms were blended joint by joint, so let the bat ride in the bottom hand; the other hand follows it, or lets go early when it is not needed
    const si = o.m < 0 ? 0 : 1, H = (si ? Bn.R : Bn.L) + Sd.Hand, pa = x.on ? a : b, pb = y.on ? b : a; o.at[si] = lerp(A.at[si], B.at[si], t); const n = 1 - si; o.at[n] = B.at[n] < A.at[n] ? Math.max(B.at[n], A.at[n] * (1 - t * 2.2)) : lerp(A.at[n], B.at[n], smooth(.35, 1, t));
    qconj(Q0, pa.q[C]); qconj(Q1, pb.q[C]); qrot(T1, Q0, A.e[n]); qrot(T2, Q1, B.e[n]); mix(T1, T1, T2, t); qrot(o.e[n], this.q[C], T1);
    const O = H - Sd.Hand; for (let k = 0; k < 3; k++) o.e[si][k] = this.p[O + Sd.Fore][k] - (this.p[O + Sd.Arm][k] + this.p[H][k]) / 2; if (Math.hypot(o.e[si][0], o.e[si][1], o.e[si][2]) < .02) { qrot(T1, Q0, A.e[si]); qrot(T2, Q1, B.e[si]); mix(T1, T1, T2, t); qrot(o.e[si], this.q[C], T1); }
    qconj(Q0, pa.q[H]); qconj(Q1, pb.q[H]); sub(T1, A.p, pa.p[H]); qrot(T1, Q0, T1); sub(T2, B.p, pb.p[H]); qrot(T2, Q1, T2); mix(T1, T1, T2, t); qrot(T1, this.q[H], T1); addS(o.p, this.p[H], T1, 1);
    qbasis(Q2, A.d, A.f); qmul(Q2, Q0, Q2); qbasis(Q3, B.d, B.f); qmul(Q3, Q1, Q3); qslerp(Q2, Q2, Q3, t); qmul(Q2, this.q[H], Q2); qrot(o.d, Q2, XA); qrot(o.f, Q2, YA); return this;
  }
  fk(b: Body) {
    vcopy(this.p[0], this.hips); const t = T0;
    for (let i = 1; i < NB; i++) { const pa = b.parent[i]; sub(t, b.J[i], b.J[pa]); qrot(t, this.q[pa], t); const o = this.p[i], pp = this.p[pa]; o[0] = pp[0] + t[0]; o[1] = pp[1] + t[1]; o[2] = pp[2] + t[2]; }
    return this;
  }
  /** turn the whole pose about the vertical axis through the root (used when the root heading was set directly) */
  turn(a: number) {
    qaxis(Q0, 0, 1, 0, a); for (let i = 0; i < NB; i++) { qmul(this.q[i], Q0, this.q[i]); qrot(this.p[i], Q0, this.p[i]); } qrot(this.hips, Q0, this.hips); const o = this.bat; qrot(o.p, Q0, o.p); qrot(o.d, Q0, o.d); qrot(o.f, Q0, o.f); qrot(o.e[0], Q0, o.e[0]); qrot(o.e[1], Q0, o.e[1]); return this;
  }
}
const vcopy = (o: V3, a: V3): V3 => { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; return o; };
const mix = (o: V3, a: V3, b: V3, t: number): V3 => { o[0] = lerp(a[0], b[0], t); o[1] = lerp(a[1], b[1], t); o[2] = lerp(a[2], b[2], t); return o; };
const XA: V3 = [1, 0, 0], YA: V3 = [0, 1, 0];
const T0 = v3(), T1 = v3(), T2 = v3(), T3 = v3(), T4 = v3(), T5 = v3(), Q0 = q4(), Q1 = q4(), Q2 = q4(), Q3 = q4(), Q4 = q4();

// ---------------------------------------------------------------- key-pose controls
/** Everything the rig needs for one instant. Lengths are metres for a 1.8 m player. */
export interface Ctl {
  pel: V3; pr: V3; sp: V3; hd: V3;
  hl: V3; el: V3; wl: V3; gl: number; hr: V3; er: V3; wr: V3; gr: number;
  fl: number[]; fr: number[]; kn: number[];
  bat: V3; bd: V3; bf: V3; at: number[]; rel: number[];
}
/** neutral standing pose */
export const BASE: Ctl = {
  pel: [0, .975, 0], pr: [0, 0, 0], sp: [2, 0, 0], hd: [0, 0, 0],
  hl: [.27, .86, .06], el: [.35, 0, -1], wl: [0, 0, 0], gl: .35, hr: [-.27, .86, .06], er: [-.35, 0, -1], wr: [0, 0, 0], gr: .35,
  fl: [.12, 0, .02, 8, 0], fr: [-.12, 0, .02, -8, 0], kn: [0, 0],
  bat: [0, .8, .3], bd: [0, -1, 0], bf: [0, 0, 1], at: [0, 0], rel: [0, 0],
};
const KEYS = Object.keys(BASE) as (keyof Ctl)[], LAY: Record<string, [number, number]> = {}; let NC = 0;
for (const k of KEYS) { const v = BASE[k], n = Array.isArray(v) ? v.length : 1; LAY[k] = [NC, n]; NC += n; }
const flat = (c: Ctl) => { const o = new Float32Array(NC); for (const k of KEYS) { const [a, n] = LAY[k], v = c[k]; for (let i = 0; i < n; i++) o[a + i] = Array.isArray(v) ? v[i] : (v as number); } return o; };
export const ctlFrom = (p: Partial<Ctl>, base: Ctl = BASE): Ctl => ({ ...base, ...p });

/** Keyed clip with monotone cubic interpolation (no overshoot, so planted feet stay planted). */
export class Clip {
  t: Float32Array; v: Float32Array[]; m: Float32Array[]; readonly start: number; readonly end: number;
  /** from ready-made frames instead of keys */
  static baked(t: number[], v: Float32Array[]) { return new Clip([], undefined, { t, v }); }
  constructor(keys: [number, Partial<Ctl>][], base: Ctl = BASE, baked?: { t: number[]; v: Float32Array[] }) {
    let cur = base; this.v = baked ? baked.v : keys.map(([, p]) => flat((cur = { ...cur, ...p }))); this.t = Float32Array.from(baked ? baked.t : keys.map((k) => k[0])); const n = this.t.length;
    this.m = this.v.map(() => new Float32Array(NC)); this.start = this.t[0]; this.end = this.t[n - 1];
    for (let c = 0; c < NC; c++) for (let i = 1; i < n - 1; i++) { const h0 = this.t[i] - this.t[i - 1], h1 = this.t[i + 1] - this.t[i], d0 = (this.v[i][c] - this.v[i - 1][c]) / h0, d1 = (this.v[i + 1][c] - this.v[i][c]) / h1; if (d0 * d1 > 0) { const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; this.m[i][c] = (w1 + w2) / (w1 / d0 + w2 / d1); } }
  }
  sample(time: number, out: Float32Array) {
    const t = this.t, n = t.length; if (time <= t[0]) { out.set(this.v[0]); return out; } if (time >= t[n - 1]) { out.set(this.v[n - 1]); return out; }
    let i = 0; while (time > t[i + 1]) i++; const h = t[i + 1] - t[i], u = (time - t[i]) / h, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c = -2 * u3 + 3 * u2, d = (u3 - u2) * h, v0 = this.v[i], v1 = this.v[i + 1], m0 = this.m[i], m1 = this.m[i + 1];
    for (let k = 0; k < NC; k++) out[k] = a * v0[k] + b * m0[k] + c * v1[k] + d * m1[k]; return out;
  }
}
export const ctlBuf = () => new Float32Array(NC);
export const at = (k: keyof Ctl) => LAY[k][0];
const NEG_X = new Set<number>(); // channels whose sign flips when mirrored
for (const k of ['pel', 'hl', 'hr', 'el', 'er', 'bat', 'bd', 'bf'] as const) NEG_X.add(LAY[k][0]);
for (const k of ['pr', 'sp', 'hd'] as const) { NEG_X.add(LAY[k][0] + 1); NEG_X.add(LAY[k][0] + 2); }
for (const k of ['wl', 'wr'] as const) NEG_X.add(LAY[k][0] + 2);
for (const k of ['fl', 'fr'] as const) { NEG_X.add(LAY[k][0]); NEG_X.add(LAY[k][0] + 3); }
const SWAP: [keyof Ctl, keyof Ctl][] = [['hl', 'hr'], ['el', 'er'], ['wl', 'wr'], ['gl', 'gr'], ['fl', 'fr']];
/** left-handers: mirror a control vector in place */
export function mirror(c: Float32Array) {
  for (const i of NEG_X) c[i] = -c[i];
  for (const [a, b] of SWAP) { const [x, n] = LAY[a], y = LAY[b][0]; for (let i = 0; i < n; i++) { const t = c[x + i]; c[x + i] = c[y + i]; c[y + i] = t; } }
  for (const k of ['kn', 'at', 'rel'] as const) { const x = LAY[k][0], t = c[x]; c[x] = c[x + 1]; c[x + 1] = t; } return c;
}

export interface SolveOpts { look?: V3 | null; lookW?: number; mirrored?: boolean; /** a ball to be taken: where it is, which way the palms face and the fingers point (character space, metres), and how much of it counts */ take?: { at: V3; palm: V3; tips: V3; w: number; /** 0 both hands, -1 left, 1 right */ side: -1 | 0 | 1 } | null }
const R3 = (o: V3, c: Float32Array, i: number, s = 1) => set3(o, c[i] * s, c[i + 1] * s, c[i + 2] * s);
const pelQ = q4(), chestQ = q4(), rel = q4(), hd = v3(), pn = v3(), tgt = v3(), pole = v3(), off = v3();

/** controls -> full pose (including IK, clavicles, forearm twist and finger curl) */
export function solve(b: Body, c: Float32Array, o: Pose, opt: SolveOpts = {}): Pose {
  const s = b.s, J = b.J, q = o.q, p = o.p, L = LAY;
  qeuler(pelQ, c[L.pr[0]] * DEG, c[L.pr[0] + 1] * DEG, c[L.pr[0] + 2] * DEG); R3(o.hips, c, L.pel[0], s);
  // keep both feet reachable: lower the pelvis if a leg would overstretch
  for (let pass = 0; pass < 2; pass++) for (let si = 0; si < 2; si++) { footTarget(b, c, si, T1); sub(T2, J[(si ? Bn.R : Bn.L) + Sd.UpLeg], J[0]); qrot(T2, pelQ, T2); const hx = o.hips[0] + T2[0] - T1[0], hz = o.hips[2] + T2[2] - T1[2], hy = o.hips[1] + T2[1] - T1[1], m = b.legLen * .994, flat2 = hx * hx + hz * hz, lim = Math.sqrt(Math.max(.01, m * m - flat2)); if (hy > lim) o.hips[1] -= hy - lim; }
  qcopy(q[0], pelQ);
  const sp = L.sp[0]; const seg = [.3, .3, .4]; let prev = pelQ; // spine
  for (let i = 0; i < 3; i++) { qeuler(rel, c[sp] * DEG * seg[i], c[sp + 1] * DEG * seg[i], c[sp + 2] * DEG * seg[i]); qmul(q[1 + i], prev, rel); prev = q[1 + i]; }
  qcopy(chestQ, prev);
  set3(p[0], o.hips[0], o.hips[1], o.hips[2]); for (let i = 1; i <= 4; i++) fk1(b, o, i);
  // head: authored offset, or a look-at limited by the neck
  const h = L.hd[0]; qeuler(rel, c[h] * DEG, c[h + 1] * DEG, c[h + 2] * DEG); qmul(q[5], chestQ, rel);
  if (opt.look) aimHead(q[5], chestQ, p[4], opt.look, opt.lookW ?? 1);
  qslerp(q[4], chestQ, q[5], .45); fk1(b, o, 5);
  // bat frame
  const bat = o.bat; R3(bat.p, c, L.bat[0], s); R3(bat.d, c, L.bd[0]); norm(bat.d); R3(bat.f, c, L.bf[0]); addS(bat.f, bat.f, bat.d, -dot(bat.f, bat.d)); norm(bat.f); bat.at[0] = clamp(c[L.at[0]], 0, 1); bat.at[1] = clamp(c[L.at[0] + 1], 0, 1); bat.on = bat.at[0] + bat.at[1] > .5 ? 1 : 0; bat.m = opt.mirrored ? -1 : 1; R3(bat.e[0], c, L.el[0]); R3(bat.e[1], c, L.er[0]); if (bat.on) reachBat(b, o);
  for (let si = 0; si < 2; si++) {
    const S = b.side[si], O = si ? Bn.R : Bn.L, kH = si ? L.hr[0] : L.hl[0], kW = si ? L.wr[0] : L.wl[0], grip = c[(si ? L.gr : L.gl)[0]], attach = bat.at[si], relW = c[L.rel[0] + si];
    if (attach < 1) {
      R3(tgt, c, kH, s); // wrist target
      if (relW > .5) { sub(T1, J[O + Sd.Arm], J[Bn.Spine2]); qrot(T1, chestQ, T1); addS(T1, T1, p[Bn.Spine2], 1); tgt[0] += T1[0]; tgt[1] += T1[1]; tgt[2] += T1[2]; }
      const tk = opt.take && (!opt.take.side || opt.take.side === (si ? -1 : 1)) ? opt.take : null; if (tk) { cupHand(S, tk, si, cupQ, cupAt); mix(tgt, tgt, cupAt, tk.w); }
      vcopy(pole, bat.e[si]); clavicle(b, o, si); reachArm(b, o, si, true);
      const hq = q[O + Sd.Hand]; qaxis(Q1, S.curl[0], S.curl[1], S.curl[2], c[kW] * DEG); qaxis(Q2, S.p0[0], S.p0[1], S.p0[2], c[kW + 2] * DEG); qmul(Q1, Q1, Q2); qaxis(Q2, S.l0[0], S.l0[1], S.l0[2], c[kW + 1] * DEG); qmul(Q1, Q2, Q1); qbetween(Q2, S.h0, S.l0); qmul(Q1, Q1, Q2); qmul(hq, q[O + Sd.Fore], Q1); if (tk) qslerp(hq, hq, cupQ, tk.w);
      twist(S, q, O);
    }
    if (attach > .001) gripArm(b, o, si, attach);
    fk1(b, o, O + Sd.Fore); fk1(b, o, O + Sd.Twist); fk1(b, o, O + Sd.Hand); fingers(S, q, O, Math.max(grip, attach)); for (let k = Sd.Thumb1; k <= Sd.Mid3; k++) fk1(b, o, O + k);
    // leg IK
    const kF = si ? L.fr[0] : L.fl[0]; footTarget(b, c, si, tgt); fk1(b, o, O + Sd.UpLeg); const fy = c[kF + 3] * DEG, sg = si ? -1 : 1, splay = fy * .75 + c[L.kn[0] + si] * DEG * sg; set3(pole, Math.sin(splay), 0, Math.cos(splay));
    { const up = 1 - 2 * (pelQ[0] * pelQ[0] + pelQ[2] * pelQ[2]), hp = o.p[O + Sd.UpLeg]; sub(T3, tgt, hp); norm(T3); const lie = Math.max(1 - smooth(.35, .75, up), smooth(.62, .88, -dot(T3, pole)) * (1 - smooth(.80, .95, up))); if (lie > 0) { qrot(T3, pelQ, set3(T3, sg * .12, 0, 1)); mix(pole, pole, T3, lie); } } // lying down: knees bend the way the hips face
    sub(T3, tgt, p[O + Sd.UpLeg]); cross(T1, T3, pole); norm(T1); limb(S.ta, S.tb, p[O + Sd.UpLeg], tgt, pole, T4, T5); /* the knee axis comes from hip to ankle: a kneeling thigh can point straight along the pole */ const n1 = T1; qbasis(Q0, T4, n1); qmul(q[O + Sd.UpLeg], Q0, S.uq); fk1(b, o, O + Sd.Leg); qbasis(Q0, T5, n1); qmul(q[O + Sd.Leg], Q0, S.lq); fk1(b, o, O + Sd.Foot);
    qeuler(q[O + Sd.Foot], c[kF + 4] * DEG, fy, 0); fk1(b, o, O + Sd.Toe); qeuler(q[O + Sd.Toe], Math.min(0, c[kF + 4]) * DEG + Math.max(0, c[kF + 4] - 62) * DEG + (c[kF + 1] > .06 ? Math.max(0, c[kF + 4]) * DEG * .8 : 0), fy, 0);
  }
  return o;
}
const cupQ = q4(), cupAt = v3(), cH = v3(), cN = v3();
/** a hand round the ball: little fingers together below the chest, thumbs together above it, both palms turned in a little to make a cup */
function cupHand(S: SideRest, tk: NonNullable<SolveOpts['take']>, si: number, o: Q, at: V3) {
  vcopy(cN, tk.palm); if (!tk.side) cN[0] += (si ? 1 : -1) * .42; vcopy(cH, tk.tips); norm(cH); addS(cN, cN, cH, -dot(cN, cH)); norm(cN);
  qbasis(Q1, cH, cN); qbasis(Q2, S.h0, S.p0); qconj(Q2, Q2); qmul(o, Q1, Q2); for (let k = 0; k < 3; k++) at[k] = tk.at[k] - cH[k] * PALM[0] - cN[k] * PALM[1]; if (!tk.side) at[0] += (si ? -1 : 1) * .012;
}
/** from the wrist to a ball held in the hand: along the fingers, out of the palm */
export const PALM = [.095, .045];
/** anatomical limits in degrees, relative to the chest / upper arm / forearm */
export const LIMIT = { yaw: 70, up: 40, down: 45, tilt: 25, elbow: 150, roll: 82, flex: 70, ulnar: 40, radial: 24 };
/** clamp a chest-relative head rotation (yaw, then pitch, then tilt) */
function limitHead(r: Q) {
  const [x, y, z, w] = r, sp = clamp(-2 * (y * z - x * w), -1, 1), pit = Math.asin(sp), yaw = Math.atan2(2 * (x * z + y * w), 1 - 2 * (x * x + y * y)), rol = Math.atan2(2 * (x * y + z * w), 1 - 2 * (x * x + z * z));
  return qeuler(r, clamp(pit, -LIMIT.up * DEG, LIMIT.down * DEG), clamp(yaw, -LIMIT.yaw * DEG, LIMIT.yaw * DEG), clamp(rol, -LIMIT.tilt * DEG, LIMIT.tilt * DEG));
}
/** Turn a head towards a point while keeping the eyes level, inside the range of the neck. Interest fades out smoothly for targets
 * further round than a head can go, long before the direction could flip sides. `q` holds the unaimed rotation and receives the result. */
export function aimHead(q: Q, chest: Q, neck: V3, look: V3, w: number) {
  if (w < .01) return; sub(T1, look, neck); T1[1] -= .16; const yaw = Math.atan2(T1[0], T1[2]), pit = clamp(-Math.atan2(T1[1], Math.hypot(T1[0], T1[2])), -.75, .85);
  qeuler(Q1, pit * .92, yaw, 0); qconj(Q0, chest); qrot(T2, Q0, T1); const off = Math.abs(Math.atan2(T2[0], T2[2])); w *= 1 - smooth(1.45, 2.15, off); if (w < .01) return;
  qmul(Q2, Q0, Q1); limitHead(Q2); qmul(Q1, Q0, q); qslerp(Q1, Q1, Q2, w); qmul(q, chest, Q1);
}
const ID: Q = [0, 0, 0, 1];
const fk1 = (b: Body, o: Pose, i: number) => fk1Q(b, o, i, o.q[b.parent[i]]);
const fk1Q = (b: Body, o: Pose, i: number, pq: Q) => { const pa = b.parent[i]; sub(T0, b.J[i], b.J[pa]); qrot(T0, pq, T0); addS(o.p[i], o.p[pa], T0, 1); };
/** ankle position from the planted ball of the foot */
function footTarget(b: Body, c: Float32Array, si: number, out: V3) { const k = (si ? LAY.fr : LAY.fl)[0], S = b.side[si], an = b.J[(si ? Bn.R : Bn.L) + Sd.Foot]; qeuler(Q3, c[k + 4] * DEG, c[k + 3] * DEG, 0); set3(out, an[0] - S.ball[0], an[1], an[2] - S.ball[2]); qrot(out, Q3, out); out[0] += c[k] * b.s; out[1] += c[k + 1] * b.s; out[2] += (c[k + 2] + .1) * b.s; return out; }
const gp = v3(), gh = v3(), gn = v3(), gt = v3(), gu = v3(), gl = v3(), gx = v3(), gpole = v3(), gax = v3(), keep = [q4(), q4(), q4(), q4(), q4()], shp = v3();
/** Where the handle runs through a closed fist, in hand space: `out` along the knuckles direction and `deep` in front of the palm (m), crossing
 * the palm at `slant` (sine) so that the blade leaves on the thumb side. The batting glove mesh in tools/gear.mjs is modelled on the same numbers. */
export const GRIP = { out: .086, deep: .034, slant: .66, top: .018, bottom: .124, /** tangent of the V line's turn from the spine towards the outside edge */ vee: .75 };
/** hand frame (hd along the hand, pn out of the palm) that holds the bat like a cricketer: thumbs towards the blade, both V's between
 * thumb and forefinger in one line down the back of the bat, a little towards the outside edge */
function gripFrame(bat: HeldBat, si: number) {
  const al = si === (bat.m < 0 ? 1 : 0) ? GRIP.top : GRIP.bottom, k = GRIP.vee * bat.m, d = bat.d, f = bat.f; cross(off, d, f);
  for (let i = 0; i < 3; i++) hd[i] = f[i] - off[i] * k + d[i] * GRIP.slant * Math.hypot(1, k); norm(hd); addS(T1, d, hd, -dot(d, hd)); norm(T1); if (si) cross(pn, T1, hd); else cross(pn, hd, T1); addS(gp, bat.p, d, al);
}
/** wrist position for the current hand frame and grip point */
function gripTo(o: V3, h: V3, n: V3) { for (let k = 0; k < 3; k++) o[k] = gp[k] - h[k] * GRIP.out - n[k] * GRIP.deep; }
/** Put one hand on the handle: collar bone, arm, forearm roll and wrist. The middle of the fist is always on the handle and the wrist always
 * inside its range; when both cannot hold with a perfect grip, the handle tilts a little in the fist. `was` (last frame) keeps elbow and wrist continuous. */
function gripArm(b: Body, o: Pose, si: number, w: number, was: Pose | null = null, dt = 0) {
  const S = b.side[si], O = si ? Bn.R : Bn.L, q = o.q; if (w < 1) for (let k = 0; k < 5; k++) { qconj(Q0, q[b.parent[O + k]]); qmul(keep[k], Q0, q[O + k]); }
  const lead = o.bat.lead; if (lead) { leadArm(b, o, si, lead, was, dt); return finishArm(b, o, si, w); }
  gripFrame(o.bat, si); gripTo(tgt, hd, pn); vcopy(pole, o.bat.e[si]); clavicle(b, o, si); qrot(face, q[Bn.Head], set3(face, 0, .09, .04)); addS(face, face, o.p[Bn.Head], 1); easeGrip(S, o.p[O + Sd.Arm], o.bat.d, si === (o.bat.m < 0 ? 1 : 0) ? 1 : 0, o.bat.m); const held = was && was.bat.on && was.bat.at[si] > .5; easePole(o.p[O + Sd.Arm], si); if (held) steadyElbow(o, was, si, ELBOW_RATE * dt); vcopy(pole0, pole); qbasis(Q0, hd, pn); qmul(idealQ, Q0, S.hq);
  for (let it = 0; it < 5; it++) {
    vcopy(pole, pole0); reachArm(b, o, si); qconj(Q0, q[O + Sd.Fore]); qmul(relW, Q0, idealQ); let off = clampWrist(S, relW);
    if (held) { const r = was.bat.w[si], an = 2 * Math.acos(Math.min(1, Math.abs(r[0] * relW[0] + r[1] * relW[1] + r[2] * relW[2] + r[3] * relW[3]))) / DEG, m = WRIST_RATE * dt; if (an > m) { qslerp(relW, r, relW, m / an); clampWrist(S, relW); off = true; } }
    qmul(q[O + Sd.Hand], q[O + Sd.Fore], relW); if (!off) break; qrot(hd, q[O + Sd.Hand], S.h0); qrot(pn, q[O + Sd.Hand], S.p0); gripTo(tgt, hd, pn);
  }
  finishArm(b, o, si, w);
}
function finishArm(b: Body, o: Pose, si: number, w: number) {
  const S = b.side[si], O = si ? Bn.R : Bn.L, q = o.q; qcopy(o.bat.w[si], relW); qconj(Q0, o.q[Bn.Spine2]); qrot(o.bat.u[si], Q0, pole); twist(S, q, O);
  if (w < 1) for (let k = 0; k < 5; k++) { const pa = q[b.parent[O + k]]; qconj(Q0, k ? prevQ : pa); qmul(Q0, Q0, q[O + k]); qcopy(prevQ, q[O + k]); qslerp(Q0, keep[k], Q0, w); qnorm(qmul(q[O + k], pa, Q0)); }
}
/** the same with elbow and wrist known beforehand: they are followed, and the fist only squares up to where the handle really is */
function leadArm(b: Body, o: Pose, si: number, lead: Arms, was: Pose | null, dt: number) {
  const S = b.side[si], O = si ? Bn.R : Bn.L, q = o.q, held = was && was.bat.on && was.bat.at[si] > .5; gripFrame(o.bat, si); gripTo(tgt, hd, pn); qrot(pole, q[Bn.Spine2], lead.u[si]); clavicle(b, o, si); if (held) steadyElbow(o, was, si, SWING_ELBOW * dt); vcopy(pole0, pole);
  for (let it = 0; it < 6; it++) {
    vcopy(pole, pole0); reachArm(b, o, si); qmul(idealQ, q[O + Sd.Fore], lead.w[si]); handleOf(S, idealQ, si, T1); qbetween(Q0, T1, o.bat.d); qmul(idealQ, Q0, idealQ); qconj(Q0, q[O + Sd.Fore]); qmul(relW, Q0, idealQ); clampWrist(S, relW);
    if (held) { const r = was.bat.w[si], an = 2 * Math.acos(Math.min(1, Math.abs(r[0] * relW[0] + r[1] * relW[1] + r[2] * relW[2] + r[3] * relW[3]))) / DEG, m = SWING_WRIST * dt; if (an > m) { qslerp(relW, r, relW, m / an); clampWrist(S, relW); } }
    qmul(q[O + Sd.Hand], q[O + Sd.Fore], relW); qrot(hd, q[O + Sd.Hand], S.h0); qrot(pn, q[O + Sd.Hand], S.p0); gripTo(tgt, hd, pn);
  }
}
/** the way a closed fist points a handle */
function handleOf(S: SideRest, h: Q, si: number, out: V3) { qrot(gh, h, S.h0); qrot(gn, h, S.p0); if (si) cross(out, gh, gn); else cross(out, gn, gh); addS(out, out, gh, GRIP.slant); norm(out); }
/** how far the handle is turned in the fists, degrees */
function slack(b: Body, o: Pose) { let m = 0; for (let si = 0; si < 2; si++) if (o.bat.at[si] > .98) { handleOf(b.side[si], o.q[(si ? Bn.R : Bn.L) + Sd.Hand], si, T1); m = Math.max(m, Math.acos(clamp(dot(T1, o.bat.d), -1, 1)) / DEG); } return m; }
export interface Track { from: number; arms: Arms[]; /** seconds the blade, wrists and elbows need from each frame to the next */ need: number[]; /** the same added up from each frame after the pick-up to the ball, clip time 0 */ todo: number[]; worst: number }
const TRACKS = new WeakMap<Clip, (Track | undefined)[]>();
/** Elbows and wrists of a stroke from the lifted bat to its end. A wrist can often reach the same grip by turning either way; looking at one
 * frame at a time it may pick the wrong one half way through a swing. So each stroke is worked out once, slowly, both forwards and
 * backwards, and the cleanest of these is what every player follows, whether the ball is met early or late. */
export function trackOf(b: Body, clip: Clip, mirrored: boolean, from = -PICKUP): Track {
  const had = TRACKS.get(clip) ?? []; const known = had[mirrored ? 1 : 0]; if (known) return known; const N = Math.round((clip.end - from) * 60), buf = ctlBuf(), P = new Pose(), W = new Pose(); let best: Track | null = null, low = 1e9;
  for (const [slow, back] of [[1, 0], [2, 0], [4, 0], [2, 1], [4, 1]] as const) {
    const arms: Arms[] = []; let cost = 0, worst = 0, first = true;
    for (let i = 0; i <= N * slow; i++) { const t = from + (back ? N * slow - i : i) / 60 / slow; clip.sample(t, buf); if (mirrored) mirror(buf); P.bat.lead = null; solve(b, buf, P, { mirrored }); holdBat(b, P, first ? null : W, 1 / 60); limitPose(b, P); const k = slack(b, P); worst = Math.max(worst, k); cost += Math.max(0, k - 12) ** 2 / slow; if (!first) for (let s = 0; s < 2; s++) if (P.bat.at[s] > .98 && W.bat.at[s] > .98) { const x = P.bat.w[s], y = W.bat.w[s], an = 2 * Math.acos(Math.min(1, Math.abs(x[0] * y[0] + x[1] * y[1] + x[2] * y[2] + x[3] * y[3]))) / DEG * slow; cost += Math.max(0, an - 14) ** 2 / slow; } W.copy(P); first = false; if (i % slow === 0) arms.push({ u: [[...P.bat.u[0]], [...P.bat.u[1]]], w: [[...P.bat.w[0]], [...P.bat.w[1]]] }); }
    if (back) arms.reverse(); if (cost < low) { low = cost; best = { from, arms, worst, need: [], todo: [] }; }
  }
  // no jerks: wrists and elbows share a turn out over the frames round it
  for (let n = 0; n < EVEN; n++) { const o = best!.arms; best!.arms = o.map((a, i) => { if (!i || i === o.length - 1) return a; const x = o[i - 1], y = o[i + 1], c: Arms = { u: [v3(), v3()], w: [q4(), q4()] }; for (let s = 0; s < 2; s++) { mix(c.u[s], x.u[s], y.u[s], .5); mix(c.u[s], c.u[s], a.u[s], .5); norm(c.u[s]); qslerp(c.w[s], x.w[s], y.w[s], .5); qslerp(c.w[s], c.w[s], a.w[s], .5); } return c; }); }
  const A = best!.arms, ang = (a: ArrayLike<number>, b: ArrayLike<number>, n: number) => { let d = 0; for (let k = 0; k < n; k++) d += a[k] * b[k]; return Math.acos(Math.min(1, n > 3 ? Math.abs(d) : Math.max(-1, d))) / DEG * (n > 3 ? 2 : 1); }, X = new Pose(), Y = new Pose(); clip.sample(from, buf); if (mirrored) mirror(buf); solve(b, buf, X, { mirrored });
  for (let i = 0; i + 1 < A.length; i++) { clip.sample(from + (i + 1) / 60, buf); if (mirrored) mirror(buf); solve(b, buf, Y, { mirrored }); let n = Math.max(ang(X.bat.d, Y.bat.d, 3), ang(X.bat.f, Y.bat.f, 3)) / 2900; for (let s = 0; s < 2; s++) if (Y.bat.at[s] > .98) n = Math.max(n, ang(A[i].w[s], A[i + 1].w[s], 4) / (SWING_WRIST - 60), ang(A[i].u[s], A[i + 1].u[s], 3) / (SWING_ELBOW - 40)); best!.need.push(Math.min(n, .05)); X.copy(Y); }
  best!.todo = addUp(best!.need, from);
  had[mirrored ? 1 : 0] = best!; TRACKS.set(clip, had); return best!;
}
/** degrees a second in a stroke whose whole path is known */
const SWING_ELBOW = 2400, SWING_WRIST = 3000, EVEN = 8, REST = .35 / 60;
const addUp = (need: number[], from: number) => { const o: number[] = []; let sum = 0; const n = Math.round(-from * 60), off = n - Math.round(LIFTED * 60); for (let i = n - 1; i >= off; i--) o[i - off] = sum += Math.max(need[i], REST); return o; };
/** the bat is up this long before the ball; the paths start a little earlier, with the pick-up */
export const LIFTED = .36, PICKUP = LIFTED + 16 / 60;
const PER = 15, NEED_MAX = .05;
/** Working out a path takes a fifth of a second, so the paths of all strokes are stored with the player files (tools/bake-swings.mjs). */
export const packTrack = (T: Track) => T.arms.flatMap((a, i) => [...[...a.u[0], ...a.u[1], ...a.w[0], ...a.w[1]].map((v) => Math.round(v * 32767)), Math.round((T.need[i] ?? 0) / NEED_MAX * 32767)]);
export const packTracks = (b: Body, clips: Clip[]) => Int16Array.from(clips.flatMap((c) => [false, true].flatMap((m) => packTrack(trackOf(b, c, m)))));
export function unpackTracks(d: Int16Array, clips: Clip[]) {
  const len = (c: Clip) => Math.round((c.end + PICKUP) * 60) + 1; if (d.length !== clips.reduce((n, c) => n + len(c) * 2 * PER, 0)) return false; let k = 0; const vec = <T extends V3 | Q>(n: number) => Array.from({ length: n }, () => d[k++] / 32767) as T;
  for (const c of clips) TRACKS.set(c, [0, 1].map(() => { const arms: Arms[] = [], need: number[] = [], n = len(c); for (let i = 0; i < n; i++) { arms.push({ u: [vec<V3>(3), vec<V3>(3)], w: [qnorm(vec<Q>(4)), qnorm(vec<Q>(4))] }); need.push(d[k++] / 32767 * NEED_MAX); } need.pop(); return { from: -PICKUP, arms, need, todo: addUp(need, -PICKUP), worst: 0 }; })); return true;
}
const now: Arms = { u: [v3(), v3()], w: [q4(), q4()] };
/** let the arms follow a track at clip time `t`, coming from the arms of an earlier pose by `w` as the bat does; null goes back to working them out frame by frame */
export function follow(o: Pose, T: Track | null, t: number, from: Pose | null = null, w = 1) {
  o.bat.lead = null; if (!T) return; const x = clamp((t - T.from) * 60, 0, T.arms.length - 1), i = Math.min(T.arms.length - 2, Math.floor(x)), f = x - i, A = T.arms[i], B = T.arms[i + 1]; for (let s = 0; s < 2; s++) { mix(now.u[s], A.u[s], B.u[s], f); norm(now.u[s]); qslerp(now.w[s], A.w[s], B.w[s], f); } if (from && w < 1 && from.bat.on) for (let s = 0; s < 2; s++) if (from.bat.at[s] > .98) { mix(now.u[s], from.bat.u[s], now.u[s], w); norm(now.u[s]); qslerp(now.w[s], from.bat.w[s], now.w[s], w); } o.bat.lead = now;
}
const ELBOW_RATE = 1100, WRIST_RATE = 1500, pole0 = v3(), idealQ = q4(), relW = q4();
/** with both ends of the arm fixed the elbow can still swing round the line between them: let it do so only `most` degrees since the last frame */
function steadyElbow(o: Pose, was: Pose, si: number, most: number) {
  const u = was.bat.u[si]; if (!was.bat.on || u[0] * u[0] + u[1] * u[1] + u[2] * u[2] < .1) return; sub(T1, tgt, o.p[(si ? Bn.R : Bn.L) + Sd.Arm]); norm(T1); qrot(T2, o.q[Bn.Spine2], u); addS(T2, T2, T1, -dot(T2, T1)); addS(T3, pole, T1, -dot(pole, T1)); if (Math.hypot(T2[0], T2[1], T2[2]) < .02 || Math.hypot(T3[0], T3[1], T3[2]) < 1e-3) return; norm(T2); norm(T3);
  cross(T4, T2, T3); const an = Math.atan2(dot(T4, T1), dot(T2, T3)) / DEG; if (Math.abs(an) <= most) { vcopy(pole, T3); return; } qaxis(Q3, T1[0], T1[1], T1[2], Math.sign(an) * most * DEG); qrot(pole, Q3, T2);
}
const prevQ = q4();
/** arms are only so long: bring the bat to the hands when a pose holds it out of reach */
/** a fully bent elbow keeps the fist this far from the shoulder: cosine of the angle left in the elbow */
const FOLD = Math.cos(32 * DEG);
/** the shoulder comes along with a stretched arm: this much further than the arm itself */
const REACH = 1.10;
function reachBat(b: Body, o: Pose) {
  for (let pass = 0; pass < 2; pass++) for (let si = 0; si < 2; si++) { if (o.bat.at[si] < .5) continue; const S = b.side[si], O = si ? Bn.R : Bn.L; gripFrame(o.bat, si); gripTo(tgt, hd, pn); fk1(b, o, O); sub(T1, b.J[O + Sd.Arm], b.J[O]); qrot(T1, o.q[Bn.Spine2], T1); addS(T1, o.p[O], T1, 1); sub(T1, T1, tgt); const D = Math.hypot(T1[0], T1[1], T1[2]), m = (S.la + S.lb) * REACH, n = Math.sqrt(S.la * S.la + S.lb * S.lb - 2 * S.la * S.lb * FOLD); if (D > m) addS(o.bat.p, o.bat.p, T1, (D - m) / D); else if (D < n && D > 1e-3) addS(o.bat.p, o.bat.p, T1, (D - n) / D); }
}
/** Keep the bat out of the batter: the blade is pushed away from trunk, helmet, thighs and pads by as much as it would sink in. */
function clearBat(b: Body, o: Pose) {
  const z = o.bat, two = z.at[0] > .5 && z.at[1] > .5; if (!two) return; const s = b.s;
  for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 4; k++) {
    const al = (.30 + k * .185) * s; addS(gp, z.p, z.d, al);
    for (let c = 0; c < 6; c++) {
      const A = c === 0 ? o.p[0] : c === 1 ? o.p[Bn.Head] : o.p[(c & 1 ? Bn.R : Bn.L) + (c < 4 ? Sd.UpLeg : Sd.Leg)], Z = c === 0 ? o.p[Bn.Neck] : c === 1 ? o.p[Bn.Head] : o.p[(c & 1 ? Bn.R : Bn.L) + (c < 4 ? Sd.Leg : Sd.Foot)], r = (c === 0 ? .175 : c === 1 ? .185 : c < 4 ? .115 : .125) * s;
      sub(T1, Z, A); if (c === 1) { set3(T1, 0, .09, 0); qrot(T1, o.q[Bn.Head], T1); } sub(T2, gp, A); const l2 = dot(T1, T1), u = clamp(dot(T1, T2) / (l2 || 1), 0, 1); addS(T2, T2, T1, -u); const D = Math.hypot(T2[0], T2[1], T2[2]); if (D >= r || D < 1e-4) continue;
      const push = r - D; for (let i = 0; i < 3; i++) T2[i] /= D; addS(z.p, z.p, T2, push * .35); addS(T3, gp, T2, push); sub(T3, T3, z.p); norm(T3); qbetween(Q0, z.d, T3); qrot(z.d, Q0, z.d); qrot(z.f, Q0, z.f); addS(gp, z.p, z.d, al);
    }
  }
}
/** after blending poses: hands back onto the handle, fingers and joint positions refreshed. No arm turns faster than an arm can: when the
 * bat asks for more, it comes round a little later instead, with both hands still on it. */
export function holdBat(b: Body, o: Pose, was: Pose | null = null, dt = 0) {
  if (!o.bat.on) return; clearBat(b, o); reachBat(b, o); const z = o.bat, C = Bn.Spine2, slow = was && was.bat.on && dt > 0;
  if (slow) { for (let k = 0; k < NB; k++) qcopy(before[k], o.q[k]); vcopy(goP, z.p); qbasis(goQ, z.d, z.f); qconj(Q0, was.q[C]); qmul(Q0, o.q[C], Q0); sub(wasP, was.bat.p, was.p[C]); qrot(wasP, Q0, wasP); addS(wasP, o.p[C], wasP, 1); qbasis(Q1, was.bat.d, was.bat.f); qmul(wasQ, Q0, Q1); }
  let f = 1; for (let it = 0; it < 5; it++) {
    for (let si = 0; si < 2; si++) { const w = smooth(0, 1, z.at[si]), O = si ? Bn.R : Bn.L; if (w < .001) { set3(z.u[si], 0, 0, 0); continue; } gripArm(b, o, si, w, was, dt); fingers(b.side[si], o.q, O, 1); }
    if (!slow || it === 4) break; let over = 1; for (let si = 0; si < 2; si++) if (z.at[si] > .5 && was.bat.at[si] > .5) for (let k = 0; k < 2; k++) over = Math.max(over, turned(o, was, (si ? Bn.R : Bn.L) + (k ? Sd.Fore : Sd.Arm)) / ((k ? FORE_MOST : ARM_MOST) * dt), k ? handPath(o, was, si) / (HAND_MOST * 1.08 * dt) : 0);
    if (over <= 1.02) break; f *= Math.max(.12, .92 / over); for (let k = Bn.L; k < NB; k++) qcopy(o.q[k], before[k]); for (let k = 0; k < 3; k++) z.p[k] = wasP[k] + (goP[k] - wasP[k]) * f; qslerp(Q0, wasQ, goQ, f); qnorm(Q0); qrot(z.d, Q0, XA); qrot(z.f, Q0, YA);
  }
  // a hand on its way to or from the handle is free to lag behind a little
  if (was && dt > 0) for (let si = 0; si < 2; si++) { const w = smooth(0, 1, z.at[si]); if (w < .001 || w > .98) continue; const O = si ? Bn.R : Bn.L; for (let k = 0; k < 5; k++) { const i = O + k, p = b.parent[i]; qconj(tA, was.q[p]); qmul(tA, tA, was.q[i]); qconj(tB, k ? prevQ : o.q[p]); qmul(tB, tB, o.q[i]); const an = 2 * Math.acos(Math.min(1, Math.abs(tA[0] * tB[0] + tA[1] * tB[1] + tA[2] * tB[2] + tA[3] * tB[3]))) / DEG, m = (k ? 1700 : 900) * dt; qcopy(prevQ, o.q[i]); if (an > m) qslerp(tB, tA, tB, m / an); qnorm(qmul(o.q[i], o.q[p], tB)); } }
  o.fk(b); if (slow) for (let si = 0; si < 2; si++) if (z.at[si] < .98 || was.bat.at[si] < .98) calmHand(b, o, was, si, dt);
}
const rideA = v3(), rideB = v3();
/** Held in one hand the bat goes where that hand points it: whatever the joint limits left over is taken up by the bat, not by a slipping grip. */
export function rideHand(b: Body, o: Pose) {
  const z = o.bat; if (!z.on || z.at[0] < .02 === z.at[1] < .02) return; const si = z.at[0] < .02 ? 1 : 0, O = si ? Bn.R : Bn.L; if (z.at[si] < .98) return;
  handleOf(b.side[si], o.q[O + Sd.Hand], si, rideA); const an = Math.acos(clamp(dot(rideA, z.d), -1, 1)) / DEG; if (an < 12) return;
  qbetween(Q0, z.d, rideA); qslerp(Q0, [0, 0, 0, 1], Q0, 1 - 12 / an); qnorm(Q0); qrot(rideB, Q0, z.d); vcopy(z.d, rideB); qrot(rideB, Q0, z.f); vcopy(z.f, rideB);
  qrot(hd, o.q[O + Sd.Hand], b.side[si].h0); qrot(pn, o.q[O + Sd.Hand], b.side[si].p0); vcopy(rideA, o.bat.p); gripFrameAt(o, si, rideB); for (let k = 0; k < 3; k++) z.p[k] = rideA[k] + o.p[O + Sd.Hand][k] - rideB[k];
}
/** where the wrist belongs for the bat as it lies and the hand as it is turned */
function gripFrameAt(o: Pose, si: number, out: V3) { const h: V3 = [...hd], n: V3 = [...pn]; gripFrame(o.bat, si); gripTo(out, h, n); }
const ARM_MOST = 2900, FORE_MOST = 3900, before = Array.from({ length: NB }, q4), goP = v3(), wasP = v3(), goQ = q4(), wasQ = q4(), tA = q4(), tB = q4();
const HAND_MOST = 18, wh = v3(), wn = v3();
/** how far a hand moved since the last frame, seen from the chest */
function handPath(o: Pose, was: Pose, si: number) { const i = (si ? Bn.R : Bn.L) + Sd.Hand, C = Bn.Spine2; sub(wh, was.p[i], was.p[C]); qconj(tA, was.q[C]); qrot(wh, tA, wh); sub(wn, o.p[i], o.p[C]); qconj(tA, o.q[C]); qrot(wn, tA, wn); return Math.hypot(wn[0] - wh[0], wn[1] - wh[1], wn[2] - wh[2]); }
/** no hand jumps: one that would cross the body faster than a throwing arm can gets there a little later */
function calmHand(b: Body, o: Pose, was: Pose, si: number, dt: number) {
  const O = si ? Bn.R : Bn.L; for (let it = 0; it < 3; it++) {
    const v = handPath(o, was, si) / dt; if (v <= HAND_MOST * 1.03) return;
    const f = HAND_MOST / v; for (let k = 0; k < 5; k++) { const i = O + k; qconj(tA, was.q[b.parent[i]]); qmul(tA, tA, was.q[i]); qconj(tB, k ? prevQ : o.q[b.parent[i]]); qmul(tB, tB, o.q[i]); qcopy(prevQ, o.q[i]); qslerp(tB, tA, tB, f); qnorm(qmul(o.q[i], o.q[b.parent[i]], tB)); } o.fk(b);
  }
}
/** degrees a joint turned since the last frame, seen from the chest */
function turned(o: Pose, was: Pose, i: number) { const C = Bn.Spine2; qconj(tA, was.q[C]); qmul(tA, tA, was.q[i]); qconj(tB, o.q[C]); qmul(tB, tB, o.q[i]); return 2 * Math.acos(Math.min(1, Math.abs(tA[0] * tB[0] + tA[1] * tB[1] + tA[2] * tB[2] + tA[3] * tB[3]))) / DEG; }
/** One-handed carry for walking and running: the arm keeps swinging as it does, the hand closes on the handle with a natural wrist and
 * the bat simply points where that hand holds it. `ulnar` tips the blade towards the ground. */
export function carryBat(b: Body, o: Pose, m: number, ulnar: number, roll = 0) {
  const si = m < 0 ? 0 : 1, S = b.side[si], O = si ? Bn.R : Bn.L, q = o.q, bat = o.bat, sg = S.k0 ? 1 : -1; bat.on = 1; bat.m = m; bat.at[si] = 1; bat.at[1 - si] = 0;
  qaxis(Q1, S.l0[0], S.l0[1], S.l0[2], roll * DEG); qaxis(Q0, S.p0[0], S.p0[1], S.p0[2], ulnar * sg * DEG); qmul(Q0, Q1, Q0); qmul(q[O + Sd.Hand], q[O + Sd.Fore], Q0); qrot(hd, q[O + Sd.Hand], S.h0); qrot(pn, q[O + Sd.Hand], S.p0); if (si) cross(T1, hd, pn); else cross(T1, pn, hd);
  const n = Math.hypot(1, GRIP.slant), sn = GRIP.slant / n, cn = 1 / n; for (let k = 0; k < 3; k++) { bat.d[k] = T1[k] * cn + hd[k] * sn; T2[k] = hd[k] * cn - T1[k] * sn; } norm(bat.d); norm(T2); qaxis(Q1, bat.d[0], bat.d[1], bat.d[2], Math.atan(GRIP.vee * m)); qrot(bat.f, Q1, T2);
  const w = o.p[O + Sd.Hand], e = o.p[O + Sd.Fore], sh = o.p[O + Sd.Arm]; for (let k = 0; k < 3; k++) { bat.p[k] = w[k] + hd[k] * GRIP.out + pn[k] * GRIP.deep - bat.d[k] * GRIP.bottom; bat.e[si][k] = e[k] - (sh[k] + w[k]) / 2; bat.e[1 - si][k] = bat.e[si][k]; }
  if (Math.hypot(bat.e[si][0], bat.e[si][1], bat.e[si][2]) < .01) set3(bat.e[si], 0, 0, -1); norm(bat.e[si]); norm(bat.e[1 - si]); twist(S, q, O); fingers(S, q, O, 1); o.fk(b);
}
/** collar bone follows the arm: sets the shoulder rotation and the shoulder joint position for the wrist target `tgt` */
function clavicle(b: Body, o: Pose, si: number) {
  const S = b.side[si], O = si ? Bn.R : Bn.L, J = b.J, chest = o.q[Bn.Spine2]; fk1(b, o, O); sub(T1, J[O + Sd.Arm], J[O]); qrot(T1, chest, T1); addS(shp, o.p[O], T1, 1); sub(T3, tgt, shp); const reach = Math.hypot(T3[0], T3[1], T3[2]) / (S.la + S.lb); norm(T3); norm(T1); qbetween(Q0, T1, T3);
  qslerp(Q0, ID, Q0, .10 + .16 * smooth(-.2, .9, T3[1]) + .12 * smooth(.92, 1.15, reach)); qmul(o.q[O], Q0, chest); fk1(b, o, O + Sd.Arm);
}
/** arms of a player who runs off to celebrate: 1 both spread like wings, 2 the right one held high. `w` blends in from the running arms */
export function cheerArms(b: Body, o: Pose, kind: number, w: number, t: number) {
  const chest = o.q[Bn.Spine2]; for (let si = kind === 2 ? 1 : 0; si < 2; si++) {
    const S = b.side[si], O = si ? Bn.R : Bn.L, g = si ? -1 : 1, L = S.la + S.lb; if (kind === 2) set3(T5, -.16, .96, .16); else set3(T5, g * .93, .16 + .07 * Math.sin(t * 5 + si), -.05); norm(T5); qrot(T5, chest, T5); addS(T5, o.p[O + Sd.Arm], T5, L * .955); mix(tgt, o.p[O + Sd.Hand], T5, w); set3(pole, kind === 2 ? g : 0, kind === 2 ? 0 : -1, kind === 2 ? -.2 : -.45);
    clavicle(b, o, si); reachArm(b, o, si, true); const hq = o.q[O + Sd.Hand]; qbetween(Q2, S.h0, S.l0); qmul(hq, o.q[O + Sd.Fore], Q2); twist(S, o.q, O); fk1(b, o, O + Sd.Fore); fk1(b, o, O + Sd.Twist); fk1(b, o, O + Sd.Hand); fingers(S, o.q, O, kind === 2 ? .7 : .12);
  }
  o.fk(b);
}
/** an elbow hint that points along the arm says nothing and would let the elbow flip from side to side: lean it out and down instead */
function easePole(sh: V3, si: number) {
  sub(T1, tgt, sh); norm(T1); norm(pole); const w = smooth(.6, .95, Math.abs(dot(T1, pole))) * 1.6; if (w < .001) return; const k = si ? -1 : 1; pole[0] += w * .75 * k; pole[1] -= w * .6; pole[2] -= w * .15; norm(pole);
}
/** upper arm and forearm towards the wrist target `tgt`, elbow towards `pole` */
function reachArm(b: Body, o: Pose, si: number, ease = false) {
  const S = b.side[si], O = si ? Bn.R : Bn.L; if (ease) easePole(o.p[O + Sd.Arm], si); limb(S.la, S.lb, o.p[O + Sd.Arm], tgt, pole, T4, T5); cross(T1, T4, T5); if (Math.hypot(T1[0], T1[1], T1[2]) < .05) cross(T1, T4, pole), T1[0] *= -1, T1[1] *= -1, T1[2] *= -1; norm(T1);
  qbasis(Q0, T4, T1); qmul(o.q[O + Sd.Arm], Q0, S.armQ); qbasis(Q0, T5, T1); qmul(o.q[O + Sd.Fore], Q0, S.foreQ);
}
/** how far each hand may turn round the handle: in a stroke with a high front elbow the back of the top hand comes round to face the bowler */
const ROLL = [[-32, -16, 0, 16, 32], [-72, -48, -24, 0, 20]], GIVE = [26, 44], SWIV = [-70, -47, -23, 0, 23, 47, 70];
/** middle of the helmet, and how far something is inside the room it needs */
const face = v3(), clearFace = (x: number, y: number, z: number) => Math.max(0, .235 - Math.hypot(x, y, z)) ** 2;
/** Hands give a little around the handle and elbows are free to swing: pick the mix that keeps wrists and forearms comfortable.
 * The choice is a soft minimum over a small grid, so it moves continuously with the pose. Updates hd, pn, tgt and pole. */
function easeGrip(S: SideRest, sh: V3, d: V3, top: number, m: number) {
  const RL = ROLL[top], roof = (sh[1] + tgt[1]) / 2 + (top ? .24 : -.03); let sw = 0, r = 0, v = 0; sub(gax, tgt, sh); norm(gax); const near = (k: number, a: V3, l: number) => sh[k] + gu[k] * S.la + a[k] * l - face[k];
  for (let i = 0; i < RL.length; i++) {
    qaxis(Q3, d[0], d[1], d[2], RL[i] * m * DEG); qrot(gh, Q3, hd); qrot(gn, Q3, pn); gripTo(gt, gh, gn);
    for (let j = 0; j < SWIV.length; j++) {
      qaxis(Q3, gax[0], gax[1], gax[2], SWIV[j] * DEG); qrot(gpole, Q3, pole); limb(S.la, S.lb, sh, gt, gpole, gu, gl); cross(gx, gu, gl); norm(gx);
      const e = wristCost(S, gl, gx, gh, gn) + (RL[i] / GIVE[top]) ** 2 * .5 + (SWIV[j] / 55) ** 2 * .7 + Math.max(0, sh[1] + gu[1] * S.la - roof) ** 2 * 260 + (clearFace(near(0, gl, 0), near(1, gl, 0), near(2, gl, 0)) + clearFace(near(0, gl, .13), near(1, gl, .13), near(2, gl, .13))) * 900, w = Math.exp(-e * 2.2); sw += w; r += w * RL[i] * m; v += w * SWIV[j];
    }
  }
  if (sw < 1e-14) return; r /= sw; v /= sw; qaxis(Q3, d[0], d[1], d[2], r * DEG); qrot(hd, Q3, hd); qrot(pn, Q3, pn); gripTo(tgt, hd, pn); qaxis(Q3, gax[0], gax[1], gax[2], v * DEG); qrot(pole, Q3, pole);
}
/** split a forearm-relative hand rotation into forearm roll, palmar flexion and ulnar deviation (degrees) */
export function wristAngles(S: SideRest, r: Q, out: V3) {
  qtwist(Q1, r, S.l0); if (Q1[3] < 0) for (let k = 0; k < 4; k++) Q1[k] = -Q1[k]; const t = 2 * Math.atan2(dot3(Q1, S.l0), Q1[3]) / DEG; qconj(Q1, Q1); qmul(Q4, Q1, r); if (Q4[3] < 0) for (let k = 0; k < 4; k++) Q4[k] = -Q4[k];
  const sn = Math.hypot(Q4[0], Q4[1], Q4[2]), k = sn > 1e-6 ? 2 * Math.atan2(sn, Q4[3]) / sn / DEG : 2 / DEG; return set3(out, t, dot3(Q4, S.curl) * k, dot3(Q4, S.p0) * k * (S.k0 ? 1 : -1));
}
/** bring a forearm-relative hand rotation into the range of a forearm and wrist; true when it had to change */
function clampWrist(S: SideRest, r: Q): boolean {
  wristAngles(S, r, wa); const rl = clamp(wa[0], -LIMIT.roll, LIMIT.roll), fx = clamp(wa[1], -LIMIT.flex, LIMIT.flex), dv = clamp(wa[2], -LIMIT.radial, LIMIT.ulnar); if (rl === wa[0] && fx === wa[1] && dv === wa[2]) return false;
  const sg = S.k0 ? 1 : -1; set3(T1, S.curl[0] * fx + S.p0[0] * dv * sg, S.curl[1] * fx + S.p0[1] * dv * sg, S.curl[2] * fx + S.p0[2] * dv * sg); addS(T1, T1, S.l0, -dot(T1, S.l0)); const l = Math.hypot(T1[0], T1[1], T1[2]); if (l > .01) qaxis(Q0, T1[0] / l, T1[1] / l, T1[2] / l, l * DEG); else qcopy(Q0, ID);
  qaxis(Q1, S.l0[0], S.l0[1], S.l0[2], rl * DEG); qmul(r, Q1, Q0); return true;
}
const dot3 = (q: Q, v: V3) => q[0] * v[0] + q[1] * v[1] + q[2] * v[2], wa = v3();
function wristCost(S: SideRest, l: V3, hinge: V3, h: V3, n: V3) {
  qbasis(Q0, l, hinge); qmul(Q0, Q0, S.foreQ); qbasis(Q1, h, n); qmul(Q1, Q1, S.hq); qconj(Q0, Q0); qmul(Q0, Q0, Q1); wristAngles(S, Q0, wa); return (wa[0] / 62) ** 2 + ((wa[1] + 8) / 42) ** 2 + ((wa[2] - 8) / 22) ** 2;
}
/** angle of the elbow about its hinge measured from the bind pose, degrees */
const hinge = (S: SideRest, r: Q) => 2 * Math.atan2(dot3(r, S.n0), r[3]) / DEG;
/** Last step for every pose of every player: joints cannot leave their range, whatever clips, blends and reaching asked for.
 * Neck and head against the chest, collar bones, elbows as true hinges (0..150 degrees), forearm roll and wrists. */
export function limitPose(b: Body, o: Pose) {
  const q = o.q, chest = q[Bn.Spine2]; qconj(Q2, chest); qmul(Q3, Q2, q[Bn.Head]); if (Q3[3] < 0) for (let k = 0; k < 4; k++) Q3[k] = -Q3[k]; limitHead(Q3); qmul(q[Bn.Head], chest, Q3); qslerp(q[Bn.Neck], chest, q[Bn.Head], .45);
  for (let si = 0; si < 2; si++) {
    const S = b.side[si], O = si ? Bn.R : Bn.L; qconj(Q2, chest); qmul(Q2, Q2, q[O]); if (Q2[3] < 0) for (let k = 0; k < 4; k++) Q2[k] = -Q2[k]; const an = 2 * Math.acos(Math.min(1, Q2[3])) / DEG; if (an > 42) { qslerp(Q2, ID, Q2, 42 / an); qmul(q[O], chest, Q2); }
    // untangle the forearm: remove its share of the roll, clamp the hinge, clamp roll and wrist, then share the roll out again
    qconj(Q2, q[O + Sd.Arm]); qmul(Q2, Q2, q[O + Sd.Fore]); qtwist(Q3, Q2, S.l0); if (Q3[3] < 0) for (let k = 0; k < 4; k++) Q3[k] = -Q3[k]; qconj(Q3, Q3); qmul(Q2, Q2, Q3); if (Q2[3] < 0) for (let k = 0; k < 4; k++) Q2[k] = -Q2[k];
    const fl = clamp(hinge(S, Q2), 2 - S.bend, LIMIT.elbow - S.bend); qaxis(Q2, S.n0[0], S.n0[1], S.n0[2], fl * DEG); qconj(Q3, q[O + Sd.Fore]); qmul(Q0, Q3, q[O + Sd.Hand]); qconj(Q3, q[O + Sd.Arm]); qmul(Q3, Q3, q[O + Sd.Fore]); qconj(Q4, Q2); qmul(Q3, Q4, Q3); qmul(Q0, Q3, Q0); // hand relative to the rolled-back forearm
    qmul(q[O + Sd.Fore], q[O + Sd.Arm], Q2); qcopy(relW, Q0); clampWrist(S, relW); qcopy(Q0, relW);
    qconj(Q4, q[O + Sd.Hand]); qmul(q[O + Sd.Hand], q[O + Sd.Fore], Q0); qmul(Q4, q[O + Sd.Hand], Q4); for (let k = Sd.Thumb1; k <= Sd.Mid3; k++) qmul(q[O + k], Q4, q[O + k]); twist(S, q, O);
  }
  return o.fk(b);
}
/** fastest believable turn of each joint relative to its parent, degrees per second */
const RATE = new Float32Array(NB).fill(2400); for (let i = 1; i < 4; i++) RATE[i] = 520; RATE[Bn.Neck] = 420; for (const O of [Bn.L, Bn.R]) { RATE[O + Sd.Shoulder] = 900; RATE[O + Sd.UpLeg] = RATE[O + Sd.Leg] = RATE[O + Sd.Foot] = 1900; }
export const HEAD_RATE = 392;
/** Speed limit against the previous frame. Hands that hold the bat are left alone: they follow the bat. */
export function limitSpeed(b: Body, o: Pose, was: Pose, dt: number) {
  const free0 = o.bat.on && o.bat.at[0] > .95, free1 = o.bat.on && o.bat.at[1] > .95; let ch = false;
  for (let i = 1; i < NB; i++) {
    const side = i >= Bn.R ? 1 : i >= Bn.L ? 0 : -1, k = i - (side ? Bn.R : Bn.L); if (side >= 0 && ((side ? free1 : free0) && k <= Sd.Hand)) continue; if (side >= 0 && k >= Sd.Thumb1 && k <= Sd.Mid3) continue; if (i === Bn.Neck) continue; const pa = i === Bn.Head ? Bn.Spine2 : b.parent[i];
    qconj(Q0, was.q[pa]); qmul(Q0, Q0, was.q[i]); qconj(Q1, o.q[pa]); qmul(Q1, Q1, o.q[i]); const d = Math.abs(Q0[0] * Q1[0] + Q0[1] * Q1[1] + Q0[2] * Q1[2] + Q0[3] * Q1[3]); const an = 2 * Math.acos(Math.min(1, d)) / DEG, m = (i === Bn.Head ? HEAD_RATE : RATE[i]) * dt;
    if (an > m) { qslerp(Q1, Q0, Q1, m / an); ch = true; qcopy(rel2[i], Q1); hit[i] = 1; } else hit[i] = 0;
  }
  const calm = () => { for (let si = 0; si < 2; si++) if (!(si ? free1 : free0)) calmHand(b, o, was, si, dt); return o; };
  if (!ch) return calm(); for (let i = 0; i < NB; i++) qcopy(old[i], o.q[i]); vcopy(oldC, o.p[Bn.Spine2]);
  for (let i = 1; i < NB; i++) { const pa = b.parent[i]; if (i === Bn.Head && hit[i]) { qmul(o.q[i], o.q[Bn.Spine2], rel2[i]); qslerp(o.q[Bn.Neck], o.q[Bn.Spine2], o.q[i], .45); } else if (hit[i]) qmul(o.q[i], o.q[pa], rel2[i]); else { qconj(Q0, old[pa]); qmul(Q0, Q0, old[i]); qmul(o.q[i], o.q[pa], Q0); } hit[i] = 0; }
  o.fk(b); if (o.bat.on) { const z = o.bat, C = Bn.Spine2; qconj(Q0, old[C]); qmul(Q0, o.q[C], Q0); sub(T1, z.p, oldC); qrot(T1, Q0, T1); addS(z.p, o.p[C], T1, 1); qrot(z.d, Q0, z.d); qrot(z.f, Q0, z.f); qrot(z.e[0], Q0, z.e[0]); qrot(z.e[1], Q0, z.e[1]); }
  return calm();
}
const oldC = v3();
/** the bat may not turn faster than a real swing (relative to the chest) */
export function limitBat(o: Pose, was: Pose, dt: number, rate = 3200) {
  const a = was.bat, z = o.bat, C = Bn.Spine2; if (!a.on || !z.on) return; qbasis(Q0, a.d, a.f); qconj(Q1, was.q[C]); qmul(Q0, Q1, Q0); qbasis(Q2, z.d, z.f); qconj(Q1, o.q[C]); qmul(Q2, Q1, Q2); const an = 2 * Math.acos(Math.min(1, Math.abs(Q0[0] * Q2[0] + Q0[1] * Q2[1] + Q0[2] * Q2[2] + Q0[3] * Q2[3]))) / DEG, m = rate * dt; if (an <= m) return;
  qslerp(Q2, Q0, Q2, m / an); qmul(Q2, o.q[C], Q2); qrot(z.d, Q2, XA); qrot(z.f, Q2, YA);
}
const rel2 = Array.from({ length: NB }, q4), old = Array.from({ length: NB }, q4), hit = new Uint8Array(NB);
/** two-bone solve: directions of the upper and lower segment */
function limb(a: number, l: number, from: V3, to: V3, pole: V3, u: V3, d: V3) {
  sub(u, to, from); let D = Math.hypot(u[0], u[1], u[2]); D = clamp(D, Math.abs(a - l) + .03, (a + l) * .9995); norm(u); const ca = clamp((a * a + D * D - l * l) / (2 * a * D), -1, 1), sa = Math.sqrt(1 - ca * ca), k = dot(pole, u); set3(d, pole[0] - u[0] * k, pole[1] - u[1] * k, pole[2] - u[2] * k); norm(d);
  const ex = u[0] * ca + d[0] * sa, ey = u[1] * ca + d[1] * sa, ez = u[2] * ca + d[2] * sa; set3(d, u[0] * D - ex * a, u[1] * D - ey * a, u[2] * D - ez * a); norm(d); set3(u, ex, ey, ez);
}
function twist(S: SideRest, q: Q[], O: number) { qconj(Q0, q[O + Sd.Fore]); qmul(Q0, Q0, q[O + Sd.Hand]); qtwist(Q1, Q0, S.tw); if (Q1[3] < 0) { Q1[0] *= -1; Q1[1] *= -1; Q1[2] *= -1; Q1[3] *= -1; } qslerp(Q2, ID, Q1, .30); qslerp(Q3, ID, Q1, .72); qmul(q[O + Sd.Twist], q[O + Sd.Fore], Q3); qmul(q[O + Sd.Fore], q[O + Sd.Fore], Q2); }
/** curl of the hand: 0 open, 1 fist; from 1 to 2 the first finger straightens again and points */
export function fingers(S: SideRest, q: Q[], O: number, g: number) {
  const hq = q[O + Sd.Hand]; for (let f = 0; f < 2; f++) { const b0 = O + (f ? Sd.Mid1 : Sd.Index1); let a = 0; for (let k = 0; k < 3; k++) { a += (g <= 1 ? g : f ? 1 + (g - 1) * .34 /* the little finger lags behind its neighbours: a pointing hand shuts tighter */ : 2 - g) * (k === 0 ? 62 : k === 1 ? 82 : 48) * DEG * (f ? 1 : .94); qaxis(Q0, S.curl[0], S.curl[1], S.curl[2], a); qmul(q[b0 + k], hq, Q0); } }
  let a = 0; for (let k = 0; k < 3; k++) { a += Math.min(g, 1) * [16, 30, 38][k] * DEG; qaxis(Q0, S.thumbAxis[0], S.thumbAxis[1], S.thumbAxis[2], a); qmul(q[O + Sd.Thumb1 + k], hq, Q0); }
}
