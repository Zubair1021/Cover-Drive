// Broadcast camera work: fixed positions are cut to, everything else is damped.
import type { Engine } from '../core/engine';
import { clamp, damp, lerp, V3 } from '../core/math';
import type { Actor } from './actor';

export type Shot = 'batting' | 'bowling' | 'follow' | 'runs' | 'close' | 'orbit' | 'replay' | 'menu' | 'cine' | 'rope' | 'keeper' | 'shy' | 'stand' | 'huddle' | 'umpire' | 'spread';
export interface ReplayAngle { pos: V3; look: V3 | null; /** 0 = locked off, 1 = pan with the ball */ track: number; fov: number; blur: number; /** go exactly where told */ hard?: boolean }

export class CameraRig {
  shot: Shot = 'menu'; hand = 1; subject: Actor | null = null; /** where a six comes down */ stand: V3 = [0, 5, 80]; /** low camera on the boundary */ rope: V3 = [0, 1, 65]; angle: ReplayAngle | null = null; shake = 0; high = false; end = 1; /** set for the keeper shot */ keeper: Actor | null = null; /** the fielder going for the ball, kept in frame with it */ chase: V3 | null = null; private cw = 0;
  private p: V3 = [0, 14, 40]; private l: V3 = [0, 1, 0]; private fov = 40; /** pixels on the left covered by the menu */ inset = 0; private t = 0; private snap = true; private dir: [number, number] = [0, -1];
  constructor(private E: Engine) {}
  /** opening-titles mode: a real match, filmed like a highlights reel */
  cine = false; bowler: Actor | null = null; batter: Actor | null = null; private reel = 0; private view = 0;
  /** the next close-up shows the man from boots to raised hands */ full = false;
  cineBat(view = -1) { this.reel++; this.view = view >= 0 ? view : [5, 4, 6][this.reel % 3]; this.shot = 'cine'; this.snap = true; this.t = 0; }
  cut(s: Shot) { if (this.cine && (s === 'batting' || s === 'bowling')) { this.view = this.reel ? [1, 2, 1, 2, 3][this.reel % 5] : 2; this.shot = 'cine'; this.snap = true; this.t = 0; return; } this.cutTo(s); }
  private cutTo(s: Shot) { this.shot = s; this.snap = true; this.t = 0; }
  /** keep the current framing and glide into the next one */
  glide(s: Shot) { this.shot = s; this.t = 0; }

  /** everybody who could walk in front of a close-up */ others: Actor[] = []; private closeA = .38;
  /** the most flattering angle on `s` with nobody standing in the way */
  private clearAngle(s: Actor) { let best = .38, bs = -9; for (const o of [.38, -.38, .75, -.75, .1, 1.15, -1.15]) { const a = s.yaw + o * this.hand, dx = Math.sin(a), dz = Math.cos(a); let gap = 1.6; for (const x of this.others) { if (x === s) continue; const ex = x.pos[0] - s.pos[0], ez = x.pos[2] - s.pos[2], u = ex * dx + ez * dz; if (u > 4.6 || u < -4.5) continue; const w = Math.abs(ex * dz - ez * dx); gap = Math.min(gap, u > .3 ? w : w + .35); } const v = Math.min(gap, 1.3) - Math.abs(o) * .22; if (v > bs) { bs = v; best = o * this.hand; } } return best; }
  update(dt: number, ball: V3) {
    this.t += dt; const E = this.E, h = this.hand, tall = clamp(1.6 / (innerWidth / innerHeight), 1, 2.1); let p: V3 = [0, 3, 16], l: V3 = [0, 1, 0], fov = 40, kp = 5, kl = 9, F = 20, A = 0;
    switch (this.shot) {
      case 'batting': p = this.high ? [0, 6.6, 21] : [.36 * h, 2.85, 15.9]; l = [.05 * h, this.high ? -.6 : -1.0, -2]; fov = this.high ? 30 : 35.5; F = 9; A = .05; break;
      case 'bowling': p = [-1.1, 6.3, -37]; l = [0, .35, 3]; fov = 14.5; F = 42; A = .14; break;
      case 'cine': {
        const b = this.bowler?.pos ?? [0, 0, -20], a = this.batter?.pos ?? [0, 0, 8.8], t = this.t; kp = 6; kl = 9; if (t > 3.1 && this.view < 4 && this.view !== 1) { this.view = 1; this.snap = true; }
        switch (this.view) {
          case 0: { const u = t * .07; p = [Math.sin(u + .5) * 58, 21 - t * .7, Math.cos(u + .5) * 58]; l = [0, 2, 0]; fov = 38; F = 60; break; } // the whole ground
          case 1: p = [2.7 * h, 1.25, 17.5]; l = [b[0], 1.15, b[2]]; fov = 5.6 + clamp((b[2] + 24) / 16, 0, 1) * 2.6; F = Math.hypot(b[2] - 17.5, b[0]); A = .45; break; // long lens, straight at the bowler
          case 2: p = [b[0] + 4.6, .95, b[2] + 3.4]; l = [b[0], 1.05, b[2] + .4]; fov = 30; F = 5.6; A = .75; kp = 14; kl = 14; break; // alongside the run-up
          case 3: p = [a[0] + 3.0 * h, 1.12 + t * .02, a[2] - 2.5 + t * .10]; l = [a[0], .98, a[2]]; fov = 25; F = 3.9; A = .8; break; // the batter waiting
          case 4: p = [.62 * h, .42, 13.4]; l = [0, 1.0, 0]; fov = 33; F = 6; A = .22; break; // low behind the stumps
          case 5: p = [a[0] + 5.6 * h, .8, a[2] - 2.2]; l = [a[0] + .1 * h, .95, a[2] - .3]; fov = 28; F = 6; A = .6; break; // side on for the stroke
          case 7: { const u = clamp(t / 2.7, 0, 1), e = u * u * (3 - 2 * u), an = Math.PI + (1.75 - 3.0 * e) * h, R = 3.9 - .5 * Math.sin(Math.PI * u); p = [a[0] + Math.sin(an) * R, 1.75 - .95 * e, a[2] + Math.cos(an) * R]; l = [a[0], 1.02, a[2] - .1]; fov = 37; F = R; A = .55; kp = 60; kl = 60; break; } // time stands still, the camera does not
          case 8: p = [a[0] + 1.5 * h, .5, a[2] + 4.2]; l = [lerp(a[0], ball[0], .22), 1.3 + Math.min(ball[1], 16) * .2, lerp(a[2], ball[2], .3)]; fov = 38; F = 5; A = .12; kl = 6; break; // from the grass behind the stumps, watching it go
          case 9: p = [1.75 * h, .34, 12.1]; l = [0, .56, 9.95]; fov = 34; F = 2.8; A = .5; kp = 14; kl = 14; break; // stumps flying
          case 10: { // in the air, right behind the ball, all the way to the people it falls among
            const d = Math.hypot(ball[0], ball[2] - 8.8) || 1, ux = ball[0] / d, uz = (ball[2] - 8.8) / d; const up = clamp(d / 70, 0, 1); p = [ball[0] - ux * 5.2 + uz * .9, Math.max(1.1, ball[1] + .7 + up * 1.6), ball[2] - uz * 5.2 - ux * .9]; l = [ball[0] + ux * 3, ball[1] - up * 1.2, ball[2] + uz * 3]; fov = 46; F = 5.3; A = .12; kp = 13; kl = 16; break; }
          default: p = [-3.4 * h, 1.7, 14.6]; l = [.2, .8, -1]; fov = 34; F = 9; A = .2;
        } break; }
      case 'follow': {
        const d = Math.hypot(ball[0], ball[2] - 8.8), ux = ball[0] / (d || 1), uz = (ball[2] - 8.8) / (d || 1); const k = damp(0, 1, 3.2, dt); this.dir[0] = lerp(this.dir[0], ux, k); this.dir[1] = lerp(this.dir[1], uz, k); const n = Math.hypot(...this.dir) || 1, dx = this.dir[0] / n, dz = this.dir[1] / n;
        const back = 21 + Math.min(8, d * .16), along = Math.max(-13, d - back), up = 4.4 + Math.min(9.5, d * .17) + Math.max(0, ball[1] - 8) * .22; p = [dx * along + dz * 3, up, 8.8 + dz * along - dx * 3]; const r = Math.hypot(p[0], p[2]); if (r > 60) { p[0] *= 60 / r; p[2] *= 60 / r; }
        l = [ball[0], Math.max(.6, ball[1] * .82), ball[2]]; const q = this.chase, far = q ? Math.hypot(q[0] - ball[0], q[2] - ball[2]) : 99; this.cw = damp(this.cw, q ? clamp(1.35 - far / 24, 0, 1) * .5 : 0, 3, dt); if (q) { l[0] = lerp(l[0], q[0], this.cw); l[2] = lerp(l[2], q[2], this.cw); } fov = 31 - Math.min(12, d * .19); kp = 2.6; kl = 11; F = d; break; }
      case 'rope': { p = this.rope; const q = this.chase, d = Math.hypot(ball[0] - p[0], ball[2] - p[2]), u = q && Math.hypot(q[0] - ball[0], q[2] - ball[2]) < 14 ? .35 : 0; l = [lerp(ball[0], q?.[0] ?? 0, u), Math.max(.5, ball[1]), lerp(ball[2], q?.[2] ?? 0, u)]; fov = clamp(46 - d * .7, 20, 40); kl = 12; F = d; A = .3; break; }
      case 'stand': { // from inside the rope, long lens on the people it falls among
        const q = this.stand, r = Math.hypot(q[0], q[2]) || 1, ux = q[0] / r, uz = q[2] / r, D = 25 - this.t, screen = clamp((.24 - Math.abs(Math.atan2(q[0], Math.abs(q[2])))) / .08, 0, 1), up = clamp((ball[1] - q[1] - 2) / 12, 0, 1); p = [ux * (r - D) + uz * 5, lerp(Math.max(2.6, q[1] * .75 + 1.4), Math.max(13.5, q[1] + 6), screen) /* over the sight screen */, uz * (r - D) - ux * 5]; l = [lerp(q[0], ball[0], .5), lerp(q[1] + 1.7, ball[1], .15 + up * .6), lerp(q[2], ball[2], .5)]; fov = 12.5 + up * 14; F = D; kp = 6; kl = 8; A = .05; break; }
      case 'keeper': { // long lens from above the bowler: the batter who missed in front, the keeper taking it behind
        const k = this.keeper?.pos ?? [0, 0, 20], past = clamp((ball[2] - k[2] - .3) / 5, 0, 1); p = [1.0 * h, 4.1, -9]; l = [lerp(k[0] * .5, ball[0], past), lerp(.8, .5, past), lerp(12, ball[2], past)]; fov = k[2] > 15 ? 11.5 : 10; kp = 3; kl = 7; F = 24; A = .08; this.dir = [0, 1]; break; }
      /** side on, wide enough for the thrower, the runner and the stumps they are aiming at */
      case 'shy': p = [18.5, 3.9, this.end * 5.6]; l = [0, .85, this.end * 4.2]; fov = 27; kp = 3; kl = 5; F = 19; A = .1; break;
      case 'runs': p = [19, 5.2, this.end * 4]; l = [0, .8, this.end * 5.5]; fov = 27; kp = 3; kl = 5; F = 20; A = .1; break;
      /** the whole celebration, moving with whoever leads it */
      case 'huddle': { const s = this.subject; if (s) { if (this.snap) { const r = Math.hypot(s.pos[0], s.pos[2]) || 1; this.closeA = Math.atan2(-s.pos[0] / r, -s.pos[2] / r) + (r < 14 ? 2.4 : .5); } const a = this.closeA + this.t * .05, D = 10.5 - Math.min(2.5, this.t * .8); p = [s.pos[0] + Math.sin(a) * D, 1.9, s.pos[2] + Math.cos(a) * D]; l = [s.pos[0], 1.12, s.pos[2]]; fov = 25; F = D; A = .5; kp = 3.5; kl = 7; } break; }
      case 'close': { const s = this.subject; if (s) { if (this.snap) this.closeA = this.clearAngle(s); const a = s.yaw + this.closeA + Math.sin(this.t * .3) * .1; const D = this.full ? 6.4 : 4; p = [s.pos[0] + Math.sin(a) * D, this.full ? 1.2 : 1.55, s.pos[2] + Math.cos(a) * D]; l = [s.pos[0], this.full ? 1.16 : 1.42, s.pos[2]]; fov = this.full ? 23 : 25; F = D; A = 1; kp = 4; kl = 5; } break; }
      case 'umpire': { const s = this.subject; if (s) { if (this.snap) this.closeA = this.clearAngle(s); const a = s.yaw + this.closeA * .8, D = 4.7 - Math.min(.35, this.t * .16); p = [s.pos[0] + Math.sin(a) * D, 1.40, s.pos[2] + Math.cos(a) * D]; l = [s.pos[0], 1.40, s.pos[2]]; fov = 27; F = D; A = .9; kp = 4; kl = 5; } break; }
      case 'replay': { const a = this.angle!; p = a.pos; const w = a.track; l = a.look ? [lerp(a.look[0], ball[0], w), lerp(a.look[1], ball[1], w), lerp(a.look[2], ball[2], w)] : [...ball]; fov = a.fov; F = Math.hypot(p[0] - l[0], p[1] - l[1], p[2] - l[2]); A = a.blur; kl = 14; if (a.hard) { kp = kl = 400; this.fov = fov * tall ** .5; } break; }
      /** from the rope: a fielder runs out towards us, the pitch and the others behind him */
      case 'spread': { const s = this.subject!, d = Math.hypot(s.pos[0] - this.rope[0], s.pos[2] - this.rope[2]); p = this.rope; l = [s.pos[0] * .97, .9, s.pos[2] * .97]; fov = clamp(660 / Math.max(d, 6), 24, 44); kl = 4; F = d; A = .03; break; }
      case 'orbit': { const a = this.t * .05 + 2.6; p = [Math.sin(a) * 34, 9 + Math.sin(this.t * .1) * 2, Math.cos(a) * 34]; l = [0, 2, 0]; fov = 42; break; }
      case 'menu': { const s = this.subject, a = Math.sin(this.t * .10) * .16 + .10, c = s ? s.pos : [0, 0, 0], w = (innerWidth - this.inset) / innerHeight, d = 5.8 * clamp(.82 / w, 1, 1.7); p = [c[0] + .7 + Math.sin(a) * d, 1.35, c[2] + Math.cos(a) * d]; l = [c[0] + .7, .93, c[2]]; fov = 27; F = d; A = .32; kp = 3; kl = 3; break; }
    }
    if (this.shot !== 'close' && this.shot !== 'umpire' && this.shot !== 'replay' && this.shot !== 'menu' && this.shot !== 'cine') fov = Math.min(74, fov * tall ** .8); else if (this.shot !== 'menu') fov *= tall ** .5;
    if (this.snap) { this.p = [...p]; this.l = [...l]; this.fov = fov; this.snap = false; if (this.shot !== 'follow') this.dir = [0, -1]; }
    else for (let k = 0; k < 3; k++) { this.p[k] = damp(this.p[k], p[k], kp, dt); this.l[k] = damp(this.l[k], l[k], kl, dt); }
    this.fov = damp(this.fov, fov, 4, dt); this.shake = damp(this.shake, 0, 7, dt); const c = E.cam, s = this.shake, t = performance.now() * .001, hh = this.shot === 'close' || this.shot === 'menu' ? .004 : 0;
    c.position.set(this.p[0] + Math.sin(t * 71) * s * .05 + Math.sin(t * 1.3) * hh, this.p[1] + Math.sin(t * 83) * s * .05 + Math.sin(t * 1.7) * hh, this.p[2]); c.lookAt(this.l[0], this.l[1], this.l[2]); if (Math.abs(c.fov - this.fov) > .001) { c.fov = this.fov; c.updateProjectionMatrix(); } const inset = this.cine && this.shot !== 'menu' && innerWidth > innerHeight * 1.2 ? Math.max(this.inset, innerWidth * .24) : this.inset; if (inset > 0) c.setViewOffset(innerWidth, innerHeight, -inset / 2, this.cine ? innerHeight * .07 : 0, innerWidth, innerHeight); else if (c.view?.enabled) c.clearViewOffset(); c.updateMatrixWorld(); E.focus.dist = damp(E.focus.dist, F, this.t < .05 ? 1e3 : 9, dt); E.focus.amount = A;
  }
  get position() { return this.p; }
}
