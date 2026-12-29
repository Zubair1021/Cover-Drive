import * as THREE from 'three';
const N = 26;
/** a short fading streak behind a struck ball: one strip whose vertices are rewritten in place */
export class Trail {
  mesh: THREE.Mesh; private pts = new Float32Array(N * 3); private n = 0; private pos: THREE.BufferAttribute; private alpha = { value: 0 }; private acc = 0;
  constructor() {
    const g = new THREE.BufferGeometry(), idx: number[] = [], side = new Float32Array(N * 2); for (let i = 0; i < N; i++) { side[i * 2] = side[i * 2 + 1] = 1 - i / (N - 1); if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
    this.pos = new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('aT', new THREE.BufferAttribute(side, 1)); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({ uniforms: { uA: this.alpha }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute float aT; varying float vT; void main() { vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float uA; varying float vT; void main() { gl_FragColor = vec4(vec3(.95, .97, 1.), vT * vT * uA); }' });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; /* stays in the scene with no area while unused, so its shader is ready before the first hit */ this.mesh.renderOrder = 5;
  }
  reset() { if (this.n) { (this.pos.array as Float32Array).fill(0); this.pos.needsUpdate = true; } this.n = 0; this.alpha.value = 0; }
  /** on: the ball is travelling fast enough to leave a streak. half: half-width in metres at the ball */
  update(dt: number, p: THREE.Vector3, cam: THREE.Vector3, on: boolean, half: number) {
    this.alpha.value += ((on ? .3 : 0) - this.alpha.value) * Math.min(1, dt * 9); if (!on && this.alpha.value < .01) { this.reset(); return; } const P = this.pts; this.acc += dt; if (this.acc > .016 || !this.n) { this.acc = 0; P.copyWithin(3, 0, N * 3 - 3); if (!this.n) for (let i = 1; i < N; i++) { P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; } this.n = 1; } P[0] = p.x; P[1] = p.y; P[2] = p.z;
    const A = this.pos.array as Float32Array; for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3, k = i * 3, dx = P[a] - P[b], dy = P[a + 1] - P[b + 1], dz = P[a + 2] - P[b + 2], vx = cam.x - P[k], vy = cam.y - P[k + 1], vz = cam.z - P[k + 2]; let sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx; const l = Math.hypot(sx, sy, sz) || 1, w = half * (1 - i / N) / l; sx *= w; sy *= w; sz *= w; const o = i * 6; A[o] = P[k] + sx; A[o + 1] = P[k + 1] + sy; A[o + 2] = P[k + 2] + sz; A[o + 3] = P[k] - sx; A[o + 4] = P[k + 1] - sy; A[o + 5] = P[k + 2] - sz; }
    this.pos.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
