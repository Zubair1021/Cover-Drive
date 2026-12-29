// Reads the CC0 MakeHuman-derived package (assets-src/human) and evaluates body shapes.
// Data layout follows humanforge (MIT) - see CREDITS.md.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function parseGlb(buf) {
  const u8 = new Uint8Array(buf);
  const b = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
  const dv = new DataView(b);
  const jl = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, jl)));
  const bin = 20 + jl + 8;
  const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' };
  const read = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = TYPES[a.componentType], n = SIZES[a.type];
    const start = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = v.byteStride ?? n * T.BYTES_PER_ELEMENT;
    const out = new Float32Array(a.count * n), max = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] : 1;
    for (let e = 0; e < a.count; e++) for (let k = 0; k < n; k++) out[e * n + k] = dv[get[a.componentType]](start + e * stride + k * T.BYTES_PER_ELEMENT, true) / max;
    return out;
  };
  return { json, read };
}

export function loadPackage(root) {
  const man = JSON.parse(readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const gz = (f) => gunzipSync(readFileSync(path.join(root, f)));
  const bytes = gz(man.shapes.file), N = man.vertexCount, sh = man.shapes;
  const un16 = (at, n, signed) => { const o = signed ? new Int16Array(n) : new Uint16Array(n); let a = 0; for (let i = 0; i < n; i++) { a = (a + (bytes[at + i] | (bytes[at + n + i] << 8))) & 0xffff; o[i] = a; } return o; };
  const un8 = (at, n) => { const o = new Int16Array(n); let a = 0; for (let i = 0; i < n; i++) { a = (a + bytes[at + i]) & 255; o[i] = a > 127 ? a - 256 : a; } return o; };
  const base = new Float32Array(N * 3);
  for (let k = 0; k < 3; k++) { const q = un16(sh.baseOffset + k * N * 2, N, false); for (let i = 0; i < N; i++) base[i * 3 + k] = sh.baseMin[k] + q[i] * sh.baseScale[k]; }
  const morphs = new Map();
  for (const m of sh.morphs) {
    const idx = un16(m.offset, m.count, false), d = new Int16Array(m.count * 3); let at = m.offset + m.count * 2;
    for (let k = 0; k < 3; k++) { const v = m.bits === 8 ? un8(at, m.count) : un16(at, m.count, true); at += m.count * (m.bits === 8 ? 1 : 2); for (let i = 0; i < m.count; i++) d[i * 3 + k] = v[i]; }
    morphs.set(m.name, { idx, d, scale: m.scale });
  }
  const prim = (f, map) => { const g = parseGlb(gz(f)), p = g.json.meshes[0].primitives[0], o = { index: Uint32Array.from(g.read(p.indices)) }; for (const [k, n] of Object.entries(map)) if (p.attributes[n] !== undefined) o[k] = g.read(p.attributes[n]); return o; };
  const body = prim(man.body.file, { uv: 'TEXCOORD_0', joints: 'JOINTS_0', weights: 'WEIGHTS_0', mh: '_MH' });
  const proxy = (kind, id) => { const meta = man.proxies.find((p) => p.kind === kind && p.id === id); return { meta, ...prim(meta.file, { uv: 'TEXCOORD_0', joints: '_JOINTS', weights: '_WEIGHTS', refs: '_REFS', refw: '_REFW', offs: '_OFFS' }) }; };
  return { man, base, morphs, body, proxy };
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));
/** Male body. c: {age 0..1 (18-90y), muscle, weight, height, proportions, african, asian, caucasian, morphs:{name:weight}} */
export function evaluate(pkg, c) {
  const out = Float32Array.from(pkg.base);
  const add = (n, w) => { const m = pkg.morphs.get(n); if (!m) throw new Error('no morph ' + n); if (Math.abs(w) < 1e-4) return; const s = m.scale * w; for (let i = 0; i < m.idx.length; i++) { const o = m.idx[i] * 3; out[o] += m.d[i * 3] * s; out[o + 1] += m.d[i * 3 + 1] * s; out[o + 2] += m.d[i * 3 + 2] * s; } };
  const split = (v, k) => { const x = clamp01(v); if (x >= .5) add(`macro/${k}UpM`, 2 * x - 1); else add(`macro/${k}DownM`, 1 - 2 * x); };
  add('macro/sexM', 1); split(c.muscle, 'muscle'); split(c.weight, 'weight'); split(.5 + (c.height - .5) * .36, 'height'); split(c.proportions ?? .8, 'proportions');
  const y = 18 + 72 * clamp01(c.age); if (y < 25) add('macro/ageYoungM', (25 - y) / 7); else add('macro/ageOldM', (y - 25) / 65);
  const rs = c.african + c.asian + c.caucasian; for (const r of ['african', 'asian', 'caucasian']) add(`macro/${r}M`, c[r] / rs);
  for (const [k, v] of Object.entries(c.morphs ?? {})) for (const n of k.includes('*') ? [k.replace('*', 'l'), k.replace('*', 'r')] : [k]) add(n, v);
  let gy = 0; for (const i of pkg.man.groundVerts) gy += out[i * 3 + 1]; gy /= pkg.man.groundVerts.length;
  for (let i = 1; i < out.length; i += 3) out[i] -= gy;
  return out;
}
export function proxyPositions(P, p) {
  const s = p.meta.scale.map(([a, b, d], k) => Math.abs(P[a * 3 + k] - P[b * 3 + k]) / d), n = p.uv.length / 2, o = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { let v = p.offs[i * 3 + k] * s[k]; for (let c = 0; c < 3; c++) v += p.refw[i * 3 + c] * P[p.refs[i * 3 + c] * 3 + k]; o[i * 3 + k] = v; }
  return o;
}
export const joint = (P, idx) => { const o = [0, 0, 0]; for (const i of idx) for (let k = 0; k < 3; k++) o[k] += P[i * 3 + k] / idx.length; return o; };
/** weighted centre of the vertices a morph moves - used to find facial landmarks */
export function landmark(pkg, P, name, pow = 2) { const m = pkg.morphs.get(name); const o = [0, 0, 0]; let W = 0; for (let i = 0; i < m.idx.length; i++) { const w = Math.hypot(m.d[i * 3], m.d[i * 3 + 1], m.d[i * 3 + 2]) ** pow; W += w; for (let k = 0; k < 3; k++) o[k] += w * P[m.idx[i] * 3 + k]; } return o.map((v) => v / W); }
