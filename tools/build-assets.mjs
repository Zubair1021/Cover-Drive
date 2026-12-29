import './turn.mjs';
// Offline asset bake: node tools/build-assets.mjs
// assets-src/* (CC0 humans, textures, skies, motion) -> public/assets/* (compact runtime files)
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { MeshoptSimplifier } from 'meshoptimizer';
import { loadPackage, evaluate, proxyPositions, joint, landmark } from './human.mjs';
import { LOOKS } from './looks.mjs';
import { ATLAS, buildGear, clothCoord, foldHeight, gearCells, lining, MAT, noise, tailor, trim, Geo } from './gear.mjs';
import { bakeMotion } from './motion.mjs';

const SRC = 'assets-src', OUT = 'public/assets'; mkdirSync(OUT + '/players', { recursive: true }); mkdirSync(OUT + '/tex', { recursive: true });
const only = process.argv[2]; // geo | tex | world | motion
const pkg = loadPackage(SRC + '/human'), { man, body } = pkg, H = SRC + '/human/';
const lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------ skeleton: 52 -> 42 bones
const short = (n) => n.replace('mixamorig:', '');
const BONES = [['Hips', null], ['Spine', 'Hips'], ['Spine1', 'Spine'], ['Spine2', 'Spine1'], ['Neck', 'Spine2'], ['Head', 'Neck']];
for (const s of ['Left', 'Right']) BONES.push([s + 'Shoulder', 'Spine2'], [s + 'Arm', s + 'Shoulder'], [s + 'ForeArm', s + 'Arm'], [s + 'ForeTwist', s + 'ForeArm'], [s + 'Hand', s + 'ForeTwist'],
  ...['Thumb', 'Index', 'Middle'].flatMap((f) => [1, 2, 3].map((k) => [s + 'Hand' + f + k, k === 1 ? s + 'Hand' : s + 'Hand' + f + (k - 1)])),
  [s + 'UpLeg', 'Hips'], [s + 'Leg', s + 'UpLeg'], [s + 'Foot', s + 'Leg'], [s + 'ToeBase', s + 'Foot']);
const B = (n) => { const i = BONES.findIndex((b) => b[0] === n); if (i < 0) throw new Error(n); return i; };
const srcBone = (n) => man.bones.find((b) => short(b.name) === n);
const remap = man.bones.map((b) => B(short(b.name).replace(/Ring|Pinky/, 'Middle')));
const topY = (P) => { let t = 0; for (let i = 0; i < 13380; i++) t = Math.max(t, P[i * 3 + 1]); return t; };
const looks = LOOKS.map((c) => { let lo = 0, hi = 1, P; for (let i = 0; i < 9; i++) { c.height = (lo + hi) / 2; P = evaluate(pkg, c); if (topY(P) < c.cm / 100) lo = c.height; else hi = c.height; } return { c, P }; });

// ------------------------------------------------------------ shared vertex pool
const pool = { uv: [], j: [], w: [], c: [], pos: looks.map(() => []), nor: looks.map(() => []) }, parts = {};
const vcount = () => pool.uv.length / 2;
function addPart(name, group, { uv, j, w, c, pos, index, mat = 0, tris = [1e6, 300, 100], lod1 = null }) {
  const base = vcount(), n = uv.length / 2;
  for (let i = 0; i < n; i++) { // forearm twist split
    const jj = [...j.slice(i * 4, i * 4 + 4)], ww = [...w.slice(i * 4, i * 4 + 4)];
    for (const S of ['Left', 'Right']) { const f = B(S + 'ForeArm'), tw = B(S + 'ForeTwist'), k = jj.indexOf(f); if (k >= 0 && ww[k] > 0 && !jj.includes(tw)) {
      const P = looks[0].P, a = joint(P, srcBone(S + 'ForeArm').head), b = joint(P, srcBone(S + 'ForeArm').tail), d = b.map((v, q) => v - a[q]), L2 = d.reduce((s, v) => s + v * v, 0), p = pos[0];
      const t = ss(.25, .95, ((p[i * 3] - a[0]) * d[0] + (p[i * 3 + 1] - a[1]) * d[1] + (p[i * 3 + 2] - a[2]) * d[2]) / L2), m = ww.indexOf(Math.min(...ww)); if (ww[m] < .02 && m !== k) { jj[m] = tw; ww[m] = ww[k] * t; ww[k] *= 1 - t; } } }
    const s = ww.reduce((x, y) => x + y, 0) || 1; pool.j.push(...jj); pool.w.push(...ww.map((v) => v / s));
    pool.uv.push(uv[i * 2], uv[i * 2 + 1]); if (c) pool.c.push(...c.slice(i * 4, i * 4 + 4)); else pool.c.push(255, 255, 255, mat);
  }
  looks.forEach((_, q) => { for (const v of pos[q]) pool.pos[q].push(v); });
  // normals come from the full-detail mesh; coarse levels keep them, so shading does not change with distance
  looks.forEach((_, q) => { const nr = normals(pos[q], index); for (const v of nr) pool.nor[q].push(v); });
  const lods = tris.map((t, l) => {
    if (l === 1 && lod1) return Uint32Array.from(lod1); if (!t) return new Uint32Array(0);
    if (t * 3 >= index.length) return Uint32Array.from(index);
    const P = Float32Array.from(pos[0]), nr = normals(P, index), at = new Float32Array(n * 5); for (let i = 0; i < n; i++) { at.set(nr.subarray(i * 3, i * 3 + 3), i * 5); at[i * 5 + 3] = uv[i * 2]; at[i * 5 + 4] = uv[i * 2 + 1]; }
    return MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(index), P, 3, at, 5, [[.18, .18, .18, .5, .5], [.12, .12, .12, .3, .3], [.03, .03, .03, .05, .05]][l], null, t * 3, 1, [])[0];
  });
  parts[name] = { group, lods: lods.map((x) => Array.from(x, (v) => v + base)) };
  console.log(name.padEnd(14), 'v', n, 'tris', lods.map((x) => x.length / 3).join('/'));
}
let zeroN = 0; // vertices whose faces cancel out get a safe normal: a zero one turns into NaN pixels
function normals(P, index, key) {
  const N = new Float32Array(P.length), acc = new Map(), K = (i) => key ? key[i] : `${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`;
  for (let t = 0; t < index.length; t += 3) { const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3], u = [0, 1, 2].map((k) => P[b + k] - P[a + k]), v = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const i of [index[t], index[t + 1], index[t + 2]]) { const k = K(i); let q = acc.get(k); if (!q) acc.set(k, q = [0, 0, 0]); q[0] += n[0]; q[1] += n[1]; q[2] += n[2]; } }
  for (let i = 0; i < P.length / 3; i++) { const q = acc.get(K(i)) ?? [0, 1, 0], l = Math.hypot(...q); if (l < 1e-12) { N[i * 3 + 1] = 1; zeroN++; continue; } N[i * 3] = q[0] / l; N[i * 3 + 1] = q[1] / l; N[i * 3 + 2] = q[2] / l; }
  return N;
}
function compact(index) { const m = new Map(), list = []; const idx = index.map((i) => { let k = m.get(i); if (k === undefined) { k = list.length; m.set(i, k); list.push(i); } return k; }); return { idx, list }; }
const mapJ = (arr, list) => list.flatMap((i) => [0, 1, 2, 3].map((k) => arr[i * 4 + k])); 
/** remap 4 influences to the reduced skeleton, merging duplicates */
const mapJW = (J, W, list) => { const j = [], w = []; for (const i of list) { const m = new Map(); for (let k = 0; k < 4; k++) if (W[i * 4 + k] > 0) { const b = remap[J[i * 4 + k]]; m.set(b, (m.get(b) ?? 0) + W[i * 4 + k]); } const e = [...m]; for (let k = 0; k < 4; k++) { j.push(e[k]?.[0] ?? 0); w.push(e[k]?.[1] ?? 0); } } return { j, w }; };

// ------------------------------------------------------------ skin atlas regions (source uv rect -> atlas px rect)
const SA = 1024, REG = {
  head: { s: [.638, .175, 1, .862], d: [0, 0, 640, 1024] }, armR: { s: [0, .115, .225, .245], d: [640, 0, 384, 230] }, armL: { s: [.54, .115, .765, .245], d: [640, 230, 384, 230] },
  neck: { s: [.2, 0, .56, .17], d: [640, 460, 384, 180] }, hands: { s: [.355, .785, .775, 1], d: [640, 640, 384, 250] }, eye: { d: [640, 892, 130, 130] } };
const toAtlas = (r, u, v) => { const q = REG[r]; return [(q.d[0] + 2 + (u - q.s[0]) / (q.s[2] - q.s[0]) * (q.d[2] - 4)) / SA, (q.d[1] + 2 + (v - q.s[1]) / (q.s[3] - q.s[1]) * (q.d[3] - 4)) / SA]; };

function buildGeometry() {
  const kit = pkg.proxy('clothes', 'male_casualsuit04'), shoes = pkg.proxy('clothes', 'shoes05');
  const hidden = new Uint8Array(man.vertexCount); for (const m of [kit.meta, shoes.meta]) m.deleteVerts?.forEach(([a, b]) => hidden.fill(1, a, b + 1));
  const lists = { head: [], neck: [], armL: [], armR: [], hands: [] }, uv = body.uv;
  for (let t = 0; t < body.index.length; t += 3) {
    const [a, b, c] = [body.index[t], body.index[t + 1], body.index[t + 2]]; if (hidden[body.mh[a]] || hidden[body.mh[b]] || hidden[body.mh[c]]) continue;
    const u = (uv[a * 2] + uv[b * 2] + uv[c * 2]) / 3, v = (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[c * 2 + 1]) / 3;
    const limb = Math.abs(looks[0].P[body.mh[a] * 3]) > .3; // part of the left hand's uv island reaches into the head's rectangle
    const r = !limb && u > .63 && v > .17 && v < .87 ? 'head' : v > .785 && u > .355 && u < .775 ? 'hands' : v < .25 && u < .225 && v > .11 ? 'armR' : v < .25 && u > .54 && v > .11 ? 'armL' : v < .17 && u > .2 && u < .56 ? 'neck' : null;
    if (!r) continue; // mouth cavity, eye sockets
    lists[r].push(a, b, c);
  }
  const bodyPart = (rs) => { const o = { uv: [], j: [], w: [], index: [], pos: looks.map(() => []) , mh: []}; for (const r of rs) { const { idx, list } = compact(lists[r]), b = o.uv.length / 2; o.index.push(...idx.map((i) => i + b)); const jw = mapJW(body.joints, body.weights, list); o.j.push(...jw.j); o.w.push(...jw.w); for (const i of list) { o.uv.push(...toAtlas(r, uv[i * 2], uv[i * 2 + 1])); o.mh.push(body.mh[i]); looks.forEach((l, q) => o.pos[q].push(l.P[body.mh[i] * 3], l.P[body.mh[i] * 3 + 1], l.P[body.mh[i] * 3 + 2])); } } return o; };
  const head = bodyPart(['head', 'neck']); globalThis.headTris = head; addPart('head', 0, { ...head, tris: [3100, 900, 210] });
  const arms = bodyPart(['armL', 'armR']); { const keep = []; for (let t = 0; t < arms.index.length; t += 3) if (arms.index.slice(t, t + 3).some((i) => { const p = arms.pos[0].slice(i * 3, i * 3 + 3), S = p[0] > 0 ? 'Left' : 'Right', a = joint(looks[0].P, srcBone(S + 'Arm').head), b = joint(looks[0].P, srcBone(S + 'ForeArm').head), d = b.map((v, k) => v - a[k]); return d.reduce((q, v, k) => q + v * (p[k] - a[k]), 0) / d.reduce((q, v) => q + v * v, 0) > .5; })) keep.push(...arms.index.slice(t, t + 3)); arms.index = keep; } // the rest is inside the sleeve
  addPart('arms', 0, { ...arms, tris: [560, 180, 70] });
  const hands = bodyPart(['hands']); addPart('hands', 0, { ...hands, tris: [2200, 560, 110] });
  // eyes: keep only opaque texels
  const eyeAlpha = globalThis.eyeAlpha, ey = pkg.proxy('eyes', 'high-poly');
  const proxPart = (p, filt = () => true, uvf = (u, v) => [u, v]) => { const ix = []; for (let t = 0; t < p.index.length; t += 3) { const q = [p.index[t], p.index[t + 1], p.index[t + 2]]; if (filt(q)) ix.push(...q); } const { idx, list } = compact(ix), jw = mapJW(p.joints, p.weights, list); return { index: idx, uv: list.flatMap((i) => uvf(p.uv[i * 2], p.uv[i * 2 + 1])), ...jw, list, pos: looks.map((l) => { const P = proxyPositions(l.P, p); return list.flatMap((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); }) }; };
  const eyeUv = (u, v) => [(641 + Math.min(1, Math.max(0, u)) * 128) / SA, (893 + Math.min(1, Math.max(0, v)) * 128) / SA];
  addPart('eyes', 0, { ...proxPart(ey, (q) => { const u = q.reduce((s, i) => s + ey.uv[i * 2], 0) / 3, v = q.reduce((s, i) => s + ey.uv[i * 2 + 1], 0) / 3; return eyeAlpha(u, v) > .9; }, eyeUv), tris: [200, 48, 20] });
  // kit, shoes and gear share one 1024 atlas; the source garment is refined once, then cut loose
  const K = ATLAS.kit, [sx, sy, sw, sh] = ATLAS.shoe, src = proxPart(kit), sp = proxPart(shoes, undefined, (u, v) => [(sx + 2 + u * (sw - 4)) / 1024, (sy + 2 + v * (sh - 4)) / 1024]);
  const kp = { index: [], uv: [...src.uv], j: [...src.j], w: [...src.w], pos: src.pos.map((p) => [...p]) }, mid = new Map();
  const half = (a, b) => { const k = a < b ? a * 1e5 + b : b * 1e5 + a; let m = mid.get(k); if (m !== undefined) return m; m = kp.uv.length / 2; mid.set(k, m); for (const [o, n] of [[kp.uv, 2], ...kp.pos.map((p) => [p, 3])]) for (let i = 0; i < n; i++) o.push((o[a * n + i] + o[b * n + i]) / 2);
    const W = new Map(); for (const i of [a, b]) for (let q = 0; q < 4; q++) if (kp.w[i * 4 + q] > 0) W.set(kp.j[i * 4 + q], (W.get(kp.j[i * 4 + q]) ?? 0) + kp.w[i * 4 + q] / 2); const e = [...W].sort((x, y) => y[1] - x[1]).slice(0, 4), t = e.reduce((s, x) => s + x[1], 0); for (let q = 0; q < 4; q++) { kp.j.push(e[q]?.[0] ?? 0); kp.w.push((e[q]?.[1] ?? 0) / t); } return m; };
  for (let t = 0; t < src.index.length; t += 3) { const [a, b, c] = src.index.slice(t, t + 3), ab = half(a, b), bc = half(b, c), ca = half(c, a); kp.index.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca); }
  const nk = kp.uv.length / 2, kind = Array.from({ length: nk }, (_, i) => (kp.uv[i * 2 + 1] > .4 ? 2 : kp.uv[i * 2] > .715 ? 1 : 0)), weld = new Array(nk), cells = new Map(); let wn = 0;
  // seams: panels share points up to rounding, so look for a neighbour within half a millimetre and then make the copies identical
  for (let i = 0; i < nk; i++) { const p = kp.pos[0].slice(i * 3, i * 3 + 3), c = p.map((v) => Math.floor(v * 500)); let hit = -1; for (let x = -1; x < 2 && hit < 0; x++) for (let y = -1; y < 2 && hit < 0; y++) for (let z = -1; z < 2 && hit < 0; z++) for (const o of cells.get(`${c[0] + x},${c[1] + y},${c[2] + z}`) ?? []) if (Math.hypot(kp.pos[0][o * 3] - p[0], kp.pos[0][o * 3 + 1] - p[1], kp.pos[0][o * 3 + 2] - p[2]) < 5e-4) { hit = o; break; } weld[i] = hit < 0 ? wn++ : weld[hit]; const k = c.join(','); cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]); if (hit >= 0) for (const P of kp.pos) for (let q = 0; q < 3; q++) P[i * 3 + q] = P[hit * 3 + q]; }
  const JL = looks.map((l) => (n) => joint(l.P, srcBone(n).head)); kp.pos = kp.pos.map((Q, q) => Array.from(tailor({ P: looks[q].P, J: JL[q], Q, kind, weld, tri: kp.index, shoe: sp.pos[q] })));
  // cloth that was moved away from its source takes the skin weights of the body beneath it
  { const P = looks[0].P, BW = new Map(); for (let i = 0; i < body.mh.length; i++) if (!BW.has(body.mh[i])) BW.set(body.mh[i], i); const near = [...BW].filter(([m]) => { const y = P[m * 3 + 1]; return y > .6 && y < 1.4; }), hips = B('Hips'), ax = ['Left', 'Right'].map((S) => [JL[0](S + 'Arm'), JL[0](S + 'ForeArm')]);
    for (let i = 0; i < nk; i++) { if (kind[i] === 2) continue; const p = kp.pos[0].slice(i * 3, i * 3 + 3); let mix = kind[i] === 0 ? ss(1.10, 1.0, p[1]) : 0; const [a, b] = ax[p[0] > 0 ? 0 : 1]; if (kind[i] === 1) { const d = b.map((v, k) => v - a[k]); mix = ss(.05, .35, d.reduce((s, v, k) => s + v * (p[k] - a[k]), 0) / d.reduce((s, v) => s + v * v, 0)); } if (!mix) continue;
      const W = new Map(); let tot = 0; for (const [m, v] of near) { const d2 = (P[m * 3] - p[0]) ** 2 + (P[m * 3 + 1] - p[1]) ** 2 + (P[m * 3 + 2] - p[2]) ** 2; if (d2 > .0081) continue; const g = Math.exp(-d2 / .0011); for (let q = 0; q < 4; q++) { const w = body.weights[v * 4 + q] * g; if (w > 0) { let b2 = remap[body.joints[v * 4 + q]]; const nm = BONES[b2][0]; if (kind[i] === 1 && !/Arm|Shoulder/.test(nm)) continue; if (kind[i] === 0 && /Arm|Hand|Twist|Leg$|Foot/.test(nm) && !/UpLeg/.test(nm)) b2 = hips; W.set(b2, (W.get(b2) ?? 0) + w); tot += w; } } }
      if (!tot) continue; const F = new Map(); for (let q = 0; q < 4; q++) F.set(kp.j[i * 4 + q], (F.get(kp.j[i * 4 + q]) ?? 0) + kp.w[i * 4 + q] * (1 - mix)); for (const [b2, w] of W) { const up = kind[i] === 0 && /UpLeg/.test(BONES[b2][0]) ? .82 : 1; F.set(b2, (F.get(b2) ?? 0) + w / tot * mix * up); if (up < 1) F.set(hips, (F.get(hips) ?? 0) + w / tot * mix * (1 - up)); }
      const e = [...F].filter((x) => x[1] > .004).sort((x, y) => y[1] - x[1]).slice(0, 4), t = e.reduce((s, x) => s + x[1], 0); for (let q = 0; q < 4; q++) { kp.j[i * 4 + q] = e[q]?.[0] ?? 0; kp.w[i * 4 + q] = (e[q]?.[1] ?? 0) / t; } } }
  // the armhole: both sides of the seam must follow the bones in exactly the same way, and hand over from chest to arm gradually, or the shirt rips when an arm goes up
  { const N = Math.max(...weld) + 1, nb = BONES.length, W = Array.from({ length: N }, () => new Float32Array(nb)), cnt = new Float32Array(N), side = new Uint8Array(N), adj = Array.from({ length: N }, () => new Set());
    for (let i = 0; i < nk; i++) { if (kind[i] === 2) { side[weld[i]] |= 4; continue; } side[weld[i]] |= 1 << kind[i]; cnt[weld[i]]++; for (let q = 0; q < 4; q++) W[weld[i]][kp.j[i * 4 + q]] += kp.w[i * 4 + q]; } for (let k = 0; k < N; k++) if (cnt[k]) for (let q = 0; q < nb; q++) W[k][q] /= cnt[k];
    for (let t = 0; t < kp.index.length; t += 3) for (let k = 0; k < 3; k++) { const a = weld[kp.index[t + k]], b = weld[kp.index[t + (k + 1) % 3]]; if (a !== b) { adj[a].add(b); adj[b].add(a); } }
    let near = Float32Array.from(side, (v) => ((v & 3) === 3 ? 1 : 0)); console.log('armhole points', near.reduce((a, b) => a + b, 0)); for (let it = 0; it < 7; it++) { const o = near.slice(); for (let k = 0; k < N; k++) for (const j of adj[k]) o[k] = Math.max(o[k], near[j] - .13); near = o; }
    let X = W; for (let it = 0; it < 14; it++) { const Y = X.map((w) => w.slice()); for (let k = 0; k < N; k++) if (near[k] > 0 && cnt[k]) { const l = Math.min(1, near[k] * 1.3) * .6, js = [...adj[k]].filter((j) => cnt[j]); for (let q = 0; q < nb; q++) { let m = 0; for (const j of js) m += X[j][q]; Y[k][q] = X[k][q] * (1 - l) + m / js.length * l; } } X = Y; }
    for (let i = 0; i < nk; i++) { if (kind[i] === 2) continue; const e = [...X[weld[i]]].map((w, b2) => [b2, w]).sort((x, y) => y[1] - x[1]).slice(0, 4), t = e.reduce((s, x) => s + x[1], 0); for (let q = 0; q < 4; q++) { kp.j[i * 4 + q] = e[q][1] > 0 ? e[q][0] : 0; kp.w[i * 4 + q] = e[q][1] / t; } } }
  const neckIds = []; { const e = new Map(); for (let t = 0; t < kp.index.length; t += 3) for (let k = 0; k < 3; k++) { const a = kp.index[t + k], b = kp.index[t + (k + 1) % 3], x = Math.min(weld[a], weld[b]) * 1e5 + Math.max(weld[a], weld[b]); if (e.has(x)) e.set(x, null); else e.set(x, a); } for (const a of e.values()) if (a !== null && kind[a] === 0 && kp.pos[0][a * 3 + 1] > 1.35) neckIds.push(a); }
  globalThis.kitGeo = { uv: kp.uv, pos: kp.pos[0], index: kp.index, kind, J: JL[0] };
  const linings = looks.map((_, q) => { const g = new Geo(); lining(g, { J: JL[q], kind, weld0: weld, tri: kp.index, pos: kp.pos[q], uv: kp.uv, j: kp.j, w: kp.w }); return g; }), lin = linings[0];
  const uvK = (uv) => uv.map((v) => v * K), cc = kind.flatMap((k) => [255, 255, 255, k === 2 ? MAT.TROUSER : MAT.SHIRT]), lc = lin.c.map((v, i) => (i % 4 === 3 ? (v === 2 ? MAT.TROUSER : MAT.SHIRT) : v));
  addPart('kit', 1, { uv: uvK([...kp.uv, ...lin.uv]), j: [...kp.j, ...lin.j], w: [...kp.w, ...lin.w], c: [...cc, ...lc], index: [...kp.index, ...lin.i.map((v) => v + nk)], pos: kp.pos.map((p, q) => [...p, ...linings[q].p]), tris: [3500, 1350, 430] });
  addPart('shoes', 1, { ...sp, mat: MAT.SHOE, tris: [820, 260, 90] });
  // gloves = inflated hands
  const headVerts = [...new Set(head.mh)];
  for (const [nm, amt] of [['keepGlove', .015]]) addPart(nm, 1, { ...hands, mat: MAT.GLOVE, pos: hands.pos.map((p) => { const N = normals(p, hands.index); return p.map((v, i) => v + N[i] * amt); }), uv: hands.uv.map((_, i) => (i % 2 ? ATLAS.leather[1] + 54 : ATLAS.leather[0] + 48) / 1024), tris: [1150, 380, 90] });
  // procedural gear
  const gear = looks.map((l, q) => { const lm = { mouth: landmark(pkg, l.P, 'mouth/mouth-scale-horiz-incr'), ear: landmark(pkg, l.P, 'ears/l-ear-scale-incr'), eye: landmark(pkg, l.P, 'eyes/l-eye-scale-incr'), chin: landmark(pkg, l.P, 'chin/chin-prominent-incr'), nose: landmark(pkg, l.P, 'nose/nose-point-up') }; l.lm = lm;
    return buildGear({ P: l.P, B, lm, headVerts, kit: { pos: kp.pos[q], kind, neck: neckIds }, J: (n) => joint(l.P, srcBone(n).head), T: (n) => joint(l.P, srcBone(n).tail) }); });
  const GT = { helmet: [1100, 380, 120], grille: [1e6, 1, 0], padLeft: [940, 330, 100], padRight: [940, 330, 100], batGlove: [1e6, 260, 110], gloveRollsLeft: [1e6, 320, 60], gloveRollsRight: [1e6, 320, 60], cap: [760, 260, 90], hat: [700, 240, 80], collar: [1e6, 64, 24] };
  for (const n of Object.keys(gear[0])) { const g = gear[0][n]; addPart(n, 1, { uv: g.uv, j: g.j, w: g.w, c: g.c, index: g.i, lod1: g.i1, pos: gear.map((q) => q[n].p), tris: GT[n] ?? [1e6, 40, 16] }); }
  // hair (4 cells of 512x384) and brows/lashes (5 cells of 204x256) on a 1024 atlas
  const cell = (cx, cy, w = 512, h = 384) => (u, v) => [(cx + 1 + u * (w - 2)) / 1024, (cy + 1 + v * (h - 2)) / 1024];
  const HAIR = { short01: [0, 0], short02: [512, 0], short04: [0, 384], culturalibre_hair_02: [512, 384] };
  for (const [id, [x, y]] of Object.entries(HAIR)) { const h = pkg.proxy('hair', id), p = proxPart(h, undefined, cell(x, y)); addPart('hair_' + id, 2, { ...p, tris: [2300, 900, 330] });
    // lower ring of hair, visible under a cap
    const lm = looks[0].lm, rim = lm.eye[1] + .034, low = []; for (let t = 0; t < p.index.length; t += 3) { const q = p.index.slice(t, t + 3); if (q.every((i) => { const z = p.pos[0][i * 3 + 2], y0 = rim - .03 * ss(.06, -.08, z); return p.pos[0][i * 3 + 1] < y0; })) low.push(...q); }
    const b0 = vcount() - p.uv.length / 2; parts['hairlow_' + id] = { group: 2, lods: [low.map((v) => v + b0), low.map((v) => v + b0), []] }; }
  ['eyebrow001', 'eyebrow002', 'eyebrow004', 'eyebrow008'].forEach((id, i) => addPart('brow' + i, 2, { ...proxPart(pkg.proxy('eyebrows', id), undefined, cell(i * 204, 768, 204, 256)), tris: [1e6, 60, 0] }));
  addPart('lash', 2, { ...proxPart(pkg.proxy('eyelashes', 'eyelashes01'), undefined, cell(816, 768, 204, 256)), tris: [120, 0, 0] });

  // ---- write
  const live = new Map(); for (const p of Object.values(parts)) p.lods = p.lods.map((l) => l.map((v) => { let k = live.get(v); if (k === undefined) live.set(v, (k = live.size)); return k; })); // only vertices some level uses are shipped
  for (const [k, d] of [['uv', 2], ['j', 4], ['w', 4], ['c', 4]]) { const o = new Array(live.size * d); for (const [a, b] of live) for (let i = 0; i < d; i++) o[b * d + i] = pool[k][a * d + i]; pool[k] = o; }
  for (const k of ['pos', 'nor']) pool[k] = pool[k].map((s) => { const o = new Array(live.size * 3); for (const [a, b] of live) for (let i = 0; i < 3; i++) o[b * 3 + i] = s[a * 3 + i]; return o; });
  const n = vcount(), idx = [], meta = { verts: n, bones: BONES.map((b) => [b[0], b[1] ? B(b[1]) : -1]), parts: {}, posScale: 1.1, posY: 1, looks: [] };
  for (const [k, p] of Object.entries(parts)) meta.parts[k] = { g: p.group, l: p.lods.map((l) => { const o = idx.length; for (const v of l) idx.push(v); return [o, l.length]; }) };
  if (n > 65535) throw new Error('too many verts ' + n);
  const buf = Buffer.alloc(n * 16 + idx.length * 2); for (let i = 0; i < n; i++) { const o = i * 16; for (let k = 0; k < 2; k++) buf.writeUInt16LE(Math.round(Math.min(1, Math.max(0, pool.uv[i * 2 + k])) * 65535), o + k * 2); let rest = 255; const w = [0, 1, 2, 3].map((k) => { const v = Math.round(pool.w[i * 4 + k] * 255); rest -= v; return v; }); w[w.indexOf(Math.max(...w))] += rest; for (let k = 0; k < 4; k++) { buf[o + 4 + k] = pool.j[i * 4 + k]; buf[o + 8 + k] = w[k]; buf[o + 12 + k] = Math.round(pool.c[i * 4 + k]); } }
  idx.forEach((v, i) => buf.writeUInt16LE(v, n * 16 + i * 2)); writeFileSync(OUT + '/players/shared.bin', buf); meta.indexCount = idx.length;
  looks.forEach((l, q) => {
    const P = pool.pos[q], N = pool.nor[q], b = Buffer.alloc(n * 12);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, (P[i * 3 + k] - (k === 1 ? 1 : 0)) / meta.posScale)) * 32767), i * 12 + k * 2); b.writeInt8(Math.round(N[i * 3 + k] * 127), i * 12 + 8 + k); } }
    writeFileSync(`${OUT}/players/look_${l.c.id}.bin`, b);
    let top = 0; for (let i = 0; i < 13380; i++) top = Math.max(top, l.P[i * 3 + 1]);
    meta.looks.push({ id: l.c.id, height: +top.toFixed(3), hair: l.c.hair, brow: l.c.brow, hairColor: l.c.hairColor, joints: BONES.map(([b]) => { if (b.endsWith('ForeTwist')) { const s = b.slice(0, -9), a = joint(l.P, srcBone(s + 'ForeArm').head), c = joint(l.P, srcBone(s + 'ForeArm').tail); return a.map((v, k) => +lerp(v, c[k], .5).toFixed(4)); } return joint(l.P, srcBone(b).head).map((v) => +v.toFixed(4)); }),
      toe: ['Left', 'Right'].map((s) => joint(l.P, srcBone(s + 'ToeBase').tail).map((v) => +v.toFixed(4))), tip: ['Left', 'Right'].map((s) => ['Thumb', 'Index', 'Middle'].map((f) => joint(l.P, srcBone(`${s}Hand${f}3`).tail).map((v) => +v.toFixed(4)))), pinky: ['Left', 'Right'].map((s) => joint(l.P, srcBone(s + 'HandPinky1').head).map((v) => +v.toFixed(4))) });
  });
  writeFileSync(OUT + '/players/players.json', JSON.stringify(meta));
  console.log('degenerate normals', zeroN, 'verts', n, 'indices', idx.length, 'heights', meta.looks.map((l) => l.height).join(' '));
}

// ------------------------------------------------------------ textures
const raw = async (f, w, h, ch = 3) => new Uint8Array(await sharp(f).resize(w, h, { fit: 'fill' }).toColourspace('srgb')[ch === 4 ? 'ensureAlpha' : 'removeAlpha']().raw().toBuffer());
const hash = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 974634) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const noise2 = (x, y, s = 0) => { const X = Math.floor(x), Y = Math.floor(y), f = x - X, g = y - Y, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(hash(X, Y, s), hash(X + 1, Y, s), u), lerp(hash(X, Y + 1, s), hash(X + 1, Y + 1, s), u), v); };
const fbm = (x, y, s = 0, o = 4) => { let a = .5, r = 0; for (let i = 0; i < o; i++) { r += a * noise2(x, y, s + i * 17); x *= 2.03; y *= 2.03; a *= .5; } return r; };
/** rasterise triangles in uv space, interpolating a 3-vector */
function rasterUv(W, HH, uv, pos, index, cb) {
  for (let t = 0; t < index.length; t += 3) { const [a, b, c] = [index[t], index[t + 1], index[t + 2]], q = [a, b, c].map((i) => [uv[i * 2] * W, uv[i * 2 + 1] * HH]), D = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (Math.abs(D) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(...q.map((p) => p[0])) - 1)), x1 = Math.min(W - 1, Math.ceil(Math.max(...q.map((p) => p[0])) + 1)), y0 = Math.max(0, Math.floor(Math.min(...q.map((p) => p[1])) - 1)), y1 = Math.min(HH - 1, Math.ceil(Math.max(...q.map((p) => p[1])) + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + .5, py = y + .5; const w1 = ((px - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (py - q[0][1])) / D, w2 = ((q[1][0] - q[0][0]) * (py - q[0][1]) - (px - q[0][0]) * (q[1][1] - q[0][1])) / D, w0 = 1 - w1 - w2, e = -.12; if (w0 < e || w1 < e || w2 < e) continue; cb(x, y, [0, 1, 2].map((k) => w0 * pos[a * 3 + k] + w1 * pos[b * 3 + k] + w2 * pos[c * 3 + k])); } }
}
async function skinTextures() {
  const cache = new Map(), get = async (n) => cache.get(n) ?? (cache.set(n, await raw(`${H}skins/${n}_2k.webp`, 2048, 2048)), cache.get(n));
  await Promise.all(looks.map(async (l, q) => {
    const src = await Promise.all(l.c.skin.map(([n]) => get(n))), out = new Float32Array(SA * SA * 3), { lm } = l, hc = l.c.hairColor.map((v) => 255 * v ** (1 / 2.2));
    const sample = (u, v, k) => { const x = Math.min(2046, Math.max(0, u * 2048 - .5)), y = Math.min(2046, Math.max(0, v * 2048 - .5)), X = x | 0, Y = y | 0, f = x - X, g = y - Y; let s = 0; src.forEach((im, i) => { const o = (Y * 2048 + X) * 3 + k; s += l.c.skin[i][1] * lerp(lerp(im[o], im[o + 3], f), lerp(im[o + 6144], im[o + 6147], f), g); }); return s; };
    for (const [n, r] of Object.entries(REG)) if (r.s) for (let y = 0; y < r.d[3]; y++) for (let x = 0; x < r.d[2]; x++) { const o = ((r.d[1] + y) * SA + r.d[0] + x) * 3; for (let k = 0; k < 3; k++) { let s = 0; for (const [i, j] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) s += sample(r.s[0] + (x - 2 + i) / (r.d[2] - 4) * (r.s[2] - r.s[0]), r.s[1] + (y - 2 + j) / (r.d[3] - 4) * (r.s[3] - r.s[1]), k) / 4; out[o + k] = s * l.c.tint[k]; } }
    // beard + scalp hair, painted by 3D position on the head
    const p = headTris.pos[q], seen = new Uint8Array(SA * SA), brow = lm.eye[1] + .03;
    rasterUv(SA, SA, headTris.uv, p, headTris.index, (x, y, P) => {
      const i = y * SA + x; if (x >= 640 || seen[i]) return; seen[i] = 1; const o = i * 3, ax = Math.abs(P[0]);
      const lip = Math.hypot(ax / .030, (P[1] - lm.mouth[1]) / .0125), front = P[2] - lm.ear[2];
      const cheek = lerp(lm.nose[1] - .016, lm.ear[1] - .002, ss(.036, .070, ax)); // upper beard line rises to the sideburn
      const jaw = lm.chin[1] - .030 + .012 * ss(.02, .06, ax);
      let m = ss(cheek + .008, cheek - .024, P[1]) * ss(jaw - .02, jaw + .012, P[1]) * ss(-.006, .016, front) * ss(1.0, 1.35, lip); m *= 1 - .55 * ss(.008, .0, Math.abs(P[1] - lm.mouth[1] + .021)) * ss(.024, .012, ax) * 0; m *= lerp(.35, 1, ss(.15, .55, fbm(P[0] * 110, P[1] * 110 + P[2] * 80, q))); m *= lerp(1, .72, ss(.03, .055, ax) * ss(lm.mouth[1] - .02, lm.mouth[1] + .02, P[1]));
      const strand = .35 + 1.5 * noise2(x * 1.0, y * .8, 5) * noise2(x * .45, y * .6, 9) * 1.5, d = Math.min(.96, m * l.c.beard * strand);
      // scalp: hairline from forehead back, temples recede
      const line = lerp(lm.eye[1] + .062, lm.ear[1] - .012, ss(.040, -.018, P[2] - lm.ear[2] - .035 * ss(.07, .03, ax))), nape = lm.ear[1] - .045, scalp = ss(line - .006, line + .010, P[1]) * ss(nape - .01, nape + .02, P[1]) * (l.c.hair ? .93 : .80) * lerp(.75, 1, noise2(x * .7, y * .7, 3)); void brow;
      for (let k = 0; k < 3; k++) { let v = out[o + k]; v = lerp(v, hc[k] * 1.0 + 8, d); v = lerp(v, hc[k] * 1.05 + 3, scalp); out[o + k] = v; }
    });
    const eye = await raw(`${H}eyes/${l.c.eye}.webp`, 128, 128, 4); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) for (let k = 0; k < 3; k++) { const e = (y * 128 + x) * 4, a = eye[e + 3] / 255; out[((893 + y) * SA + 641 + x) * 3 + k] = lerp(225, eye[e + k], a) * .93; }
    await sharp(Buffer.from(Uint8ClampedArray.from(out)), { raw: { width: SA, height: SA, channels: 3 } }).webp({ quality: 92 }).toFile(`${OUT}/players/skin_${l.c.id}.webp`);
  }));
}
async function kitTextures() {
  const W = ATLAS.size, KW = Math.round(W * ATLAS.kit), { uv, pos, index, kind, J } = globalThis.kitGeo, sh = await raw(H + 'textures/clothes-shoes05.webp', 1024, 1024);
  const map = new Uint8ClampedArray(W * W * 3), nor = new Uint8ClampedArray(W * W * 3); for (let i = 0; i < W * W; i++) { map[i * 3] = 235; nor[i * 3] = nor[i * 3 + 1] = 128; nor[i * 3 + 2] = 255; }
  const put = (o, nx, ny) => { const l = Math.hypot(nx, ny, 1); nor[o] = 127.5 + nx / l * 127.5; nor[o + 1] = 127.5 + ny / l * 127.5; nor[o + 2] = 127.5 + 127.5 / l; };
  // cloth: folds are heights over the garment surface, so they run across panel seams
  const P3 = new Float32Array(KW * KW * 3), cov = new Uint8Array(KW * KW), h = new Float32Array(KW * KW), kv = kind.flatMap((k) => [k, k, k]), Kd = new Uint8Array(KW * KW);
  rasterUv(KW, KW, uv, pos, index, (x, y, P) => { const i = y * KW + x; if (cov[i]) return; cov[i] = 1; P3.set(P, i * 3); }); const c2 = new Uint8Array(KW * KW); rasterUv(KW, KW, uv, kv, index, (x, y, P) => { const i = y * KW + x; if (c2[i]) return; c2[i] = 1; Kd[i] = Math.round(P[0]); });
  for (let i = 0; i < cov.length; i++) if (cov[i]) { const p = [P3[i * 3], P3[i * 3 + 1], P3[i * 3 + 2]], [s, hh] = clothCoord(J, Kd[i], p); h[i] = foldHeight(Kd[i], s, hh, p[0] > 0 || Kd[i] === 0 ? 0 : 3);
    if (Kd[i] === 0 && p[2] > .03 && p[1] > 1.285) h[i] += .0016 * ss(.0165, .0150, Math.abs(p[0])) * ss(1.287, 1.291, p[1]); } // button placket
  const at = (a, i) => (a >= 0 && a < cov.length && cov[a] ? a : i), dist = (a, b) => Math.max(5e-4, Math.hypot(P3[a * 3] - P3[b * 3], P3[a * 3 + 1] - P3[b * 3 + 1], P3[a * 3 + 2] - P3[b * 3 + 2]));
  for (let y = 0; y < KW; y++) for (let x = 0; x < KW; x++) { const i = y * KW + x; if (!cov[i]) continue; const o = (y * W + x) * 3, [l, r, u, d] = [at(i - 1, i), at(i + 1, i), at(i - KW, i), at(i + KW, i)], gx = l === r ? 0 : (h[r] - h[l]) / dist(r, l), gy = u === d ? 0 : (h[d] - h[u]) / dist(d, u); put(o, -gx * 1.25, -gy * 1.25);
    let av = 0, n = 0; for (const [a, b] of [[6, 0], [-6, 0], [0, 6], [0, -6], [4, 4], [-4, -4], [4, -4], [-4, 4], [11, 0], [-11, 0], [0, 11], [0, -11]]) { const j = at(i + b * KW + a, -1); if (j >= 0) { av += h[j]; n++; } } let shade = 240 + Math.max(-60, Math.min(12, (h[i] - (n ? av / n : h[i])) * 24000));
    const p = [P3[i * 3], P3[i * 3 + 1], P3[i * 3 + 2]], [s, hh, an] = clothCoord(J, Kd[i], p), [g, b] = trim(Kd[i], s, hh, an, J); let G = g * 255, Bv = Math.max(0, b - g) * 255;
    if (Kd[i] === 0 && p[2] > .03 && p[1] > 1.285) { shade -= 70 * Math.exp(-(((Math.abs(p[0]) - .0160) / .0011) ** 2)); for (const by of [1.31, 1.352]) { const q = Math.hypot(p[0], p[1] - by); if (q < .0052) { G = Bv = 255; shade = q > .0042 ? 150 : 235; } } }
    if (Kd[i] === 2) shade -= 45 * Math.exp(-(((hh - .083) / .0012) ** 2)); // hem stitch
    map[o] = shade; map[o + 1] = G; map[o + 2] = Bv; }
  for (let it = 0; it < 6; it++) { const c = cov.slice(); for (let y = 1; y < KW - 1; y++) for (let x = 1; x < KW - 1; x++) { const i = y * KW + x; if (cov[i]) continue; for (const j of [i - 1, i + 1, i - KW, i + KW]) if (cov[j]) { const a = (y * W + x) * 3, b = (Math.floor(j / KW) * W + j % KW) * 3; for (let k = 0; k < 3; k++) { map[a + k] = map[b + k]; nor[a + k] = nor[b + k]; } c[i] = 1; break; } } cov.set(c); } // grow islands so mips do not bleed
  // shoes: bump from luminance
  { const [X, Y, w, hh] = ATLAS.shoe, L = new Float32Array(w * hh), gr = new Float32Array(w * hh); for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const fx = Math.min(1021, Math.max(0, (x - 2) / (w - 4) * 1024)) | 0, fy = Math.min(1021, Math.max(0, (y - 2) / (hh - 4) * 1024)) | 0; let l = 0, g = 0; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const i = ((fy + a) * 1024 + fx + b) * 3; l += (sh[i] * .4 + sh[i + 1] * .3 + sh[i + 2] * .3) / 9; g += (sh[i + 1] - Math.max(sh[i], sh[i + 2])) / 9; } const sole = y < hh * .285; L[y * w + x] = sole ? 60 + noise2(x * .4, y * .12) * 30 : l; gr[y * w + x] = g; }
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const i = y * w + x, o = ((Y + y) * W + X + x) * 3, q = (a, b) => L[Math.min(hh - 1, Math.max(0, y + b)) * w + Math.min(w - 1, Math.max(0, x + a))]; map[o] = L[i]; map[o + 1] = gr[i] > 14 ? 255 : 0; map[o + 2] = 0; put(o, -(q(1, 0) - q(-1, 0)) / 110, -(q(0, 1) - q(0, -1)) / 110); } }
  // gear cells
  const blit = (name, hf, amp, [px, py], col) => { const [X, Y, w, hh] = ATLAS[name]; for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const o = ((Y + y) * W + X + x) * 3, q = (a, b) => hf(Math.min(w - 1, Math.max(0, x + a)), Math.min(hh - 1, Math.max(0, y + b))); put(o, -(q(1, 0) - q(-1, 0)) * amp / (2 * px), -(q(0, 1) - q(0, -1)) * amp / (2 * py)); const c = col(x, y); map[o] = c[0]; map[o + 1] = c[1]; map[o + 2] = c[2]; } };
  const cells = gearCells(); for (const n of ['helmet', 'badge']) { const [, , w, hh] = ATLAS[n], c = cells[n], a = await raw(Buffer.from(c.mask), w, hh), b = await raw(Buffer.from(c.h), w, hh); blit(n, (x, y) => b[(y * w + x) * 3] / 255, c.amp, c.px, (x, y) => [0, 1, 2].map((k) => a[(y * w + x) * 3 + k])); }
  { const [, , w, hh] = ATLAS.pad, c = cells.pad, t = await raw(Buffer.from(c.label), w, hh); blit('pad', (x, y) => c.h[y * w + x], 1, c.px, (x, y) => { const i = y * w + x, k = t[i * 3]; return [Math.max(c.sh[i], k), Math.max(c.G[i], k), Math.max(c.B[i], k)]; }); }
  blit('cloth', (x, y) => noise(x * .16, y * .14, 81) + .5 * noise(x * .3, y * .3, 82), .0010, [.0016, .0016], () => [240, 0, 0]); blit('leather', (x, y) => noise(x * .42, y * .42, 83) + .5 * noise(x * .12, y * .1, 84), .0004, [.0008, .0008], (x, y) => [232 + 18 * noise(x * .2, y * .2, 85), 0, 0]);
  const w = (b, f, q) => sharp(Buffer.from(b), { raw: { width: W, height: W, channels: 3 } }).webp({ quality: q, smartSubsample: true }).toFile(f);
  await Promise.all([w(map, OUT + '/players/kit.webp', 90), w(nor, OUT + '/players/kit_n.webp', 88)]);
}
async function hairTextures() {
  const T = H + 'textures/', items = [['hair-short01', 0, 0, 512, 384], ['hair-short02', 512, 0, 512, 384], ['hair-short04', 0, 384, 512, 384], ['hair-culturalibre_hair_02', 512, 384, 512, 384], ...['eyebrows-eyebrow001', 'eyebrows-eyebrow002', 'eyebrows-eyebrow004', 'eyebrows-eyebrow008', 'eyelashes-eyelashes01'].map((n, i) => [n, i * 204, 768, 204, 256])];
  const out = Buffer.alloc(1024 * 1024 * 4); await Promise.all(items.map(async ([f, X, Y, w, h]) => { const im = await raw(T + f + '.webp', w, h, 4); let mx = 1; for (let i = 0; i < w * h; i++) if (im[i * 4 + 3] > 128) mx = Math.max(mx, im[i * 4]); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (y * w + x) * 4, b = ((Y + y) * 1024 + X + x) * 4, L = Math.min(255, (im[a] * .4 + im[a + 1] * .4 + im[a + 2] * .2) * 255 / mx); out[b] = out[b + 1] = out[b + 2] = L; out[b + 3] = im[a + 3]; } }));
  await sharp(out, { raw: { width: 1024, height: 1024, channels: 4 } }).webp({ quality: 80, alphaQuality: 86 }).toFile(OUT + '/players/hair.webp');
}
async function worldTextures() {
  const T = SRC + '/textures/', q = { quality: 82 };
  await Promise.all([
    sharp(T + 'grass004/Grass004_1K-JPG_Color.jpg').resize(1024).webp(q).toFile(OUT + '/tex/grass.webp'), sharp(T + 'grass004/Grass004_1K-JPG_NormalGL.jpg').resize(512).webp(q).toFile(OUT + '/tex/grass_n.webp'),
    pitchTexture(T + 'dry_ground_01_Diffuse.jpg'), sharp(T + 'dry_ground_01_nor_gl.jpg').resize(512).webp(q).toFile(OUT + '/tex/pitch_n.webp'),
    sharp(T + 'concrete_floor_02_Diffuse.jpg').resize(512).webp(q).toFile(OUT + '/tex/concrete.webp'),
    sky('kloofendal_48d_partly_cloudy_puresky', 'day'), sky('qwantani_dusk_2_puresky', 'dusk')]);
}
/** cracked clay packed as data: R = flattened albedo, G = crack mask, B = fine grit (all tile) */
async function pitchTexture(src) {
  const n = 512, wrap = async (r) => { const p = 96, t = await sharp(src).resize(n).greyscale().toBuffer(), e = await sharp(t).extend({ top: p, bottom: p, left: p, right: p, extendWith: 'repeat' }).toBuffer(), b = r ? await sharp(e).blur(r).toBuffer() : e; return sharp(b).extract({ left: p, top: p, width: n, height: n }).greyscale().raw().toBuffer(); };
  const [a, s, l] = await Promise.all([wrap(0), wrap(1.6), wrap(16)]), o = Buffer.alloc(n * n * 3), c8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
  for (let i = 0; i < n * n; i++) { o[i * 3] = c8(128 * (a[i] / l[i])); o[i * 3 + 1] = c8((1 - (a[i] * .6 + s[i] * .4) / l[i] - .10) * 640); o[i * 3 + 2] = c8(128 + (a[i] - s[i]) * 4); }
  await sharp(o, { raw: { width: n, height: n, channels: 3 } }).webp({ quality: 88 }).toFile(OUT + '/tex/pitch.webp');
}
/** RGBE -> 2048x1024 sRGB webp of the upper hemisphere, plus sun/sky stats */
async function sky(name, out) {
  const b = readFileSync(`${SRC}/sky/${name}_2k.hdr`); let p = b.indexOf('\n\n') + 2; const e = b.indexOf('\n', p), [, h, , w] = b.toString('latin1', p, e).split(' ').map(Number); p = e + 1;
  const rgb = new Float32Array(w * h * 3), row = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) { p += 4; for (let c = 0; c < 4; c++) for (let x = 0; x < w;) { let n = b[p++]; if (n > 128) { n -= 128; const v = b[p++]; while (n--) row[c * w + x++] = v; } else while (n--) row[c * w + x++] = b[p++]; } for (let x = 0; x < w; x++) { const s = 2 ** (row[3 * w + x] - 136); for (let c = 0; c < 3; c++) rgb[(y * w + x) * 3 + c] = row[c * w + x] * s; } }
  const HH = h / 2 + 32; let m = 0, mi = 0; const avg = [0, 0, 0]; for (let i = 0; i < w * h / 2; i++) { const l = rgb[i * 3] + rgb[i * 3 + 1] + rgb[i * 3 + 2]; if (l > m) { m = l; mi = i; } for (let c = 0; c < 3; c++) avg[c] += Math.min(8, rgb[i * 3 + c]) / (w * h / 2); }
  const ex = .42 / ((avg[0] + avg[1] + avg[2]) / 3), px = Buffer.alloc(w * HH * 3); for (let i = 0; i < w * HH * 3; i++) { const v = rgb[i] * ex; px[i] = Math.min(255, Math.max(0, 255 * (v / (1 + v * .32)) ** (1 / 2.2))); }
  await sharp(px, { raw: { width: w, height: HH, channels: 3 } }).resize(2048, 544).webp({ quality: 84 }).toFile(`${OUT}/tex/sky_${out}.webp`);
  console.log('sky', out, 'sun uv', (mi % w) / w, Math.floor(mi / w) / h, 'max', m, 'avg', avg.map((v) => v.toFixed(3)));
}

await MeshoptSimplifier.ready;
const ea = await raw(H + 'textures/eyes-high-poly.webp', 256, 256, 4), eb = await raw(H + 'eyes/brown.webp', 256, 256, 4); void ea;
globalThis.eyeAlpha = (u, v) => eb[(Math.min(255, Math.max(0, v * 256 | 0)) * 256 + Math.min(255, Math.max(0, u * 256 | 0))) * 4 + 3] / 255;
buildGeometry();
if (only !== 'geo') await Promise.all([!only || only === 'tex' ? Promise.all([skinTextures(), kitTextures(), hairTextures()]) : 0, !only || only === 'world' ? worldTextures() : 0]);
if (!only || only === 'motion') bakeMotion(SRC + '/motion', OUT + '/players/motion.json', BONES.map((b) => b[0]), looks[0].P, (n) => joint(looks[0].P, srcBone(n).head), (n) => joint(looks[0].P, srcBone(n).tail));
void path;
