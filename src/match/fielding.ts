// Who gets to the ball, where, when and how. Pure functions over predicted trajectories.
import { clamp, V3 } from '../core/math';
import { BallState, predict, Sample } from '../sim/ball';
import { ROPE } from '../world/field';

export type Take = 'pickup' | 'catchHigh' | 'catchLow' | 'dive' | 'diveCatch' | /** a leap at the rope for a ball that is going over it */ 'flick';
/** closer to the rope than this nobody can stand behind the ball with both feet inside */
export const LAST = ROPE - 1.0;
export interface FielderState { x: number; z: number; /** seconds before the player can start moving */ busy: number; speed: number; keeper: boolean }
export interface Intercept { who: number; t: number; p: V3; v: V3; take: Take; margin: number }
export interface FieldPlan { path: Sample[]; best: Intercept | null; boundary: { t: number; six: boolean; p: V3 } | null; /** closest player even if a boundary beats everyone */ chaser: number }

const accelTime = .32;
/** metres a dive out of the run gains over staying on the feet */
const REACH = 2.15;
export const timeToRun = (d: number, speed: number) => (d < .25 ? 0 : d / speed + accelTime * clamp(d / 3, .3, 1));

export function planField(ball: BallState, men: FielderState[], horizon = 11): FieldPlan {
  const path = predict(ball, horizon, 6); let boundary: FieldPlan['boundary'] = null, end = path.length;
  for (let i = 1; i < path.length; i++) if (Math.hypot(path[i].p[0], path[i].p[2]) >= ROPE) { boundary = { t: path[i].t, six: !path[i].bounced, p: path[i].p }; end = i; break; }
  let best: Intercept | null = null, chaser = 0, near = 1e9;
  men.forEach((m, who) => {
    let mine: Intercept | null = null;
    for (let i = 1; i < end; i++) {
      const s = path[i], d = Math.hypot(s.p[0] - m.x, s.p[2] - m.z), run = Math.max(0, d - .5), edge = Math.hypot(s.p[0], s.p[2]) > LAST; if (s.p[1] > 2.65 || edge && !s.bounced) continue;
      const free = s.t - m.busy - .22, vb = Math.hypot(s.v[0], s.v[1], s.v[2]); const need = timeToRun(run, m.speed), dive = timeToRun(Math.max(0, d - REACH), m.speed);
      // reflex chances: a hard-hit ball cannot be followed over more than a stride
      if (s.t < .55 && vb > 14 && d > 1.9 - clamp((vb - 14) / 26, 0, 1) * .9) continue;
      let take: Take | null = null; if (need <= free) take = !s.bounced ? (s.p[1] > 1.15 ? 'catchHigh' : 'catchLow') : s.p[1] < 1.4 && !edge ? 'pickup' : null; if (!take && (need > free || edge) && dive <= free && s.p[1] < 1.1) take = s.bounced ? 'dive' : 'diveCatch';
      if (!take) continue; mine = { who, t: s.t, p: s.p, v: s.v, take, margin: free - need };
      // a skied ball is allowed to drop to eye level; only one that would sail over is worth a leap
      if (take === 'catchHigh' && s.p[1] > 1.85) { for (let k = i + 1; k < end && path[k].p[1] > 1.2 && !path[k].bounced && Math.hypot(path[k].p[0], path[k].p[2]) < LAST; k++) { const n = path[k]; if (n.p[1] < 1.85 && timeToRun(Math.max(0, Math.hypot(n.p[0] - m.x, n.p[2] - m.z) - .5), m.speed) <= n.t - m.busy - .22) { mine = { who, t: n.t, p: n.p, v: n.v, take, margin: free - need }; break; } } }
      // a comfortable standing stop a moment later beats a full-length dive; how long a man waits for it depends on the pace of the ball
      if (take === 'dive') { for (let k = i + 1; k < Math.min(end, i + (vb > 9 ? 9 : vb > 2.5 ? 16 : 44)); k++) { const n = path[k]; if (n.p[1] < 1.2 && Math.hypot(n.p[0], n.p[2]) < LAST && timeToRun(Math.max(0, Math.hypot(n.p[0] - m.x, n.p[2] - m.z) - .5), m.speed) <= n.t - m.busy - .22) { mine = { who, t: n.t, p: n.p, v: n.v, take: 'pickup', margin: 0 }; break; } } }
      break;
    }
    // going over the rope within reach of a man who jumps from inside it
    if (!mine && boundary?.six && !m.keeper) for (let i = end; i > 0 && i < path.length; i++) { const s = path[i], r = Math.hypot(s.p[0], s.p[2]); if (r > ROPE + .8) break; if (s.p[1] < 1.95 || s.p[1] > 2.78) continue; const k = (ROPE - .3) / r, d = Math.hypot(s.p[0] * k - m.x, s.p[2] * k - m.z), free = s.t - m.busy - .22; if (timeToRun(Math.max(0, d - .3), m.speed) <= free) { mine = { who, t: s.t, p: s.p, v: s.v, take: 'flick', margin: free }; break; } }
    if (mine && (!best || mine.t < best.t - (m.keeper ? .15 : 0))) best = mine;
    const e = path[Math.max(0, end - 1)].p, dn = Math.hypot(e[0] - m.x, e[2] - m.z); if (dn < near) { near = dn; chaser = who; }
  });
  return { path, best, boundary, chaser };
}
/** chance of holding a catch */
export function catchChance(i: Intercept, dist: number, difficulty: number) {
  const vb = Math.hypot(i.v[0], i.v[1], i.v[2]); let p = .97 - clamp((vb - 18) / 30, 0, 1) * .30 - clamp((dist - 12) / 30, 0, 1) * .22; if (i.take === 'diveCatch') p -= .34; if (i.t < .8) p -= .16; return clamp(p + difficulty * .05, .12, .98);
}
/** how many runs are safely available, given when the ball can be back at the stumps */
export function runsAvailable(back: number, risk: number) { const need = [0, 3.15, 6.1, 9.1]; let n = 0; while (n < 3 && back + risk > need[n + 1]) n++; return n; }
export function regionName(angle: number, dist: number): string { // angle: + off side, degrees from straight
  const a = angle, d = dist > 33; if (Math.abs(a) < 8) return 'straight down the ground';
  if (a > 0) return a < 28 ? (d ? 'to long-off' : 'past mid-off') : a < 52 ? 'through extra cover' : a < 78 ? 'through the covers' : a < 108 ? 'square through point' : a < 145 ? 'behind point' : 'fine past third man';
  const b = -a; return b < 28 ? (d ? 'to long-on' : 'past mid-on') : b < 75 ? 'through midwicket' : b < 112 ? 'behind square on the leg side' : 'down to fine leg';
}
