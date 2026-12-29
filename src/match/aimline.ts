// Where the stroke is aimed: chevrons on the grass in front of the batter. One small quad.
import * as THREE from 'three';
const TINT = { push: '#dfe8ee', stroke: '#ffd23c', loft: '#ff8a3c' };
export class AimLine {
  mesh: THREE.Mesh; private u = { uT: { value: 0 }, uA: { value: 0 }, uC: { value: new THREE.Color() } };
  constructor() {
    const g = new THREE.PlaneGeometry(.62, 5.4).rotateX(-Math.PI / 2).translate(0, .014, -4.1);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vU; uniform float uT, uA; uniform vec3 uC; void main() { float x = abs(vU.x - .5) * 2., f = fract(vU.y * 6. + x * .55 - uT * 1.6), w = fwidth(vU.y * 6.) * 1.5; float c = smoothstep(.0, w, f) * (1. - smoothstep(.40, .40 + w, f)) * (1. - smoothstep(.86, .92, x)); gl_FragColor = vec4(uC, c * uA * smoothstep(0., .18, vU.y) * smoothstep(1., .55, vU.y)); }' })); this.mesh.visible = false; this.mesh.renderOrder = 2;
  }
  update(dt: number, on: boolean, x: number, z: number, world: number, mode: keyof typeof TINT) { const A = this.u.uA; A.value += ((on ? .85 : 0) - A.value) * Math.min(1, dt * 10); this.mesh.visible = A.value > .01; if (!this.mesh.visible) return; this.u.uT.value += dt; this.u.uC.value.set(TINT[mode]); this.mesh.position.set(x, 0, z); this.mesh.rotation.y = world; }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent(); }
}
