// Mocap playback (run / jog / walk / idle), already retargeted by tools/motion.mjs.
import { Q, q4, qcopy, qslerp, qeuler, qmul, V3 } from '../core/math';
import { Bn, Body, fingers, Pose, Sd } from './rig';
export interface MotionData { fps: number; bones: string[]; clips: Record<string, { frames: number; dur: number; q: number[]; hips: number[]; h: number }> }
export type ClipName = 'idle' | 'idle2' | 'run' | 'jog' | 'walk' | 'walk2';
/** ground speed (m/s) the clip was captured at, for a 1.8 m player */
export const CLIP_SPEED: Record<string, number> = { run: 5.6, jog: 4.4, walk: 1.55, walk2: 1.5 };
const a = q4(), b = q4(), lean = q4();
export class Motion {
  private map: Int16Array; private clips = new Map<string, { frames: number; dur: number; q: Int16Array; hips: Float32Array; h: number }>();
  constructor(d: MotionData, boneNames: string[]) { this.map = Int16Array.from(d.bones, (n) => boneNames.indexOf(n)); for (const [k, c] of Object.entries(d.clips)) this.clips.set(k, { frames: c.frames, dur: c.dur, q: Int16Array.from(c.q), hips: Float32Array.from(c.hips), h: c.h }); }
  dur(n: ClipName) { return this.clips.get(n)!.dur; }
  /** phase 0..1; tilt leans the whole body (pitch, roll) in radians */
  sample(n: ClipName, phase: number, body: Body, o: Pose, grip = .45, pitch = 0, roll = 0) {
    const c = this.clips.get(n)!, F = c.frames, x = ((phase % 1) + 1) % 1 * F, i = Math.floor(x) % F, j = (i + 1) % F, u = x - Math.floor(x), nb = this.map.length;
    const rd = (f: number, k: number, q: Q) => { const s = (f * nb + k) * 4; q[0] = c.q[s] / 1e4; q[1] = c.q[s + 1] / 1e4; q[2] = c.q[s + 2] / 1e4; q[3] = c.q[s + 3] / 1e4; return q; };
    qeuler(lean, pitch, 0, roll);
    for (let k = 0; k < nb; k++) { const t = o.q[this.map[k]]; qslerp(t, rd(i, k, a), rd(j, k, b), u); if (pitch || roll) qmul(t, lean, t); }
    const s = body.J[0][1] * .985, H: V3 = o.hips; for (let k = 0; k < 3; k++) H[k] = c.hips[i * 3 + k] * (1 - u) + c.hips[j * 3 + k] * u; H[0] *= .9; H[1] = s + (H[1] + (c.h - 1) * .55) * .95; H[2] = Math.sin(pitch) * .1; H[0] -= Math.sin(roll) * .5;
    for (let si = 0; si < 2; si++) { const O = si ? Bn.R : Bn.L, S = body.side[si], fr = Math.floor(0); void fr; qslerp(o.q[O + Sd.Twist], o.q[O + Sd.Fore], o.q[O + Sd.Hand], .5); fingers(S, o.q, O, grip); qcopy(o.q[O + Sd.Toe], o.q[O + Sd.Foot]); }
    o.bat.on = 0; return o.fk(body);
  }
}
