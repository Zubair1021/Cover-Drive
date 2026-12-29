// Fireworks over the stands and paper falling on the winners. Made for the end of a match and thrown away afterwards.
import * as THREE from 'three';
import { Rng, V3 } from '../core/math';
const SHELLS = 6, STARS = 84, PAPER = 240, m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), pv = new THREE.Vector3(), sv = new THREE.Vector3(1, 1, 1), dir = new THREE.Vector3();
export class Party {
  group = new THREE.Group(); private rng = new Rng(7); private pos = new Float32Array(SHELLS * STARS * 3); private col = new Float32Array(SHELLS * STARS * 3); private vel = new Float32Array(SHELLS * STARS * 3); private age = new Float32Array(SHELLS).fill(9); private tint: THREE.Color[] = [];
  private stars: THREE.Points; private paper: THREE.InstancedMesh; private bits = Array.from({ length: PAPER }, () => ({ x: 0, y: -1, z: 0, a: 0, b: 0, s: 1, v: 1 })); private next = .5; private n = 0; private t = 0; private colors: THREE.Color[]; falling = false; private at: V3 = [0, 0, 0];
  constructor(colors: string[], private onBurst: () => void) {
    this.colors = colors.map((c) => new THREE.Color(c)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3)); this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: .62, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false })); this.stars.frustumCulled = false;
    this.paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(.055, .085), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .55 }), PAPER); this.paper.frustumCulled = false; this.paper.visible = false; this.bits.forEach((_b, i) => this.paper.setColorAt(i, this.colors[i % this.colors.length])); this.group.add(this.stars, this.paper);
  }
  /** let the paper fall round this point */
  shower(p: ArrayLike<number>) { this.at = [p[0], 0, p[2]]; const r = this.rng; this.falling = true; this.paper.visible = true; for (const b of this.bits) Object.assign(b, { x: p[0] + r.gauss(3.4), z: p[2] + r.gauss(3.4), y: r.range(.4, 7.5), a: r.range(0, 6), b: r.range(2, 7), s: r.range(.7, 1.3), v: r.range(.55, 1.05) }); }
  update(dt: number, cam: THREE.Camera) {
    this.t += dt; const r = this.rng; if (this.t > this.next) { this.next = this.t + r.range(.35, .95); this.launch(cam); }
    for (let s = 0; s < SHELLS; s++) { const a = (this.age[s] += dt), life = 1.9, k = Math.max(0, 1 - a / life), glow = k * k * (a > .9 ? .6 + .4 * Math.sin(a * 60 + s) : 1) * 1.5, c = this.tint[s], drag = Math.exp(-dt * 1.7); for (let i = s * STARS; i < (s + 1) * STARS; i++) { const j = i * 3; this.vel[j] *= drag; this.vel[j + 1] = this.vel[j + 1] * drag - 3.2 * dt; this.vel[j + 2] *= drag; for (let q = 0; q < 3; q++) this.pos[j + q] += this.vel[j + q] * dt; this.col[j] = c ? c.r * glow : 0; this.col[j + 1] = c ? c.g * glow : 0; this.col[j + 2] = c ? c.b * glow : 0; } }
    this.stars.geometry.attributes.position.needsUpdate = this.stars.geometry.attributes.color.needsUpdate = true; if (!this.falling) return;
    this.bits.forEach((b, i) => { if (b.y > .012) { b.y -= b.v * dt; b.a += b.b * dt; b.x += Math.sin(b.a * .7 + i) * .35 * dt; b.z += Math.cos(b.a * .6 + i) * .35 * dt; } else if (this.t < 9 && b.y > -.5) { b.y = r.range(5, 7); b.x = this.at[0] + r.gauss(3.4); b.z = this.at[2] + r.gauss(3.4); } const down = b.y <= .012; pv.set(b.x, Math.max(.012, b.y), b.z); qt.setFromEuler(down ? eu.set(Math.PI / 2, 0, b.a) : eu.set(b.a, b.a * .7, i)); sv.setScalar(b.s); this.paper.setMatrixAt(i, m4.compose(pv, qt, sv)); }); this.paper.instanceMatrix.needsUpdate = true;
  }
  /** a shell bursts above the far stand, somewhere the camera is looking */
  private launch(cam: THREE.Camera) {
    const r = this.rng, s = this.n++ % SHELLS; cam.getWorldDirection(dir); const an = Math.atan2(dir.x, dir.z) + r.range(-.34, .34), R = r.range(105, 125), x = Math.sin(an) * R, z = Math.cos(an) * R, y = r.range(38, 54), c = this.colors[Math.floor(r.next() * this.colors.length)].clone(), hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl); c.setHSL(hsl.h, Math.min(1, hsl.s * 1.1), Math.max(.55, hsl.l)); this.tint[s] = c; this.age[s] = 0;
    for (let i = s * STARS; i < (s + 1) * STARS; i++) { const u = r.range(-1, 1), a = r.range(0, Math.PI * 2), q = Math.sqrt(1 - u * u), v = r.range(13, 17), j = i * 3; this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z; this.vel[j] = Math.cos(a) * q * v; this.vel[j + 1] = u * v + 2; this.vel[j + 2] = Math.sin(a) * q * v; } this.onBurst();
  }
  dispose() { this.stars.geometry.dispose(); (this.stars.material as THREE.Material).dispose(); this.paper.geometry.dispose(); (this.paper.material as THREE.Material).dispose(); this.paper.dispose(); this.group.removeFromParent(); }
}
