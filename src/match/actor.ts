// A player on the field: mocap locomotion underneath, authored clips on top, IK reaching for the real ball.
import * as THREE from 'three';
import { clamp, damp, q4, qcopy, qslerp, smooth, V3, v3, wrapPi, qrot } from '../core/math';
import type { Character } from '../players/character';
import { aimHead, at, Bn, Sd, carryBat, Clip, ctlBuf, holdBat, limitBat, limitPose, limitSpeed, mirror, Pose, solve , follow, LIFTED, rideHand, PALM, cheerArms, trackOf, Track } from '../players/rig';
import { CLIP_SPEED, ClipName, Motion } from '../players/motion';
import { inPlace, Move, press } from '../players/dives';
import { READYF, FIELD, RELAX } from '../players/actions';

export interface Play { clip: Clip; t: number; rate: number; /** seconds until bat meets ball: the stroke is paced so that it arrives just then */ due?: number; span?: number; /** clip time the bat has got to: it keeps to its path but turns no faster than a bat can */ bt?: number; mir: boolean; end: number; /** character-space shift applied to pos when the clip ends */ root?: V3; hold?: boolean; edit?: (buf: Float32Array, t: number) => void; onEnd?: () => void; /** a dive: it carries the player along and rests the body on the turf */ ground?: Move; /** footsteps that carry the run into the clip */ steps?: Steps; gone?: number; /** one-shot callbacks at clip times */ cue?: [number, () => void][]; kind: string }
/** how a run ends on the ball: where to be and which way to face at time 0, and the speed carried in and out */
export interface Steps { x: number; z: number; yaw: number; lead: number; v0: [number, number]; vx: number; vz: number; /** seconds the leftover speed takes to die away */ out: number; x0?: number; z0?: number; yaw0?: number; gone?: [number, number]; foot?: number[][][]; back?: number; off?: number[] }
const buf = ctlBuf(), Q0 = q4(), tmpL = v3(), hL = v3(), tH = v3(), set0 = (a: V3) => { a[0] = a[1] = a[2] = 0; };
const readyClip = new Clip([[0, READYF]]), relaxClip = new Clip([[0, RELAX]]);
export class Actor {
  pos: V3; vel: V3 = [0, 0, 0]; yaw = 0; yawT = 0; speed = 0; maxSpeed = 6.6; readonly maxRun = 6.4; accel = 7.5; target: [number, number] | null = null; stopR = .12; turn = 9;
  /** what the player does when standing still */ rest: Clip | null = null; restMir = false; idle: ClipName = 'idle'; ready = 0;
  play: Play | null = null; phase = Math.random(); look: V3 | null = null; lookW = 0; /** the ball being taken: world position, the way it travels, and how much hands and palms go to it */ reach: V3 | null = null; reachV: V3 | null = null; reachW = 0; /** 0 both hands, -1 left, 1 right */ reachSide: -1 | 0 | 1 = 0; /** the hand is given to somebody: the way the palm looks and the fingers point, in the world */ clasp: { palm: V3; tips: V3 } | null = null; /** fingers point up (over the chest) */ tipsUp = false; /** both hands are still round the ball */ cradle = 0; private planted: { x: number; z: number; u: number; fx: number; fz: number; tx: number; tz: number }[] | null = null; /** arms while running off to celebrate: 1 wings, 2 ball held high */ cheer = 0; private cheerW = 0; /** the ball is in the left hand */ inLeft = false; /** seconds after a dive until standing */ up = 0; hasBall = false; bat: THREE.Object3D | null = null; visible = true;
  private from = new Pose(); private cur = new Pose(); /** what was on screen in the last frame */ private was = new Pose(); private fresh = true; private lastYaw = 0; private clock = Math.random() * 9; private easy = false; /** leaning on the bat: no tapping, no shifting of the feet */ still = false; private fade = 0; private fadeT = .2; private mode = ''; private lw = 0; private smoothYaw = 0; info = -1; role = '';
  constructor(public ch: Character, private motion: Motion) { this.pos = ch.pos; this.idle = Math.random() < .5 ? 'idle' : 'idle2'; }
  /** instant placement (used on camera cuts) */
  place(x: number, z: number, yaw: number) { this.pos[0] = x; this.pos[1] = 0; this.pos[2] = z; this.yaw = this.yawT = yaw; this.vel = [0, 0, 0]; this.speed = 0; this.target = null; this.play = null; this.stride = null; this.fade = 0; this.mode = ''; this.reach = null; this.reachW = 0; this.clasp = null; this.hasBall = false; this.cheer = 0; this.cheerW = 0; this.lw = 0; this.fresh = true; this.lastYaw = yaw; this.easy = this.still = false; }
  goto(x: number, z: number, speed = 6.6, stopR = .12) { this.target = [x, z]; this.maxSpeed = speed; this.stopR = stopR; }
  face(x: number, z: number) { this.yawT = Math.atan2(x - this.pos[0], z - this.pos[2]); }
  act(kind: string, clip: Clip, o: Partial<Play> = {}, fade = .16) { this.startFade(fade); this.easy = false; this.play = { clip, t: clip.start, rate: 1, mir: false, end: clip.end, kind, ...o }; return this.play; }
  /** the root was teleported by `d` (character space, metres): keep the fade-from pose where it was on screen */
  rebase(d: V3) { this.from.hips[0] -= d[0]; this.from.hips[2] -= d[2]; }
  /** run a stroke up to the ball: whatever time there is gets shared out by how far bat, wrists and elbows have to turn */
  private pace(P: Play, dt: number) {
    const T = trackOf(this.ch.body, P.clip, P.mir), D = T.todo, had = P.span === undefined ? (P.due = Math.max(P.due!, D[0] * 1.03)) : P.due!; P.span ??= Math.min(had, LIFTED); let left = (P.due = had - dt); if (left <= 0) { P.t = -left * P.rate; P.due = undefined; return; } if (left >= LIFTED) { P.t = -left; return; }
    left *= D[0] / P.span; let i = D.length - 1; while (i > 0 && D[i] < left) i--; const a = D[i], b = D[i + 1] ?? 0; P.t = Math.max(P.t, Math.min(0, -LIFTED + (i + clamp((a - left) / Math.max(1e-6, a - b), 0, 1)) / 60));
  }
  stopAct(fade = .2) { if (this.play) { this.startFade(fade); this.play = null; } }
  private startFade(t: number) { this.from.copy(this.was); this.fade = this.mode ? t : 0; this.fadeT = Math.max(.01, t); }
  /** joints and skin never quite end where they were sent: what the hands missed the ball by goes into the next frame's target */
  private miss = v3();
  private correct() { const o = this.ch.pose, T = this.taking, b = this.ch.body; for (let k = 0; k < 3; k++) hL[k] = 0; let n = 0; for (let si = 0; si < 2; si++) { if (T.side && T.side !== (si ? 1 : -1)) continue; const O = (si ? Bn.R : Bn.L) + Sd.Hand, S = b.side[si]; for (let k = 0; k < 3; k++) tH[k] = S.h0[k] * PALM[0] + S.p0[k] * PALM[1]; qrot(tH, o.q[O], tH); for (let k = 0; k < 3; k++) hL[k] += o.p[O][k] + tH[k]; n++; } this.ch.toLocal(tH, this.reach!); for (let k = 0; k < 3; k++) this.miss[k] = clamp(this.miss[k] + (tH[k] - hL[k] / n) * .35 * this.reachW, -.10, .10); }
  private taking = { at: v3(), palm: v3(), tips: v3(), w: 0, side: 0 as -1 | 0 | 1 };
  /** arrive on the ball: the run slows down along a smooth path to the spot while each foot is picked up and put down once, and stays put in between */
  walkIn(a: Play, c: Float32Array, dt: number) {
    const P = a.steps!, s = this.ch.body.s, p = this.pos, t = a.t; if (!P.foot) {
      P.x0 = p[0]; P.z0 = p[2]; P.yaw0 = this.yaw; P.gone = [0, 0]; const cs = Math.cos(this.yaw), sn = Math.sin(this.yaw), w = this.was, put = (o: number[], k: number, X: number, Z: number, Y: number, buf: Float32Array) => { const C = Math.cos(Y), N = Math.sin(Y), x = buf[k] * s, z = (buf[k + 2] + .1) * s; o[0] = X + C * x + N * z; o[1] = Z - N * x + C * z; o[2] = Y + buf[k + 3] / 57.2958; };
      P.foot = [0, 1].map((i) => { const j = w.p[(i ? Bn.R : Bn.L) + Sd.Toe], q = [[p[0] + cs * j[0] + sn * j[2], p[2] - sn * j[0] + cs * j[2], this.yaw], [0, 0, 0], [0, 0, 0]]; return q; });
      a.clip.sample(0, lag); if (a.mir) mirror(lag); for (let i = 0; i < 2; i++) put(P.foot[i][1], at(i ? 'fr' : 'fl'), P.x, P.z, P.yaw, lag); P.back = lag[at('fr') + 2] < lag[at('fl') + 2] ? 1 : 0; const E: [number, number] = [P.x + P.vx * P.out / 2, P.z + P.vz * P.out / 2]; a.clip.sample(a.clip.end, lag); if (a.mir) mirror(lag); for (let i = 0; i < 2; i++) put(P.foot[i][2], at(i ? 'fr' : 'fl'), E[0], E[1], P.yaw, lag);
    }
    const L = P.lead, u = clamp(1 + t / L, 0, 1); let X = 0, Z = 0; const path = (t: number) => { const u = clamp(1 + t / L, 0, 1), u2 = u * u, u3 = u2 * u, h1 = 3 * u2 - 2 * u3, h2 = u3 - 2 * u2 + u, h3 = u3 - u2, w = clamp(t, 0, P.out), k = w - w * w / (2 * P.out); X = h1 * (P.x - P.x0!) + (h2 * P.v0[0] + h3 * P.vx) * L + P.vx * k; Z = h1 * (P.z - P.z0!) + (h2 * P.v0[1] + h3 * P.vz) * L + P.vz * k; };
    // a foot leaves the ground once the hips have run on past it
    if (!P.off) P.off = [0, 1].map((i) => { const F = P.foot![i][0]; let q = -L; const last = i === P.back ? -L : -L * .56; for (; q < last; q += .02) { path(q); if (Math.hypot(P.x0! + X - F[0], P.z0! + Z - F[1]) > .46) break; } return Math.min(q, last); }); path(t);
    p[0] += X - P.gone![0]; p[2] += Z - P.gone![1]; P.gone![0] = X; P.gone![1] = Z; this.yaw = this.yawT = wrapPi(P.yaw0! + wrapPi(P.yaw - P.yaw0!) * smooth(0, .75, u)); void dt;
    const C = Math.cos(this.yaw), N = Math.sin(this.yaw); for (let i = 0; i < 2; i++) {
      const F = P.foot[i], back = i === P.back, in0 = P.off[i], in1 = back ? -L * .46 : -.03, out0 = back ? .07 : .38, out1 = back ? .34 : .62; const A = t < out0 ? F[0] : F[1], B = t < out0 ? F[1] : F[2], v = t < out0 ? clamp((t - in0) / (in1 - in0), 0, 1) : clamp((t - out0) / (out1 - out0), 0, 1), e = smooth(0, 1, v), far = Math.hypot(B[0] - A[0], B[1] - A[1]);
      let x = A[0] + (B[0] - A[0]) * e - p[0], z = A[1] + (B[1] - A[1]) * e - p[2]; const reach = Math.hypot(x, z), most = .74 * s; if (reach > most) { x *= most / reach; z *= most / reach; } const K = at(i ? 'fr' : 'fl'), air = Math.sin(Math.PI * v) * Math.min(1, far * 1.6); c[K] = (C * x - N * z) / s; c[K + 2] = (N * x + C * z) / s - .1; c[K + 3] = wrapPi(A[2] + wrapPi(B[2] - A[2]) * e - this.yaw) * 57.2958; c[K + 1] += air * .13; c[K + 4] += air * (v < .55 ? 38 : 6);
    }
  }
  /** small steps while the batter moves about in the stance: a foot stays where it is until the body has gone past it */
  private shuffle(c: Float32Array, dt: number) {
    const s = this.ch.body.s, C = Math.cos(this.yaw), N = Math.sin(this.yaw), K = [at('fl'), at('fr')], home = K.map((k) => { const x = c[k] * s, z = c[k + 2] * s; return [this.pos[0] + C * x + N * z, this.pos[2] - N * x + C * z]; });
    if (!this.planted || this.fresh || home.some((q, i) => Math.hypot(q[0] - this.planted![i].x, q[1] - this.planted![i].z) > .5)) { this.planted = home.map(([x, z]) => ({ x, z, u: 1, fx: x, fz: z, tx: x, tz: z })); return; }
    const F = this.planted; F.forEach((f, i) => { const [hx, hz] = home[i], off = Math.hypot(hx - f.x, hz - f.z), o = F[1 - i]; if (f.u >= 1 && o.u >= 1 && off > .07 && off >= Math.hypot(home[1 - i][0] - o.x, home[1 - i][1] - o.z) - 1e-4) { f.u = 0; f.fx = f.x; f.fz = f.z; } if (f.u < 1) { f.u = Math.min(1, f.u + dt / .17); f.tx = hx + (hx - f.fx) * .35 * (1 - f.u); f.tz = hz; const e = smooth(0, 1, f.u); f.x = f.fx + (f.tx - f.fx) * e; f.z = f.fz + (f.tz - f.fz) * e; } const dx = f.x - this.pos[0], dz = f.z - this.pos[2]; c[K[i]] = (C * dx - N * dz) / s; c[K[i] + 2] = (N * dx + C * dz) / s; const l = Math.sin(Math.PI * f.u) * .045; c[K[i] + 1] += l; c[K[i] + 4] += l * 260; });
  }
  /** coming down the pitch: `d` metres in `T` seconds, the back foot passing behind the front one, whatever the arms are doing meanwhile */
  stride: { t: number; T: number; d: number; gone: number } | null = null;
  /** metres still to go */ get toGo() { const S = this.stride; return S ? S.d - S.gone : 0; }
  private walkOut(c: Float32Array, dt: number) {
    const S = this.stride!, s = this.ch.body.s; S.t += dt; const u = clamp(S.t / S.T, 0, 1), at0 = S.d * smooth(0, 1, u), q = at0 - S.gone; S.gone = at0; this.pos[0] += Math.sin(this.yaw) * q; this.pos[2] += Math.cos(this.yaw) * q; const m = this.restMir ? -1 : 1;
    const back = clamp(u / .56, 0, 1), front = clamp((u - .42) / .58, 0, 1), bl = Math.sin(Math.PI * back), fl = Math.sin(Math.PI * front), B = at(this.restMir ? 'fl' : 'fr'), F = at(this.restMir ? 'fr' : 'fl'); c[B + 2] += (S.d * smooth(0, 1, back) - at0) / s; c[B] += .15 * m * bl; c[B + 1] += .09 * bl; c[B + 4] += 24 * bl; c[F + 2] += (S.d * smooth(0, 1, front) - at0) / s; c[F + 1] += .08 * fl; c[F + 4] -= 8 * fl; c[at('pel') + 1] -= .035 * Math.sin(Math.PI * u); if (u >= 1) this.stride = null;
  }
  distTo(x: number, z: number) { return Math.hypot(x - this.pos[0], z - this.pos[2]); }
  update(dt: number) {
    const P = this.play, p = this.pos; let mode: string; this.clock += dt;
    // the heading was set from outside: keep the body where it was on screen and let the fade turn it round the short way
    const jump = wrapPi(this.yaw - this.lastYaw); if (!this.fresh && Math.abs(jump) > .004) { this.was.turn(-jump); if (this.fade > 0) this.from.turn(-jump); else if (Math.abs(jump) > .06) this.startFade(.26); }
    if (P) { if (P.due !== undefined && this.bat) this.pace(P, dt); else P.t += dt * P.rate; if (P.hold && P.t > P.end) P.t = P.end; /* held poses wait at their end instead of running on into the rest of the clip */ while (P.cue?.length && P.t >= P.cue[0][0]) P.cue.shift()![1](); if (this.play === P && P.t >= P.end && !P.hold) { if (P.root) this.shiftRoot(P.root, P.mir); this.startFade(P.kind === 'shot' ? .52 : .3); this.easy = P.kind === 'shot'; this.play = null; P.onEnd?.(); if (P.root) this.shiftFrom(P.root, P.mir); } }
    if (!this.play || this.play.kind === 'throwrun') {
      if (this.target) {
        const dx = this.target[0] - p[0], dz = this.target[1] - p[2], d = Math.hypot(dx, dz); if (d < this.stopR || (d < .5 && dx * this.vel[0] + dz * this.vel[2] < 0)) { this.target = null; this.speed *= .4; }
        else { const want = Math.min(this.maxSpeed, Math.sqrt(2 * 9 * d) + .5), hd = Math.atan2(dx, dz), off = Math.abs(wrapPi(hd - this.yaw)), k = off > 1.6 ? .3 : 1; this.speed += clamp(want * k - this.speed, -14 * dt, this.accel * dt); this.yawT = hd; this.vel[0] = dx / d * this.speed; this.vel[2] = dz / d * this.speed; p[0] += this.vel[0] * dt; p[2] += this.vel[2] * dt; }
      } else { this.speed = Math.max(0, this.speed - 16 * dt); const l = Math.hypot(this.vel[0], this.vel[2]) || 1; p[0] += this.vel[0] / l * this.speed * dt; p[2] += this.vel[2] / l * this.speed * dt; }
      const old = this.yaw; this.yaw = wrapPi(this.yaw + clamp(wrapPi(this.yawT - this.yaw) * Math.min(1, this.turn * dt), -11 * dt, 11 * dt)); this.smoothYaw = damp(this.smoothYaw, dt > 0 ? wrapPi(this.yaw - old) / dt : 0, 8, dt);
    }
    // a thrower finishes turning to the target while the arm goes back
    if (this.play?.kind === 'throw' && this.play.t < -.02) this.yaw = wrapPi(this.yaw + clamp(wrapPi(this.yawT - this.yaw) * Math.min(1, 14 * dt), -9 * dt, 9 * dt));
    // --- base pose
    const c = this.cur, b = this.ch.body, look = this.look && this.lookW > 0 ? this.look : null; this.lw = damp(this.lw, look ? this.lookW : 0, 7, dt); if (look) { this.ch.yaw = this.yaw; this.ch.toLocal(tmpL, look); }
    const a = this.play; if (a) mode = 'a:' + a.kind; else if (this.speed > .35) mode = this.speed < 2.5 ? 'walk' : this.speed < 4.7 ? 'jog' : 'run'; else mode = this.rest ? 'rest' : this.ready > .5 ? 'ready' : 'idle';
    if (mode !== this.mode) { if (!a && this.fade <= 0 && this.mode && !this.mode.startsWith('a:')) this.startFade(mode === 'idle' || mode === 'ready' || mode === 'rest' ? .34 : .24); this.mode = mode; }
    let looked = false;
    if (a || mode === 'rest' || mode === 'ready') {
      const cl = a ? a.clip : mode === 'rest' ? (this.easy ? relaxClip : this.rest!) : readyClip, mir = a ? a.mir : this.restMir; cl.sample(a ? a.t : 0, buf); if (a?.kind === 'shot' && this.bat) { const t = (a.bt = batTime(trackOf(b, a.clip, mir), a.bt ?? a.t, a.t, dt)); if (t < a.t) { a.clip.sample(t, lag); for (const [k, n] of DRIVEN) for (let i = 0; i < n; i++) buf[k + i] = lag[k + i]; } }
      if (a?.ground) { const m = a.ground, g = inPlace(buf, a.t, m), q = (g - (a.gone ?? g)) * b.s * (mir && !m.axis ? -1 : 1), cs = Math.cos(this.yaw), sn = Math.sin(this.yaw); a.gone = g; if (m.axis) { p[0] += sn * q; p[2] += cs * q; } else { p[0] += cs * q; p[2] -= sn * q; } }
      if (mir) mirror(buf); if (a?.steps) this.walkIn(a, buf, dt); a?.edit?.(buf, a.t); if (this.stride) this.walkOut(buf, dt); if (a?.ground) press(b, buf, a.t, a.ground);
      if (!a) { const br = Math.sin(this.clock * 1.7); buf[at('sp')] += br * .8; buf[at('pel') + 1] += br * .003; if (this.bat && !this.easy && !this.still) { const k = Math.max(0, Math.sin(this.clock * 4.1)) ** 2 * smooth(.1, .5, Math.sin(this.clock * .9)); buf[at('bat') + 1] += k * .035; buf[at('pel') + 1] -= k * .008; buf[at('pel') + 2] += Math.sin(this.clock * .8) * .008; } }
      if (mode === 'rest' && this.bat && !this.easy && !this.still) this.shuffle(buf, dt); else this.planted = null;
      const T = this.taking; let on = false; if (this.reach && this.reachW > .001) { on = true; this.ch.yaw = this.yaw; this.ch.toLocal(T.at, this.reach); for (let k = 0; k < 3; k++) T.at[k] += this.miss[k] * this.reachW; const v = this.reachV, c0 = Math.cos(this.yaw), n0 = Math.sin(this.yaw), g = a?.ground; if (v) { T.palm[0] = -(c0 * v[0] - n0 * v[2]); T.palm[1] = -v[1]; T.palm[2] = -(n0 * v[0] + c0 * v[2]); } else { T.palm[0] = 0; T.palm[1] = 0; T.palm[2] = 1; }
        const y = T.at[1] / b.s; if (g) { const m = mir && !g.axis ? -1 : 1; T.tips[0] = g.axis ? 0 : m; T.tips[1] = g.kind === 'leap' ? 1.2 : -.1; T.tips[2] = g.axis ? 1 : .25; T.palm[0] *= .5; T.palm[1] = Math.max(T.palm[1], .5); } else if (this.tipsUp) { T.palm[1] = clamp(T.palm[1], -.2, .8); T.tips[0] = 0; T.tips[1] = 1; T.tips[2] = .35 * (1 - smooth(1.5, 1.9, y)) - .5 * T.palm[1]; } else if (this.reachSide && y < .5) { /* one hand down on a ball that runs away or across: from above and behind it */ T.palm[0] = clamp(T.palm[0], -.5, .5); T.palm[1] = -.35; T.palm[2] = Math.max(.8, T.palm[2]); T.tips[0] = 0; T.tips[1] = -1; T.tips[2] = .35; } else { T.palm[1] = clamp(T.palm[1], .1, 1); T.tips[0] = 0; T.tips[1] = -1; T.tips[2] = .55; } if (this.clasp) for (const [o, q] of [[T.palm, this.clasp.palm], [T.tips, this.clasp.tips]]) { o[0] = c0 * q[0] - n0 * q[2]; o[1] = q[1]; o[2] = n0 * q[0] + c0 * q[2]; } T.w = this.reachW; T.side = this.reachSide; }
      solve(b, buf, c, { look: look && this.lw > .02 ? tmpL : null, lookW: this.lw * (a && a.kind === 'dive' ? .3 : 1), mirrored: mir, take: on ? T : null }); looked = true;
    } else {
      const n: ClipName = mode === 'idle' ? this.idle : mode === 'walk' ? 'walk' : mode === 'jog' ? 'jog' : 'run'; const spd = mode === 'idle' ? 1 : this.speed / (CLIP_SPEED[n] * b.s); this.phase = (this.phase + dt / this.motion.dur(n) * spd) % 1;
      this.motion.sample(n, this.phase, b, c, this.hasBall || this.bat ? .95 : .4, mode === 'run' ? .06 : 0, clamp(-this.smoothYaw * this.speed * .018, -.22, .22)); this.cheerW = damp(this.cheerW, this.cheer ? 1 : 0, 7, dt); if (this.cheer && this.cheerW > .01) cheerArms(b, c, this.cheer, this.cheerW, this.clock);
    }
    if (!looked) {
      if (look && this.lw > .02) { aimHead(c.q[Bn.Head], c.q[Bn.Spine2], c.p[Bn.Neck], tmpL, this.lw * .9); qslerp(c.q[Bn.Neck], c.q[Bn.Neck], qcopy(Q0, c.q[Bn.Head]), .4 * this.lw); c.fk(b); }
      if (this.bat) carryBat(b, c, this.restMir ? -1 : 1, mode === 'idle' ? 26 : mode === 'walk' ? 16 : 6);
    }
    const o = this.ch.pose; if (this.fade > 0) { this.fade = Math.max(0, this.fade - dt); o.blend(this.from, c, smooth(0, 1, 1 - this.fade / this.fadeT), b); } else o.copy(c);
    // whatever was asked for, joints stay inside their range and move no faster than a body can
    const lim = !this.fresh && dt > 0; if (lim) { limitSpeed(b, o, this.was, dt); limitBat(o, this.was, dt); } follow(o, a && a.kind === 'shot' && this.bat ? trackOf(b, a.clip, a.mir) : null, a ? a.bt ?? a.t : 0, this.fade > 0 ? this.from : null, smooth(0, 1, 1 - this.fade / this.fadeT)); holdBat(b, o, lim ? this.was : null, dt); limitPose(b, o); rideHand(b, o); if (lim) limitBat(o, this.was, dt); if (this.reach && this.reachW > .3) this.correct(); else set0(this.miss); this.was.copy(o); this.fresh = false; this.lastYaw = this.yaw;
    this.commit();
  }
  commit() { this.ch.yaw = this.yaw; this.ch.write(); if (this.bat) this.ch.placeBat(this.bat, 1); }
  private shiftRoot(r: V3, mir: boolean) { const s = this.ch.body.s, x = r[0] * s * (mir ? -1 : 1), z = r[2] * s, c = Math.cos(this.yaw), n = Math.sin(this.yaw); this.pos[0] += c * x + n * z; this.pos[2] += -n * x + c * z; }
  private shiftFrom(r: V3, mir: boolean) { const s = this.ch.body.s; this.from.hips[0] -= r[0] * s * (mir ? -1 : 1); this.from.hips[2] -= r[2] * s; }
}
const lag = ctlBuf(), DRIVEN: [number, number][] = [[at('bat'), 3], [at('bd'), 3], [at('bf'), 3], [at('el'), 3], [at('er'), 3]];
/** how far along its path a bat gets from clip time `from` towards `to` in `dt` seconds */
function batTime(T: Track, from: number, to: number, dt: number): number {
  let t = from, left = dt; while (t < to - 1e-6) { const x = (t - T.from) * 60, i = clamp(Math.floor(x + 1e-6), 0, T.need.length - 1), end = Math.min(to, i >= T.need.length - 1 || x < 0 ? to : T.from + (i + 1) / 60), cost = (end - t) * 60 * T.need[i]; if (cost > left) return t + (end - t) * left / cost; left -= cost; t = end; } return to;
}
/** Start of a stroke that has to meet the ball in `lead` seconds. */
export function strokeStart(lead: number, soft = false): Pick<Play, 't' | 'due'> { const due = Math.max(lead, soft ? SOFT : LEAST); return { t: -Math.max(due, LIFTED), due }; }
/** no stroke is quicker than this from lifted bat to ball; played later still, the bat is late too */
const LEAST = .1, SOFT = .16;
/** Clip editor: bring the bat to the real ball around contact. The ball may meet the blade a little above or below the middle; most of the rest
 * comes from the body (hips over to the line, knees for the height), and the arms only do what arms can do without breaking the stroke. */
export function batRetarget(delta: V3, s: number, inT = .16, outT = .16, foot = .2, lead = .3) {
  // a ball too far from the stroke's own line: the batter steps across or makes room, the arms do the rest
  const far = Math.abs(delta[0]) - .14, go = far > 0 ? Math.min(far, foot) * Math.sign(delta[0]) / s : 0, FL = at('fl'), FR = at('fr'); delta = [delta[0] - go * s, delta[1], delta[2]];
  const d: V3 = [clamp(delta[0], -.42, .42) / s, clamp(delta[1], -.38, .5) / s, clamp(delta[2], -.35, .35) / s], B = at('bat'), D = at('bd'), P = at('pel'), S = at('sp');
  return (c: Float32Array, t: number) => {
    if (go) { const g = go * smooth(-lead, -lead * .3, t) * (1 - smooth(.45, .95, t)); c[P] += g; c[FL] += g; c[FR] += g; c[B] += g; }
    const w = t <= 0 ? smooth(-inT * 1.6, 0, t) : 1 - smooth(.03, outT * 2, t); if (w <= 0) return;
    const al = clamp(d[0] * c[D] + d[1] * c[D + 1] + d[2] * c[D + 2], -.14, .14), x = d[0] - al * c[D], y = d[1] - al * c[D + 1], z = d[2] - al * c[D + 2], bx = clamp(x * .55, -.16, .16), by = y < 0 ? Math.max(-.14, y * .5) : Math.min(.07, y * .4), bz = clamp(z * .35, -.08, .08);
    let ax = x - bx, ay = y - by, az = z - bz; const l = Math.hypot(ax, ay, az), k = l > .13 ? .13 / l : 1; ax *= k; ay *= k; az *= k;
    c[P] += bx * w; c[P + 1] += by * w; c[P + 2] += bz * w; c[S] -= clamp(y * 14, -6, 8) * w; c[B] += (bx + ax) * w; c[B + 1] += (by + ay) * w; c[B + 2] += (bz + az) * w;
  };
}
export const FC = FIELD;
