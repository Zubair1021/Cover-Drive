import * as THREE from 'three';
import { Character } from '../players/character';
import { PlayerAssets } from '../players/assets';
import { ctlBuf, ctlFrom, Clip, solve, Ctl } from '../players/rig';
import { skinMaterial } from '../players/materials';
import { ROOF_GLSL, SUN } from '../core/engine';
import { VENUE } from './field';
import { isAisle, isMedia, isVom, STAND_GLSL, TIERS } from './stadium';

const SIT: Partial<Ctl> = { pel: [0, .52, -.18], pr: [-6, 0, 0], sp: [10, 0, 0], fl: [.13, 0, .26, 8, 0], fr: [-.13, 0, .26, -8, 0] };
const POSES: Partial<Ctl>[] = [
  { ...SIT, hl: [.14, .60, .22], hr: [-.14, .60, .22] }, { ...SIT, sp: [18, 6, 0], hl: [.05, .78, .26], hr: [-.05, .78, .26], hd: [-6, -14, 0] },
  { ...SIT, hl: [.04, 1.02, .24], hr: [-.04, 1.02, .24], hd: [-6, 10, 0] }, { hl: [.05, 1.30, .28], hr: [-.05, 1.30, .28] },
  { hl: [.34, 1.96, .10], hr: [-.34, 1.96, .10], sp: [-8, 0, 0], el: [1, -.4, 0], er: [-1, -.4, 0], gl: 1, gr: 1 }, { hl: [.24, .9, .1], hr: [-.28, 2.0, .16], sp: [-6, -10, 6], er: [-1, -.3, 0], gr: 1 },
];
export const COLS = 8, ROWS = 6; // looks x poses

/** Photographs the real player models once into a small atlas; the crowd is then tens of thousands of instanced cards. */
export function bakeCrowdAtlas(R: THREE.WebGLRenderer, A: PlayerAssets, looks: string[]) {
  const W = 1024, H = 1152, rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 2, colorSpace: THREE.SRGBColorSpace });
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#ffffff', '#6b7060', 2.4)); const d = new THREE.DirectionalLight('#fff', 2.0); d.position.set(2, 5, 4); sc.add(d); const cam = new THREE.OrthographicCamera(-.62, .62, 2.16, -.02, .1, 20); cam.position.set(0, 0, 8); const buf = ctlBuf(), old = R.getRenderTarget(), tm = R.toneMapping, ac = R.autoClear; R.toneMapping = THREE.NoToneMapping; R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); R.autoClear = false;
  const kit = { primary: '#d0d0d0', secondary: '#d0d0d0', accent: '#c8c8c8', trouser: '#1a2440', pads: '#fff', pattern: 99 };
  for (let c = 0; c < COLS; c++) { const ch = new Character(A, { look: looks[c % looks.length], outfit: { gear: c === 3 || c === 6 ? 'cap' : 'none' }, kit, print: null, cell: [0, 0, 0, 0], front: [0, 0, 0, 0], skin: skinMaterial }); ch.setLod(1); ch.mesh.castShadow = ch.mesh.receiveShadow = false; sc.add(ch.mesh);
    for (let r = 0; r < ROWS; r++) { solve(ch.body, new Clip([[0, ctlFrom(POSES[r])]]).sample(0, buf), ch.pose); ch.yaw = (c % 3 - 1) * .3; ch.write(); rt.viewport.set(c * W / COLS, r * H / ROWS, W / COLS, H / ROWS); R.setRenderTarget(rt); R.render(sc, cam); } sc.remove(ch.mesh); ch.dispose(); }
  rt.viewport.set(0, 0, W, H); R.setRenderTarget(old); R.toneMapping = tm; R.autoClear = ac; R.setClearColor(0, 1); // keep only the resolved image: the multisample colour and depth buffers are 40 MB of dead weight
  const flat = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 2, colorSpace: THREE.SRGBColorSpace }); R.initRenderTarget(flat); R.copyTextureToTexture(rt.texture, flat.texture); rt.dispose(); return flat.texture;
}

export class Crowd {
  mesh!: THREE.Mesh; seats!: THREE.InstancedMesh; count = 0;
  u = { uTex: { value: null as THREE.Texture | null }, uT: { value: 0 }, uEx: { value: 0 }, /** where a ball has come down among them, and seconds since */ uHit: { value: new THREE.Vector4(0, -99, 0, 9) }, uL: { value: new THREE.Color(1, 1, 1) }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uA2: { value: new THREE.Color() }, uB2: { value: new THREE.Color() }, uNightK: VENUE.uNightK, uSun: { value: SUN } };
  build(atlas: THREE.Texture, density: number, seatA: string, seatB: string) {
    const P: number[] = [], S: number[] = [], rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    TIERS.forEach((t, ti) => { for (let i = 0; i < t.rows; i++) { const r = t.r0 + (i + .62) * t.dr, y = t.h0 + i * t.dh, n = Math.floor(Math.PI * 2 * r / .60); for (let k = 0; k < n; k++) { const a = (k + (i % 2) * .5) / n * Math.PI * 2; if (isAisle(a) || (ti === 1 && isMedia(a)) || (ti === 1 && isVom(a, i)) || (ti === 0 && Math.abs(Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) - Math.PI / 2) < .03 && i < 6)) continue; const x = -Math.sin(a) * r, z = -Math.cos(a) * r; const grp = Math.sin(a * 61. + i * 1.7) * Math.sin(a * 23. - i * .9 + ti * 2.); /* empties come in little runs, not salt and pepper */ if (rnd() < density + (1 - density) * (grp > .15 ? .85 : -.9)) P.push(x + (rnd() - .5) * .12, y, z, rnd()); else S.push(x, y, z, a); } } });
    this.count = P.length / 4; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aI', new THREE.InstancedBufferAttribute(Float32Array.from(P), 4)); g.instanceCount = this.count; this.u.uTex.value = atlas;
    const m = new THREE.ShaderMaterial({ uniforms: this.u, alphaToCoverage: true, vertexShader: `attribute vec4 aI; uniform float uT, uEx; uniform vec4 uHit; varying vec2 vU; varying vec3 vS, vLt; varying float vHi; uniform vec3 uA, uB, uA2, uB2, uSun; uniform float uNightK; ${ROOF_GLSL} ${STAND_GLSL} float h(float n){ return fract(sin(n * 91.345) * 47453.5453); }
      void main(){ float row0 = aI.y < 2.3 || (aI.y > 13. && aI.y < 14.8) ? 0. : .17; float s = aI.w, s2 = h(s + 1.), s3 = h(s + 2.), s4 = h(s + 3.); float wave = .5 + .5 * sin(atan(aI.x, aI.z) * 3. - uT * .6); float near = distance(aI.xyz * vec3(1., 1.6, 1.), uHit.xyz * vec3(1., 1.6, 1.)); float e = uEx * (.75 + .5 * s2) + .05 * wave + 1.4 * smoothstep(9., 2., near) * smoothstep(-.7, -.15, uHit.w) * smoothstep(4.5, 3.2, uHit.w); float up = smoothstep(s3 * .85, s3 * .85 + .12, e); float beat = uT * (1.6 + s2 * 1.4) + s * 40.; float pose = near < 2.2 && uHit.w < .7 && uHit.w > -.5 ? 4. : up > .5 ? (3. + floor(mod(beat * .8 + s4 * 3., 3.))) : floor(mod(s4 * 3. + step(.82, fract(uT * .07 + s)), 3.));
      float col = floor(s2 * 8.); float py = mix(row0, up > .01 ? 1. : .70, position.y); /* only the part of the card that can hold a visible person: seated heads end at .68, legs are behind the row in front */ vU = (vec2(col, pose) + vec2(position.x * .96 + .5, py)) / vec2(8., 6.); float sc = .92 + .16 * s3; vec3 c = aI.xyz; c.y += up * abs(sin(beat * 3.)) * .16 * max(uEx, near < 6. && uHit.w < 4. ? 1. : 0.) - (up > .5 ? 0. : .02); vec3 f = normalize(vec3(cameraPosition.x - c.x, 0., cameraPosition.z - c.z)); vec3 r = vec3(f.z, 0., -f.x); vec3 p = c + r * position.x * 1.2 * sc + vec3(0., py * 2.12 * sc, 0.);
      // shirts: supporters sit together, everyone else wears ordinary muted clothes
      float t = h(s + 5.), ang = atan(aI.x, aI.z); float home = .5 + .5 * sin(ang * 5. + sin(ang * 13. + aI.y * .35) * 1.6 + aI.y * .22); float pa = mix(.16, .60, home), pb = mix(.14, .02, home); vec3 mixc = vec3(h(s + 6.), h(s + 7.), h(s + 8.)); float g = dot(mixc, vec3(.33)); vec3 civ = s4 < .26 ? vec3(.46, .46, .45) : s4 < .52 ? vec3(.022, .024, .030) : s4 < .72 ? vec3(.035, .055, .11) : mix(vec3(g), mixc, .5) * mix(vec3(.30, .20, .15), vec3(.24, .26, .28), mixc.x); vS = t < pa ? uA : t < pa + .045 ? uA2 : t < pa + .045 + pb ? uB : t < pa + .06 + pb ? uB2 : civ; float vl = dot(vS, vec3(.3, .6, .1)); vS = mix(vec3(vl), vS, .74) * (.55 + .55 * h(s + 9.));
      // light: sun with the roof shadow by day, four floods falling off up the stand by night, neighbours occluding the lower body
      vec2 k = standK(c); float nl = max(0., dot(normalize(f + vec3(0., .75, 0.)), uSun)); vec3 day = vec3(.50, .60, .78) * .60 * k.x + vec3(1., .88, .70) * 1.25 * nl * roofSun(c + vec3(0., 1., 0.), uSun); vec3 nig = vec3(.80, .90, 1.05) * (.10 * k.x + .58 * k.y); vLt = mix(day, nig, uNightK); vHi = py; vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vU; varying vec3 vS, vLt; varying float vHi; uniform sampler2D uTex; uniform vec3 uL; void main(){ vec4 t = texture2D(uTex, vU, -.7); if (t.a < .3) discard; vec3 c = t.rgb / max(t.a, .4); float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); float sat = (mx - mn) / max(mx, .02); float shirt = smoothstep(.16, .05, sat) * smoothstep(.06, .16, mx); c = mix(c * vec3(.64, .60, .58), vS * mx * 1.75, shirt); float occ = mix(.16, 1., smoothstep(.10, .62, vHi)); gl_FragColor = vec4(c * uL * 1.5 * vLt * occ, smoothstep(.3, .65, t.a)); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 6;
    // empty seats: tiny instanced shells
    const sg = new THREE.BufferGeometry(); const v = [-.23, .42, .18, .23, .42, .18, .23, .40, -.16, -.23, .40, -.16, -.23, .40, -.16, .23, .40, -.16, .23, .82, -.26, -.23, .82, -.26]; sg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); sg.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); sg.computeVertexNormals(); const ns = S.length / 4; this.seats = new THREE.InstancedMesh(sg, seatMaterial(), ns); const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), o = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), c1 = new THREE.Color(seatA), c2 = new THREE.Color(seatA).lerp(new THREE.Color(seatB), .22);
    for (let i = 0; i < ns; i++) { this.seats.setMatrixAt(i, M.compose(p.set(S[i * 4], S[i * 4 + 1], S[i * 4 + 2]), q.setFromAxisAngle(Y, S[i * 4 + 3]), o)); this.seats.setColorAt(i, Math.floor(S[i * 4 + 3] * 24 / 6.2832) % 2 ? c1 : c2); } this.seats.renderOrder = 7; this.seats.computeBoundingSphere();
  }
  setTeams(a: string, a2: string, b: string, b2: string) { this.u.uA.value.set(a); this.u.uA2.value.set(a2); this.u.uB.value.set(b); this.u.uB2.value.set(b2); }
}

/** moulded seat shells, dimmed by the same stand light as the structure around them */
function seatMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: .5, side: THREE.DoubleSide, envMapIntensity: .4 });
  m.onBeforeCompile = (s) => { s.uniforms.uNightK = VENUE.uNightK; s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uNightK; ${STAND_GLSL}`).replace('#include <color_fragment>', '#include <color_fragment>\n{ vec2 k = standK(cameraPosition - vViewPosition * mat3(viewMatrix)); diffuseColor.rgb *= mix(k.x, k.y * .5, uNightK) * .8; }'); }; return m;
}
