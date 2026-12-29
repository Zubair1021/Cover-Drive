// Broadcast technology after a big moment: one short analysis of what just happened, picked at random and never the same one twice running.
// Everything is drawn from the recorded pictures and the real numbers of the ball; nothing here changes the match.
import * as THREE from 'three';
import { clamp, lerp, V3 } from '../core/math';
import { STUMP_Z } from '../world/field';
import type { ReplayAngle } from './camera';
import type { Recorder } from './replay';
import { Tracker } from './review';

export type TechKind = 'arc' | 'bat' | 'heat' | 'freeze' | 'wheel' | 'track' | 'stumps' | 'pitchmap' | 'edge' | 'line';
export interface TechView { title: string; rows: [string, string][]; shown: number; /** sound picture: how far across, and where the spike is */ wave?: { u: number; at: number } }
export interface Facts {
  rec: Recorder; relT: number; contact: number; key: number; six: boolean; how: string | null; hand: number;
  /** the ball after the bat, with recorder times, and before it */ out: { t: number; p: V3 }[]; flown: V3[]; pitch: number;
  /** who, as places in the recorder's cast */ batter: number; hero: number; exit: number; launch: number; metres: number; kmh: number; timing: string; edge: boolean; name: string; color: string;
  lines: { x: number; z: number; runs: number }[]; pitches: { x: number; z: number; tone: 'dot' | 'four' | 'out' }[]; /** ran out: which end, and by how much */ end: number; short: number; runner: number; cast: number;
}
export const TECH_NAMES: Record<TechKind, string> = { arc: 'Shot tracker', bat: 'Bat speed', heat: 'Heat camera', freeze: 'Freeze frame', wheel: 'Scoring wheel', track: 'Ball tracking', stumps: 'Stump camera', pitchmap: 'Pitch map', edge: 'Edge sound', line: 'Crease camera' };

/** what can be shown for this ball */
export function options(f: Facts): TechKind[] {
  const seen = f.contact - .5 > f.rec.oldest, o: TechKind[] = [], peak = f.out.reduce((m, q) => Math.max(m, q.p[1]), 0), far = f.out.length > 8;
  if (f.how === null) { if (f.six && far) o.push('arc', 'arc'); if (seen) o.push('bat', 'heat', 'freeze'); if (f.lines.length >= 3) o.push('wheel'); if (!f.six && peak > 2.5 && far) o.push('arc'); }
  else if (f.how === 'bowled') { o.push('stumps', 'freeze'); if (f.flown.length > 12) o.push('track', 'track'); if (f.pitches.length >= 4) o.push('pitchmap'); }
  else if (f.how === 'caught') { if (far && peak > 3) o.push('arc'); o.push('freeze'); if (seen && f.edge) o.push('edge', 'edge', 'heat'); if (f.pitches.length >= 4) o.push('pitchmap'); }
  else if (f.how === 'run out') o.push('line', 'line', 'freeze');
  else if (f.how === 'lbw' && f.pitches.length >= 4) o.push('pitchmap');
  return o;
}
/** now and then, not always: about half the big moments, at most two in a row, never more than three without */
export function choose(f: Facts, past: { last: TechKind[]; run: number; dry: number }, rnd: () => number): TechKind | null {
  const all = options(f), o = all.filter((k) => !past.last.slice(-2).includes(k)); const chance = past.run >= 2 ? 0 : past.dry >= 3 ? 1 : f.how ? .6 : f.six ? .55 : .42;
  if (!o.length || rnd() >= chance) { past.dry++; past.run = 0; return null; } const k = o[Math.floor(rnd() * o.length)]; past.last.push(k); if (past.last.length > 4) past.last.shift(); past.run++; past.dry = 0; return k;
}

const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const glow = (color: string, size: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Color(color) }, a: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u; void main() { u = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float a; void main() { float d = 1. - smoothstep(0., .5, length(u)); gl_FragColor = vec4(c * d * d * 4. * a, 1.); }' })); m.renderOrder = 70; return m; };
const REVEAL = 'attribute float aS; attribute float aK; varying float vS, vK; void main() { vS = aS; vK = aK; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';

export class Broadcast {
  group = new THREE.Group(); angle: ReplayAngle = { pos: [0, 2, 0], look: [0, 1, 8], track: 0, fov: 30, blur: 0, hard: true }; view: TechView; /** 0..1: how far the picture is turned to heat */ heat = 0; /** time in the recording to show */ at: number; hide = false; /** the pictures show the ball themselves */ ball: V3 | null = null; done = false;
  private t = 0; private rows: [number, string, string][] = []; private u: Record<string, { value: number }> = {}; private spot: THREE.Mesh | null = null; private track: Tracker | null = null; private pts: V3[] = []; private c: V3 = [0, 1, 8]; private a0 = 0; private o: V3 = [0, 0, 0]; private toe: V3 = [0, 0, 0]; private neck: V3 = [0, 0, 0];
  constructor(readonly kind: TechKind, private f: Facts) {
    const row = (t: number, a: string, b: string) => this.rows.push([t, a, b]), h = f.hand, km = (v: number) => `${Math.round(v * 3.6)} km/h`; this.at = f.contact;
    switch (kind) {
      case 'arc': {
        // the flight as even steps, a light on top and a curtain down to the grass
        const src = f.out, N = 96; let n = 0; for (let i = 0; i <= N; i++) { const t = lerp(src[0].t, src[src.length - 1].t, i / N); while (n < src.length - 2 && src[n + 1].t < t) n++; const a = src[n], b = src[n + 1], k = clamp((t - a.t) / Math.max(1e-3, b.t - a.t), 0, 1); this.pts.push([lerp(a.p[0], b.p[0], k), Math.max(.06, lerp(a.p[1], b.p[1], k)), lerp(a.p[2], b.p[2], k)]); }
        const P = this.pts, S = [0]; for (let i = 1; i <= N; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2])); const pos = new Float32Array((N + 1) * 6), s = new Float32Array((N + 1) * 2), k = new Float32Array((N + 1) * 2), ix: number[] = []; for (let i = 0; i <= N; i++) { pos.set([...P[i], P[i][0], .05, P[i][2]], i * 6); s[i * 2] = s[i * 2 + 1] = S[i]; k[i * 2] = 1; if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 1)); g.setAttribute('aK', new THREE.BufferAttribute(k, 1)); g.setIndex(ix); this.u.s = { value: 0 }; const C = { value: new THREE.Color('#ffd23c') };
        this.add(new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uS: this.u.s, uC: C }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: REVEAL, fragmentShader: 'varying float vS, vK; uniform float uS; uniform vec3 uC; void main() { if (vS > uS) discard; float w = fwidth(vS), m = mod(vS, 10.), l = 1. - smoothstep(w, w * 2., min(m, 10. - m)); gl_FragColor = vec4(uC, .07 + .30 * vK * vK + l * .55); }' })));
        const curve = new THREE.CatmullRomCurve3(P.map((p) => new THREE.Vector3(...p))), tube = new THREE.TubeGeometry(curve, 160, .15, 7), us = tube.attributes.uv, S2 = new Float32Array(us.count); for (let i = 0; i < us.count; i++) { const v = us.getX(i) * N, j = Math.min(N - 1, Math.floor(v)); S2[i] = i; S2[i] = lerp(S[j], S[j + 1], v - j); } this.alongCurve(tube, curve, S2, S, N); tube.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(us.count), 1));
        this.add(new THREE.Mesh(tube, new THREE.ShaderMaterial({ uniforms: { uS: this.u.s, uC: C }, vertexShader: REVEAL, fragmentShader: 'varying float vS, vK; uniform float uS; uniform vec3 uC; void main() { if (vS > uS) discard; gl_FragColor = vec4(mix(uC * 1.6, vec3(4.), smoothstep(9., 0., uS - vS)), 1.); }' }))); this.u.total = { value: S[N] };
        const peak = Math.max(...P.map((p) => p[1])); row(.9, 'Off the bat', km(f.exit)); row(1.7, 'Peak height', `${Math.round(peak)} m`); row(2.7, f.how ? 'Carried' : 'Distance', `${f.how ? Math.round(S[N]) : f.metres} m`); break;
      }
      case 'bat': {
        const n = 30, P: number[] = [], S: number[] = [], K: number[] = [], ix: number[] = []; let top = 0; const last: V3 = [0, 0, 0]; for (let i = 0; i <= n; i++) { const t = f.contact - .30 + i / n * .42; if (!f.rec.batAt(t, f.batter, this.neck, this.toe)) break; if (i && Math.abs(t - f.contact) < .06) top = Math.max(top, Math.hypot(this.toe[0] - last[0], this.toe[1] - last[1], this.toe[2] - last[2]) / (.42 / n)); for (let k = 0; k < 3; k++) last[k] = this.toe[k]; P.push(...this.toe, ...this.neck); S.push(t, t); K.push(1, 0); if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S.map((t) => t - f.contact), 1)); g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(ix); this.u.s = { value: -1 };
        this.add(new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uS: this.u.s }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: REVEAL, fragmentShader: 'varying float vS, vK; uniform float uS; void main() { if (vS > uS) discard; float a = smoothstep(.34, .0, uS - vS); vec3 c = mix(vec3(.10, .55, 1.), vec3(1., .28, .05), smoothstep(-.26, -.01, vS)); gl_FragColor = vec4(c * 1.5, a * (.10 + .62 * vK * vK)); }' }))); f.rec.ballAt(f.contact, this.c);
        row(1.5, 'Bat speed', km(clamp(top, 14, 42))); row(2.1, 'Off the bat', km(f.exit)); row(2.7, 'Launch', `${Math.round(f.launch)}°`); row(3.1, 'Timing', f.timing); break;
      }
      case 'heat': this.spot = glow('#ffffff', .34); this.group.add(this.spot); f.rec.ballAt(f.contact, this.c); if (f.edge) row(2.1, 'Contact', 'Outside edge'); else { row(1.9, 'Contact', f.timing === 'Perfect' ? 'Middle of the bat' : f.timing === 'Good' ? 'Close to the middle' : 'Away from the middle'); row(2.5, 'Off the bat', km(f.exit)); } break;
      case 'freeze': { const T = f.how === null ? f.contact : f.key; this.at = T; if (f.how === 'bowled') this.c = [0, .55, STUMP_Z]; else if (!f.rec.actorAt(T, f.how === null ? f.batter : f.hero, this.c)) f.rec.ballAt(T, this.c); this.c[1] = f.how === 'bowled' ? .55 : 1.02; this.a0 = f.how === null || f.how === 'bowled' ? Math.PI : Math.atan2(-this.c[0], -this.c[2]); if (f.how === null) row(1.2, 'Off the bat', km(f.exit)); else if (f.how === 'bowled') row(1.2, 'Speed', `${Math.round(f.kmh)} km/h`); break; }
      case 'wheel': {
        const G: number[] = [], S: number[] = [], K: number[] = [], Cc: number[] = [], ix: number[] = [], L = f.lines.slice(-26); let v = 0; const col = (r: number) => new THREE.Color(r >= 6 ? '#ff4b3e' : r >= 4 ? '#ffd23c' : r >= 2 ? '#58b7ff' : '#f2f5f7'); L.forEach((l, i) => { const x1 = l.x * h, z1 = 8.8 - l.z, d = Math.hypot(x1, z1 - 8.8) || 1, nx = -(z1 - 8.8) / d, nz = x1 / d, w = l.runs >= 4 ? .42 : .24, up = l.runs >= 6 ? 15 : l.runs >= 4 ? .8 : .3, c = col(l.runs), n = 18; for (let q = 0; q <= n; q++) { const e = q / n, x = x1 * e, z = lerp(8.8, z1, e), y = .12 + up * 4 * e * (1 - e); G.push(x - nx * w, y, z - nz * w, x + nx * w, y, z + nz * w); S.push(e + i * .16, e + i * .16); K.push(e, e); Cc.push(c.r, c.g, c.b, c.r, c.g, c.b); if (q) ix.push(v - 2, v - 1, v, v, v - 1, v + 1); v += 2; } });
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(G, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 1)); g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 1)); g.setAttribute('aC', new THREE.Float32BufferAttribute(Cc, 3)); g.setIndex(ix); this.u.s = { value: 0 }; this.u.total = { value: 1 + L.length * .16 };
        this.add(new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uS: this.u.s }, side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: REVEAL.replace('varying', 'attribute vec3 aC; varying vec3 vC; varying').replace('{ vS', '{ vC = aC; vS'), fragmentShader: 'varying vec3 vC; varying float vS, vK; uniform float uS; void main() { if (vS > uS) discard; gl_FragColor = vec4(vC * 1.7, .35 + .6 * vK); }' })));
        const n = (k: (r: number) => boolean) => String(f.lines.filter((l) => k(l.runs)).length); row(.8, 'Sixes', n((r) => r >= 6)); row(1.2, 'Fours', n((r) => r === 4 || r === 5)); row(1.6, 'Ones, twos, threes', n((r) => r > 0 && r < 4)); const off = f.lines.filter((l) => l.runs).reduce((s, l) => s + (l.x > 0 ? l.runs : 0), 0), all = f.lines.reduce((s, l) => s + l.runs, 0) || 1; row(2.1, 'Off side', `${Math.round(off / all * 100)}%`); this.hide = true; break;
      }
      case 'track': {
        const path = f.flown.map((p) => [...p] as V3); this.track = new Tracker({ path, hit: path.length - 1, pitch: f.pitch, calls: [], out: true, close: false }); this.group.add(this.track.group); this.hide = true; const a = path[0], q = path[Math.max(1, f.pitch)], z = path[path.length - 1], ang = (u: V3, w: V3) => Math.atan2(w[0] - u[0], w[2] - u[2]) * 180 / Math.PI, turn = f.pitch > 1 ? Math.abs(ang(q, z) - ang(path[Math.max(0, f.pitch - 6)], q)) : 0; void a;
        row(.7, 'Speed', `${Math.round(f.kmh)} km/h`); if (f.pitch > 0) { row(1.5, 'Length', lengthName(8.8 - q[2])); row(1.9, 'Off the pitch', turn < .25 ? 'Straight on' : `${turn.toFixed(1)}°`); } row(2.6, 'Hitting', `${z[1] > .5 ? 'Top of ' : ''}${((w: string) => (z[1] > .5 ? w : w[0].toUpperCase() + w.slice(1)))(Math.abs(z[0]) < .04 ? 'middle' : z[0] * h > 0 ? 'off' : 'leg')} stump`); break;
      }
      case 'stumps': row(1.0, 'Speed', `${Math.round(f.kmh)} km/h`); break;
      case 'pitchmap': {
        this.hide = true; const band = (z0: number, z1: number, c: string) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(3.0, z1 - z0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .26, depthWrite: false })); m.position.set(0, .02, (z0 + z1) / 2); m.renderOrder = 60; this.group.add(m); }; band(4.8, 8.8, '#3d8bff'); band(1.2, 4.8, '#3cb44b'); band(-3.2, 1.2, '#ff7a2f');
        const P = f.pitches.slice(-30), disc = new THREE.CircleGeometry(.085, 20).rotateX(-Math.PI / 2), im = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ color: '#fff' }), P.length), M = new THREE.Matrix4(), C = new THREE.Color(); P.forEach((p, i) => { const s = i === P.length - 1 ? 1.35 : 1; im.setMatrixAt(i, M.makeScale(s, 1, s).setPosition(p.x, .032 + i * .0004, p.z)); im.setColorAt(i, C.set(p.tone === 'out' ? '#ff2a2a' : p.tone === 'four' ? '#ffd23c' : '#ffffff')); }); im.frustumCulled = false; im.renderOrder = 62; im.count = 0; this.group.add(im); this.dots = im;
        const n = (a: number, b: number) => String(P.filter((p) => 8.8 - p.z >= a && 8.8 - p.z < b).length); row(.7, 'Full', n(-9, 4)); row(1.1, 'Good length', n(4, 7.6)); row(1.5, 'Short', n(7.6, 99)); row(2.2, 'The wicket ball', lengthName(8.8 - P[P.length - 1].z)); break;
      }
      case 'edge': f.rec.ballAt(f.contact, this.c); row(2.9, 'Touch', 'Yes, off the edge'); break;
      case 'line': {
        const who: V3 = [0, 0, f.end * (8.84 - f.short - .4)], z: V3 = [0, 0, 0], e = f.end; f.rec.actorAt(f.key, f.runner, who); const near = e * 8.84 - e * f.short, crowd = [1, -1].map((k) => { let n = 0; for (let a = 0; a < f.cast; a++) if (a !== f.runner && f.rec.actorAt(f.key, a, z) && z[0] * k > -.1 && z[0] * k < 7.4 && Math.abs(z[2] - e * 9) < f.short + 2.4) n += Math.abs(z[2] - who[2]) < 1.3 || Math.abs(z[2] - e * 8.84) < 1 ? 3 : 1; return n; }); this.c = [crowd[1] < crowd[0] ? -1 : 1, 0, (near - e * .9 + e * 10.3) / 2];
        const flat = (w: number, l: number, x: number, zz: number, c: string, a: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: a, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, .025, zz); m.renderOrder = 60; return m; }, g = new THREE.Mesh(new THREE.PlaneGeometry(3.6, .01)); g.visible = false; (g.material as THREE.Material).visible = false; g.add(flat(3.6, .09, 0, e * 8.84, '#ff3b30', .95), flat(.55, Math.max(.03, f.short), who[0], e * (8.84 - f.short / 2), '#ffcf33', .62)); this.spot = g; this.group.add(g); row(2.4, 'Short by', f.short < 1 ? `${Math.max(1, Math.round(f.short * 100))} cm` : `${f.short.toFixed(1)} m`); break;
      }
    }
    this.view = { title: TECH_NAMES[kind], rows: this.rows.map(([, a, b]) => [a, b]), shown: 0 }; if (kind === 'edge') this.view.wave = { u: 0, at: .5 };
  }
  private dots: THREE.InstancedMesh | null = null;
  private add(m: THREE.Mesh) { m.frustumCulled = false; m.renderOrder = 64; this.group.add(m); }
  /** the tube is spaced evenly along the curve, the flight evenly in time: find each ring's distance from its place */
  private alongCurve(tube: THREE.TubeGeometry, curve: THREE.CatmullRomCurve3, out: Float32Array, S: number[], N: number) { const segs = tube.parameters.tubularSegments, per = tube.parameters.radialSegments + 1, p = new THREE.Vector3(), a = this.pts[0]; for (let i = 0; i <= segs; i++) { curve.getPointAt(i / segs, p); const u = curve.getUtoTmapping(i / segs) * N, j = Math.min(N - 1, Math.floor(u)); for (let k = 0; k < per; k++) out[i * per + k] = lerp(S[j], S[j + 1], u - j); } void a; tube.setAttribute('aS', new THREE.BufferAttribute(out, 1)); }

  /** one frame. Returns true when a new line of the panel appears */
  update(dt: number, cam: THREE.Camera): boolean {
    this.t += dt; const s = this.t, f = this.f, h = f.hand, A = this.angle, T0 = f.contact; let end = 5; this.ball = null; this.heat = 0;
    const slow = (rate: number, before: number, hold: number, after: number) => { const a = before / rate; end = a + hold + after / .3; this.at = s < a ? T0 - before + s * rate : s < a + hold ? T0 : T0 + (s - a - hold) * .3; return a; };
    switch (this.kind) {
      case 'arc': {
        const P = this.pts, N = P.length - 1, u = ease(.15, 3.0, s) * .6 + clamp((s - .15) / 2.85, 0, 1) * .4, i = Math.min(N - 1, Math.floor(u * N)), k = u * N - i, p = (this.ball = this.o); for (let q = 0; q < 3; q++) p[q] = lerp(P[i][q], P[i + 1][q], k); this.at = lerp(f.out[0].t, f.out[f.out.length - 1].t, u); let far = 0; for (let q = 1; q <= i; q++) far += Math.hypot(P[q][0] - P[q - 1][0], P[q][2] - P[q - 1][2]); this.u.s.value = far + Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]) * k;
        const E = P[N], S = P[0], dx = E[0] - S[0], dz = E[2] - S[2], d = Math.hypot(dx, dz) || 1, X = dx / d, Z = dz / d, side = S[0] + Z * 30 > 0 === X > 0 ? 1 : -1, w = ease(.2, 4.4, s), back = lerp(-15, d * .10, w), out = lerp(13, 36, w) * side; let x = S[0] + X * back + Z * out, z = S[2] + Z * back - X * out; const r = Math.hypot(x, z); if (r > 58) { x *= 58 / r; z *= 58 / r; } A.pos = [x, lerp(5, 13, w), z]; const m = lerp(.30, .60, w); A.look = [lerp(p[0], S[0] + dx * m, w), lerp(Math.max(2, p[1] * .7), 8, w), lerp(p[2], S[2] + dz * m, w)]; A.fov = lerp(38, 54, w); end = 5.4; break;
      }
      case 'bat': { slow(.22, .32, 1.9, .3); this.u.s.value = this.at - T0; this.side(4.1, 27, s, .10); break; }
      case 'heat': { const a = slow(.2, .28, 1.5, .25), k = Math.min(1, ease(a - .05, a + .12, s)), g = (this.spot!.material as THREE.ShaderMaterial).uniforms.a; this.heat = ease(0, .35, s) * (1 - ease(end - .3, end, s)); if (f.rec.batAt(this.at, f.batter, this.neck, this.toe)) { if (!this.grip) { this.grip = 1; f.rec.batAt(T0, f.batter, this.neck, this.toe); const d = [0, 1, 2].map((q) => this.toe[q] - this.neck[q]), l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2; this.along = clamp(d.reduce((n, v, q) => n + v * (this.c[q] - this.neck[q]), 0) / l, .1, .97); f.rec.batAt(this.at, f.batter, this.neck, this.toe); } for (let q = 0; q < 3; q++) this.spot!.position.setComponent(q, lerp(this.neck[q], this.toe[q], this.along)); } g.value = k * lerp(1, .55, ease(a, a + 1.6, s)); this.spot!.scale.setScalar(f.edge ? .6 : 1); this.spot!.quaternion.copy(cam.quaternion); this.side(3.0, 24, s, .05); break; }
      case 'freeze': { const T = f.how === null ? T0 : f.key, stay = 2.7; this.at = s < 1 ? T - .30 + s * .30 : s < 1 + stay ? T : T + (s - 1 - stay) * .45; end = 1 + stay + 1.1; const u = clamp((s - .5) / (stay + .7), 0, 1), e = u * u * (3 - 2 * u), way = f.how === null ? h : 1, an = this.a0 + (1.5 - (f.how === 'bowled' ? 2.5 : 2.9) * e) * way, R = f.how === 'bowled' ? 3.2 : 4.0 - .5 * Math.sin(Math.PI * u); A.pos = [this.c[0] + Math.sin(an) * R, lerp(1.9, .9, e) * (f.how === 'bowled' ? .62 : 1), this.c[2] + Math.cos(an) * R]; A.look = [...this.c]; A.fov = 36; A.blur = .55; break; }
      case 'wheel': { this.at = T0; this.u.s.value = ease(.4, 2.9, s) * this.u.total.value; const w = ease(0, 4.8, s), a = lerp(.25, -.12, w); A.pos = [Math.sin(a) * 58, lerp(62, 74, w), Math.cos(a) * 58]; A.look = [0, 0, 1]; A.fov = 62; end = 5.0; break; }
      case 'track': { const K = this.track!, p = f.pitch > 0 ? K.at(f.pitch) : K.total * .6, d = p * ease(.2, 1.5, s) + (K.total - p) * ease(1.7, 2.6, s), w = ease(1.4, 2.8, s); K.draw(d, this.o); this.ball = this.o; this.at = f.key - .05 + Math.max(0, s - 2.6) * .22; A.pos = [lerp(-.6, .75, w) * h, lerp(2.9, 1.15, w), lerp(-17, 5.0, w)]; A.look = [0, lerp(.25, .42, w), lerp(6, 9.9, w)]; A.fov = lerp(13.5, 24, w); end = 4.9; break; }
      case 'stumps': { const cut = 1.75; if (s < cut) { this.at = f.key - .02 - (cut - s) * .24; A.pos = [.0, .60, STUMP_Z - .12]; A.look = [0, .95, -3]; A.fov = 60; A.blur = 0; } else { const q = s - cut; this.at = f.key - .03 + q * .13; /* from in front on the off side: the keeper may be standing right behind them */ A.pos = [lerp(2.7, 2.35, q / 3) * h, .50, 7.0]; A.look = [-.05 * h, .60, STUMP_Z]; A.fov = 31; A.blur = .55; } end = cut + 3.0; break; }
      case 'pitchmap': { this.at = f.key; const w = ease(0, 4, s); A.pos = [lerp(-1.6, 0, w), lerp(5.4, 6.6, w), lerp(-7.5, -5.6, w)]; A.look = [0, 0, 3.6]; A.fov = 37; this.dots!.count = Math.min(this.dots!.instanceMatrix.count, Math.floor(clamp((s - .3) / 1.7, 0, 1) * this.dots!.instanceMatrix.count + .001)); end = 4.8; break; }
      case 'edge': { const w = this.view.wave!; this.at = T0 - .14 + clamp(s / 3.4, 0, 1) * .28; w.u = clamp(s / 3.4, 0, 1); this.side(2.5, 21, s, .02); end = 4.6; break; }
      case 'line': { this.at = s < 1.9 ? f.key - .48 + s / 1.9 * .48 : f.key; this.spot!.visible = s > 1.9; const w = ease(1.2, 2.8, s), wide = Math.max(3.6, f.short + 2.7); if (s > 1.9) this.at = f.key + Math.min(.12, (s - 1.9) * .07); A.pos = [this.c[0] * 7.4, lerp(1.9, 1.5, w), this.c[2]]; A.look = [0, .62, this.c[2]]; A.fov = 2 * Math.atan(wide * lerp(1.45, 1.12, w) / (2 * 7.4 * 1.7)) * 180 / Math.PI; A.blur = .3; end = 4.6; break; }
    }
    this.done = s >= end; const n = this.rows.filter((r) => r[0] <= s).length, more = n > this.view.shown; this.view.shown = n; return more;
  }
  private grip = 0; private along = .75;
  /** in front of the batter, on the side the bat is seen from */
  private side(R: number, fov: number, s: number, drift: number) { const A = this.angle, c = this.c, h = this.f.hand, a = Math.PI - (.95 + s * drift) * h; A.pos = [c[0] + Math.sin(a) * R, 1.0, c[2] + Math.cos(a) * R]; A.look = [lerp(c[0], 0, .25), lerp(c[1], .95, .6), c[2] + .25]; A.fov = fov; A.blur = .6; }
  dispose() { this.track?.dispose(); this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); this.dots?.dispose(); this.group.removeFromParent(); }
}
/** metres in front of the batter it pitched, in a commentator's words */
export const lengthName = (d: number) => (d < 0 ? 'Full toss' : d < 1.6 ? 'Yorker' : d < 4 ? 'Full' : d < 7.6 ? 'Good length' : d < 9.6 ? 'Back of a length' : 'Short');
