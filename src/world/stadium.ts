import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tex, VENUE } from './field';

export interface Venue { name: string; seats: [string, string]; night: boolean }
const SEG = 96;
interface Tier { r0: number; h0: number; rows: number; dr: number; dh: number }
export const TIERS: Tier[] = [{ r0: 75.5, h0: 1.6, rows: 17, dr: .92, dh: .47 }, { r0: 89.6, h0: 13.9, rows: 19, dr: .86, dh: .62 }];
const ROOF_R = 90, ROOF_H = 37.4;
/** sector gaps for stairs, players' tunnel and the glass media centre behind the arm */
export const isAisle = (a: number) => { const s = (a / (Math.PI * 2) * 24 + 48) % 1; return s < .035 || s > .965; };
export const isMedia = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < .19; // a = 0 is the -z end
/** entry tunnels cut into the upper tier beside every other stair */
export const isVom = (a: number, row: number) => { const s = (a / (Math.PI * 2) * 12 + 48) % 1; return row >= 5 && row < 9 && (s < .055 || s > .945); };

/** Light inside the bowl: `x` sky/bounce occlusion, `y` floodlight or spill reaching the seat. Used by the structure, seats and crowd. */
export const STAND_GLSL = `vec2 standK(vec3 p){ float r = length(p.xz); float lo = 1. - smoothstep(12.6, 13.4, p.y); float under = smoothstep(84., 92.5, r) * lo; float back = smoothstep(93., 107., r) * (1. - lo); float ao = mix(1., .30, under) * mix(1., .42, back); float fl = mix(1., .26, under) * mix(1., .50, back) * mix(1., .72, smoothstep(75., 90., r)); return vec2(ao, fl); }`;

/** kinds of surface in the single stadium material: x = kind, y = glow, zw = room base height and size */
const enum K { Wall, Glow, Room, Tier, Soffit, Steel, Panel, Screen }
const paint = (g: THREE.BufferGeometry, c: string, k: K = K.Wall, e = 0, y0 = 0, h = 1) => { const n = g.getAttribute('position').count, a = new Float32Array(n * 3), q = new THREE.Color(c), em = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a.set([q.r, q.g, q.b], i * 3); em.set([k, e, y0, h], i * 4); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('aE', new THREE.BufferAttribute(em, 4)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
/** hard-edged surface of revolution: every profile segment keeps its own normal */
const lathe = (pts: [number, number][], a0 = 0, a1 = Math.PI * 2, seg = SEG) => { const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), seg, a0, a1 - a0).toNonIndexed(); g.computeVertexNormals(); return g; };
const polar = (r: number, a: number, y: number) => new THREE.Vector3(-Math.sin(a) * r, y, -Math.cos(a) * r);
let concrete: THREE.Texture | null = null;

const STRUCT_GLSL = `varying vec4 vE; varying vec3 vW; uniform sampler2D uC; uniform float uNightK; uniform vec3 uSeat; float gK, gRough, gMet; vec3 gGlow; ${STAND_GLSL}
  float hs(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float bar(float x, float w){ float f = fwidth(x); return 1. - smoothstep(w - f, w + f, abs(fract(x - .5) - .5)) ; }
  /* furnished rooms behind glass, ray-traced as boxes: depth and parallax without any geometry */
  vec3 room(vec3 p, vec3 V, float y0, float h, float k){ float r = length(p.xz), a = atan(p.x, p.z); vec3 T = vec3(p.z, 0., -p.x) / r, N = vec3(p.x, 0., p.z) / r; vec3 d = vec3(dot(V, T), V.y, max(dot(V, N), .05)); d.xy += (step(vec2(0.), d.xy) * 2. - 1.) * 1e-3; const float W = 3.6, D = 4.2; float u = a * r / W, id = floor(u), fu = fract(u) * W, fy = clamp(p.y - y0, 0., h);
    float tx = (d.x > 0. ? W - fu : -fu) / d.x, ty = (d.y > 0. ? h - fy : -fy) / d.y, tz = D / d.z, t = min(tx, min(ty, tz)); vec3 q = vec3(fu, fy, 0.) + d * t; float s = hs(vec2(id, floor(y0) + 3.)), s2 = hs(vec2(id + 7., y0));
    float on = s < .16 ? .10 : .55 + .45 * s2; vec3 lamp = mix(vec3(1., .74, .46), vec3(.84, .92, 1.), step(.72, s2)); vec3 wall = mix(vec3(.34, .27, .20), vec3(.16, .19, .25), step(.5, s)); vec3 c;
    if (t == tz) { c = wall * (.45 + .55 * q.y / h); vec2 f = abs(q.xy - vec2(W * .5, h * .56)) - vec2(.62, .36); if (max(f.x, f.y) < 0.) c = mix(vec3(.05, .16, .10), vec3(.10, .20, .42), s2) * 1.5; }
    else if (t == ty) c = d.y > 0. ? vec3(.40) + 2.0 * step(abs(fract(q.x / 1.8) - .5), .16) * step(abs(q.z - 1.6), .5) : vec3(.045, .040, .036); else c = wall * (.30 + .40 * q.y / h) * (1. - .10 * q.z);
    float tp = 1.1 / d.z; if (tp < t) { vec2 m = vec2(fu, fy) + d.xy * tp; for (int i = 0; i < 3; i++) { float hx = hs(vec2(id * 3. + float(i), y0 + 5.)); if (hx < .30) continue; vec2 e = m - vec2((float(i) + .5 + (hx - .5) * .6) * W / 3., .98 + .10 * hx); float hd = length(e * vec2(1., .85)) - .115, bd = max(abs(e.x) - .23 + max(0., e.y + .28) * .5, e.y + .14); if (min(hd, bd) < 0.) c = hd < 0. ? vec3(.10, .065, .045) : mix(vec3(.03, .035, .05), vec3(.20, .20, .22), step(.7, hx)); } }
    if (fy + d.y * .7 / d.z < .72 && .7 / d.z < t) c = vec3(.050, .038, .030); return c * lamp * on * k; }`;

export class Stadium {
  group = new THREE.Group(); lamps: THREE.Vector3[] = []; private led: THREE.ShaderMaterial; screenTex: THREE.CanvasTexture; screenCtx: CanvasRenderingContext2D; private lampMat: THREE.MeshBasicMaterial; private glow: THREE.Points; private struct!: THREE.MeshStandardMaterial;
  constructor() {
    this.led = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uTex: { value: null }, uI: { value: 1.6 }, uFlash: { value: 0 }, uC: { value: new THREE.Color('#fff') } }, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vU; uniform sampler2D uTex; uniform float uT, uI, uFlash; uniform vec3 uC; void main(){ float x = -vU.x * 11. + uT * .018; vec2 uv = vec2(x, vU.y); vec3 c = textureGrad(uTex, vec2(fract(x), vU.y), dFdx(uv) * .8, dFdy(uv) * .8).rgb; vec2 px = fract(vec2(vU.x * 5280., vU.y * 36.)); float fw = fwidth(vU.x * 5280.); float g = mix(.55 + .45 * step(.22, px.x) * step(.22, px.y), .82, smoothstep(.12, .45, fw)); float jt = fract(vU.x * 264.), jf = fwidth(vU.x * 264.); g *= 1. - .45 * (1. - smoothstep(0., .012 + jf, min(jt, 1. - jt))) * (1. - smoothstep(.1, .5, jf)); vec3 f = uC * (.35 + .65 * step(.5, fract(vU.x * 44. - uT * 2.5))); c = mix(c, f, uFlash); gl_FragColor = vec4((c + .006) * uI * g, 1.); }`, side: THREE.DoubleSide });
    this.lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 9.4, 10) });
    const sc = document.createElement('canvas'); sc.width = 512; sc.height = 256; this.screenCtx = sc.getContext('2d')!; this.screenTex = new THREE.CanvasTexture(sc); this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.glow = new THREE.Points();
  }
  async build(ads: { text: string; bg: string; fg: string }[], seatA: string, seatB: string) {
    const conc = (concrete ??= await tex('concrete.webp', false, 4)), G: THREE.BufferGeometry[] = [], Y = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    const tube = (a: THREE.Vector3, b: THREE.Vector3, w: number, c: string, n = 4, out = G) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(w, w, d.length(), n, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); out.push(paint(g, c, K.Steel)); };
    const block = (w: number, h: number, d: number, r: number, a: number, y: number, c: string, k: K = K.Wall, tilt = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (tilt) g.rotateX(tilt); g.rotateY(a); const p = polar(r, a, y); g.translate(p.x, p.y, p.z); G.push(paint(g, c, k)); };
    const L = TIERS[0], U = TIERS[1], lr = L.r0 + L.rows * L.dr, lh = L.h0 + L.rows * L.dh, ur = U.r0 + U.rows * U.dr, uh = U.h0 + U.rows * U.dh;
    // --- bowl: seating steps, parapets with rail, stairs with handrails
    for (const t of TIERS) {
      const p: [number, number][] = [[t.r0 - .05, t.h0]]; for (let i = 0; i < t.rows; i++) p.push([t.r0 + (i + 1) * t.dr, t.h0 + i * t.dh], [t.r0 + (i + 1) * t.dr, t.h0 + (i + 1) * t.dh]); G.push(paint(lathe(p), '#8a8c8e', K.Tier));
      const f = t === U ? 1.75 : 1.6; G.push(paint(lathe([[t.r0 - .32, t.h0 - f], [t.r0 - .32, t.h0 + .62], [t.r0 - .05, t.h0 + .62], [t.r0 - .05, t.h0]]), '#a3a6a8')); G.push(paint(lathe([[t.r0 - .20, t.h0 + .98], [t.r0 - .16, t.h0 + 1.02], [t.r0 - .12, t.h0 + .98], [t.r0 - .20, t.h0 + .98]]), '#d5d9dc', K.Steel));
      for (let i = 0; i < 144; i++) { const a = i / 144 * Math.PI * 2; tube(polar(t.r0 - .16, a, t.h0 + .6), polar(t.r0 - .16, a, t.h0 + 1), .022, '#c6cacd', 3); }
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r1 = t.r0 + t.rows * t.dr, y1 = t.h0 + t.rows * t.dh; for (const s of [-1, 1]) tube(polar(t.r0 + .8, a + s * .0095, t.h0 + 1), polar(r1, a + s * .0095, y1 + .85), .028, '#cfd3d6', 3); }
    }
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, w = 5.2; if (isMedia(a)) continue; const y = U.h0 + 5 * U.dh, r = U.r0 + 6.4 * U.dr; block(w, 2.5, .2, U.r0 + 5.5 * U.dr, a, y + 1.2, '#08090a', K.Screen); for (const s of [-1, 1]) block(.18, 2.6, 2.2, r + .1, a + s * w / 2 / r, y + 1.2, '#7c8184'); block(w + .4, .20, 2.6, r + .1, a, y + 2.55, '#7c8184'); }
    // --- concourse under the upper deck: glazed boxes, soffit, columns
    G.push(paint(lathe([[lr, lh], [lr + 1.9, lh], [lr + 1.9, lh + .45]]), '#6d7276')); G.push(paint(lathe([[lr + 1.8, lh + .45], [lr + 1.8, lh + 2.55]]), '#1d242b', K.Room, .62, lh + .45, 2.1)); G.push(paint(lathe([[lr + 1.8, lh + 2.55], [lr + 1.2, lh + 2.55], [lr + 1.2, lh + 2.95], [U.r0 - .32, U.h0 - 1.75]]), '#7d8286'));
    for (let i = 0; i < 48; i++) { const a = (i + .5) / 48 * Math.PI * 2; block(.42, 3.2, .42, lr + .9, a, lh + 1.45, '#8d9194'); }
    // --- open gallery behind the top row: low wall, slim columns, sky beyond
    G.push(paint(lathe([[ur, uh], [ur + .15, uh + 1.7], [ur + 2.4, uh + 1.7], [ur + 2.4, uh - 8]]), '#565d65', K.Panel)); G.push(paint(lathe([[73.6, 0], [73.6, 1.45], [74, 1.5], [75.18, 1.5]]), '#262b31', K.Panel));
    // --- roof: thin shell, ribbed soffit, fascia gutter and exposed trusses
    const ri = ROOF_R, ro = ur + 6.5, hi = ROOF_H, ho = uh + 9.2, at = (r: number) => hi + (r - ri) / (ro - ri) * (ho - hi);
    G.push(paint(lathe([[ri, hi + .25], [ri + 5, hi + 1.0], [ro, ho + .5]]), '#d3d7da', K.Steel)); G.push(paint(lathe([[ro, ho], [ri + .5, hi]]), '#c3c7ca', K.Soffit)); G.push(paint(lathe([[ri + .5, hi], [ri, hi - .32], [ri - .12, hi - .30], [ri - .12, hi + .30], [ri, hi + .34]]), '#eef0f1', K.Steel)); G.push(paint(lathe([[ro, ho + .5], [ro + .3, ho - 1.2], [ro, ho - 1.2]]), '#9aa0a5', K.Steel));
    for (const r of [ri + 5, ri + 11, ri + 17]) G.push(paint(lathe([[r, at(r) - .02], [r, at(r) - .42], [r + .22, at(r) - .42], [r + .22, at(r) - .02]]), '#b5bbc0', K.Steel));
    for (let i = 0; i < 48; i++) { const a = (i + .5) / 48 * Math.PI * 2, A = polar(ro - 1, a, ho), B = polar(ri + .4, a, hi - .1), mid = (t: number, dy: number) => A.clone().lerp(B, t).add(new THREE.Vector3(0, dy, 0)); tube(polar(ur + 2.2, a, uh + 1.6), polar(ur + 2.2, a, at(ur + 2.2)), .20, '#dde1e4', 6); tube(mid(0, -1.7), mid(.62, -1.5), .11, '#cfd4d8'); tube(mid(.62, -1.5), B, .11, '#cfd4d8'); for (let k = 0; k < 4; k++) { tube(mid(k * .155, -1.7), mid(k * .155 + .0775, -.05), .06, '#c3c8cc', 3); tube(mid(k * .155 + .0775, -.05), mid(k * .155 + .155, -1.66), .06, '#c3c8cc', 3); } }
    // --- media centre behind the bowler's arm (-z end): three glazed floors between slim slabs, fins and a canopy
    const ma = .172, m0 = Math.PI - ma, m1 = Math.PI + ma, fl = 3.7, my = 13.1, mr = (f: number) => 86.4 - f * .55;
    for (let f = 0; f < 3; f++) { const y = my + f * fl, r = mr(f); G.push(paint(lathe([[94, y - .55], [r - .55, y - .55], [r - .62, y - .12], [r - .55, y], [94, y]], m0, m1, 14), '#e3e6e8', K.Steel)); G.push(paint(lathe([[r + .12, y], [r - .10, y + fl - .55]], m0 + .004, m1 - .004, 14), '#10171d', K.Room, 1.25, y, fl - .55)); for (let k = 0; k <= 16; k++) { const a = -ma + .004 + k * (ma * 2 - .008) / 16; tube(polar(r + .02, a, y), polar(r - .20, a, y + fl - .55), k % 4 ? .035 : .075, k % 4 ? '#5c646b' : '#cfd4d8', 4); } }
    { const y = my + 3 * fl, r = mr(3); G.push(paint(lathe([[95, y - .55], [r - 1.6, y - .55], [r - 1.8, y - .3], [r - 1.6, y + .1], [95, y + .55]], m0 - .012, m1 + .012, 14), '#f0f2f3', K.Steel)); for (const s of [-1, 1]) { const g = new THREE.BufferGeometry(), a = s * (ma + .003), q = [polar(mr(0) - .7, a, my - .6), polar(95, a, my - .6), polar(95, a, y), polar(mr(3) - .7, a, y)]; g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((k) => q[k].toArray()), 3)); g.computeVertexNormals(); G.push(paint(g, '#b9bfc4', K.Panel)); } for (let k = 0; k < 5; k++) tube(polar(87.6, (k - 2) * .072, lh - .5), polar(87.6, (k - 2) * .072, my - .5), .28, '#aeb3b7', 8); for (let k = 0; k < 7; k++) tube(polar(90 + (k % 3), (k - 3) * .04, y + .2), polar(90 + (k % 3), (k - 3) * .04, y + 2 + (k * 5 % 4) * .5), .03, '#777d83', 3); }
    // --- dugouts: bent canopy, back wall, seats
    for (const s of [-1, 1]) { const a = Math.PI / 2 + s * .16; block(7.4, .10, 1.9, 71.9, a, 2.25, '#dfe3e6', K.Steel, .10); block(7.4, 1.5, .08, 72.8, a, 1.5, '#1b2026', K.Panel); for (const e of [-1, 1]) block(.08, 1.35, 1.7, 71.9, a + e * .0515, 1.55, '#2a3138', K.Panel); for (let k = 0; k < 9; k++) block(.46, .5, .46, 72.2, a + (k - 4) * .0105, 1.15, seatA, K.Steel); }
    // --- sight screens: framed louvred panels on wheels
    for (const a of [0, Math.PI]) { block(14, 5.9, .10, 71.7, a, 3.35, '#0d0f11', K.Screen); for (const [w, h, x, y] of [[14.3, .16, 0, 6.35], [14.3, .16, 0, .42], [.16, 6.1, -7.08, 3.38], [.16, 6.1, 7.08, 3.38]]) block(w, h, .24, 71.6, a + x / 71.6, y, '#3a4046', K.Steel); for (const x of [-5.4, -1.8, 1.8, 5.4]) { const w = new THREE.CylinderGeometry(.2, .2, .1, 10); w.rotateZ(Math.PI / 2); w.rotateY(a); const p = polar(71.5, a + x / 71.5, .2); w.translate(p.x, p.y, p.z); G.push(paint(w, '#15181b', K.Steel)); } }
    this.struct = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, side: THREE.DoubleSide, envMapIntensity: .8 }); const seat = { value: new THREE.Color(seatA).multiplyScalar(.42) };
    this.struct.onBeforeCompile = (s) => { s.uniforms.uC = { value: conc }; s.uniforms.uSeat = seat; s.uniforms.uNightK = VENUE.uNightK; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aE; varying vec4 vE; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = aE; vW = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${STRUCT_GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>
        { gK = floor(vE.x + .5); gRough = .86; gMet = 0.; gGlow = vec3(0.); float r = length(vW.xz), a = atan(vW.x, vW.z), a2 = atan(-vW.x, -vW.z), af = min(fwidth(a), fwidth(a2)); vec2 cu = vec2(a * 24., (vW.y + r) * .22); vec2 gx = vec2(af * 24., 0.), gy = vec2(0., fwidth(cu.y)); float con = textureGrad(uC, cu, gx, gy).r, con2 = textureGrad(uC, cu * vec2(.25, .21) + .3, gx * .25, gy * .25).r; vec2 sk = standK(vW); float lf = mix(sk.x, sk.y, uNightK * .6);
          if (gK == 3.) { float s = fract(a / 6.28318 * 24.); s = min(s, 1. - s) * 6.28318 / 24. * r; float ais = 1. - smoothstep(.80, .84, s); float up = abs(normalize(cross(dFdx(vW), dFdy(vW))).y); vec3 st = diffuseColor.rgb * (.62 + con * .9); st = mix(st, vec3(.55, .42, .06), (1. - smoothstep(.05, .09, s < .84 ? fract((r - 75.5) / .92) * .92 : 9.)) * .55 * step(.5, up)); vec3 se = mix(uSeat, vec3(.10, .105, .11), step(.5, up) * .75) * (.55 + con * .8); diffuseColor.rgb = mix(se, st, ais); }
          else if (gK == 4.) { float rib = .5 + .5 * sin(a * r * 7.); diffuseColor.rgb *= (.62 + .38 * mix(.8, rib, smoothstep(.6, .15, fwidth(a2) * r * 7. / 3.))) * (.86 + .22 * con2); float bay = bar(a / 6.28318 * 48. + .5, .012); diffuseColor.rgb *= 1. - .45 * bay; gGlow = vec3(.80, .90, 1.) * diffuseColor.rgb * uNightK * .055 * exp(-(r - 90.) * .16); gRough = .7; }
          else if (gK == 5.) { diffuseColor.rgb *= .80 + .22 * con2; gRough = .48; gMet = .15; }
          else if (gK == 6.) { float j = max(bar(a / 6.28318 * 192., .010), bar(vW.y * .8, .02)); diffuseColor.rgb *= (.72 + .4 * con2) * (1. - .5 * j); gRough = .62; }
          else if (gK == 7.) { diffuseColor.rgb *= .75 + .5 * smoothstep(.1, .9, fract(vW.y * 5.)); gRough = .95; }
          else if (gK == 2.) { gRough = .10; gMet = 0.; gGlow = room(vW, normalize(vW - cameraPosition), vE.z, vE.w, 1.) * mix(.30, vE.y, uNightK) * mix(.6, 1., uNightK); float u = a * r / 1.8, fr = max(bar(u, .018), max(1. - smoothstep(.04, .08, vW.y - vE.z), 0.)); gGlow *= 1. - .9 * fr; diffuseColor.rgb = mix(vec3(.012, .016, .020), vec3(.10), fr); }
          else diffuseColor.rgb *= (.50 + con * .62 + con2 * .42) * (1. - .30 * bar(a / 6.28318 * 96., .006)) * (1. - .28 * smoothstep(.55, .85, con2) * smoothstep(.2, .8, hs(floor(cu * 3.))));
          if (gK != 2. && gK != 7. && r < 118.) diffuseColor.rgb *= lf * mix(1., .46, uNightK); }`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMet;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gGlow;').replace('#include <aomap_fragment>', '{ vec2 q = standK(vW); if (length(vW.xz) < 112.) { reflectedLight.indirectSpecular *= gK == 2. ? .8 : q.x * .5; } }'); };
    const body = new THREE.Mesh(mergeGeometries(G), this.struct); body.matrixAutoUpdate = false; body.renderOrder = 8; this.group.add(body); for (const g of G) g.dispose(); G.length = 0;
    // --- LED perimeter boards + upper ribbon
    const at0 = adTexture(ads); this.led.uniforms.uTex.value = at0; VENUE.uLed.value = at0; this.led.addEventListener('dispose', () => { at0.dispose(); if (VENUE.uLed.value === at0) VENUE.uLed.value = null; }); const strip = (r: number, y0: number, y1: number, tilt: number, seg: number) => { const g = new THREE.CylinderGeometry(r + tilt, r, y1 - y0, seg, 1, true); g.translate(0, (y0 + y1) / 2, 0); return new THREE.Mesh(g, this.led); };
    this.group.add(strip(70, .07, 1.0, .16, SEG * 2), strip(U.r0 - .40, U.h0 - 1.35, U.h0 - .35, 0, SEG));
    const bk = new THREE.Mesh(new THREE.LatheGeometry([[70.05, .0], [70.05, .07], [70.21, 1.0], [70.15, 1.05], [70.42, 1.05], [70.9, 0]].map((p) => new THREE.Vector2(p[0] + .015, p[1])), SEG * 2), new THREE.MeshStandardMaterial({ color: '#14171b', roughness: .6, side: THREE.DoubleSide })); this.group.add(bk);
    // --- rope: instanced triangular foam wedges
    const N = 208, w = new THREE.CylinderGeometry(.17, .17, 1.96, 3, 1); w.rotateZ(Math.PI / 2); w.rotateX(Math.PI / 6 + Math.PI); const rope = new THREE.InstancedMesh(w, new THREE.MeshStandardMaterial({ roughness: .7 }), N), M = new THREE.Matrix4(), q = new THREE.Quaternion(); for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; M.compose(polar(66.3, a, .085), q.setFromAxisAngle(Y, a), one); rope.setMatrixAt(i, M); rope.setColorAt(i, new THREE.Color(i % 4 < 2 ? seatA : '#f2f3f5')); } rope.computeBoundingSphere(); rope.receiveShadow = true; this.group.add(rope);
    // --- two big screens
    const fr = new THREE.MeshStandardMaterial({ color: '#0d0f12', roughness: .5 }), sm = new THREE.MeshBasicMaterial({ map: this.screenTex }); sm.color.setScalar(1.5); for (const a of [Math.PI * .78, -Math.PI * .28]) { const g = new THREE.Group(); g.position.copy(polar(89, a, 30.5)); g.rotation.y = a; const b = new THREE.Mesh(new THREE.BoxGeometry(19, 10, .8), fr), s = new THREE.Mesh(new THREE.PlaneGeometry(18, 9), sm); s.position.z = .45; g.add(b, s); this.group.add(g); }
    // --- floodlight towers, lamps instanced
    const T: THREE.BufferGeometry[] = [], lampM: THREE.Matrix4[] = [], gp: number[] = [];
    for (const a of [.72, Math.PI - .72, Math.PI + .72, -.72]) {
      const base = polar(127, a, 0), top = polar(121, a, 58); this.lamps.push(top.clone()); const rt = new THREE.Vector3(-Math.cos(a), 0, Math.sin(a));
      const leg = (o: number, o2: number) => { const A = base.clone().addScaledVector(rt, o * 2.4), B = top.clone().addScaledVector(rt, o * 1.1); A.z += o2; const d = B.clone().sub(A), g = new THREE.CylinderGeometry(.22, .4, d.length(), 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); T.push(paint(g, '#c4c9ce', K.Steel)); }; leg(-1, 1); leg(1, 1); leg(0, -2); for (let k = 1; k < 9; k++) { const w = 2.4 - 1.3 * k / 9, c = base.clone().lerp(top, k / 9), e = base.clone().lerp(top, (k + 1) / 9); tube(c.clone().addScaledVector(rt, -w), c.clone().addScaledVector(rt, w), .10, '#b9bec3', 4, T); tube(c.clone().addScaledVector(rt, -w), e.addScaledVector(rt, w * .92), .08, '#b9bec3', 4, T); }
      const fq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), top.clone().negate(), Y)); const pn = new THREE.BoxGeometry(15, 10.5, .5); pn.applyQuaternion(fq); pn.translate(top.x, top.y, top.z); T.push(paint(pn, '#30353b', K.Steel)); const fwd = top.clone().negate().normalize(), up = new THREE.Vector3(0, 1, 0).applyQuaternion(fq), ri2 = new THREE.Vector3(1, 0, 0).applyQuaternion(fq);
      for (let y = 0; y < 7; y++) for (let x = 0; x < 10; x++) { const p = top.clone().addScaledVector(ri2, (x - 4.5) * 1.42).addScaledVector(up, (y - 3) * 1.4).addScaledVector(fwd, .34); lampM.push(new THREE.Matrix4().compose(p, fq, one)); } gp.push(...top.clone().addScaledVector(fwd, 1.2).toArray());
    }
    // roof-edge light ring
    for (let i = 0; i < 120; i++) { const a = i / 120 * Math.PI * 2; if (i % 10 > 6) continue; const p = polar(ri + .5, a, hi - .62), fq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), p.clone().setY(30).negate(), Y)); lampM.push(new THREE.Matrix4().compose(p, fq, new THREE.Vector3(.62, .42, 1))); }
    const tw = new THREE.Mesh(mergeGeometries(T), this.struct); for (const g of T) g.dispose(); tw.matrixAutoUpdate = false; this.group.add(tw);
    const lg = new THREE.CircleGeometry(.52, 10), li = new THREE.InstancedMesh(lg, this.lampMat, lampM.length); this.lampMat.side = THREE.DoubleSide; lampM.forEach((m, i) => li.setMatrixAt(i, m)); li.computeBoundingSphere(); this.group.add(li);
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); this.glow = new THREE.Points(gg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uI: { value: 1 } }, vertexShader: 'void main(){ vec4 v = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * v; gl_PointSize = min(700., projectionMatrix[1][1] * 21000. / -v.z); }', fragmentShader: 'uniform float uI; void main(){ vec2 p = gl_PointCoord - .5; float r = length(p) * 2.; float g = exp(-r * r * 9.) * .55 + pow(max(0., 1. - r), 3.) * .22; g += .16 * exp(-abs(p.y) * 70.) * max(0., 1. - r); gl_FragColor = vec4(vec3(.86, .94, 1.) * g * uI, 1.); }' })); this.group.add(this.glow); void seatB;
  }
  /** frees every geometry, material and texture this ground created */
  dispose() {
    this.group.traverse((o) => { const m = o as THREE.InstancedMesh; m.geometry?.dispose(); if (m.isInstancedMesh) m.dispose(); for (const x of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) x.dispose(); });
    this.screenTex.dispose(); this.led.dispose(); this.lampMat.dispose(); concrete?.dispose(); concrete = null; this.group.clear();
  }
  setNight(n: boolean) { this.lampMat.color.setRGB(...(n ? [9, 9.4, 10] : [.55, .57, .6]) as [number, number, number]); this.glow.visible = n; this.led.uniforms.uI.value = n ? 1.9 : 1.15; VENUE.uNightK.value = n ? 1 : 0; VENUE.uLedI.value = n ? 1.3 : 0; }
  update(t: number, flash: number, color?: string) { this.led.uniforms.uT.value = t; VENUE.uLedT.value = t * .018; this.led.uniforms.uFlash.value = flash; if (color) this.led.uniforms.uC.value.set(color); }
}
function adTexture(ads: { text: string; bg: string; fg: string }[]) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 64; const x = c.getContext('2d')!, w = 2048 / ads.length; ads.forEach((a, i) => { x.fillStyle = a.bg; x.fillRect(i * w, 0, w, 64); x.fillStyle = a.fg; x.globalAlpha = .18; x.beginPath(); x.moveTo(i * w, 64); x.lineTo(i * w + 60, 0); x.lineTo(i * w + 90, 0); x.lineTo(i * w + 30, 64); x.fill(); x.globalAlpha = 1; x.font = '800 40px "Archivo Variable", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(a.text, i * w + w / 2, 34, w - 40); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
