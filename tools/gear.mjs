// Cricket kit and gear. tailor() cuts loose clothing from the body-hugging source garment, buildGear()
// models protective gear in bind pose, paintGear() draws the gear cells of the kit atlas.
// Every builder must emit the same topology for every look, so only positions differ between looks.
export const MAT = { SHIRT: 0, TROUSER: 1, SHOE: 2, FIXED: 3, TEAM: 4, METAL: 5, TEAM2: 6, PADS: 7, LEATHER: 8, GLOVE: 9, CLOTH: 10 };
/** kit atlas (1024 square). channels: R shade, G accent colour, B secondary colour, G+B = white */
export const ATLAS = { size: 1024, kit: .8, shoe: [650, 316, 372, 372], helmet: [786, 2, 236, 308], pad: [2, 808, 640, 214], cloth: [652, 694, 96, 108], leather: [752, 694, 96, 108], badge: [852, 694, 168, 108], glove: [648, 808, 374, 214] };
const cellUv = (n) => { const [x, y, w, h] = ATLAS[n]; return (u, v) => [(x + 2 + u * (w - 4)) / 1024, (y + 2 + v * (h - 4)) / 1024]; };
const CLOTH = cellUv('cloth'), LEATHER = cellUv('leather'), PADUV = cellUv('pad'), HELM = cellUv('helmet'), BADGE = cellUv('badge');
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(...a), norm = (a) => { const l = len(a) || 1; return a.map((v) => v / l); }, lerp = (a, b, t) => a + (b - a) * t, mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, TAU = Math.PI * 2;
const hash = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 974634) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const noise = (x, y, s = 0, px = 0) => { const X = Math.floor(x), Y = Math.floor(y), f = x - X, g = y - Y, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = (k) => (px ? ((k % px) + px) % px : k); return lerp(lerp(hash(w(X), Y, s), hash(w(X + 1), Y, s), u), lerp(hash(w(X), Y + 1, s), hash(w(X + 1), Y + 1, s), u), v); };

// ------------------------------------------------------------ tailoring
/** max radius of a point set around an axis, tabulated by height and angle */
class Env {
  constructor(pts, h0, h1, nh = 40, na = 40) {
    Object.assign(this, { h0, h1, nh, na }); let t = new Float32Array(nh * na);
    for (const [h, a, r] of pts) { const y = (h - h0) / (h1 - h0) * (nh - 1), x = ((a / TAU) % 1 + 1) % 1 * na; if (y < -.5 || y > nh - .5) continue; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const Y = clamp(Math.floor(y) + i, 0, nh - 1), k = Y * na + (Math.floor(x) + j) % na; t[k] = Math.max(t[k], r); } }
    for (let it = 0; it < 24; it++) { const o = t.slice(); for (let y = 0; y < nh; y++) for (let x = 0; x < na; x++) if (!t[y * na + x]) { let s = 0, n = 0; for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const Y = y + i; if (Y < 0 || Y >= nh) continue; const v = t[Y * na + (x + j + na) % na]; if (v) { s += v; n++; } } if (n) o[y * na + x] = s / n; } t = o; }
    for (let it = 0; it < 2; it++) { const o = t.slice(); for (let y = 0; y < nh; y++) for (let x = 0; x < na; x++) { const g = (i, j) => t[clamp(y + i, 0, nh - 1) * na + (x + j + na) % na]; o[y * na + x] = .4 * g(0, 0) + .15 * (g(1, 0) + g(-1, 0) + g(0, 1) + g(0, -1)); } t = o; } this.t = t;
  }
  at(h, a) { const { nh, na, t } = this, y = clamp((h - this.h0) / (this.h1 - this.h0)) * (nh - 1), x = ((a / TAU) % 1 + 1) % 1 * na, Y = Math.min(nh - 2, Math.floor(y)), X = Math.floor(x), f = x - X, g = y - Y, v = (i, j) => t[(Y + i) * na + (X + j) % na]; return lerp(lerp(v(0, 0), v(0, 1), f), lerp(v(1, 0), v(1, 1), f), g); }
}
export const legAxis = (J, S) => { const hip = J(S + 'UpLeg'), knee = J(S + 'Leg'), ank = J(S + 'Foot'); return (y) => { const [a, b] = y > knee[1] ? [knee, hip] : [ank, knee], t = (y - a[1]) / (b[1] - a[1]); return [lerp(a[0], b[0], t), y, lerp(a[2], b[2], t)]; }; };
const TC = .018; // torso axis z
/** cloth coordinates used by both the geometry and the fold painter: [kind, s = arc length (m), h (m), angle] */
export function clothCoord(J, kind, p) {
  if (kind === 0) { const a = Math.atan2(p[0], p[2] - TC); return [a * .16, p[1], a]; }
  if (kind === 1) { const S = p[0] > 0 ? 'Left' : 'Right', a = J(S + 'Arm'), b = J(S + 'ForeArm'), ax = norm(sub(b, a)), d = sub(p, a), t = dot(d, ax), q = add(d, ax, -t), f = norm(add([0, 0, 1], ax, -ax[2])), dn = cross(ax, f); const an = Math.atan2(dot(q, dn) * (p[0] > 0 ? -1 : 1), dot(q, f)); return [an * .07, t, an]; }
  const S = p[0] > 0 ? 'Left' : 'Right', c = legAxis(J, S)(p[1]), an = Math.atan2((p[0] - c[0]) * (p[0] > 0 ? 1 : -1), p[2] - c[2]); return [an * .08, p[1], an];
}
/** ctx {P (body), J, Q (garment positions), kind[], weld[], tri[], shoe[]} -> new positions. weld maps vertices to unique points */
export function tailor(ctx) {
  const { P, J, Q, kind, weld, tri, shoe } = ctx, n = kind.length, U = Math.max(...weld) + 1, D = new Float32Array(U * 3), C = new Float32Array(U), at = (i) => [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]];
  const polar = (c, p) => [Math.atan2(p[0] - c[0], p[2] - c[2]), Math.hypot(p[0] - c[0], p[2] - c[2])], out = new Float32Array(n * 3), hipY = J('LeftUpLeg')[1], put = (i, q) => { const k = weld[i]; for (let a = 0; a < 3; a++) D[k * 3 + a] += q[a] - Q[i * 3 + a]; C[k]++; };
  // trousers: straight leg hanging from the thigh, breaking over the shoe
  const legs = {}; for (const [S, sg] of [['Left', 1], ['Right', -1]]) { const ax = legAxis(J, S), pts = []; for (let i = 0; i < n; i++) if (kind[i] === 2 && Q[i * 3] * sg > 0) { const p = at(i), [a, r] = polar(ax(p[1]), p); pts.push([p[1], a, r]); } const sp = []; for (let i = 0; i < shoe.length; i += 3) if (shoe[i] * sg > 0 && shoe[i + 1] > .045) { const [a, r] = polar(ax(shoe[i + 1]), [shoe[i], shoe[i + 1], shoe[i + 2]]); sp.push([shoe[i + 1], a, r]); } legs[S] = { ax, env: new Env(pts, .06, hipY, 48, 32), shoe: new Env(sp, .045, .10, 5, 32) }; }
  const knee = J('LeftLeg')[1];
  for (let i = 0; i < n; i++) if (kind[i] === 2) {
    const p = at(i), S = p[0] > 0 ? 'Left' : 'Right', { ax, env, shoe: sh } = legs[S], y = p[1], sg = p[0] > 0 ? 1 : -1, front = (a) => Math.cos(a);
    const [a, r] = polar(ax(y), p), k = ss(hipY - .02, hipY - .14, y), low = ss(knee - .02, .16, y); const y1 = y - ss(.20, .065, y) * (.016 - .014 * front(a)), c = ax(y1);
    const kr = env.at(knee - .03, a), hemR = Math.max(.064 + .004 * Math.abs(Math.cos(a)), Math.min(.088, sh.at(clamp(y1, .05, .09), a) + .009)), straight = lerp(hemR, kr + .012, clamp((y - .07) / (knee - .10)));
    let R = r + lerp(.007, .013, ss(hipY - .1, knee, y)); if (y < knee) R = Math.max(R, lerp(R, straight, ss(knee, knee - .1, y))); void low;
    const ph = a * 1.0 + 2.2 * noise(a * 1.3 + 9, y * 7, 5); // stacked folds above the shoe, soft hang on the thigh, slack behind the knee
    R += ss(.27, .13, y) * ss(.055, .085, y) * .0052 * Math.sin(y * 118 + ph * 1.7) * (.6 + .4 * front(a)) + ss(knee + .13, knee + .02, y) * ss(knee - .13, knee - .02, y) * .0042 * Math.sin(y * 92 + ph) * clamp(.35 - front(a) * .8) + .0040 * (noise(a * 1.9 + 20, y * 5.5, 8 + sg) - .5) * k * 2;
    const q = [c[0] + Math.sin(a) * R, y1, c[2] + Math.cos(a) * R]; const u = [p[0] + Math.sin(Math.atan2(p[0], p[2])) * .005, y, p[2] + Math.cos(Math.atan2(p[0], p[2])) * .005]; put(i, mix3(u, q, k));
  }
  // shirt torso: hangs from chest and shoulder blades, clears the hips
  const T0 = [0, 0, TC], pts = [], hemY = hipY - .052; for (let i = 0; i < n; i++) { let p = at(i); if (kind[i] === 2) p = add(p, [D[weld[i] * 3], D[weld[i] * 3 + 1], D[weld[i] * 3 + 2]], 1 / C[weld[i]]); if (kind[i] !== 1 && p[1] > hemY - .05) { const [a, r] = polar(T0, p); pts.push([p[1], a, r]); } }
  const body = new Env(pts, hemY - .03, 1.42, 44, 48); let hem0 = 9; for (let i = 0; i < n; i++) if (kind[i] === 0) hem0 = Math.min(hem0, Q[i * 3 + 1]); const chest = hipY + .37;
  for (let i = 0; i < n; i++) if (kind[i] === 0) {
    const p = at(i), y = p[1], y1 = y - (hem0 + .006 - hemY) * ss(chest - .12, hem0 + .01, y) , [a, r] = polar(T0, p), k = ss(chest + .10, chest - .02, y);
    const e = body.at(y1, a), hang = lerp(body.at(hemY + .02, a) + .010, body.at(chest - .02, a) + .002, clamp((y1 - hemY) / (chest - .02 - hemY)));
    let R = Math.max(e + lerp(.005, .015, ss(chest, hipY + .1, y1)), lerp(e, hang, .74)); R += ss(chest - .05, hipY + .05, y1) * .0085 * (Math.abs(noise(a * 9 / TAU + 3, y1 * 2.6, 13, 9) * 2 - 1) - .42) + ss(hipY + .16, hipY + .02, y1) * .003 * Math.sin(a * 11 + 3 * noise(a, y1 * 3, 4));
    const q = [Math.sin(a) * lerp(r, R, k), y1, TC + Math.cos(a) * lerp(r, R, k)], nr = norm([p[0], .4, p[2] - TC]); put(i, k < 1 ? add(q, nr, .004 * (1 - k)) : q);
  }
  // sleeves: to just above the elbow, standing off the arm and hanging below it
  for (const [S, sg] of [['Left', 1], ['Right', -1]]) {
    const A = J(S + 'Arm'), B = J(S + 'ForeArm'), ax = norm(sub(B, A)), L = len(sub(B, A)), f = norm(add([0, 0, 1], ax, -ax[2])), dn0 = cross(ax, f), dn = dn0[1] < 0 ? dn0 : dn0.map((v) => -v), pol = (p) => { const d = sub(p, A), t = dot(d, ax), q = add(d, ax, -t); return [t, Math.atan2(dot(q, dn), dot(q, f)), len(q)]; };
    const ap = []; for (let i = 0; i < 13380; i++) { const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; if (p[0] * sg < A[0] * sg - .02) continue; const [t, a, r] = pol(p); if (t > -.02 && t < L * 1.05 && r < .11) ap.push([t, a, r]); } const arm = new Env(ap, 0, L, 16, 24);
    const cnt = new Map(); for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const x = weld[tri[t + k]], y = weld[tri[t + (k + 1) % 3]], e = x < y ? x * 1e5 + y : y * 1e5 + x; cnt.set(e, (cnt.get(e) ?? 0) + 1); } const bd = new Set(); for (const [e, c] of cnt) if (c === 1) { bd.add(Math.floor(e / 1e5)); bd.add(e % 1e5); }
    const hp = []; for (let i = 0; i < n; i++) if (kind[i] === 1 && Q[i * 3] * sg > 0 && bd.has(weld[i])) { const [t, a] = pol(at(i)); hp.push([0, a, t + 1]); hp.push([1, a, t + 1]); } const hem = new Env(hp, 0, 1, 2, 16), TH = L * .74;
    for (let i = 0; i < n; i++) if (kind[i] === 1 && Q[i * 3] * sg > 0) {
      const p = at(i), [t, a, r] = pol(p), h0 = hem.at(.5, a) - 1, t0 = -.03, t1 = t > t0 ? t0 + (t - t0) * lerp(1, (TH - t0) / Math.max(.03, h0 - t0), ss(-.03, .05, t)) : t, k = ss(.0, .10, t1), hang = Math.sin(a);
      let R = lerp(r + .002, arm.at(clamp(t1, .02, L), a) + .010 + .016 * clamp(.35 + hang) * ss(.03, TH, t1) + .004 * ss(.05, TH, t1), k); R += k * .0032 * Math.sin(t1 * 74 + a * 2 + 3 * noise(a * 1.2, t1 * 16, 3)) * (.5 - .3 * hang);
      put(i, add(add(add(A, ax, t1), f, Math.cos(a) * R), dn, Math.sin(a) * R));
    }
  }
  for (let k = 0; k < U; k++) for (let a = 0; a < 3; a++) D[k * 3 + a] /= C[k] || 1;
  // relax the displacement where sleeve and body panels meet
  const kd = Array.from({ length: U }, () => 0); for (let i = 0; i < n; i++) kd[weld[i]] |= 1 << kind[i]; const nb = Array.from({ length: U }, () => new Set()); for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const x = weld[tri[t + k]], y = weld[tri[t + (k + 1) % 3]]; nb[x].add(y); nb[y].add(x); }
  let w = Float32Array.from(kd, (v) => (v === 3 ? 1 : 0)); for (let it = 0; it < 6; it++) { const o = w.slice(); for (let i = 0; i < U; i++) for (const j of nb[i]) o[i] = Math.max(o[i], w[j] - .17); w = o; }
  for (let it = 0; it < 10; it++) { const o = D.slice(); for (let i = 0; i < U; i++) if (w[i] > 0) for (let a = 0; a < 3; a++) { let s = 0; for (const j of nb[i]) s += D[j * 3 + a]; o[i * 3 + a] = lerp(D[i * 3 + a], s / nb[i].size, w[i] * .7); } D.set(o); }
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) out[i * 3 + a] = Q[i * 3 + a] + D[weld[i] * 3 + a];
  return out;
}

// ------------------------------------------------------------ painted folds (metres of cloth height)
const stroke = (s0, h0, s1, h1, A, w, bend = 0, sharp = .6) => ({ s0, h0, ds: s1 - s0, dh: h1 - h0, L: Math.hypot(s1 - s0, h1 - h0), A, w, bend, sharp });
const evalFolds = (list, s, h, per) => { let z = 0; for (const f of list) for (const o of [-per, 0, per]) { const x = s + o - f.s0, y = h - f.h0, t = (x * f.ds + y * f.dh) / (f.L * f.L); if (t < -.15 || t > 1.15) continue; let d = (x * f.dh - y * f.ds) / f.L - f.bend * 4 * t * (1 - t); const w = f.w * (.55 + .45 * Math.sin(clamp(t) * Math.PI)) * (d > 0 ? 1 : f.sharp); d /= w; if (d * d > 9) continue; z += f.A * Math.exp(-d * d) * ss(-.12, .22, t) * ss(1.12, .7, t); } return z; };
const R = (() => { let k = 1; return (a, b) => lerp(a, b, hash(k++, 77, 5)); })();
const FOLDS = [[], [], []];
{ const T = FOLDS[0], pi = Math.PI * .16; // torso: s 0 = sternum, +-.25 = side seam, +-.5 = spine
  for (const g of [-1, 1]) { for (const [a, b, c, d, A, w] of [[.21, 1.30, .07, 1.23, .0036, .013], [.215, 1.27, .10, 1.17, .0042, .012], [.225, 1.24, .15, 1.10, .0036, .012], [.30, 1.29, .41, 1.21, .0036, .014], [.29, 1.25, .39, 1.13, .0042, .013], [.28, 1.22, .34, 1.06, .0034, .012]]) T.push(stroke(g * a, b, g * c, d, A, w, g * R(-.012, .012))); for (let i = 0; i < 7; i++) { const s = g * R(.17, .31), h = R(.93, 1.11); T.push(stroke(s, h, s + g * R(-.09, -.03), h + R(-.035, .05), R(.0020, .0034), R(.007, .012), R(-.008, .008), .5)); } }
  for (let i = 0; i < 15; i++) { const s = (i + R(.1, .9)) / 15 * 2 * pi - pi, h = R(1.02, 1.16); T.push(stroke(s, h, s + R(-.035, .035), h - R(.12, .24), R(.0022, .0046), R(.010, .019), R(-.012, .012))); }
  for (let i = 0; i < 5; i++) { const s = R(-.09, .09) + pi; T.push(stroke(s, R(1.10, 1.2), s + R(-.07, .07), R(.96, 1.05), R(.002, .004), R(.010, .016), R(-.015, .015))); }
  const S = FOLDS[1]; for (let i = 0; i < 9; i++) { const s = R(-.22, .22), t = R(-.01, .09); S.push(stroke(s, t, s + R(-.05, .05), t + R(.05, .11), R(.0016, .0034), R(.007, .012), R(-.008, .008))); } for (let i = 0; i < 4; i++) { const s = R(.06, .16), t = R(.03, .13); S.push(stroke(s - .05, t, s + .04, t + R(-.02, .02), R(.0018, .003), .008, R(-.006, .006), .5)); }
  const L = FOLDS[2]; // legs: s 0 = shin/knee cap, +.126 = outer seam, +-.25 = back
  for (const [a, b, c, d, A, w] of [[-.13, .83, -.02, .87, .0034, .011], [-.13, .80, .0, .82, .0036, .011], [-.12, .76, .02, .755, .0028, .012], [.13, .86, .03, .80, .0026, .013], [-.10, .73, .05, .62, .0030, .018], [.10, .74, -.02, .58, .0026, .018], [-.09, .56, -.02, .52, .0030, .009], [.09, .55, .03, .515, .0030, .009], [-.10, .46, -.02, .455, .0028, .010], [.10, .45, .03, .44, .0028, .010], [-.05, .43, .03, .31, .0030, .016], [.08, .42, .02, .27, .0028, .016]]) L.push(stroke(a, b, c, d, A, w, R(-.01, .01)));
  for (let i = 0; i < 6; i++) { const h = .43 + i * .024 + R(-.006, .006), s = .25 + R(-.03, .03); L.push(stroke(s - R(.06, .11), h + R(-.02, .02), s + R(.06, .11), h + R(-.02, .02), R(.0028, .0046), R(.006, .010), R(-.010, .010), .5)); }
  for (let i = 0; i < 9; i++) { const h = .085 + i * .021 + R(-.006, .006), s = R(-.25, .25); L.push(stroke(s, h, s + R(.10, .20), h + R(-.032, .032), R(.0026, .0044), R(.007, .011), R(-.012, .012), .55)); }
  for (let i = 0; i < 9; i++) { const s = R(-.25, .25), h = R(.38, .8); L.push(stroke(s, h, s + R(-.04, .04), h - R(.12, .22), R(.0014, .0030), R(.011, .018), R(-.015, .015))); } }
export const foldHeight = (kind, s, h, seed = 0) => evalFolds(FOLDS[kind], s, h, [Math.PI * .32, Math.PI * .14, Math.PI * .16][kind]) + .0016 * (noise(s * 26 + 50, h * 20, 40 + kind + seed) - .5) + .0005 * (noise(s * 80 + 90, h * 70, 60 + kind) - .5);
/** trim baked by cloth position: [accent, secondary] */
export function trim(kind, s, h, a, J) { const b = (x, w, f = .0018) => ss(w + f, w - f, Math.abs(x)); const L = len(sub(J('LeftForeArm'), J('LeftArm'))) * .74;
  if (kind === 1) return [b(h - (L - .013), .0075), b(h - (L - .030), .0045)]; if (kind === 2) return [b(s - .126, .0085) * ss(.93, .90, h), b(s - .126, .0145) * ss(.93, .90, h)]; void a; return [0, 0]; }

export class Geo {
  constructor() { this.p = []; this.uv = []; this.j = []; this.w = []; this.c = []; this.i = []; this.i1 = null; }
  get n() { return this.p.length / 3; }
  v(p, uv, joints, col, mat) { // joints: [[bone, weight]...]
    this.p.push(...p); this.uv.push(...uv); const s = joints.reduce((a, b) => a + b[1], 0);
    for (let k = 0; k < 4; k++) { this.j.push(joints[k]?.[0] ?? 0); this.w.push((joints[k]?.[1] ?? 0) / s); }
    this.c.push(...col, mat); return this.n - 1;
  }
  /** (nu+1)x(nv+1) surface. fn(u,v) -> {p, uv?, j, c, m}; normals weld where positions coincide */
  grid(nu, nv, fn, flip = false) {
    const b = this.n;
    for (let y = 0; y <= nv; y++) for (let x = 0; x <= nu; x++) { const o = fn(x / nu, y / nv); this.v(o.p, o.uv ?? CLOTH(x / nu, y / nv), o.j, o.c, o.m); }
    for (let y = 0; y < nv; y++) for (let x = 0; x < nu; x++) { const a = b + y * (nu + 1) + x, d = a + nu + 1; if (flip) this.i.push(a, d, a + 1, a + 1, d, d + 1); else this.i.push(a, a + 1, d, a + 1, d + 1, d); }
  }
  tube(pts, r, seg, j, c, m) {
    let up = [0, 1, 0];
    this.grid(seg, pts.length - 1, (u, v) => {
      const k = Math.round(v * (pts.length - 1)), t = norm(sub(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]));
      if (Math.abs(dot(t, up)) > .95) up = [1, 0, 0]; const s = norm(cross(t, up)), n = cross(s, t), a = u * TAU, Rr = typeof r === 'function' ? r(v) : r;
      return { p: add(add(pts[k], s, Math.cos(a) * Rr), n, Math.sin(a) * Rr), uv: CLOTH(.5, .5), j: typeof j === 'function' ? j(v) : j, c, m };
    }, true);
  }
  /** upper half of a padded roll between a and b; r across, h proud of the surface along n */
  pad(a, b, r, h, n, j, c, m, uv = LEATHER) {
    const d = sub(b, a), L = len(d), t = norm(d), s = norm(cross(t, n)), nn = cross(s, t);
    this.grid(4, 3, (u, v) => { const e = v * 2 - 1, k = Math.max(.12, 1 - Math.abs(e) ** 5) ** .5, an = lerp(-.45, Math.PI + .45, u); return { p: add(add(add(a, t, L * (.5 + .5 * e)), s, Math.cos(an) * r * (.75 + .25 * k)), nn, Math.sin(an) * h * k), uv: uv(u, v), j, c: v > 0 && v < 1 ? c : c.map((x) => x * .62), m }; }, true);
  }
}

/** turned-in hems: closes sleeve, shirt and trouser openings so no opening shows a hollow shell */
export function lining(g, { J, kind, weld0, tri, pos, uv, j, w }) {
  const dirs = new Map(); for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + (k + 1) % 3]; dirs.set(weld0[a] * 1e5 + weld0[b], [a, b]); }
  const loops = []; for (const [k, e] of dirs) if (!dirs.has((k % 1e5) * 1e5 + Math.floor(k / 1e5))) loops.push(e);
  for (const [a, b] of loops) {
    const K = kind[a], ya = pos[a * 3 + 1]; if (K === 0 && ya > 1.2 || K === 2 && ya > .5) continue; const ids = [];
    for (const i of [a, b]) { const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], S = p[0] > 0 ? 'Left' : 'Right', J4 = [0, 1, 2, 3].map((q) => [j[i * 4 + q], w[i * 4 + q]]); let c, up;
      if (K === 1) { const A = J(S + 'Arm'), ax = norm(sub(J(S + 'ForeArm'), A)); c = add(A, ax, dot(sub(p, A), ax)); up = ax.map((v) => -v); } else { c = K === 0 ? [0, p[1], TC] : legAxis(J, S)(p[1]); up = [0, 1, 0]; }
      const inn = norm(sub(c, p)); ids.push([[0, 0, 0, 200], [.005, .001, 0, 130], [K === 0 ? .030 : .014, .055, 0, 60]].map(([r, h, , s]) => g.v(add(add(p, inn, r), up, h), [uv[i * 2], uv[i * 2 + 1]], J4, [s, s, s], K))); }
    const [A, B] = ids; for (let q = 0; q < 2; q++) g.i.push(B[q], A[q], A[q + 1], B[q], A[q + 1], B[q + 1]);
  }
}

/** ctx: {P, B(name)->index, J(name)->pos, T(name)->tail, headVerts, lm, kit: {pos, kind, neck:[ids]}} */
export function buildGear(ctx) {
  const { P, B, J, lm, kit } = ctx, parts = {}; const mk = (n, fn) => { const g = new Geo(); fn(g); parts[n] = g; };
  // ---- head measurements
  let xw = 0, yt = -9, zf = -9, zb = 9; for (const i of ctx.headVerts) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (y > lm.eye[1] + .015) { xw = Math.max(xw, Math.abs(x)); zf = Math.max(zf, z); zb = Math.min(zb, z); } yt = Math.max(yt, y); }
  const brow = lm.eye[1] + .028, cz = (zf + zb) / 2, dz = (zf - zb) / 2, H = [[B('Head'), 1]], W255 = [255, 255, 255];
  // azimuth a: 0 = front(+z), +-PI = back; t 0 rim -> 1 crown
  const dome = (a, t, padX, padZ, padY, rim, pow = 2.25) => {
    const ph = t * Math.PI / 2, yTop = yt + padY, c = Math.max(0, Math.cos(ph)) ** (2 / pow), s = Math.sin(ph) ** (2 / pow), sx = Math.sin(a), cz_ = Math.cos(a), q = (Math.abs(sx) ** 2.3 + Math.abs(cz_) ** 2.3) ** (-1 / 2.3);
    return [sx * q * (xw + padX) * c, rim + (yTop - rim) * s, cz + cz_ * q * (dz + padZ) * c];
  };
  // ---- cap: structured front panels, curved peak
  mk('cap', (g) => {
    const rim = (a) => brow + .020 - .026 * (1 - Math.cos(a)) / 2, hat = (a, v) => { const p = dome(a, v, .0085, .010, .021, rim(a), 2.55), f = Math.max(0, Math.cos(a)) ** 2 * Math.sin(Math.min(1, v * 1.25) * Math.PI) * .012; p[2] += f; p[1] += f * .35; return p; };
    g.grid(30, 8, (u, v) => { const a = (u * 2 - 1) * Math.PI, d = Math.abs(((u * 6 + .5) % 1) - .5), s = v < .06 ? 205 : d < .03 ? 215 : 255; return { p: hat(a, v), j: H, c: [s, s, s], m: MAT.CLOTH }; });
    for (const s of [0, 1]) g.grid(14, 4, (u, v) => { const x = u * 2 - 1, a = x * 1.0, b = hat(a, .015), k = Math.max(0, Math.cos(x * Math.PI / 2)) ** .5; return { p: [b[0] * (1 + .03 * v), b[1] + .001 - .006 * v - .010 * v * v - .024 * x * x * v ** .7 - (s ? .003 * (1 - v * .6) : 0), b[2] + v * .070 * k - .002], j: H, c: s ? [120, 120, 120] : W255, m: MAT.CLOTH }; }, !!s);
    g.grid(6, 4, (u, v) => { const a = (u * 2 - 1) * .27, p = hat(a, lerp(.22, .60, v)), n = norm([Math.sin(a), .25, Math.cos(a)]); return { p: add(p, n, .0025), uv: BADGE(.5 + (u - .5) * .56, 1 - v), j: H, c: W255, m: MAT.TEAM }; });
    g.pad([0, yt + .0195, cz - .009], [0, yt + .0195, cz + .009], .008, .005, [0, 1, 0], H, W255, MAT.TEAM2, CLOTH);
  });
  // ---- wide-brim hat (umpires, some fielders)
  mk('hat', (g) => {
    const rim = brow + .012;
    g.grid(26, 8, (u, v) => { const a = (u * 2 - 1) * Math.PI, dent = v > .9 ? .006 : 0, p = dome(a, v, .012, .014, .030, rim, 3.4); p[1] -= dent; return { p, j: H, c: v < .2 ? [40, 44, 60] : [238, 235, 226], m: MAT.FIXED }; });
    for (const s of [0, 1]) g.grid(26, 3, (u, v) => { const a = (u * 2 - 1) * Math.PI, b = dome(a, 0, .012, .014, .03, rim, 3.4), d = norm([Math.sin(a), 0, Math.cos(a)]); return { p: [b[0] + d[0] * v * .075, b[1] - .016 * v * v - .010 * v - (s ? .003 : 0) + .005 * Math.sin(a * 2 + 1) * v, b[2] + d[2] * v * .075], j: H, c: s ? [160, 160, 150] : [238, 235, 226], m: MAT.FIXED }; }, !!s);
  });
  // ---- helmet: shell with temple and ear cover, separate peak, neck guard, chin strap
  const earY = lm.ear[1], jawY = lm.chin[1], X = .025, Z = .027, Y = .028, front = brow + .012;
  const hrim = (a) => { const A = Math.abs(a); return lerp(lerp(front, earY - .056, ss(.98, 1.42, A)), earY - .044, ss(1.9, 2.6, A)); };
  const shell = (a, t, i = 0) => { const mid = Math.max(hrim(a), brow + .012), full = dome(a, clamp((t - .28) / .72), X - i, Z - i, Y - i, mid, 2.3), y = t < .28 ? lerp(hrim(a), mid, t / .28) : full[1], tuck = t < .28 ? 1 - .07 * (1 - t / .28) * ss(1, 1.6, Math.abs(a)) : 1; return [full[0] * tuck, y, cz + (full[2] - cz) * tuck]; };
  mk('helmet', (g) => {
    g.grid(30, 10, (u, v) => { const a = (u * 2 - 1) * Math.PI, p = shell(a, v), n = norm([p[0], (p[1] - brow) * 1.2, p[2] - cz]), r = ss(.32, .5, v) * ss(1, .8, v) * (Math.exp(-(((Math.abs(a) - .52) / .17) ** 2)) * .0045 + Math.exp(-(((Math.abs(a) - 2.55) / .2) ** 2)) * .004); return { p: add(p, n, r), uv: HELM(u, 1 - v), j: H, c: W255, m: MAT.TEAM }; });
    g.grid(20, 3, (u, v) => ({ p: shell((u * 2 - 1) * Math.PI, v * .5, .011), j: H, c: [34, 35, 38], m: MAT.FIXED }), true);
    const rp = []; for (let i = 0; i <= 30; i++) { const a = (i / 30 * 2 - 1) * Math.PI, p = shell(a, 0, .004); rp.push(p); } g.tube(rp, .0058, 4, H, [26, 27, 30], MAT.FIXED);
    for (const s of [0, 1]) g.grid(12, 3, (u, v) => { const x = u * 2 - 1, a = x * .95, b = shell(a, .30), k = Math.max(0, Math.cos(x * Math.PI / 2)) ** .42; return { p: [b[0] * (1.012 + .03 * v), front + .012 - .010 * v - .012 * v * v - .012 * x * x * v - (s ? .006 * (1 - v) + .003 : 0), b[2] + .001 + v * .062 * k], uv: CLOTH(.5, .5), j: H, c: s ? [36, 37, 40] : [235, 235, 235], m: s ? MAT.FIXED : MAT.TEAM }; }, !!s);
    for (const S of [-1, 1]) for (const k of [0, 1]) g.grid(4, 2, (u, v) => { const a = S * lerp(2.18, 2.98, S > 0 ? u : 1 - u), b = shell(a, 0), y0 = b[1] + .004 - k * .030, e = Math.sin(v * Math.PI) * .008; return { p: [b[0] * (.985 - k * .05) + Math.sin(a) * e, y0 - v * .027, cz + (b[2] - cz) * (.985 - k * .05) + Math.cos(a) * e], uv: LEATHER(u, v), j: H, c: [52, 54, 58], m: MAT.FIXED }; }, true);
    const st = []; for (let k = 0; k <= 10; k++) { const a = (k / 10 * 2 - 1) * 1.5, q = Math.abs(a) / 1.5; st.push([Math.sin(a) * (xw + .006) * (.62 + .38 * q), lerp(jawY - .020, earY - .05, q ** 1.6), lerp(lm.chin[2] - .012, cz + .012, q ** 1.3)]); } g.tube(st, .0042, 3, H, [30, 31, 34], MAT.FIXED);
  });
  // ---- steel grille: bar under the peak, eye gap, then closely spaced bars wrapping to the ear cover
  const gy = [brow - .004, lm.eye[1] - .024]; for (let i = 1; i <= 4; i++) gy.push(lerp(lm.eye[1] - .024, jawY - .008, i / 4));
  mk('grille', (g) => {
    const top = gy[0], bot = gy[5], c = [176, 181, 188], at = (a, y) => { const k = (top - y) / (top - bot), A = Math.abs(a), side = ss(.7, 1.6, A), fz = zf + .046 + .012 * Math.sin(k * 2.4), rx = lerp(xw + .021, xw + .016, k), z = lerp(fz - .040 * (Math.sin(Math.min(A, 1.57)) ** 2.6), cz + .012 + .012 * k, side); return [Math.sign(a) * rx * Math.sin(Math.min(A, 1.57)) ** .85, y + side * .012 * k, z]; };
    const wide = (i) => (i === 0 ? 1.18 : 1.62), bars = (n, seg, r) => { gy.forEach((y, i) => { const pts = []; for (let k = 0; k <= n; k++) pts.push(at((k / n * 2 - 1) * wide(i), y)); g.tube(pts, r, seg, H, c, MAT.METAL); }); };
    bars(12, 4, .00235); for (const a of [-.30, .30, -1.08, 1.08]) { const pts = [], y0 = Math.abs(a) > 1 ? top : gy[1]; for (let k = 0; k <= 4; k++) pts.push(at(a, lerp(y0, bot, k / 4))); g.tube(pts, .0025, 4, H, c, MAT.METAL); }
    const full = g.i; g.i = []; bars(6, 3, .0029); for (const a of [-1.08, 1.08]) g.tube([0, .5, 1].map((k) => at(a, lerp(top, bot, k))), .0029, 3, H, c, MAT.METAL); g.i1 = g.i; g.i = full;
  });
  // ---- batting pads: shin canes, knee roll, top flap, wings, straps; thigh guard under the trousers
  for (const [S, side] of [['Left', 1], ['Right', -1]]) mk('pad' + S, (g) => {
    const ax = legAxis(J, S), pts = []; for (let i = 0; i < kit.kind.length; i++) if (kit.kind[i] === 2 && kit.pos[i * 3] * side > 0) { const y = kit.pos[i * 3 + 1], c = ax(y); pts.push([y, Math.atan2(kit.pos[i * 3] - c[0], kit.pos[i * 3 + 2] - c[2]), Math.hypot(kit.pos[i * 3] - c[0], kit.pos[i * 3 + 2] - c[2])]); }
    const ky = J(S + 'Leg')[1], env = new Env(pts, .06, ky + .36, 40, 32), leg = B(S + 'Leg'), th = B(S + 'UpLeg'), foot = B(S + 'Foot'), top = ky + .225, off0 = side * .10;
    const jw = (y) => { const t = .94 * ss(ky - .045, ky + .075, y); return [[leg, 1 - t], [th, t]]; }; void foot;
    const at = (a, y, o) => { const c = ax(y), az = a + off0, r = Math.max(env.at(y, az), env.at(y - .03, az), env.at(y + .03, az)) + o; return [c[0] + Math.sin(az) * r * 1.02, y, c[2] + Math.cos(az) * r]; };
    const W = (q) => 1.52 * (1 - .10 * ss(.55, .40, Math.abs(q - .25) + .3) * 0) * (1 - .26 * ss(.78, 1, q)), yy = (u, q) => lerp(.112 + .020 * (1 - u * u), top - .040 * Math.abs(u) ** 2.6, q), kq = (ky - .112) / (top - .112);
    const thick = (u, q) => { const e = Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 9)) * Math.sqrt(Math.max(0, 1 - Math.abs(q * 2 - 1) ** 22)), kn = Math.exp(-(((q - kq) / .13) ** 2)); return .004 + e * (.022 + .011 * kn + .005 * Math.cos(u * 1.5) + .004 * ss(.8, .95, q)); };
    g.grid(18, 17, (u_, v) => { const u = u_ * 2 - 1, y = yy(u, v), sh = lerp(150, 255, ss(0, .012, thick(u, v) - .004)); return { p: at(u * W(v), y, thick(u, v)), uv: PADUV(v, u_), j: jw(y), c: [sh, sh, sh], m: MAT.PADS }; }, false);
    g.grid(8, 7, (u_, v) => { const u = u_ * 2 - 1, y = yy(u, v); return { p: at(u * W(v), y, .004), uv: LEATHER(u_, v), j: jw(y), c: [120, 116, 108], m: MAT.FIXED }; }, true);
    for (const y0 of [.175, .285, ky - .085, ky + .115]) g.grid(8, 2, (u, v) => { const a = lerp(1.36, TAU - 1.36, u), y = y0 + (v - .5) * .034; return { p: at(a, y, .0045 + .0025 * Math.sin(v * Math.PI)), uv: LEATHER(u, v), j: jw(y), c: u > .3 && u < .62 ? [58, 60, 66] : [228, 226, 220], m: MAT.FIXED }; });
    g.grid(6, 6, (u_, v) => { const u = u_ * 2 - 1, y = lerp(ky + .19, J(S + 'UpLeg')[1] - .075, v), e = (1 - u ** 4) * (1 - (v * 2 - 1) ** 4); return { p: at(u * .92 + side * .28, y, -.012 + .026 * e ** .55), uv: CLOTH(u_, v), j: [[th, 1]], c: W255, m: MAT.TROUSER }; });
  });
  // ---- batting gloves: closed fists modelled round the handle. The handle runs through the fist exactly where the rig puts it
  // (GRIP in src/players/rig.ts), and everything hangs on the hand bone, so the bat is always properly held.
  const G = { out: .086, deep: .034, slant: .66, r: .0172 }, fists = new Geo();
  for (const S of ['Left', 'Right']) {
    const hand = J(S + 'Hand'), mid = J(S + 'HandMiddle1'), idx = J(S + 'HandIndex1'), pin = J(S + 'HandPinky1'), sd = S === 'Left' ? 1 : -1, wh = [246, 246, 246];
    let back = norm(cross(sub(idx, hand), sub(pin, hand))); if (dot(back, [sd, .4, 0]) < 0) back = back.map((v) => -v);
    const h = norm(sub(mid, hand)); let n = norm(cross(h, sub(pin, idx))); if (n[0] * sd > 0) n = n.map((v) => -v); const t = S === 'Left' ? cross(n, h) : cross(h, n), k = Math.hypot(1, G.slant), ax = add(t.map((v) => v / k), h, G.slant / k), e1 = add(h.map((v) => v / k), t, -G.slant / k), C = add(add(hand, h, G.out), n, G.deep), hj = [[B(S + 'Hand'), 1]];
    const at = (x, y, z) => add(add(add(C, e1, x), n, y), ax, z), Hl = len(sub(mid, hand)), flip = S === 'Left';
    // back of the hand and palm: one padded block with three rolls across the back
    fists.grid(16, 14, (u, v) => { const a = u * TAU, ca = Math.cos(a), sa = Math.sin(a), x = lerp(-.034, Hl + .004, v), cap = v < .5 ? 1 : (1 - ss(.86, 1, v) ** 2 * .75), w = lerp(.0285, .0425, ss(0, .75, v)) * (v > .9 ? 1 - (v - .9) * 1.6 : 1), bk = sa < 0;
      const q = (c) => Math.sign(c) * Math.abs(c) ** .72, py = bk ? q(sa) * (.0195 - .0075 * ss(.12, .42, v)) * cap : q(sa) * (.0125 * cap); return { p: add(add(add(hand, h, x), t, q(ca) * w * (1 - .06 * Math.max(0, sa)) - .003), n, py - .002), uv: LEATHER(u, v), j: hj, c: bk ? wh.map((c) => c * .80) : [206, 204, 200], m: MAT.GLOVE }; }, !flip);
    mk('gloveRolls' + S, (g) => {
      // four fingers curled round the handle, each a string of three sausage pads
      const fr = [.0132, .0136, .0133, .0122], fz = [.0335, .0110, -.0115, -.0335];
      fr.forEach((r, f) => { const K = at(.027 + (f === 3 ? -.004 : 0), -.033, fz[f]), c0 = at(0, 0, fz[f]), kx = dot(sub(K, c0), e1), ky = dot(sub(K, c0), n), a0 = Math.atan2(ky, kx), r0 = Math.hypot(kx, ky), a1 = [1.95, 2.15, 2.2, 2.05][f];
        g.grid(10, 20, (u, v) => { const an = lerp(a0, a1, v), R = lerp(r0, G.r + r * .86, ss(0, .32, v)), pad = Math.abs(Math.sin(Math.min(.999, v) * 3 * Math.PI)), out = pad ** .42, cap = Math.min(1, Math.sqrt(Math.max(0, 1 - ((v - .5) * 2) ** 14))), rr = Math.max(.0006, r * (.70 + .32 * out) * (.12 + .88 * cap)), b = u * TAU, dir = add(e1.map((x) => x * Math.cos(an)), n, Math.sin(an)), top = Math.cos(b) > .15;
          return { p: add(add(add(c0, dir, R + .0018 * out), dir, Math.cos(b) * rr * (top ? 1.12 : 1)), ax, Math.sin(b) * rr), uv: LEATHER(u, v), j: hj, c: wh.map((x) => x * (.52 + .48 * out)), m: v > .345 && v < .655 && top ? MAT.TEAM2 : MAT.GLOVE }; }, !flip); });
      // back of the hand: every finger's padding runs on towards the wrist as short fat rolls with deep gaps between them
      fr.forEach((r, f) => { const ht = [.0118, .0128, .0124, .0108][f]; for (let j = 0; j < 4; j++) { const hl = .0128, x = Hl - .013 - j * .0252 - (f === 3 ? .006 : f === 0 ? .002 : 0), v = (x + .034) / (Hl + .038), W = lerp(.0285, .0425, ss(0, .75, v)); if (x < -.012) continue; const c0 = add(add(add(hand, h, x), t, (1.5 - f) * W * .485 - .003), n, -.0110 - .0060 * (1 - ss(.12, .42, v))), wd = W * .262, sq = (x, e) => Math.sign(x) * Math.abs(x) ** e;
        g.grid(10, 7, (u, v) => { const la = (v - .5) * Math.PI * .998, b = u * TAU, cl = Math.max(.02, Math.cos(la)) ** .45, up = -Math.sin(b), y = sq(Math.sin(b), .8) * cl; return { p: add(add(add(c0, h, sq(Math.sin(la), .75) * hl), t, sq(Math.cos(b), .8) * wd * cl), n, y * (up > 0 ? ht : .008)), uv: LEATHER(u, v), j: hj, c: wh.map((x) => x * (.42 + .58 * Math.max(0, up) ** .6 * cl)), m: MAT.GLOVE }; }, flip); } });
      // the web between thumb and palm
      g.tube([at(-.066, -.030, -.004), at(-.050, -.024, .012), at(-.034, -.016, .026), at(-.022, -.006, .036), at(-.014, .006, .040)], (v) => (v < .02 || v > .98 ? .35 : 1) * lerp(.019, .0125, v), 9, hj, wh.map((x) => x * .9), MAT.GLOVE);
      // thumb: over the front of the handle on the blade side, closing the V with the forefinger
      const key = [[-.068, -.024, .000], [-.048, -.006, .020], [-.034, .012, .036], [-.021, .025, .044], [-.004, .031, .047], [.010, .029, .047]], pts = []; for (let i = 0; i <= 17; i++) { const q = i / 17 * (key.length - 1), a = Math.min(key.length - 2, Math.floor(q)), f = q - a, P0 = key[Math.max(0, a - 1)], P1 = key[a], P2 = key[a + 1], P3 = key[Math.min(key.length - 1, a + 2)]; pts.push(at(...[0, 1, 2].map((d) => .5 * (2 * P1[d] + (P2[d] - P0[d]) * f + (2 * P0[d] - 5 * P1[d] + 4 * P2[d] - P3[d]) * f * f + (3 * P1[d] - P0[d] - 3 * P2[d] + P3[d]) * f ** 3)))); }
      const b0 = g.n; g.tube(pts, (v) => (.45 + .55 * ss(0, .16, v)) * lerp(.0190, .0134, ss(0, .55, v)) * (.76 + .28 * Math.abs(Math.sin((v * 2.6 + .1) * Math.PI)) ** .45) * (v > .93 ? .55 : 1), 9, hj, wh, MAT.GLOVE); const tip = g.v(add(pts[17], norm(sub(pts[17], pts[16])), .004), LEATHER(.5, .5), hj, wh, MAT.GLOVE); void b0; for (let i = 0; i < 9; i++) { const q = tip - 10 + i; g.i.push(q, tip, q + 1); }
    });
    const cuff = (R0, R1, Lc) => (g) => { const fa = J(S + 'ForeArm'), ax = norm(sub(fa, hand)), s = norm(cross(ax, back)), n = cross(s, ax), jw = [[B(S + 'Hand'), .55], [B(S + 'ForeTwist'), .45]];
      g.grid(12, 5, (u, v) => { const a = u * TAU, tu = v > .99, r = tu ? R1 * .56 : lerp(R0, R1, v / .8) + .004 * Math.sin(v * Math.PI), h = (tu ? .62 * Lc : v * (1.02 * Lc + .014) - .014) - .012, strap = v > .35 && v < .75; return { p: add(add(add(hand, ax, h), s, Math.cos(a) * r * 1.12), n, Math.sin(a) * r), uv: LEATHER(u, v), j: jw, c: tu ? [120, 118, 116] : strap ? [255, 255, 255] : [240, 240, 240], m: strap ? MAT.TEAM2 : MAT.GLOVE }; }, true); };
    mk('cuff' + S, cuff(.0375, .045, .085)); mk('keepCuff' + S, cuff(.047, .060, .10));
  }
  parts.batGlove = fists;
  // ---- polo collar: stand around the neck, leaf folded onto the shirt, open at the throat
  mk('collar', (g) => {
    const n = J('Neck'), pol = (i) => { const x = kit.pos[i * 3], z = kit.pos[i * 3 + 2] - n[2]; return [Math.atan2(x, z), Math.hypot(x, z), kit.pos[i * 3 + 1]]; }, dA = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const rim = kit.neck.map(pol), near = []; for (let i = 0; i < kit.kind.length; i++) if (kit.kind[i] === 0 && kit.pos[i * 3 + 1] > 1.28 * n[1] / 1.445) { const q = pol(i); if (q[1] < .19) near.push(q); }
    const nk = []; for (const i of ctx.headVerts) { const y = P[i * 3 + 1]; if (y > n[1] - .06 && y < n[1] + .06) nk.push([y, Math.atan2(P[i * 3], P[i * 3 + 2] - n[2]), Math.hypot(P[i * 3], P[i * 3 + 2] - n[2])]); } const neck = new Env(nk, n[1] - .06, n[1] + .06, 8, 24);
    const base = (a) => { let r = 0, y = 0, w = 0; for (const q of rim) { const k = Math.exp(-((dA(q[0], a) / .22) ** 2)) + 1e-9; r += q[1] * k; y += q[2] * k; w += k; } return [r / w, y / w]; };
    const along = (a, b, s) => { let r = 0, y = 0, w = 0; for (const q of near) { const da = dA(q[0], a); if (da > .7) continue; const d = Math.hypot(q[1] - b[0], q[2] - b[1]), k = Math.exp(-((da / .2) ** 2) - (((d - s) / .010) ** 2)) + 1e-12; r += q[1] * k; y += q[2] * k; w += k; } const dr = r / w - b[0], dy = y / w - b[1], l = Math.hypot(dr, dy) || 1; return [b[0] + dr / l * s, b[1] + dy / l * s, -dy / l, dr / l]; };
    g.grid(24, 5, (u, v) => { const a = lerp(.10, TAU - .10, u), b = base(a), fr = Math.max(0, Math.cos(a)), hi = lerp(.030, .018, fr), rt = Math.max(neck.at(b[1] + hi, a) + .006, b[0] - .016), k = Math.round(v * 5), tip = Math.exp(-(((Math.min(a, TAU - a) - .10) / .30) ** 2)), l = .034 + .026 * tip, m = along(a, b, l * .5), e = along(a, b, l);
      const [r, y] = [[b[0] - .010, b[1] - .016], [rt, b[1] + hi], [rt + .0045, b[1] + hi + .0005], [m[0] + m[2] * .0085, m[1] + m[3] * .0085 + .002], [e[0] + e[2] * .0065, e[1] + e[3] * .0065], [e[0], e[1] - .001]][k]; const a2 = a + Math.sign(Math.PI - a) * tip * .10 * (k > 2 ? 1 : 0);
      return { p: [Math.sin(a2) * r, y, n[2] + Math.cos(a2) * r], j: k > 0 && k < 3 ? [[B('Spine2'), .5], [B('Neck'), .5]] : [[B('Spine2'), .85], [B('Neck'), .15]], c: k === 0 ? [150, 150, 150] : W255, m: MAT.TEAM2 }; }, true);
  });
  return parts;
}

// ------------------------------------------------------------ painted gear cells
/** svg layers for shade/masks and height; returned heights are metres */
export function gearCells() {
  const [, , HW, HH] = ATLAS.helmet, [, , PW, PH] = ATLAS.pad, [, , BW, BH] = ATLAS.badge, out = {};
  const slot = (a, t, L, w, tilt) => `<rect x="${(a / TAU + .5) * HW - w / 2}" y="${(1 - t) * HH - L / 2}" width="${w}" height="${L}" rx="${w / 2}" transform="rotate(${tilt} ${(a / TAU + .5) * HW} ${(1 - t) * HH})"/>`;
  const vents = [.30, 1.02, 2.2, 2.75].flatMap((a, i) => [slot(a, .66, 38 - i * 3, 7, 8), slot(-a, .66, 38 - i * 3, 7, -8)]).join('');
  const svg = (w, h, b) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${b}</svg>`;
  out.helmet = { mask: svg(HW, HH, `<rect width="${HW}" height="${HH}" fill="#f00"/><g fill="#200000">${vents}</g><g transform="translate(${HW / 2} ${HH * .60})"><path d="M-9 -13H9V3Q9 13 0 17Q-9 13 -9 3Z" fill="#f0f"/><path d="M-6 -10H6V2Q6 10 0 13Q-6 10 -6 2Z" fill="#ff0"/></g><rect y="${HH * .985}" width="${HW}" height="8" fill="#900000"/>`), h: svg(HW, HH, `<rect width="${HW}" height="${HH}" fill="#fff"/><g fill="#555">${vents}</g>`), amp: .004, px: [.0028, .0010] };
  out.badge = { mask: svg(BW, BH, `<rect width="${BW}" height="${BH}" fill="#f00"/><g transform="translate(${BW / 2} ${BH / 2}) scale(1.5)"><path d="M-22 -28H22V6Q22 26 0 34Q-22 26 -22 6Z" fill="#ff0"/><path d="M-18 -24H18V5Q18 22 0 29Q-18 22 -18 5Z" fill="#f0f"/><path d="M-3.5 -18H3.5V14H-3.5Z" fill="#ff0"/><circle cx="10" cy="-8" r="5" fill="#fff"/></g>`), h: svg(BW, BH, `<rect width="${BW}" height="${BH}" fill="#888"/><path transform="translate(${BW / 2} ${BH / 2}) scale(1.5)" d="M-22 -28H22V6Q22 26 0 34Q-22 26 -22 6Z" fill="#fff"/>`), amp: .0012, px: [.0004, .0006] };
  // pad: x along the leg (instep -> flap), y across
  const kq = .625, h = new Float32Array(PW * PH), sh = new Float32Array(PW * PH), G = new Uint8Array(PW * PH), Bm = new Uint8Array(PW * PH), roll = (x, p = .5) => Math.max(0, 1 - Math.abs(2 * (x - Math.floor(x)) - 1) ** 2.6) ** p, seam = (d, w) => Math.exp(-((d / w) ** 2));
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    const q = (x + .5) / PW, u = (y + .5) / PH * 2 - 1, A = Math.abs(u), i = y * PW + x, k0 = kq - .105, k1 = kq + .100, wing = A > .72; let z, g = 0, b = 0, dk = 0;
    if (q < k0) { const f = u / .72 * 3.5 + .5; z = wing ? .0045 * roll((A - .72) / .27, .35) : .0085 * roll(f, .42); const e = Math.abs(f - Math.round(f)); if (!wing) dk = seam(e, .075); if (wing) b = 1; }
    else if (q < k1) { const f = (q - k0) / (k1 - k0) * 3; z = .0100 * roll(f, .45) * (wing ? .7 : 1); dk = seam(Math.abs(f - Math.round(f)), .055); if (A > .70 && A < .735) { z *= .4; dk = 1; } if (wing) b = 1; else if (Math.floor(f) === 1) g = 1; }
    else { const t = (q - k1) / (1 - k1), f = u / lerp(.80, .60, t) * 2.5 + .5, w2 = A > lerp(.80, .60, t); z = w2 ? .005 : .0085 * roll(f, .42); if (!w2) dk = seam(Math.abs(f - Math.round(f)), .06); else b = 1; }
    for (const s of [k0, k1]) { dk = Math.max(dk, seam(Math.abs(q - s), .0055)); z *= 1 - .8 * seam(Math.abs(q - s), .006); } dk = Math.max(dk, wing ? seam(Math.abs(A - .72), .014) : 0);
    const ed = Math.min((1 - A) * PH / 2 * .0014, Math.min(q, 1 - q) * PW * .0011); if (ed < .011) { z = .004 * Math.sqrt(Math.max(0, 1 - ((ed - .0055) / .0055) ** 2)); g = 1; b = 0; dk = seam(ed - .011, .0012); }
    h[i] = z + .0003 * noise(x * .35, y * .35, 71); sh[i] = 250 - 118 * dk - 10 * noise(x * .06, y * .09, 72) - 10 * noise(x * .5, y * .5, 73) - (q < .12 ? 26 * (1 - q / .12) * noise(x * .12, y * .12, 74) : 0); G[i] = g * 255; Bm[i] = b * 255; }
  out.pad = { h, sh, G, B: Bm, amp: 1, px: [.00098, .0014], label: svg(PW, PH, `<rect width="${PW}" height="${PH}" fill="#000"/><g transform="translate(${PW * .915} ${PH / 2}) rotate(90)"><text text-anchor="middle" y="8" font-family="Arial, Liberation Sans, sans-serif" font-weight="800" font-size="23" fill="#fff">KESTREL</text></g>`) };
  return out;
}
export { cellUv, noise };
