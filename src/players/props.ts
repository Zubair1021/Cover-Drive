import * as THREE from 'three';
import { drawnOnce, press } from '../core/press';
/** Bat, stumps, ball. Built once and shared. */
export const BALL_R = .036;
/** measured from the grip origin, 4.5 cm below the top of the handle; overall length .945 m */
export const BAT_LEN = .90, SWEET = .69, BAT_TOP = .045;
const SHOULDER = .252, HALF = .060, COLLAR = .016, ss = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp;
/** where the parts of the blade sit in its picture: face, back, two edges */
const U = { face: .20, back: .62, half: .19, edge: [.84, .92], edgeW: .07 };
type Ring = { x: number; z: number; u: number }[];
/** Cross-section of the blade `y` metres down from the grip origin. Full size bat: as broad for its length as a real one, 41 mm edges, 68 mm at the spine
 * below the middle, hollowed out between spine and edge, square shoulders, a nearly square toe, and a bow that brings the toe forward. Face is +z. */
function section(y: number): Ring {
  const t = Math.min(1, (y - SHOULDER) / (BAT_LEN - SHOULDER)), a = Math.min(1, Math.max(0, (y - SHOULDER) / .013)), sh = (1 - (1 - a) ** 2.2) ** (1 / 1.35), toe = Math.max(0, 1 - (BAT_LEN - y) / .013), round = 1 - Math.sqrt(Math.max(0, 1 - toe * toe));
  const w = mix(.0225, HALF, sh) - .010 * round, swell = Math.exp(-(((y - .675) / .165) ** 2)), k = ss(t, 0, .22), low = ss(y, .78, BAT_LEN), end = 1 - .30 * round;
  const front = mix(.0150, .0115, k) * end, edge = mix(.0165, mix(.0175, .0285, swell) - .003 * low, k) * end, spine = mix(.0195, mix(.0370, .0565, swell) - .005 * low, k) * end, bow = -.006 * Math.sin(Math.PI * ss(t, 0, .9)) + .021 * t ** 2.3;
  const o: Ring = [], r = Math.min(.0052, w * .3), put = (x: number, z: number, u: number) => o.push({ x, z: z + bow, u }), camber = (v: number) => front + .0026 * (1 - v * v), W = w - r;
  for (let i = 0; i <= 8; i++) { const v = i / 4 - 1; put(-v * W, camber(v), U.face - v * W / HALF * U.half); } // face, right to left as you look at it
  const rim = (e: number) => { const up = e < 0, f = camber(1), b = -edge, col = U.edge[up ? 0 : 1], arc = 5, pts: [number, number][] = []; for (let i = 0; i <= arc; i++) { const g = i / arc * Math.PI / 2; pts.push([W + Math.sin(g) * r, f - r + Math.cos(g) * r]); } for (let i = 1; i < 3; i++) pts.push([w, mix(f - r, b + r * 1.2, i / 3)]); for (let i = 0; i <= arc; i++) { const g = i / arc * Math.PI / 2; pts.push([W + Math.cos(g) * r, b + r * 1.2 - Math.sin(g) * r * 1.2]); } if (!up) pts.reverse(); pts.forEach(([x, z]) => put(e * x, z, col + (up ? (z - b) / (f - b) : (f - z) / (f - b)) * U.edgeW)); };
  rim(-1);
  for (let i = 0; i <= 16; i++) { const v = i / 8 - 1, q = Math.abs(v), rise = 1 - (Math.sqrt(q * q + .010) - .1) / (Math.sqrt(1.010) - .1); put(v * W, -mix(edge, spine, mix(rise, rise ** 1.45, k)), U.back - v * W / HALF * U.half); }
  rim(1); return o.reverse();
}
/** A full-size bat: cane handle in a rubber grip with a rolled end, and a pressed willow blade. */
export function batGeometry() {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], mat: number[] = [], idx: number[] = [];
  // rows of points round the bat; normals come from the neighbours, so the edges stay round where the picture has a seam
  const loft = (rows: { p: [number, number, number][]; uv: [number, number][] }[], m: number) => {
    const o = pos.length / 3, R = rows.length, C = rows[0].p.length, e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    const near = (r: number, c: number, s: number) => { const p = rows[r].p, a = p[c]; for (let i = 1; i < C; i++) { const b = p[(c + s * i + C * 4) % C]; if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1e-5) return b; } return a; };
    rows.forEach((w, r) => w.p.forEach((p, c) => { const a = rows[Math.max(0, r - 1)].p[c], b = rows[Math.min(R - 1, r + 1)].p[c], l = near(r, c, -1), n = near(r, c, 1); e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); e2.set(n[0] - l[0], n[1] - l[1], n[2] - l[2]); e1.cross(e2).normalize(); pos.push(...p); nor.push(e1.x, e1.y, e1.z); uv.push(...w.uv[c]); mat.push(m); }));
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < C - 1; c++) { const a = o + r * C + c, b = a + C; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    if (m) for (let r = 0; r < R - 1; r++) { const a = o + r * C + C - 1, b = a + C; idx.push(a, b, o + r * C, o + r * C, b, o + (r + 1) * C); }
    return o + (R - 1) * C;
  };
  // handle: round at the top, oval and a little thicker towards the splice
  const L = SHOULDER + .004, hy = [-1, -.9986, -.994, -.985, -.972, -.955, -.93, -.90, -.8, -.6, -.3].map((k) => BAT_TOP * k); for (let i = 0; i <= 14; i++) hy.push(i / 14 * (L - COLLAR)); hy.push(L - .013, L - .010, L - .006, L - .002, L, L + .001);
  loft(hy.map((y) => { const d = y + BAT_TOP, cap = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - d / .007) ** 2)), roll = .0017 * Math.exp(-(((d - .009) / .006) ** 2)) + .0052 * ss(y, L - COLLAR, L - .004), r = (.0164 + .0020 * ss(y, .06, .25) + roll) * cap, oval = 1.02 + .10 * ss(y, .05, .25), p: [number, number, number][] = [], q: [number, number][] = []; for (let c = 0; c <= 20; c++) { const a = -c / 20 * Math.PI * 2; p.push([Math.cos(a) * r, -y, Math.sin(a) * r * oval]); q.push([c / 20, d]); } return { p, uv: q }; }), 0);
  // blade
  const ys: number[] = []; for (let i = 0; i <= 12; i++) ys.push(SHOULDER + .020 * (i / 12) ** 1.6); for (let i = 1; i <= 20; i++) ys.push(mix(SHOULDER + .020, BAT_LEN - .015, i / 20)); for (let i = 1; i <= 9; i++) ys.push(BAT_LEN - .013 * (1 - Math.sin(i / 9 * Math.PI / 2)));
  const row = (y: number, k = 1, drop = 0) => { const q = section(y), mz = q.reduce((s, v) => s + v.z, 0) / q.length; return { p: q.map((v): [number, number, number] => [v.x * k, -y - drop, mz + (v.z - mz) * k]), uv: q.map((v): [number, number] => [v.u, (y - SHOULDER) / (BAT_LEN - SHOULDER)]) }; };
  const rows = ys.map((y) => row(y)); rows.push(row(BAT_LEN, .90, .0016), row(BAT_LEN, .6, .0026), row(BAT_LEN, .02, .0030)); loft(rows, 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aM', new THREE.Float32BufferAttribute(mat, 1)); g.setIndex(idx); return g;
}
/** Pale English willow with straight grain, printed stickers and a few ball marks; bright rubber grip with a black collar. The layout follows a
 * modern player's bat; name and emblem are the game's own. */
function paintBat(brand: string) {
  const W = 1024, H = 1536, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!, X = (u: number) => u * W, long = 1000 * (BAT_LEN - SHOULDER), mm = U.half * W / (HALF * 1000), my = H / long, black = '#101312', deep = '#0b4a24', mid = '#118a3c', lime = '#4fc926', silver = '#cfd6d8', rnd = Math.random;
  x.fillStyle = '#e8d2aa'; x.fillRect(0, 0, W, H); for (let i = 0; i < 420; i++) { x.fillStyle = `rgba(${rnd() < .5 ? '252,238,208' : '190,146,92'},${.02 + rnd() * .05})`; x.fillRect(rnd() * W, 0, 1 + rnd() * 9, H); }
  for (const o of [U.face, U.back]) for (let i = -4; i <= 4; i++) { const g = X(o) + (i * 12.6 + rnd() * 3 - 1.5) * mm; for (const [lw, al] of [[7, .08], [2.2, .28]]) { x.strokeStyle = `rgba(156,108,60,${al})`; x.lineWidth = lw; x.beginPath(); x.moveTo(g, 0); x.bezierCurveTo(g + 4, H * .33, g - 4, H * .66, g + 3, H); x.stroke(); } }
  for (const e of U.edge) for (let i = 0; i < 12; i++) { x.fillStyle = `rgba(160,114,64,${.08 + rnd() * .12})`; x.fillRect(X(e) + rnd() * X(U.edgeW), 0, 1.5, H); }
  // from here on in millimetres: 0,0 is the middle of the blade at the shoulder
  const on = (px: number, sx: number, f: () => void) => { x.save(); x.translate(px, 0); x.scale(sx, my); f(); x.restore(); };
  const poly = (p: number[], fill: string | CanvasGradient) => { x.fillStyle = fill; x.beginPath(); for (let i = 0; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.closePath(); x.fill(); };
  const text = (t: string, y: number, size: number, fill: string, max: number, slant = 0) => { x.save(); x.translate(0, y); x.transform(1, 0, slant, 1, 0, 0); x.scale(.1, .1); x.font = `900 ${size * 10}px "Archivo Variable", Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = fill; x.fillText(t, 0, 0, max * 10); x.restore(); };
  const crest = () => { // chevrons over the splice
    poly([-57, 8, 57, 8, 57, 66, 0, 22, -57, 66], silver); poly([-57, 60, 0, 14, 57, 60, 57, 46, 0, 3, -57, 46], mid); poly([-57, 42, 0, 1, 57, 42, 57, 33, 0, -6, -57, 33], black); poly([-57, 29, -14, 2, 14, 2, 57, 29, 57, 14, 40, 5, -40, 5, -57, 14], lime); poly([-34, 60, 0, 32, 34, 60, 22, 60, 0, 43, -22, 60], deep);
  };
  const emblem = () => { // the falcon: a sweeping wing over a slanted K
    const K = () => { x.beginPath(); x.moveTo(-26, 104); x.lineTo(-4, 104); x.lineTo(-10, 152); x.bezierCurveTo(6, 144, 22, 124, 30, 100); x.bezierCurveTo(40, 94, 48, 92, 54, 92); x.bezierCurveTo(50, 126, 34, 152, 14, 166); x.lineTo(46, 226); x.lineTo(18, 226); x.lineTo(-7, 180); x.lineTo(-14, 184); x.lineTo(-19, 226); x.lineTo(-42, 226); x.closePath(); x.moveTo(-24, 98); x.bezierCurveTo(-44, 104, -56, 122, -54, 148); x.bezierCurveTo(-52, 168, -44, 182, -37, 188); x.lineTo(-34, 164); x.bezierCurveTo(-40, 150, -40, 128, -28, 116); x.closePath(); x.moveTo(-20, 97); x.bezierCurveTo(-2, 80, 26, 74, 52, 80); x.bezierCurveTo(44, 90, 28, 97, 4, 98); x.closePath(); };
    x.lineJoin = 'round'; x.save(); x.translate(1.6, 2.4); K(); x.fillStyle = x.strokeStyle = '#08301a'; x.lineWidth = 7; x.stroke(); x.fill(); x.restore(); K(); x.strokeStyle = silver; x.lineWidth = 6; x.stroke(); K(); x.strokeStyle = deep; x.lineWidth = 2.2; x.stroke();
    const g = x.createLinearGradient(-50, 80, 40, 226); g.addColorStop(0, '#27b04a'); g.addColorStop(.35, '#0f7a35'); g.addColorStop(.5, '#2fbf4e'); g.addColorStop(.75, '#0d6b30'); g.addColorStop(1, '#22a346'); x.fillStyle = g; K(); x.fill();
  };
  const name = (y: number) => { poly([-16, y - 13, -19, y - 25, -8, y - 18, 0, y - 29, 8, y - 18, 19, y - 25, 16, y - 13], mid); text(brand, y, 21, black, 84, -.22); };
  on(X(U.face), mm, () => { crest(); emblem(); text('HAND MADE ENGLISH WILLOW', 73, 4.6, black, 62); name(268); for (const s of [-1, 1]) for (const k of [0, 6, 12]) poly([s * 48, 261 + k, s * (56 - k * .1), 261 + k, s * (56 - k * .1), 264 + k, s * 48, 264 + k], black); text("PLAYER'S EDITION", 293, 9, black, 78); x.fillStyle = deep; x.beginPath(); x.arc(0, 318, 11, 0, 7); x.fill(); x.strokeStyle = lime; x.lineWidth = 1.2; x.beginPath(); x.arc(0, 318, 8.6, 0, 7); x.stroke(); text('1', 319, 10, silver, 10); });
  // back: two forked lines that frame the spine, the name again near the toe
  on(X(U.back), mm, () => { crest(); emblem(); for (const s of [-1, 1]) { const m = (p: number[]) => p.map((v, i) => i % 2 ? v : v * s); poly(m([41, 262, 44, 266, 19, 292, 19, 408, 57, 446, 57, 498, 44, 470, 10, 428, 10, 288]), black); poly(m([10, 296, 13, 296, 13, 424, 46, 464, 57, 488, 57, 498, 44, 470, 10, 428]), lime); poly(m([22, 420, 57, 455, 57, 459, 22, 424]), '#3a4140'); } name(590); });
  // edges: a long black and lime flash, then a small label
  for (const e of U.edge) on(X(e), X(U.edgeW) / 40, () => { poly([4, 8, 36, 8, 36, 60, 20, 110, 20, 210, 36, 262, 36, 292, 4, 232], black); poly([4, 8, 11, 8, 11, 60, 4, 78], lime); poly([25, 116, 29, 104, 29, 214, 36, 244, 36, 262, 25, 214], lime); poly([6, 306, 34, 306, 34, 332, 6, 332], black); poly([12, 312, 28, 312, 20, 326], silver); });
  // cherry marks and seam nicks round the middle, a slightly scuffed toe
  const f = X(U.face); for (let i = 0; i < 18; i++) { const px = f + (rnd() + rnd() - 1) * 40 * mm, py = (455 + (rnd() + rnd() - 1) * 100) * my, R = (9 + rnd() * 6) * mm, g = x.createRadialGradient(px, py, 0, px, py, R); g.addColorStop(0, `rgba(150,52,38,${.06 + rnd() * .11})`); g.addColorStop(.7, 'rgba(150,60,40,.04)'); g.addColorStop(1, 'rgba(150,60,40,0)'); x.fillStyle = g; x.fillRect(px - R, py - R, R * 2, R * 2); }
  const g = x.createLinearGradient(0, H * .96, 0, H); g.addColorStop(0, 'rgba(110,84,52,0)'); g.addColorStop(1, 'rgba(100,76,46,.45)'); x.fillStyle = g; x.fillRect(0, H * .96, W, H * .04);
  return c;
}
export function batMaterial(brand: string, color = '#58e01a') {
  const t = press(drawnOnce(paintBat(brand))); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8; const tint = new THREE.Color(color), m = new THREE.MeshStandardMaterial({ map: t, roughness: .5 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uGrip = { value: tint }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aM; varying float vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = aM;');
    // grip: soft moulded panels in bright rubber, black tape where it meets the blade
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vM; uniform vec3 uGrip; float batRough;').replace('#include <map_fragment>', `if (vM < .5) { vec2 g = vec2(vMapUv.x * 6., vMapUv.y * 52.), w = max(fwidth(g), .001); g.y += step(.5, fract(g.x * .5)) * .5; vec2 q = abs(fract(g) - .5); float e = max(smoothstep(.5 - w.x * 1.5 - .05, .5, q.x), smoothstep(.5 - w.y * 1.5 - .05, .5, q.y)) * smoothstep(.7, .2, max(w.x, w.y)), tape = smoothstep(-.0008, .0008, vMapUv.y - ${(BAT_TOP + SHOULDER + .004 - COLLAR).toFixed(4)}); diffuseColor.rgb = mix(uGrip * (1. - .28 * e), vec3(.012), tape); batRough = mix(.62, .45, tape); } else { diffuseColor.rgb *= texture2D(map, vMapUv).rgb; batRough = roughness; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = batRough;');
  };
  m.customProgramCacheKey = () => 'bat5'; return m;
}
export function ballMesh() {
  const g = new THREE.SphereGeometry(BALL_R, 28, 20); // seam around the local z=0 plane
  const m = new THREE.MeshPhysicalMaterial({ color: '#f3f1ea', roughness: .34, clearcoat: .35, clearcoatRoughness: .3 });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvO = position / ${BALL_R.toFixed(4)};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <map_fragment>', `float az = atan(vO.y, vO.x), zz = vO.z; float st = 0.; for (int i = -1; i <= 1; i++) { float r = zz - float(i) * .075; st = max(st, smoothstep(.026, .014, abs(r)) * step(.35, fract(az * 13.))); } float groove = smoothstep(.13, .11, abs(zz)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .80, groove); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10, .22, .14), st);`); };
  const b = new THREE.Mesh(g, m); b.castShadow = true; return b;
}
