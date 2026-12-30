import * as THREE from 'three';
import { drawnOnce, press } from '../core/press';
export const ROPE = 66, STUMP_Z = 10.06, POP_Z = STUMP_Z - 1.22, PITCH_W = 1.525;
const url = (f: string) => `${import.meta.env.BASE_URL}assets/tex/${f}`;
/** pictures whose colours are really other data stay exactly as they are */
const EXACT = /^(pitch|grass_n)\.webp$/;
export async function tex(f: string, srgb: boolean, aniso: number, repeat = true) { const t = await new THREE.TextureLoader().loadAsync(url(f)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return EXACT.test(f) ? t : press(t); }

/** Venue state shared by the ground, stands and crowd shaders. */
export const VENUE = { uNightK: { value: 1 }, uLed: { value: null as THREE.Texture | null }, uLedT: { value: 0 }, uLedI: { value: 0 }, /** colour the boards throw on the grass during a show, and how much of it */ uShow: { value: new THREE.Vector4() }, /** how the ground is mown (0 lanes, 1 diamonds, 2 rings), then the tint of its grass */ uMow: { value: new THREE.Vector4(0, 1, 1, 1) }, /** tint of the pitch, and the live grass in it */ uSoil: { value: new THREE.Vector4(1, 1, 1, 1) } };

/** One small tiling noise map (R, G broad fbm; B fine fbm; A grit) replaces dozens of hash calls per pixel and mips cleanly at distance. */
let noise: THREE.DataTexture | null = null;
export function noiseTex() {
  if (noise) return noise; const n = 256, d = new Uint8Array(n * n * 4); let s = 1234567; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const layer = (c: number, cells: number, oct: number) => { const v = new Float32Array(n * n); let amp = 1; for (let o = 0; o < oct; o++, cells *= 2, amp *= .55) { const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = rnd(); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * cells, w = y / n * cells, i = Math.floor(u), j = Math.floor(w), f = (u - i) ** 2 * (3 - 2 * (u - i)), e = (w - j) ** 2 * (3 - 2 * (w - j)), a = (p: number, q: number) => g[(q % cells) * cells + (p % cells)]; v[y * n + x] += amp * ((a(i, j) * (1 - f) + a(i + 1, j) * f) * (1 - e) + (a(i, j + 1) * (1 - f) + a(i + 1, j + 1) * f) * e); } } let lo = 1e9, hi = -1e9; for (const x of v) { lo = Math.min(lo, x); hi = Math.max(hi, x); } for (let i = 0; i < v.length; i++) d[i * 4 + c] = (v[i] - lo) / (hi - lo) * 255; };
  layer(0, 8, 5); layer(1, 8, 5); layer(2, 32, 3); layer(3, 128, 1);
  noise = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.anisotropy = 2; noise.needsUpdate = true; return noise;
}

/** turf materials are built for one mowing pattern: nothing is decided per pixel */
const turfs = new Set<THREE.Material>(); let mown = 0;
const turf = <T extends THREE.Material>(m: T) => { m.defines = { ...m.defines, MOW: mown }; turfs.add(m); m.addEventListener('dispose', () => turfs.delete(m)); return m; };
export function setMow(v: readonly [number, number, number, number]) { VENUE.uMow.value.fromArray(v); if (mown === v[0]) return; mown = v[0]; for (const m of turfs) { m.defines!.MOW = mown; m.needsUpdate = true; } }
export const FIELD_GLSL = `
uniform sampler2D uNz; uniform vec4 uMow;
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float band(float x, float w){ return smoothstep(-.045, .045, sin(x * 3.14159 / w)); }
/* mown lengthways, crossways and in rings by the rope. A stripe is light where the blades lie away from the viewer, so what shows depends on where you stand. */
float stripes(vec2 p, vec2 v, float wob){ float a = band(p.x + wob, 4.4) * 2. - 1., b = band(p.y + wob + 2.2, 5.5) * 2. - 1.; vec2 k = v / (abs(v) + .22) * 1.22; float s = -a * k.y * .92 - b * k.x * .55; float r = length(p); 
#if MOW == 2
 vec2 o = p / max(r, .01); s = (band(r + wob, 5.6) * 2. - 1.) * clamp(dot(o, v) * 2.2, -1., 1.) * .95;
#elif MOW == 1
 vec2 q = vec2(p.x + p.y, p.y - p.x) * .70711, u = vec2(v.x + v.y, v.y - v.x) * .70711; vec2 e = u / (abs(u) + .22) * 1.22; s = -(band(q.x + wob, 6.4) * 2. - 1.) * e.y * .74 - (band(q.y + wob, 6.4) * 2. - 1.) * e.x * .74;
#endif
 float ring = (band(r - 58. + wob, 2.7) * 2. - 1.) * .75 * sign(dot(p, v) + 1e-4); return mix(s, ring, smoothstep(57.8, 58., r)); }
vec3 grassTint(vec2 p, vec2 v, vec4 nb, vec4 nm){ float s = clamp(stripes(p, v, (nm.b - .5) * .22), -1., 1.); vec3 c = mix(vec3(.036, .080, .015), vec3(.080, .142, .030), .5 + .5 * s);
  c *= .74 + .52 * nb.r; c = mix(c, c * vec3(1.34, 1.10, .78), smoothstep(.50, .82, nb.g) * .75); /* drier, yellower patches */ c = mix(c, vec3(.128, .124, .040), smoothstep(.60, .92, nm.r) * .26); return c * uMow.yzw * (.86 + .28 * nm.g); }
`;
/** The ground fills most of every frame, so it skips the GGX lobes and environment reflection: Lambert for turf plus a cheap broad sheen where `specularF90` asks for it. */
const TURF_LIGHT = `#include <lights_physical_pars_fragment>
void RE_Direct_Turf(const in IncidentLight l, const in vec3 p, const in vec3 N, const in vec3 V, const in vec3 cN, const in PhysicalMaterial m, inout ReflectedLight r){ vec3 e = saturate(dot(N, l.direction)) * l.color; r.directDiffuse += e * BRDF_Lambert(m.diffuseContribution); if (m.specularF90 > .2) { vec3 h = normalize(l.direction + V); float f = 1. - saturate(dot(V, h)); f *= f; float n = saturate(dot(N, h)); n *= n; n *= n; r.directSpecular += e * m.specularF90 * (.03 + .55 * f * f * f) * n * n * .16; } }
void RE_IndirectDiffuse_Turf(const in vec3 irr, const in vec3 p, const in vec3 N, const in vec3 V, const in vec3 cN, const in PhysicalMaterial m, inout ReflectedLight r){ r.indirectDiffuse += irr * BRDF_Lambert(m.diffuseContribution); }
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_Direct RE_Direct_Turf
#define RE_IndirectDiffuse RE_IndirectDiffuse_Turf`;
/** our own names in whitewash and colour: one small picture for the whole ground */
const groundArt = () => { const t = drawnOnce(paintArt()); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
function paintArt() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d')!; x.textAlign = 'center'; x.textBaseline = 'middle'; const line = (t: string, cx: number, y: number, w: number, px: number, col: string) => { x.font = `850 ${px}px "Archivo Variable", Arial`; const k = Math.min(1.6, w / x.measureText(t).width); x.save(); x.translate(cx, y); x.scale(k, 1); x.fillStyle = col; x.fillText(t, 0, 0); x.restore(); };
  line('COVER', 256, 74, 440, 118, '#f4f6f2'); line('DRIVE', 256, 180, 440, 118, '#ffc62e'); x.fillStyle = '#f4f6f2'; x.beginPath(); x.roundRect(536, 14, 464, 228, 26); x.fill(); x.fillStyle = '#c8202c'; x.beginPath(); x.roundRect(548, 26, 440, 204, 18); x.fill(); line('KESTREL', 768, 92, 390, 92, '#ffffff'); line('BATS', 768, 178, 250, 84, '#ffffff');
  return c;
}
/** Outfield, square, pitch and every painted line in one draw call. */
export async function buildField(aniso: number) {
  const [g, gn, p, pn] = await Promise.all([tex('grass.webp', true, aniso), tex('grass_n.webp', false, 2), tex('pitch.webp', false, aniso), tex('pitch_n.webp', false, 2)]);
  const geo = new THREE.CircleGeometry(78, 72); geo.rotateX(-Math.PI / 2);
  const m = turf(new THREE.MeshStandardMaterial({ map: g, roughness: .9, envMapIntensity: .6 }));
  const u = { uGn: { value: gn }, uP: { value: p }, uPn: { value: pn }, uNz: { value: noiseTex() }, uWear: { value: .35 }, uWet: { value: 0 }, uLed: VENUE.uLed, uLedT: VENUE.uLedT, uLedI: VENUE.uLedI, uShow: VENUE.uShow, uMow: VENUE.uMow, uSoil: VENUE.uSoil, uArt: { value: groundArt() } }; m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform sampler2D uGn, uP, uPn, uLed, uArt; uniform float uWear, uWet, uLedT, uLedI; uniform vec4 uShow, uSoil; float gR, gPitch, gSpec; vec3 gN; ${FIELD_GLSL}
      float cov(float d, float f){ return clamp(.5 - d / max(f, 1e-4), 0., 1.); }
      float box(vec2 p, vec2 b){ vec2 q = abs(p) - b; return max(q.x, q.y); }
      /* wide shrinkage cracks: distance to the nearest cell border */
      float crack(vec2 p){ vec2 n = floor(p), f = fract(p), mr = vec2(0.); float a = 9., b = 9.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), r = g + vec2(h21(n + g), h21(n + g + 37.)) * .86 - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return sqrt(b) - sqrt(a); }
      float scuff(vec2 p, vec2 c, vec2 r, float n){ vec2 q = (p - c) / r; return smoothstep(1.15, .25, dot(q, q) + (n - .5) * 1.5); }`)
      .replace('#include <map_fragment>', `
        vec2 P = vW.xz; vec3 V = cameraPosition - vW; float dist = length(V); vec2 vd = normalize(V.xz + 1e-4); vec2 dX = dFdx(P), dY = dFdy(P), pw = abs(dX) + abs(dY); float fw = max(pw.x, pw.y);
        vec4 nb = texture2D(uNz, P * .0121), nm = texture2D(uNz, P * .083 + .37), nf = texture2D(uNz, P * .61), ng = vec4(.5); if (abs(P.x) < 2. && abs(P.y) < 12.) ng = textureGrad(uNz, P * 3.1, dX * 3.1, dY * 3.1);
        // turf photo laid at two angles in noise-shaped patches: no visible repeat, one fetch
        vec2 ga = P * .62, gb = mat2(.80, .60, -.60, .80) * P * .47 + .31; float gm = nm.b + (nf.b - .5) * .3; vec3 avg = textureLod(map, vec2(.5), 10.).rgb; vec3 t1 = vec3(1.); if (fw < .30) t1 = textureGrad(map, gm < .5 ? ga : gb, dX * .41, dY * .41).rgb / avg; float mid = .72 + .56 * nm.b;
        float near = smoothstep(70., 5., dist); vec3 det = pow(max(t1, vec3(.02)), vec3(mix(1.35, 1.12, near))); vec3 gr = grassTint(P, vd, nb, nm) * mix(vec3(1.), det, .30 + .55 * near) * mix(1., mid * mid, .34) * (.80 + .40 * nf.b);
        float sq = 1. - smoothstep(-.12, .12, box(P, vec2(13.2, 13.4)) + (nf.r - .5) * .5); gr = mix(gr, gr * vec3(1.26, 1.13, .98), sq);
        float strip = 0.; for (int i = -2; i <= 2; i++) { if (i == 0) continue; float x = P.x - float(i) * 4.4; float st = 1. - smoothstep(-.07, .07, box(vec2(x, P.y), vec2(1.45, 10.8)) + (nf.b - .5) * .30); float k = h21(vec2(float(i), 3.)); strip = max(strip, st * (.34 + .42 * k)); }
        vec4 ps = vec4(.5, 0., .5, 1.); if (abs(P.x) < 11.2 && abs(P.y) < 12.) ps = textureGrad(uP, P * .55, dX * .55, dY * .55); vec3 grit = vec3(ps.r * 2.);
        gr = mix(gr, vec3(.205, .165, .088) * (.55 + .5 * nf.r + .3 * nf.b) * grit.r, strip * (.55 + .45 * smoothstep(.3, .7, nf.g)));
        // names painted on the turf either side of the run-ups, drawn out lengthways so that they stand up from the far end
        float ay = abs(P.y); if (ay > 18.2 && ay < 34.2 && abs(P.x) > 4.6 && abs(P.x) < 16.4) { vec2 q = vec2(P.y < 0. ? P.x : -P.x, ay); vec2 t = vec2((abs(q.x) - 4.6) / 11.8, (ay - 18.2) / 16.); if (q.x < 0.) t.x = 1. - t.x; vec2 a = vec2(t.x * .5 + (q.x < 0. ? 0. : .5), t.y); vec4 art = textureGrad(uArt, a, dX * vec2(.0424, .0625), dY * vec2(.0424, .0625)); gr = mix(gr, art.rgb * (.62 + .30 * nf.b + .22 * det.g), art.a * (.80 - .30 * smoothstep(.45, .9, nf.g))); }
        // match pitch
        float az = abs(P.y); vec2 E = vec2(P.x * sign(P.y), az); float pd = box(P, vec2(1.525, 11.5)) + (nf.b - .5) * .05 + (ng.b - .5) * .035; gPitch = cov(pd, max(fw, .022)); vec3 c = gr; float w = 0., fresh = 0., rel = 0.;
        if (gPitch > .001 || abs(E.x) < 1.9 && az < 11.4) {
          vec4 pl = vec4(.5, 0., .5, 1.); if (fw < .05) pl = textureGrad(uP, P.yx * .21 + .4, dX.yx * .21, dY.yx * .21); float roll = texture2D(uNz, vec2(P.x * .9, P.y * .035)).b, wear = .55 + uWear * 1.2;
          vec3 soil = mix(vec3(.226, .176, .100), vec3(.392, .326, .205), clamp(.12 + .80 * nm.r * .5 + .55 * nf.r + (roll - .5) * .55, 0., 1.)); soil *= mix(1., grit.r, .75) * (.93 + .14 * ng.b) * uSoil.rgb;
          soil = mix(soil, vec3(.180, .176, .062), min(.8, smoothstep(.50 - .12 * max(0., uSoil.w - 1.), .80, nf.g * .7 + nm.g * .4) * .34 * uSoil.w) * (1. - .6 * smoothstep(7., 9., az))); // live grass left in the surface
          // fine photographed cracks plus wide shrinkage cracks, widest on a good length
          float dry = smoothstep(.30, .62, nm.g * .6 + nf.r * .4), cr = fw < .07 ? crack(P * vec2(3.1, 2.5) + (nf.rg - .5) * .9) : 1., cw = .006 + .018 * dry, ca = max(fw * 3.0, .010); float big = clamp(1. - (cr - cw) / ca, 0., 1.) * min(1., cw * 2.4 / ca + .12) * smoothstep(.25, .75, dry); float fine = ps.g * (.35 + .65 * dry) + pl.g * .35; soil *= 1. - .60 * big; soil *= 1. - .62 * clamp(fine, 0., 1.);
          // wear: guard marks and drag at the popping crease, landing holes, follow-through scars off the straight, ball marks on a length
          float n1 = nf.b * .6 + ng.b * .4; float ft = max(max(scuff(E, vec2(-.34, 9.00), vec2(.30, .42), n1), scuff(E, vec2(.10, 8.72), vec2(.42, .26), n1) * .8), max(scuff(E, vec2(-.62, 8.62), vec2(.24, .50), n1), scuff(E, vec2(.66, 8.75), vec2(.26, .46), n1) * .8)); ft = max(ft, max(scuff(E, vec2(-.78, 6.9), vec2(.24, .85), n1), scuff(E, vec2(.82, 6.4), vec2(.22, .75), n1)) * .75); ft = max(ft, scuff(E, vec2(0., 9.75), vec2(.85, .24), n1) * .5);
          rel = ft * wear; soil = mix(soil, mix(vec3(.170, .112, .058), vec3(.46, .37, .245), smoothstep(.35, .62, ng.b * .6 + ps.r * .5)), clamp(rel * .80, 0., .85));
          vec2 bc = floor(P / .34), bf = (fract(P / .34) - .25 - .5 * vec2(h21(bc), h21(bc + 9.))) * .34; float len = smoothstep(2.6, .4, abs(az - 5.4)) * smoothstep(1.1, .3, abs(P.x)); float bm = step(h21(bc + 21.), .30 * len) * cov(length(bf * vec2(1., .62)) - .026, .012); soil *= 1. - .30 * bm * wear;
          c = mix(gr, soil, gPitch);
          // creases, 5 cm whitewash laid over the roughness of the clay
          float f = max(fw, .003), wob = (ng.b - .5) * .010, hw = .0265; float x = abs(P.x); w = max(cov(box(vec2(P.x, az - 10.06), vec2(1.345, hw)) + wob, f), max(cov(box(vec2(P.x, az - 8.84), vec2(1.86, hw)) + wob, f), cov(box(vec2(x - 1.32, az - 10.04), vec2(hw, 1.226)) + wob, f)));
          float sc = ft * .75 + .25 * smoothstep(8.4, 9.2, az); w *= 1. - .62 * smoothstep(.55, .95, sc * .8 + n1 * .42) - .45 * ps.g; w *= .90 + .10 * ps.r; c = mix(c, vec3(.88, .88, .85) * (.92 + .16 * (ps.r - .5)), clamp(w, 0., 1.));
          fresh = roll;
        }
        // 30-yard circle, dashed
        float zc = clamp(P.y, -10.06, 10.06), rc = length(P - vec2(0., zc)) - 27.43, sa = az < 10.06 ? P.y : atan(P.x, az - 10.06) * 27.43; float cf = max(fwidth(rc), .004); float ci = cov(abs(rc) - .055 + (nf.b - .5) * .02, cf) * min(1., .11 / cf + .25) * step(.42, fract(sa / 2.2)); c = mix(c, vec3(.74, .77, .70), ci * (.72 + .28 * nf.b));
        c *= 1. - .45 * smoothstep(66.6, 69.8, length(P));
        gR = mix(.86, mix(.80 - .14 * fresh, .95, rel), gPitch); gSpec = mix(.32, .60, gPitch); diffuseColor.rgb = c;
        float k = smoothstep(26., 2., dist); gN = vec3(0., 1., 0.); if (k > .01) { vec3 a = vec3(0., 0., 1.), b = a; if (gPitch < .99) a = textureGrad(uGn, gm < .5 ? ga : gb, dX * .62, dY * .62).xyz * 2. - 1.; if (gPitch > .01) b = textureGrad(uPn, P * .55, dX * .55, dY * .55).xyz * 2. - 1.; vec2 sl = mix(a.xy * 1.25, b.xy * 1.5 + vec2(ng.r - .5, ng.g - .5) * rel * 1.6, gPitch) * (1. - .7 * w); gN = normalize(vec3(sl.x * k, 1., -sl.y * k)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);')
      .replace('#include <lights_physical_pars_fragment>', TURF_LIGHT).replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = gPitch > .01 ? gSpec * (1.2 - gR) * 2. : 0.;')
      .replace('#include <emissivemap_fragment>', `if (uLedI > 0.) { float r = length(P); if (r > 58.) { float a = atan(P.x, P.y) / 6.28318; vec3 l = textureLod(uLed, vec2(fract(-(a < 0. ? a + 1. : a) * 11. + uLedT), .5), 3.5).rgb; l = mix(l, uShow.rgb * 1.5, uShow.a); totalEmissiveRadiance += l * uLedI * (diffuseColor.rgb * 1.8 + .012) * exp(-(69.9 - min(r, 69.9)) * .42); } }`);
  };
  const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = 5; return mesh; // drawn after players and blades so hidden turf is never shaded
}

/** Short grass blades, GPU-instanced and wrapped around the camera so a small buffer covers the whole ground. */
export class Grass {
  mesh: THREE.InstancedMesh; private u = { uC: { value: new THREE.Vector2() }, uT: { value: 0 }, uR: { value: 9 }, uNz: { value: noiseTex() }, uMow: VENUE.uMow }; private d = new THREE.Vector3();
  constructor(count: number, radius = 8.5) {
    this.u.uR.value = radius; const g = new THREE.BufferGeometry(), v: number[] = [], id: number[] = [], side: number[] = [];
    for (let b = 0; b < 6; b++) { const a = b * 2.4 + .3, rr = .012 + .020 * ((b * .618) % 1), x = Math.cos(a) * rr, z = Math.sin(a) * rr, h = .017 + ((b * 5) % 6) * .0026, c = Math.cos(a * 1.7), s = Math.sin(a * 1.7), w = .0017, l = .007 + (b % 3) * .003, o = v.length / 3; v.push(x, 0, z, x, 0, z, x + s * l, h, z - c * l); side.push(-c * w, -s * w, c * w, s * w, 0, 0); id.push(o, o + 1, o + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(side, 2)); g.setIndex(id); g.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const off = new Float32Array(count * 3); for (let i = 0; i < count; i++) { off[i * 3] = Math.random(); off[i * 3 + 1] = Math.random(); off[i * 3 + 2] = Math.random(); } g.setAttribute('aO', new THREE.InstancedBufferAttribute(off, 3));
    const m = turf(new THREE.MeshStandardMaterial({ roughness: .8, side: THREE.DoubleSide, envMapIntensity: .5 }));
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.u);
      // blades widen with distance so a sparse buffer still reads as closed turf, and lie along the mowing direction
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aO; attribute vec2 aS; uniform vec2 uC; uniform float uT, uR; varying vec2 vP; varying float vH, vV;').replace('#include <begin_vertex>', `vec2 cell = uC + (fract(aO.xy - uC / (2. * uR)) - .5) * 2. * uR; float cd = distance(cell, cameraPosition.xz); float ro = aO.z * 6.283; mat2 rm = mat2(cos(ro), -sin(ro), sin(ro), cos(ro)); vec3 transformed = position; transformed.xz = rm * (transformed.xz + aS * (.8 + cd * .16));
        float onP = max(abs(cell.x) - 1.60, abs(cell.y) - 11.62); float k = smoothstep(uR, uR * .62, distance(cell, uC)) * smoothstep(-.02, .10, onP + (fract(aO.z * 37.) - .5) * .12) * step(length(cell), 65.8); float a = sin(cell.x * .71400) > 0. ? 1. : -1.; transformed *= (.62 + aO.z * .62) * k; transformed.z += a * position.y * .34; transformed.x += sin(uT * 1.6 + cell.x * .7 + cell.y) * position.y * .10; vH = position.y / .030; vV = fract(aO.z * 91.7); transformed.xz += cell; vP = cell;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vP; varying float vH, vV; ${FIELD_GLSL}`).replace('#include <map_fragment>', `vec4 nb = texture2D(uNz, vP * .0121), nm = texture2D(uNz, vP * .083 + .37); vec3 gc = grassTint(vP, normalize(cameraPosition.xz - vP + 1e-4), nb, nm); float sq = 1. - smoothstep(-.12, .12, max(abs(vP.x) - 13.2, abs(vP.y) - 13.4)); gc *= mix(vec3(1.), vec3(1.26, 1.13, .98), sq);
        gc = mix(gc, vec3(.17, .15, .055), step(.90, vV) * .65); diffuseColor.rgb = gc * mix(.42, 1.62, clamp(vH, 0., 1.)) * (.72 + .56 * vV);`).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);')
        .replace('#include <lights_physical_pars_fragment>', TURF_LIGHT).replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = 0.;'); };
    this.mesh = new THREE.InstancedMesh(g, m, count); const M = new THREE.Matrix4(); for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, M); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 4;
  }
  update(cam: THREE.Camera, t: number) { const y = cam.position.y; this.mesh.visible = y < 6; if (!this.mesh.visible) return; const d = cam.getWorldDirection(this.d); const f = this.u.uR.value * .72 + y * .5; const l = Math.hypot(d.x, d.z) || 1; this.u.uC.value.set(cam.position.x + d.x / l * f, cam.position.z + d.z / l * f); this.u.uT.value = t; }
}

/**
 * Soft contact occlusion under feet, bats and the ball: one instanced draw for everything.
 * Per frame: `begin()`, then `add(x, z, halfWidth, halfLength, yaw, strength)` for each contact, then `end()`. Nothing is allocated.
 */
export class ContactShadows {
  mesh: THREE.InstancedMesh; private n = 0; private a: Float32Array; private k: THREE.InstancedBufferAttribute;
  constructor(readonly max = 96) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); this.k = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; g.setAttribute('aK', this.k);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'attribute float aK; varying vec2 vU; varying float vK; void main(){ vU = position.xz; vK = aK; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vU; varying float vK; void main(){ float r = dot(vU, vU); if (r > 1.) discard; float f = 1. - r; gl_FragColor = vec4(.006, .008, .004, f * f * (.55 + .45 * f) * vK); }' });
    this.mesh = new THREE.InstancedMesh(g, m, max); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 60; this.a = this.mesh.instanceMatrix.array as Float32Array; for (let i = 0; i < max; i++) { this.a[i * 16 + 5] = 1; this.a[i * 16 + 13] = .006; this.a[i * 16 + 15] = 1; }
  }
  begin() { this.n = 0; }
  add(x: number, z: number, rx: number, rz: number, yaw = 0, strength = .7) { if (this.n >= this.max || strength <= .01) return; const o = this.n * 16, c = Math.cos(yaw), s = Math.sin(yaw), a = this.a; a[o] = c * rx; a[o + 2] = -s * rx; a[o + 8] = s * rz; a[o + 10] = c * rz; a[o + 12] = x; a[o + 14] = z; (this.k.array as Float32Array)[this.n++] = strength; }
  /** a contact that fades and spreads as the thing lifts off the ground */
  lifted(x: number, y: number, z: number, r: number, yaw = 0, aspect = 1, strength = .75) { const h = Math.max(0, y), f = Math.max(0, 1 - h / (r * 5)); this.add(x, z, r * (1 + h * 1.2), r * aspect * (1 + h * 1.2), yaw, strength * f * f); }
  end() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; this.mesh.instanceMatrix.needsUpdate = true; this.k.needsUpdate = true; }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}

/** Stumps with LED bails, at both ends. `hit` knocks them over. */
export class Wicket {
  group = new THREE.Group(); private stumps: THREE.Mesh[] = []; private bails: THREE.Mesh[] = []; private v: { r: THREE.Vector3; p: THREE.Vector3; w: THREE.Vector3 }[] = []; broken = false; private led: THREE.MeshStandardMaterial; private t = 0;
  constructor(public z: number, brand: THREE.Texture) {
    const m = new THREE.MeshStandardMaterial({ map: brand, roughness: .4 }); this.led = new THREE.MeshStandardMaterial({ color: '#e9b23a', roughness: .38, emissive: '#ff2413', emissiveIntensity: 0 });
    const g = stumpGeometry(); for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(g, m); s.castShadow = true; this.stumps.push(s); this.group.add(s); } const bg = bailGeometry(); for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(bg, this.led); b.castShadow = true; this.bails.push(b); this.group.add(b); } this.reset();
  }
  reset() { this.broken = false; this.led.emissiveIntensity = 0; this.t = 0; this.v = []; this.stumps.forEach((s, i) => { s.position.set((i - 1) * .0965, .355, this.z); s.rotation.set(0, 0, 0); }); this.bails.forEach((b, i) => { b.position.set((i - .5) * .0965, .7265, this.z); b.rotation.set(0, 0, 0); }); }
  hit(x: number, vx: number, vz: number) { if (this.broken) return; this.broken = true; const R = () => Math.random() - .5, k = Math.min(1, Math.hypot(vx, vz) / 30);
    this.stumps.forEach((_, i) => { const near = Math.max(0, 1 - Math.abs((i - 1) * .0965 - x) / .13); this.v.push({ r: new THREE.Vector3((vz * .22 * near + R()) * (.4 + k), R(), -(vx * .1 + R() * .6) * near), p: new THREE.Vector3(vx * .12 * near, near * 1.3 * k, vz * .16 * near), w: new THREE.Vector3(near, 0, 0) }); });
    this.bails.forEach(() => this.v.push({ r: new THREE.Vector3(R() * 30, R() * 30, R() * 30), p: new THREE.Vector3(R() * 1.6 + vx * .1, 2 + Math.random() * 1.8, vz * (.1 + Math.random() * .12)), w: new THREE.Vector3(1, 0, 0) })); }
  update(dt: number) { if (!this.broken) return; this.t += dt; this.led.emissiveIntensity = this.t < 4 ? (Math.sin(this.t * 26) > -.3 ? 6 : 1) : 0;
    this.v.forEach((v, i) => { const o = i < 3 ? this.stumps[i] : this.bails[i - 3], stump = i < 3; if (stump && v.w.x < .05) { o.rotation.x += v.r.x * .02 * Math.exp(-this.t * 6); return; } if (o.position.y > (stump ? .03 : .01) || v.p.y > 0) { v.p.y -= 9.8 * dt; o.position.addScaledVector(v.p, dt); o.rotation.x += v.r.x * dt; o.rotation.y += v.r.y * dt; o.rotation.z += v.r.z * dt; } const fl = stump ? .02 + .345 * Math.abs(Math.cos(o.rotation.x)) * Math.abs(Math.cos(o.rotation.z)) : .01; if (o.position.y < fl) { o.position.y = fl; v.p.y *= -.25; v.p.x *= .6; v.p.z *= .6; v.r.multiplyScalar(.6); if (stump) { const tg = Math.sign(o.rotation.x || 1) * Math.PI / 2; o.rotation.x += (tg - o.rotation.x) * Math.min(1, dt * 8); } } }); }
  snapshot(o: Float32Array, at: number) { let k = at; for (const m of [...this.stumps, ...this.bails]) { o[k++] = m.position.x; o[k++] = m.position.y; o[k++] = m.position.z; o[k++] = m.quaternion.x; o[k++] = m.quaternion.y; o[k++] = m.quaternion.z; o[k++] = m.quaternion.w; } return k; }
  restore(o: Float32Array, at: number) { let k = at; for (const m of [...this.stumps, ...this.bails]) { m.position.set(o[k], o[k + 1], o[k + 2]); m.quaternion.set(o[k + 3], o[k + 4], o[k + 5], o[k + 6]); k += 7; } return k; }
}

/** turned stump: flat grooved top, slight taper, map runs up the shaft */
function stumpGeometry() { const g = new THREE.LatheGeometry([[0, -.355], [.0188, -.355], [.0190, -.10], [.0190, .345], [.0178, .3535], [.0110, .355], [.0100, .349], [0, .349]].map((p) => new THREE.Vector2(p[0], p[1])), 16); const p = g.getAttribute('position'), u = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) u.setY(i, (p.getY(i) + .355) / .71); return g; }
/** barrel in the middle, thin spigots resting in the grooves; lies along x */
function bailGeometry() { const g = new THREE.LatheGeometry([[0, -.0545], [.0062, -.0535], [.0062, -.034], [.0098, -.030], [.0112, -.012], [.0112, .012], [.0098, .030], [.0062, .034], [.0062, .0535], [0, .0545]].map((p) => new THREE.Vector2(p[0], p[1])), 10); g.rotateZ(Math.PI / 2); return g; }
