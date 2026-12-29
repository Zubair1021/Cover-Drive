import * as THREE from 'three';
export interface KitColors { primary: string; secondary: string; accent: string; trouser: string; pads: string; pattern: number }

const RESTV = '#include <common>\nattribute vec4 aCol; varying vec3 vRest; varying vec3 vRestN; varying vec3 vCol; varying float vMat;';
const RESTB = '#include <skinning_vertex>\nvRest = (bindMatrix * vec4(position, 1.)).xyz; vRestN = normal; vCol = aCol.rgb / 255.; vMat = aCol.a;';
// Interpolated normals can cancel to zero and MSAA extrapolates varyings past triangle edges, so every normalize/pow is guarded: one NaN pixel becomes a bloom halo.
const SAFE_N = `vec3 vNs = vNormal; float vNl = dot(vNs, vNs); if (!(vNl > 1e-6)) { vNs = vViewPosition; }
#define vNormal vNs
#include <normal_fragment_begin>
#undef vNormal`;
const SAFE_OUT = `if (!(dot(outgoingLight, vec3(1.)) < 1e4) || !(dot(outgoingLight, vec3(1.)) >= 0.)) outgoingLight = diffuseColor.rgb * .35;
#include <opaque_fragment>`;
const guard = (s: string) => s.replace('#include <normal_fragment_begin>', SAFE_N).replace('#include <opaque_fragment>', SAFE_OUT);
const NOISE = `float pp(float x, float e) { return pow(max(x, 1e-5), e); } vec3 pp(vec3 x, float e) { return pow(max(x, vec3(1e-5)), vec3(e)); }
`;

/** Skin: bump from the albedo itself (no extra texture), red-shifted terminator, oily T-zone. */
export function skinMaterial(map: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: .7, metalness: 0, envMapIntensity: .7 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvRest = (bindMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace('#include <normal_fragment_maps>', `
        { vec2 tx = 1. / vec2(textureSize(map, 0)); float fw = length(fwidth(vMapUv)) * float(textureSize(map, 0).x);
          float k = smoothstep(3.5, .6, fw); if (k > .01 && vMapUv.y < .88) {
          float l0 = dot(texture2D(map, vMapUv).rgb, vec3(.2, .7, .1)), lx = dot(texture2D(map, vMapUv + vec2(tx.x * 1.2, 0.)).rgb, vec3(.2, .7, .1)), ly = dot(texture2D(map, vMapUv + vec2(0., tx.y * 1.2)).rgb, vec3(.2, .7, .1));
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 dux = dFdx(vMapUv), duy = dFdy(vMapUv); float det = dux.x * duy.y - dux.y * duy.x;
          vec3 T = (px * duy.y - py * dux.y) * sign(det), Bt = (py * dux.x - px * duy.x) * sign(det); T = normalize(T + 1e-9); Bt = normalize(Bt + 1e-9);
          normal = normalize(normal - (T * (lx - l0) + Bt * (ly - l0)) * 3.2 * k / (l0 + .12) + vec3(0., 0., 1e-5)); } }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness; { float lum = dot(diffuseColor.rgb, vec3(.3, .6, .1)); roughnessFactor = mix(.72, .60, smoothstep(.02, .30, lum)); if (vMapUv.x > .624 && vMapUv.x < .755 && vMapUv.y > .871) roughnessFactor = .08; }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float l = dot(reflectedLight.directDiffuse, vec3(.33)); vec3 b = diffuseColor.rgb; reflectedLight.directDiffuse += b * vec3(.050, .012, .006) * smoothstep(0., .12, l) * (1. - smoothstep(.12, .6, l)) * 3.; float f = pow(max(1. - saturate(dot(geometryNormal, geometryViewDir)), 1e-4), 3.); reflectedLight.indirectDiffuse *= 1. + f * .35; }`);
    s.fragmentShader = guard(s.fragmentShader);
  };
  m.customProgramCacheKey = () => 'skin2'; return m;
}

export function hairMaterial(map: THREE.Texture, color: readonly number[]) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: .55, metalness: 0, side: THREE.DoubleSide, alphaTest: .3, alphaToCoverage: true, envMapIntensity: .55 });
  m.color.setRGB(color[0], color[1], color[2]);
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'vec4 hx = texture2D(map, vMapUv); diffuseColor.rgb *= .22 + 1.35 * hx.r * hx.r; diffuseColor.a *= hx.a;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.82, .56, hx.r);'); s.fragmentShader = guard(s.fragmentShader); };
  m.customProgramCacheKey = () => 'hair2'; return m;
}

/** Kit + gear. One program for every player; colours, pattern and shirt print are per-material uniforms. */
export function kitMaterial(map: THREE.Texture, normalMap: THREE.Texture, print: THREE.Texture | null, k: KitColors, cell: [number, number, number, number], front: [number, number, number, number]) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: .8, metalness: 0, normalScale: new THREE.Vector2(1, 1), envMapIntensity: .9 });
  const col = (c: string) => ({ value: new THREE.Color(c) });
  const u = { uP: col(k.primary), uS: col(k.secondary), uA: col(k.accent), uT: col(k.trouser), uPad: col(k.pads), uPat: { value: k.pattern }, uPrint: { value: print }, uCell: { value: new THREE.Vector4(...cell) }, uFront: { value: new THREE.Vector4(...front) }, uDirt: { value: 0 } };
  m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', RESTV).replace('#include <skinning_vertex>', RESTB);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying vec3 vRestN; varying vec3 vCol; varying float vMat; uniform vec3 uP, uS, uA, uT, uPad; uniform float uPat, uDirt; uniform sampler2D uPrint; uniform vec4 uCell, uFront; ${NOISE}
      float gRough, gMetal, gFab;
      // a leaf with a curved stem: x along it, y across, 1 inside a leaflet
      float leaf(vec2 q, float len, float n) { float u = q.x / len; q.y += .10 * len * u * u; float w = .34 * len * sin(3.1416 * clamp(u * .92 + .06, 0., 1.)) * (1. - u * .45); float a = abs(q.y); float f = fract(q.x / len * n - a / len * n * .75); return step(0., u) * step(u, 1.) * step(a, w) * max(step(a, .012 * len), step(.30, f) * step(f, .92)); }
      vec2 turn(vec2 q, float a) { return vec2(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a)); }
      vec3 shirt(vec3 p, float side) {
        float a = atan(p.x, p.z + .01), m = 0.; vec3 c = uP;
        if (uPat < .5) { m = smoothstep(.115, .125, abs(p.x) - max(0., p.y - 1.25) * .9) * step(p.y, 1.36); c = mix(uP, uS, m); }
        else if (uPat < 1.5) { float y = p.y - .10 * abs(p.x) / .2; c = mix(uP, uS, smoothstep(1.355, 1.36, y)); c = mix(c, uA, smoothstep(1.335, 1.337, y) * (1. - smoothstep(1.352, 1.354, y))); }
        else if (uPat < 2.5) { float d = p.y + p.x * side * .7; float g = smoothstep(1.28, .98, p.y); c = mix(uP, uS, g * .85 * step(.5, fract(d * 26. )) ); }
        else if (uPat < 3.5) { float ch = p.y - abs(p.x) * .55; float b = floor((ch - .9) * 14.); c = mix(uP, uS, step(.35, fract((ch - .9) * 14.)) * smoothstep(7., 0., b) * .9); }
        else if (uPat < 4.5) { c = mix(uP * .86, uS, step(.5, fract(p.x * 21.)) * smoothstep(.90, 1.30, p.y) * .8); c = mix(c, uA, smoothstep(.142, .146, abs(p.x) - max(0., p.y - 1.22) * .9) * step(p.y, 1.32)); }
        else if (uPat < 5.5) { float y = p.y + p.x * side * .42; c = mix(uP, uS, smoothstep(1.262, 1.265, y)); c = mix(c, vec3(.92), smoothstep(1.240, 1.243, y) * (1. - smoothstep(1.252, 1.255, y))); c = mix(c, uP * .72, step(y, 1.23) * step(.62, fract(y * 17.)) * smoothstep(1.24, .95, y)); }
        else if (uPat < 6.5) { float d = p.y + p.x * side * .85, k = floor(d * 11.); c = mix(uP, uS, clamp((1.30 - p.y) * 1.5, 0., .85) * step(.42, fract(d * 11.))); c = mix(c, uP * 1.35 + .03, step(.90, fract(d * 11.)) * step(1.05, p.y) * .7); c *= 1. - .10 * mod(k, 2.); }
        else if (uPat < 7.5) { float z = abs(fract(p.x * 9.) - .5) * .07, b = (p.y + z - .92) * 9.; c = mix(uS, uP, clamp(floor(b) / 4., 0., 1.)); c = mix(c, uA, smoothstep(.146, .150, abs(p.x) - max(0., p.y - 1.22) * .9) * step(p.y, 1.32)); }
        else if (uPat < 8.5) { vec2 q = vec2(p.x * side, p.y); float l = max(leaf(turn(q - vec2(-.15, .93), 1.02), .46, 13.), leaf(turn(q - vec2(.02, .90), .92), .30, 10.) * .6); c = mix(uP, uS, l * .85); }
        else if (uPat < 9.5) { vec2 q = vec2(p.x * side, p.y); float l = max(max(leaf(turn(q - vec2(-.17, .95), 1.25), .34, 9.), leaf(turn(q - vec2(-.17, .95), .55), .36, 9.)), max(leaf(turn(q - vec2(.18, 1.12), 2.35), .30, 8.), leaf(turn(q - vec2(.16, .92), 1.95), .28, 8.))); c = mix(uP, uS, l * .34); c = mix(c, uA, smoothstep(.150, .153, abs(p.x) - max(0., p.y - 1.22) * .9) * step(p.y, 1.32)); }
        else if (uPat < 10.5) { vec2 g = vec2(p.x * 9. + p.y * 5., p.y * 10.), f = fract(g); float h = fract(sin(dot(floor(g) + step(1., f.x + f.y) * .5, vec2(12.99, 78.23))) * 4375.5); c = mix(uP, uS, h * .45); c = mix(c, uP * 1.35, step(.86, h) * .6); c = mix(c, uS, smoothstep(.186, .190, abs(p.x)) * step(1.14, p.y)); c = mix(c, uA, smoothstep(.180, .182, abs(p.x)) * (1. - smoothstep(.186, .188, abs(p.x))) * step(1.14, p.y)); }
        else { c = mix(uP, uS, .75 * step(.90, fract(p.x * 18. + .5))); }
        return c; }`)
      .replace('#include <map_fragment>', `
        vec3 tx = texture2D(map, vMapUv).rgb, vc = clamp(vCol, 0., 1.); int mt = int(vMat + .5); vec3 c = vec3(1.); gRough = .84; gMetal = 0.; gFab = 0.; tx.gb = smoothstep(.35, .65, tx.gb); float white = tx.g * tx.b;
        if (mt == 0) { float bk = vRestN.z < 0. ? 1. : 0.; c = shirt(vRest, bk > .5 ? -1. : 1.); c = mix(mix(c, uS, tx.b), uA, tx.g); c = mix(c, vec3(.86), white);
          vec2 q = bk > .5 ? vec2(.5 - vRest.x / .30, (vRest.y - 1.085) / .33) : vec2(.5 + vRest.x / .27, (vRest.y - 1.155) / .135);
          if (all(greaterThan(q, vec2(.01))) && all(lessThan(q, vec2(.99))) && abs(vRestN.z) > .25) { vec4 r = bk > .5 ? uCell : uFront; float ink = texture2D(uPrint, r.xy + vec2(q.x, 1. - q.y) * r.zw).r; float L = dot(c, vec3(.3, .6, .1)); vec3 inkC = dot(uA, vec3(.3, .6, .1)) - L > .12 || L > .45 ? (L > .45 ? uS * .25 : uA) : vec3(.92); if (L > .45) inkC = dot(uA, vec3(.3, .6, .1)) < .3 ? uA : mix(uS, vec3(.02), .4); c = mix(c, inkC, smoothstep(.35, .65, ink)); }
          c *= vc; gFab = 1.; }
        else if (mt == 1) { c = mix(mix(uT, uS, tx.b), uA, tx.g) * vc; gFab = 1.; c = mix(c, vec3(.16, .20, .06), uDirt * smoothstep(.62, .5, vRest.y) * smoothstep(.40, .5, vRest.y) * .6); }
        else if (mt == 2) { c = mix(pp(tx.rrr, 1.7) * 1.05, uP * .9 + .03, tx.g); gRough = .7; }
        else if (mt == 3) { c = pp(vc, 2.2); gRough = .76; }
        else if (mt == 4) { c = mix(mix(mix(uP, uS, tx.b), uA, tx.g), vec3(.86), white) * vc; gRough = .56; }
        else if (mt == 5) { c = pp(vc, 2.2); gRough = .42; gMetal = .75; }
        else if (mt == 6) { c = uA * vc; gRough = .80; gFab = .6; }
        else if (mt == 7) { c = mix(mix(mix(uPad, uS, tx.b), uA, tx.g), vec3(.86), white) * pp(vc, 1.6); gRough = .74; }
        else if (mt == 10) { c = uP * vc; gRough = .88; gFab = 1.; }
        else { c = mix(uPad, vec3(.84), .82) * vc; gRough = .72; }
        if (mt != 2) c *= tx.r;
        diffuseColor.rgb *= c;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // polyester knit: height pattern in atlas space, faded out before it can alias
        { vec2 kq = vMapUv * 640.; float k = smoothstep(.45, .12, max(length(dFdx(kq)), length(dFdy(kq)))) * gFab; if (k > .01) { vec2 kn = vec2(sin(kq.x * 6.2832), cos(kq.y * 6.2832 + step(.5, fract(kq.x * .5)) * 3.1416)) * .10 * k; normal = normalize(normal + tbn[0] * kn.x + tbn[1] * kn.y); } }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n{ float f = pow(max(1. - saturate(dot(geometryNormal, geometryViewDir)), 1e-4), 3.5) * gFab; reflectedLight.indirectDiffuse += diffuseColor.rgb * f * .22; }`);
    s.fragmentShader = guard(s.fragmentShader);
  };
  m.customProgramCacheKey = () => 'kit3'; return m;
}
