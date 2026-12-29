// Where a six ends: the ball comes down on the real rows of seats, is smothered by the people there and somebody holds it up.
import { V3 } from '../core/math';
import { TIERS } from '../world/stadium';
import { BallState, copyBall, H, R, step } from './ball';

const LOW = TIERS[0], UP = TIERS[1], LOW_END = LOW.r0 + LOW.rows * LOW.dr, UP_END = UP.r0 + UP.rows * UP.dr;
/** height of the floor under (r, y): boards, concourse wall, the steps of either tier */
export function floorAt(r: number, y: number): number {
  if (r >= UP.r0 && y > UP.h0 - .8) return UP.h0 + Math.min(UP.rows - 1, Math.floor((r - UP.r0) / UP.dr)) * UP.dh;
  if (r >= LOW.r0) return LOW.h0 + Math.min(LOW.rows - 1, Math.floor((r - LOW.r0) / LOW.dr)) * LOW.dh;
  return r > 73.6 ? 1.5 : 0;
}
/** row and tier are seats: people there reach for the ball */
const seated = (r: number) => r > LOW.r0 + .3;
export interface Landing { /** 0 in the air, 1 among the people, 2 in somebody's hands */ state: 0 | 1 | 2; t: number; p: V3; crowd: boolean }
export const inAir = (): Landing => ({ state: 0, t: 0, p: [0, 0, 0], crowd: false });
/** one fixed step beyond the rope. Returns true at the moment the ball lands */
export function standStep(b: BallState, L: Landing, rnd: () => number, h = H): boolean {
  if (L.state === 2) return false; if (L.state === 1) { L.t += h; }
  const r0 = Math.hypot(b.p[0], b.p[2]); step(b, h); const { p, v } = b; let r = Math.hypot(p[0], p[2]); const nx = p[0] / (r || 1), nz = p[2] / (r || 1), out = v[0] * nx + v[2] * nz;
  const wall = (at: number, keep: number) => { p[0] = nx * at; p[2] = nz * at; v[0] -= nx * out * (1 + keep); v[2] -= nz * out * (1 + keep); r = at; };
  // boards, the front of either tier and the back wall of the ground
  if (out > 0) { if (r0 <= 69.3 && r > 69.3 && p[1] < 1.1) wall(69.28, .2); else if (r0 <= 73.6 && r > 73.6 && p[1] < 1.5) wall(73.55, .25); else if (r0 <= LOW.r0 - .32 && r > LOW.r0 - .32 && p[1] < LOW.h0 + .62) wall(LOW.r0 - .35, .25); else if (r0 <= UP.r0 - .32 && r > UP.r0 - .32 && p[1] > UP.h0 - 1.75 && p[1] < UP.h0 + .62) wall(UP.r0 - .35, .25); else if (r > LOW_END - .1 && p[1] < UP.h0 - 1.75) wall(LOW_END - .15, .1); else if (r > UP_END - .1 && p[1] < UP.h0 + UP.rows * UP.dh + 1.7) wall(UP_END - .15, .1); }
  if (r < 69.35 && !L.crowd) return false; const f = floorAt(r, p[1]), top = f + (seated(r) && L.state === 0 ? 1.15 : R);
  if (p[1] > top || v[1] > 0 && L.state === 0) return false;
  if (L.state === 0) { L.state = 1; L.t = 0; L.p = [...p]; L.crowd = seated(r); const k = L.crowd ? .10 : .45; v[0] = v[0] * k + (rnd() - .5) * 1.6; v[2] = v[2] * k + (rnd() - .5) * 1.6; v[1] = L.crowd ? 1.2 + rnd() * 1.6 : -v[1] * .4; b.rolling = false; b.w = [0, 0, 0]; return true; }
  p[1] = f + R; v[1] = Math.abs(v[1]) * .35; v[0] *= .5; v[2] *= .5; if (v[1] < .4) v[1] = 0; b.rolling = false; return false;
}
/** where and when a ball hit like this comes down */
export function landing(b0: BallState): Landing & { after: number } { const b = copyBall(b0), L = inAir(); for (let i = 1; i < 2200; i++) if (standStep(b, L, () => .5)) return { ...L, after: i * H }; return { ...L, p: [...b.p], after: 9 }; }
/** a six should end with the people, not against the concrete or back on the grass: the smallest change of pace at the rope that takes it to the seats soon enough */
export function toCrowd(b: BallState): Landing & { after: number } {
  let q = landing(b); if (q.crowd && q.after < 4) return q; const v: V3 = [...b.v];
  for (let k = 1; k <= 30; k++) for (const s of [1, -1]) for (const out of [1, 1 + k * .012, 1 - k * .012]) { b.v = [v[0] * out, v[1] + s * k * .35, v[2] * out]; const n = landing(b); if (n.crowd && n.after < 4) return n; if (n.crowd && !q.crowd) q = n; }
  b.v = v; return q;
}
