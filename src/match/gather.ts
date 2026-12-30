// How a fielder meets the ball: which kind of take fits the run, the ball and the time left, and the timing of feet and hands.
// The hands follow the real ball from in front, close round it at contact and then give with it; nothing pulls the ball in.
import { clamp, smooth, V3, wrapPi } from '../core/math';
import { FAST, frontDive, leap, Move, sideDive, slide } from '../players/dives';
import { barrierClip, catchClip, gloveClip, scoopClip, swoopClip, TakeClip } from '../players/takes';
import type { Actor } from './actor';
import type { Take } from './fielding';

export interface Meet { t: number; p: V3; v: V3; take: Take; margin: number }
export interface Grab { kind: 'catch' | 'pickup' | 'dive' | 'gather'; name: string; T: TakeClip | null; m: Move | null; x: number; z: number; yaw: number; mir: boolean; both: boolean; lead: number; /** seconds after the take before a throw can start */ free: number }

export function choose(a: Actor, it: Meet, r: { next(): number }, keeper = false): Grab {
  const s = a.ch.body.s, vx = it.v[0], vz = it.v[2], vl = Math.hypot(vx, vz) || 1, tx = it.p[0] - a.pos[0], tz = it.p[2] - a.pos[2], d = Math.hypot(tx, tz) || 1, ux = tx / d, uz = tz / d, h = it.p[1] / s, far = it.take === 'dive' || it.take === 'diveCatch', left = it.t;
  let fx = -vx / vl, fz = -vz / vl; if (vl < 2 && d > 1) { fx = ux; fz = uz; }
  if ((far && d > 1.0) || (it.take === 'catchHigh' && h > 2.12) || it.take === 'flick') {
    // full-length efforts: the run-up speed, the angle of the ball and its height choose the movement
    const square = ux * -vx / vl + uz * -vz / vl, pace = clamp(Math.max(Math.min((d - 1.05) / .64, (d - 1.1) / Math.max(.4, left - .2)), Math.min(a.speed, (d - 1.05) / .64)), 1.3, FAST), chase = square < -.25 && vl > 3; let m: Move, yaw = Math.atan2(fx, fz), mir = false, both = true;
    if (!far) { m = leap(h); mir = r.next() < .5; both = false; } else if (it.take === 'dive' && h < .22 && d > 2.2 && r.next() < (chase ? .62 : square < .75 ? .5 : .25)) { // feet first. The ball goes past on the side it comes from: a ball across the slide is met with both hands
      const side = ux * fz - uz * fx; both = !chase && Math.abs(square) < .8 && r.next() < .7; m = slide(pace, h, both); yaw = Math.atan2(ux, uz); mir = chase || Math.abs(side) < .25 ? r.next() < .7 : side > 0; }
    else if (chase && h < .75) { /* hauling in a ball that runs away: one arm at full stretch */ m = frontDive(pace, h, false, r.next() < .7); yaw = Math.atan2(ux, uz); mir = r.next() < .7; both = !m.one; }
    else if ((square > .62 || vl < 3) && h < .75) { m = frontDive(pace, h, false, d > 3 && r.next() < .3); both = !m.one; mir = m.one! && r.next() < .7; yaw = Math.atan2(ux, uz); }
    else { m = sideDive(pace, h, h > .30 && r.next() < .45); both = m.ball[0] > 0 && !m.one; yaw = Math.atan2(-uz, ux); if (Math.sin(yaw) * -vx + Math.cos(yaw) * -vz < 0) { yaw = Math.atan2(uz, -ux); mir = true; } }
    const lead = Math.min(-m.clip.start, left), on = m.kind === 'dive' ? m.go(-lead) * s : 0, at = spot(it.p, m.ball, yaw, mir, s); return { kind: m.kind === 'leap' ? 'catch' : 'dive', name: m.kind, T: null, m, x: at[0] + ux * on, z: at[1] + uz * on, yaw, mir, both, lead, free: m.kind === 'dive' ? Math.max(.6, m.up - .26) : .5 };
  }
  let T: TakeClip, name: string, mir = false; const run = ux * fx + uz * fz, ground = it.take === 'pickup' || it.take === 'dive';
  if (keeper) { const yaw = Math.atan2(fx, fz), c = Math.cos(yaw), n = Math.sin(yaw), x = c * tx - n * tz; name = 'glove'; T = gloveClip(h, clamp(x / s * .55, -.42, .42)); }
  else if (!ground) { name = h > UP ? 'high' : 'low'; T = catchClip(h); if (d > 2.5 && run < -.2) { fx = ux; fz = uz; } }
  else if (d > 1.6 && run < -.2) { name = 'chase'; T = swoopClip(h); fx = ux; fz = uz; }
  else if (h < .3 && vl > 8 && it.margin > .5 && d < 7) { name = 'barrier'; T = barrierClip(h); }
  else if (d > 2.5 && run < .55) { name = 'swoop'; T = swoopClip(h); fx = fx * .45 + ux * .55; fz = fz * .45 + uz * .55; }
  else { name = 'scoop'; T = scoopClip(h); if (d > 1.6) { fx = fx * .7 + ux * .3; fz = fz * .7 + uz * .3; } }
  const yaw = Math.atan2(fx, fz), at = spot(it.p, T.ball, yaw, mir, s), dist = Math.hypot(at[0] - a.pos[0], at[1] - a.pos[2]); let lead = Math.min(T.wind, left);
  // somebody who has only just got there has no time to settle: the wind-up is as long as the run allows
  if (T.wind > .5) { const spare = left - dist / a.maxRun - (dist > .4 ? .35 : 0); lead = Math.min(left, clamp(spare, Math.min(.44, T.wind), T.wind)); }
  return { kind: keeper ? 'gather' : ground ? 'pickup' : 'catch', name, T, m: null, x: at[0], z: at[1], yaw, mir, both: T.both, lead, free: T.free };
}
/** higher than this the fingers point up */
export const UP = 1.12;
/** where the player has to stand for the ball to be at `b` */
function spot(p: V3, b: V3, yaw: number, mir: boolean, s: number): [number, number] { const x = b[0] * s * (mir ? -1 : 1), z = b[2] * s, c = Math.cos(yaw), n = Math.sin(yaw); return [p[0] - (c * x + n * z), p[2] - (-n * x + c * z)]; }

/** run to the place where the take starts, at the speed that makes the last strides flow into it */
export function run(a: Actor, g: Grab, left: number) {
  const dx = g.x - a.pos[0], dz = g.z - a.pos[2], d = Math.hypot(dx, dz), T = left - g.lead; if (d < .15 || T < .03) return; const ux = dx / d, uz = dz / d;
  if (g.m?.kind === 'dive') { if (d > 1.5) a.goto(g.x + ux * 3, g.z + uz * 3, clamp(d / Math.max(.2, T - .12), 2.2, 7.4), .1); else a.goto(g.x, g.z, clamp(d / Math.max(.2, T - .1) * 1.25, 2.2, 7.4), .1); return; }
  // speed v held until the wind-up starts, then half of it on average over the last strides
  const start = Math.max(0, 1 - a.speed / 6) * .30, v = d / Math.max(.15, T - start + g.lead * (g.kind === 'pickup' ? .62 : .5)); if (v > 2.6 && g.lead < .6) a.goto(g.x + ux * 4, g.z + uz * 4, clamp(v, 2.2, 7.3), .1); else a.goto(g.x, g.z, clamp(d / Math.max(.2, T - start) * 1.15, 1.6, 7.3), .1);
}
/** the take itself; `taken` is called when the ball reaches the hands and says whether it stuck; `short` is by how much the player failed to get there */
export function begin(a: Actor, g: Grab, it: Meet, taken: (short: number) => boolean) {
  const V = Math.hypot(it.v[0], it.v[1], it.v[2]) || 1, dir: V3 = [it.v[0] / V, it.v[1] / V, it.v[2] / V], ox = g.x - a.pos[0], oz = g.z - a.pos[2], ol = Math.hypot(ox, oz), k = Math.min(1, 2.3 / (ol || 1)), sp = a.speed, vl = Math.hypot(a.vel[0], a.vel[2]) || 1, v0: [number, number] = [a.vel[0] / vl * sp, a.vel[2] / vl * sp]; a.target = null; a.speed = 0; let lost = 9, done = 0;
  const give = clamp(V * .011, .05, .30), dive = g.m?.kind === 'dive' ? g.m : undefined, hold = g.m ? 0 : .12, fade = g.m ? .16 : .26; a.tipsUp = !g.m && it.p[1] / a.ch.body.s > UP; a.reachSide = g.both ? 0 : g.m ? (g.mir ? 1 : -1) : g.mir ? -1 : 1; a.reach = [...it.p]; a.reachV = dir; a.reachW = 0; a.cradle = 0; a.inLeft = !g.both && a.reachSide < 0; a.up = g.m ? g.m.up : 0;
  const hands = (t: number) => {
    if (!a.reach) return; if (lost < 9) { a.reachW = Math.min(a.reachW, 1 - smooth(0, .22, t - lost)); if (t - lost > .22) a.reach = null; return; }
    if (t < 0) { a.reachW = smooth(g.m ? -.16 : -.24, g.m ? -.01 : -.03, t); return; }
    const u = give * (1 - Math.exp(-t / .055)) * (g.m ? 0 : 1), hi = a.tipsUp ? .4 : 1; for (let i = 0; i < 3; i++) a.reach[i] = it.p[i] + dir[i] * u * hi; if (a.tipsUp) a.reach[1] -= u * .8; a.reach[1] = Math.max(.05, a.reach[1]); a.reachW = 1 - smooth(hold, hold + fade, t); if (t > hold + fade) a.reach = null;
  };
  const end = () => { a.reach = null; a.reachW = 0; }, clip = g.m ? g.m.clip : g.T!.clip, carry = g.T?.carry ?? 0;
  if (g.m) { a.yaw = a.yawT = g.yaw; a.act(g.kind, clip, { t: -g.lead, mir: g.mir, ground: dive, end: dive ? dive.up - .28 : clip.end, edit: (_b, t) => { const w = smooth(0, 1, clamp((t + g.lead) / Math.max(.01, g.lead), 0, 1)); a.pos[0] += ox * k * (w - done); a.pos[2] += oz * k * (w - done); done = w; hands(t); }, cue: [[0, () => { if (taken(ol * (1 - k))) a.cradle = g.both ? 1 : 0; else lost = 0; }]], onEnd: end }, .15); return; }
  const turn = Math.abs(wrapPi(g.yaw - a.yaw)); a.act(g.kind, clip, { t: -g.lead, mir: g.mir, steps: { x: a.pos[0] + ox * k, z: a.pos[2] + oz * k, yaw: g.yaw, lead: g.lead, v0, vx: v0[0] * carry, vz: v0[1] * carry, out: .42 }, edit: (_b, t) => hands(t), cue: [[0, () => { if (taken(ol * (1 - k))) a.cradle = g.both ? 1 : 0; else lost = 0; }]], onEnd: end }, clamp(.15 + turn * .05, .15, g.lead * .6 + .05));
}
