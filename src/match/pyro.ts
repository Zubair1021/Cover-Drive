// Spark fountains along the rope. One small set of streaks, only drawn while something is burning.
import * as THREE from 'three';
const JETS = 7, N = 150;
export class Pyro {
  points: THREE.LineSegments; private at3 = new Float32Array(JETS * N * 3); private pos = new Float32Array(JETS * N * 6); private col = new Float32Array(JETS * N * 6); private vel = new Float32Array(JETS * N * 3); private age = new Float32Array(JETS * N); private at: [number, number][] = []; private left = 0; private tint = new THREE.Color();
  constructor() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3)); this.points = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false })); this.points.frustumCulled = false; this.points.visible = false; }
  /** light them for `s` seconds on both sides of bearing `an` */
  fire(an: number, color: string, s = 1.5) { this.at = Array.from({ length: JETS }, (_, i) => { const a = an + (i - (JETS - 1) / 2) * .085; return [Math.sin(a) * 68.2, Math.cos(a) * 68.2]; }); this.tint.set(color).lerp(new THREE.Color('#ffd9a0'), .55); this.left = s; this.age.fill(9); this.points.visible = true; }
  update(dt: number) {
    if (!this.points.visible) return; this.left -= dt; let alive = false; const V = this.vel, P = this.at3, L = this.pos, C = this.col;
    for (let i = 0; i < JETS * N; i++) { const j = i * 3; this.age[i] += dt; const life = 1.0; if (this.age[i] > life) { if (this.left > 0 && Math.random() < dt * 14) { const q = this.at[Math.floor(i / N)], a = Math.random() * 6.283, s = Math.random() * .9; this.age[i] = 0; P[j] = q[0]; P[j + 1] = .15; P[j + 2] = q[1]; V[j] = Math.cos(a) * s; V[j + 1] = 9 + Math.random() * 4.5; V[j + 2] = Math.sin(a) * s; } else { C.fill(0, i * 6, i * 6 + 6); continue; } }
      alive = true; V[j + 1] -= 11 * dt; for (let k = 0; k < 3; k++) P[j + k] += V[j + k] * dt; const g = (1 - this.age[i] / life) ** 1.4 * 5, o = i * 6; for (let k = 0; k < 3; k++) { L[o + k] = P[j + k]; L[o + 3 + k] = P[j + k] - V[j + k] * .045; } C[o] = this.tint.r * g; C[o + 1] = this.tint.g * g; C[o + 2] = this.tint.b * g; C[o + 3] = C[o] * .15; C[o + 4] = C[o + 1] * .12; C[o + 5] = C[o + 2] * .1; }
    this.points.geometry.attributes.position.needsUpdate = this.points.geometry.attributes.color.needsUpdate = true; if (!alive && this.left <= 0) this.points.visible = false;
  }
  dispose() { this.points.geometry.dispose(); (this.points.material as THREE.Material).dispose(); this.points.removeFromParent(); }
}
