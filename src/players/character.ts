import * as THREE from 'three';
import { clamp, qaxis, qmul, qrot, qcopy, q4, set3, sub, V3, v3 } from '../core/math';
import { Gear, Outfit, PlayerAssets } from './assets';
import { hairMaterial, kitMaterial, KitColors } from './materials';
import { Bn, Body, NB, Pose, Sd } from './rig';

/** Skeleton whose matrices are written straight from a Pose; the Bone objects are never traversed. */
class PoseSkeleton extends THREE.Skeleton {
  constructor() { super(DUMMY, INV); this.computeBoneTexture(); } override update() { /* filled by Character.write */ }
}
const DUMMY = Array.from({ length: NB }, () => new THREE.Bone()), INV = Array.from({ length: NB }, () => new THREE.Matrix4());
const yawQ = q4(), wq = q4(), t0 = v3(), t1 = v3(), t2 = v3();

const skinMats = new Map<THREE.Texture, THREE.Material>();
export interface CharOpts { look: string; outfit: Outfit; kit: KitColors; print: THREE.Texture | null; cell: [number, number, number, number]; front: [number, number, number, number]; skin: (t: THREE.Texture) => THREE.Material }

export class Character {
  readonly mesh: THREE.SkinnedMesh; readonly body: Body; readonly pose = new Pose(); pos: V3 = v3(); yaw = 0; kitMat: THREE.MeshStandardMaterial;
  private skel = new PoseSkeleton(); private lod = -1; private hairMat: THREE.Material; outfit: Outfit;
  /** world-space bone origins after write() */
  constructor(private A: PlayerAssets, readonly o: CharOpts) {
    const L = A.look(o.look); this.body = L.body; this.outfit = o.outfit; this.kitMat = kitMaterial(A.kit, A.kitN, o.print, o.kit, o.cell, o.front); let sk = skinMats.get(L.skin); if (!sk) skinMats.set(L.skin, (sk = o.skin(L.skin)));
    this.hairMat = hairMaterial(A.hair, L.body.meta.hairColor); this.mesh = new THREE.SkinnedMesh(A.geometry(o.look, o.outfit, 0), [sk, this.kitMat, this.hairMat]);
    this.mesh.bind(this.skel, A.bindMatrix()); this.mesh.matrixAutoUpdate = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.35); this.setLod(0);
  }
  setLod(l: number) { if (l === this.lod) return; this.lod = l; this.mesh.geometry = this.A.geometry(this.o.look, this.outfit, l); }
  setGear(g: Gear) { this.outfit = { ...this.outfit, gear: g }; const l = this.lod; this.lod = -1; this.setLod(l); }
  /** pick detail from distance and field of view (screen size) */
  autoLod(cam: THREE.PerspectiveCamera, bias: number) { const d = Math.hypot(cam.position.x - this.pos[0], cam.position.y - this.pos[1] - 1, cam.position.z - this.pos[2]) * Math.tan(cam.fov * Math.PI / 360) * bias; const h = this.lod < 0 ? 1 : this.lod === 0 ? 1.12 : .92; this.setLod(d < 4.6 * h ? 0 : d < 15 * h ? 1 : 2); }
  /** pose (character space) -> bone matrices (world space) */
  write() {
    const m = this.skel.boneMatrices as Float32Array, P = this.pose, J = this.body.J, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), [X, Y, Z] = this.pos; qaxis(yawQ, 0, 1, 0, this.yaw);
    for (let i = 0; i < NB; i++) {
      const q = qmul(wq, yawQ, P.q[i]), p = P.p[i], j = J[i], x = q[0], y = q[1], z = q[2], w = q[3], o = i * 16;
      const a = 1 - 2 * (y * y + z * z), b = 2 * (x * y + z * w), c = 2 * (x * z - y * w), d = 2 * (x * y - z * w), e = 1 - 2 * (x * x + z * z), f = 2 * (y * z + x * w), g = 2 * (x * z + y * w), h = 2 * (y * z - x * w), k = 1 - 2 * (x * x + y * y);
      m[o] = a; m[o + 1] = b; m[o + 2] = c; m[o + 3] = 0; m[o + 4] = d; m[o + 5] = e; m[o + 6] = f; m[o + 7] = 0; m[o + 8] = g; m[o + 9] = h; m[o + 10] = k; m[o + 11] = 0;
      const wx = X + cy * p[0] + sy * p[2], wy = Y + p[1], wz = Z - sy * p[0] + cy * p[2];
      m[o + 12] = wx - (a * j[0] + d * j[1] + g * j[2]); m[o + 13] = wy - (b * j[0] + e * j[1] + h * j[2]); m[o + 14] = wz - (c * j[0] + f * j[1] + k * j[2]); m[o + 15] = 1;
    }
    this.skel.boneTexture!.needsUpdate = true; this.toWorld(t0, P.p[Bn.Spine]); this.mesh.boundingSphere!.center.set(t0[0], t0[1], t0[2]);
  }
  toWorld(o: V3, p: V3): V3 { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), x = p[0], z = p[2]; return set3(o, this.pos[0] + c * x + s * z, this.pos[1] + p[1], this.pos[2] - s * x + c * z); }
  toLocal(o: V3, w: V3): V3 { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), x = w[0] - this.pos[0], z = w[2] - this.pos[2]; return set3(o, c * x - s * z, w[1] - this.pos[1], s * x + c * z); }
  dirWorld(o: V3, d: V3): V3 { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), x = d[0], z = d[2]; return set3(o, c * x + s * z, d[1], -s * x + c * z); }
  /** where a ball cradled by both hands sits; `w` tells how far the hands are still together (1) or have come apart (0) */
  hold(o: V3, right: boolean): number { this.palm(o, right); this.palm(t2, !right); const d = Math.hypot(o[0] - t2[0], o[1] - t2[1], o[2] - t2[2]), w = d < .10 ? 1 : d > .24 ? 0 : 1 - (d - .10) / .14; for (let k = 0; k < 3; k++) o[k] += (t2[k] - o[k]) * .5 * w; return w; }
  /** centre of the palm in world space (where a ball sits) */
  palm(o: V3, right = true): V3 { const O = right ? Bn.R : Bn.L, S = this.body.side[right ? 1 : 0], q = this.pose.q[O + Sd.Hand]; for (let k = 0; k < 3; k++) t1[k] = S.h0[k] * .095 + S.p0[k] * .045; qrot(t1, q, t1); const p = this.pose.p[O + Sd.Hand]; set3(t1, p[0] + t1[0], p[1] + t1[1], p[2] + t1[2]); return this.toWorld(o, t1); }
  headPos(o: V3): V3 { sub(t0, [0, this.body.J[Bn.Head][1] + .09, .05], this.body.J[Bn.Head]); qrot(t0, this.pose.q[Bn.Head], t0); const p = this.pose.p[Bn.Head]; set3(t0, p[0] + t0[0], p[1] + t0[1], p[2] + t0[2]); return this.toWorld(o, t0); }
  /** place a bat mesh from the solved bat frame, or in the right hand when running */
  placeBat(b: THREE.Object3D, inHand: number) {
    const P = this.pose, d = v3(), f = v3(), p = v3(); if (P.bat.on) { this.dirWorld(d, P.bat.d); this.dirWorld(f, P.bat.f); this.toWorld(p, P.bat.p); }
    else { const O = inHand ? Bn.R : Bn.L, S = this.body.side[inHand], q = P.q[O + Sd.Hand]; const thumb = v3(); sub(thumb, this.body.J[O + Sd.Index1], this.body.meta.pinky[inHand]); qrot(d, q, thumb); const l = Math.hypot(...d); for (let k = 0; k < 3; k++) d[k] = -d[k] / l; qrot(f, q, S.p0); f[0] = -f[0]; f[1] = -f[1]; f[2] = -f[2]; this.palm(p, !!inHand); this.dirWorld(d, set3(d, -d[0], -d[1], -d[2])); this.dirWorld(f, f); for (let k = 0; k < 3; k++) p[k] -= d[k] * .12; }
    const k = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; f[0] -= d[0] * k; f[1] -= d[1] * k; f[2] -= d[2] * k; const fl = Math.hypot(...f) || 1; f[0] /= fl; f[1] /= fl; f[2] /= fl; const y = [-d[0], -d[1], -d[2]], x = [y[1] * f[2] - y[2] * f[1], y[2] * f[0] - y[0] * f[2], y[0] * f[1] - y[1] * f[0]];
    b.matrixAutoUpdate = false; b.matrix.set(x[0], y[0], f[0], p[0], x[1], y[1], f[1], p[1], x[2], y[2], f[2], p[2], 0, 0, 0, 1); b.matrixWorldNeedsUpdate = true;
  }
  dispose() { this.kitMat.dispose(); this.hairMat.dispose(); this.skel.dispose(); }
}
void clamp; void qcopy;
