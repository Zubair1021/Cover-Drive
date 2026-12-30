// Dives and spectacular catches. The path of the hips comes from simple mechanics (run in, push off, ballistic flight, friction
// on grass) and the poses are hung on that path; `press` then rests the body on the turf so nobody floats or sinks.
import { clamp, lerp, smooth, V3 } from '../core/math';
import { at, Body, Bn, Clip, Ctl, Pose, Sd, solve } from './rig';
import { READYF } from './actions';

export interface Move {
  clip: Clip; /** where the ball is at time 0, metres for a 1.8 m player, in the player's own space */ ball: V3; /** how far the player has moved along `axis` (0 = to the left, 2 = ahead) by time t */ go: (t: number) => number; axis: 0 | 2;
  /** the body rests on the ground between these times */ down: [number, number]; /** seconds after the catch until standing */ up: number; kind: 'dive' | 'leap'; /** taken with the leading hand only */ one?: boolean;
}
type K = [number, Partial<Ctl>];
const SCR = new Pose();
/** how thick the body is around each joint: what touches the grass first */
const THICK: [number, number][] = [[Bn.Hips, .125], [Bn.Spine, .12], [Bn.Spine2, .135], [Bn.Head, .06]]; for (const O of [Bn.L, Bn.R]) THICK.push([O + Sd.Arm, .068], [O + Sd.Fore, .043], [O + Sd.Hand, .032], [O + Sd.Mid1, .022], [O + Sd.UpLeg, .10], [O + Sd.Leg, .062], [O + Sd.Foot, .045], [O + Sd.Toe, .035]);
const TRUNK = THICK.filter(([i]) => i <= Bn.Head || i === Bn.L + Sd.Arm || i === Bn.R + Sd.Arm || i === Bn.L + Sd.UpLeg || i === Bn.R + Sd.UpLeg);
const KNEES = THICK.filter(([i]) => i === Bn.L + Sd.Leg || i === Bn.R + Sd.Leg), KNEE = [Bn.L, Bn.R].map((o) => THICK.filter(([i]) => i === o + Sd.Leg)), FOOT = [Bn.L, Bn.R].map((o) => THICK.filter(([i]) => i === o + Sd.Foot || i === o + Sd.Toe));
const LIMBS: [number, [number, number][]][] = [[at('hl'), THICK.filter(([i]) => [Sd.Fore, Sd.Hand, Sd.Mid1].some((k) => i === Bn.L + k))], [at('hr'), THICK.filter(([i]) => [Sd.Fore, Sd.Hand, Sd.Mid1].some((k) => i === Bn.R + k))], [at('fl'), THICK.filter(([i]) => [Sd.Leg, Sd.Foot, Sd.Toe].some((k) => i === Bn.L + k))], [at('fr'), THICK.filter(([i]) => [Sd.Leg, Sd.Foot, Sd.Toe].some((k) => i === Bn.R + k))]];
const low = (b: Body, L: [number, number][]) => { let y = 9; for (const [i, r] of L) y = Math.min(y, SCR.p[i][1] / b.s - r); return y; };
/** lowest point of the body for a control vector, in metres above the turf */
export function lowest(b: Body, c: Float32Array) { solve(b, c, SCR); return low(b, THICK); }
/** rest the trunk on the grass while the player is down, and keep every hand, elbow, knee and foot out of it */
export function press(b: Body, c: Float32Array, t: number, m: Move) {
  if (m.kind !== 'dive') return; const [a, z] = m.down, rise = smooth(z - .64, z - .42, t), w = smooth(a - .05, a + .05, t) * (1 - rise); if (t < a - .4 || t > z) return;
  // getting up: the knees carry the hips instead of being pushed out of the ground by lifting the feet
  for (let i = 0; i < 2; i++) {
    solve(b, c, SCR); let y = low(b, TRUNK); if (rise > 0) { const k = low(b, KNEES); if (k < 0) y = Math.min(y, k * rise); } const d = y < 0 ? -y : -y * w; c[at('pel') + 1] += d; if (d > 0) for (const [k] of LIMBS) c[k + 1] += d * .5 * (1 - rise);
    solve(b, c, SCR); for (let j = 0; j < 4; j++) { const [k, L] = LIMBS[j]; let u = low(b, j > 1 ? FOOT[j - 2] : L); if (j > 1) { const n = low(b, KNEE[j - 2]); if (n < 0) u = Math.min(u, n * (1 - rise)); } if (u < 0) c[k + 1] -= u; }
  }
}

/** take the travel out of the controls: the player's position on the field moves instead, so everyone else sees where the diver really is */
export function inPlace(c: Float32Array, t: number, m: Move) { const g = m.go(t); for (const k of TRAVEL) c[k + m.axis] -= g; return g; }
const TRAVEL = (['pel', 'hl', 'hr', 'fl', 'fr', 'bat'] as const).map((k) => at(k));

/** distance covered by the hips: running in, flight at take-off speed, then a slide slowed by friction */
function path(v: number, off: number, land: number, mu = 8.2) {
  const T0 = -.52, at0 = (t: number): number => { if (t <= T0) return 0; if (t <= off) return v * (t - T0); const f = v * (off - T0); if (t <= land) return f + v * (t - off); const s = v * .80, u = Math.min(t - land, s / mu); return f + v * (land - off) + s * u - mu * u * u / 2; }; return at0;
}
/** full-length dive to the player's left (+x), mirrored for the right. `v`: speed at take-off, `h`: height of the ball, `one`: one-handed */
export function sideDive(v: number, h: number, one = false): Move {
  v = clamp(v, 1.2, 5.6); h = clamp(h, .05, 1.25); const low = 1 - smooth(.15, .7, h), off = lerp(-.27, -.22, low), land = lerp(.17, .02, low), X = path(v, off, land), x0 = X(0), hip = lerp(Math.max(.40, h - .22), .22, low), Bx = x0 + (one ? 1.04 : 1.05), Bz = .20, end = X(3), stop = land + v * .8 / 8.2, r = v / 5.6;
  const hands = (x: number, y: number, z: number, sep = .05): Partial<Ctl> => one ? { hl: [x, y, z], hr: [x - .86, y + .12, z + .22] } : { hl: [x, y - .03, z + sep], hr: [x - .02, y + .05, z + sep * .2] };
  const g = Math.max(stop, land + .32), foot = (x: number, y: number, z: number, yaw: number, p: number) => [x, y, z, yaw, p];
  const keys: K[] = [
    // last stride: still facing the way they run, sinking onto the near leg
    [-.52, { ...READYF, pel: [0, .90, 0], pr: [20 + 6 * r, 74, 0], sp: [10, 0, 0], hd: [-16, -14, 0], hl: [.30, .84, .22], hr: [.12, .92, -.26], el: [0, .2, 1], er: [-.6, -.3, -.8], fl: foot(-.34, .10, .08, 66, 46), fr: foot(.16, 0, -.08, 70, 0), kn: [0, 0], gl: .2, gr: .2 }],
    [-.36, { pel: [X(-.36), .76, 0], pr: [38, 58, -16], sp: [16, -6, -4], hd: [-26, -16, 6], hl: [X(-.36) + .40, .62, .30], hr: [X(-.36) + .10, .72, .10], fl: foot(X(-.36) + .20, 0, .02, 52, 0), fr: foot(.10, .16, -.10, 60, 58) }],
    // push-off: near leg drives, far leg swings through behind
    [off, { pel: [X(off), lerp(.72, .60, low), .02], pr: [44, 34, -46], sp: [2, -4, -8], hd: [-24, -8, 14], ...hands(X(off) + .82, lerp(h, .55, .4), .30, .10), el: [.1, .5, .8], er: [-.2, .8, .5], wl: [-8, 0, 0], wr: [-8, 0, 0], fl: foot(X(off) - .34, .02, -.02, 30, 52), fr: foot(X(off) - .62, .34, -.26, 20, 78), kn: [-10, 10], gl: .12, gr: .12 }],
    // stretched out in the air, chest turned towards ball and ground
    [Math.min(-.02, (off + 0) * .35), { pel: [X((off + 0) * .35), hip + .05, .02], pr: [46, 14, -76], sp: [-10, 0, -8], hd: [-22, 0, 20], ...hands(X(off * .35) + .97, h + .01, .24), fl: foot(X(off * .35) - .84, hip * .75, -.12, -30, 66), fr: foot(X(off * .35) - .76, hip + .20, -.26, -30, 74), kn: [30, -34], gl: .15, gr: .15 }],
    [0, { pel: [x0, hip, .02], pr: [50, 10, -83], sp: [-13, 0, -4], hd: [-22, 0, 22], ...hands(Bx - .085, h, Bz), fl: foot(x0 - .88, hip * .62, -.14, -40, 68), fr: foot(x0 - .80, hip + .12, -.28, -40, 76), kn: [36, -40], gl: .62, gr: one ? .15 : .62 }],
    // forearm, chest and hip take the ground; the legs whip up behind and drop
    [land + .06, { pel: [X(land + .06), .17, .02], pr: [58, 8, -88], sp: [-12, 0, 6], hd: [-26, 0, 20], ...hands(X(land + .06) + .92, .09 + h * .12, .24), el: [.2, -.4, .9], er: [0, .7, .7], fl: foot(X(land + .06) - .88, .16, -.14, -50, 70), fr: foot(X(land + .06) - .76, .36, -.26, -50, 82), gl: .8, gr: one ? .2 : .8 }],
    [land + .22, { pel: [X(land + .22), .15, .02], pr: [66, 8, -89], sp: [-13, 0, 4], hd: [-28, 0, 16], ...hands(X(land + .22) + .88, .11, .26), fl: foot(X(land + .22) - .89, .07, -.13, -60, 74), fr: foot(X(land + .22) - .82, .22, -.24, -60, 86) }],
    [g, { pel: [X(g), .14, .02], pr: [70, 8, -88], sp: [-10, 0, 0], hd: [-26, 0, 10], ...hands(X(g) + .78, .13, .28), fl: foot(X(g) - .89, .05, -.10, -64, 76), fr: foot(X(g) - .80, .07, -.26, -64, 80) }],
    // gather, knee under, up
    [g + .30, { pel: [end - .08, .34, -.04], pr: [58, 30, -40], sp: [6, 0, 0], hd: [-34, -6, 4], hl: [end + .50, .13, .30], hr: [end + .22, .08, .36], el: [.5, -.2, .4], er: [-.7, .2, .3], fl: foot(end - .62, .05, -.10, -30, 78), fr: foot(end - .50, .05, -.34, -20, 76), kn: [10, -10], gl: .8, gr: one ? .1 : .3 }],
    [g + .62, { pel: [end - .06, .56, -.12], pr: [34, 22, -6], sp: [16, 0, 0], hd: [-28, -6, 0], hl: [end + .30, .74, .34], hr: [end - .16, .56, .22], el: [.35, -.2, -1], er: [-.35, 0, -1], fl: foot(end + .12, 0, .22, 14, 0), fr: foot(end - .18, .05, -.42, -4, 64), kn: [4, 2] }],
    [g + .95, { pel: [end - .02, .82, .02], pr: [20, 10, 0], sp: [10, 0, 0], hd: [-18, -4, 0], hl: [end + .20, 1.12, .30], hr: [end - .26, .84, .12], fl: foot(end + .13, 0, .14, 12, 0), fr: foot(end - .14, .03, -.18, -8, 34), kn: [0, 0] }],
    [g + 1.25, { pel: [end, .965, .0], pr: [3, 0, 0], sp: [3, 0, 0], hd: [-4, 0, 0], hl: [end + .20, 1.10, .26], hr: [end - .27, .86, .06], fl: foot(end + .12, 0, .04, 10, 0), fr: foot(end - .13, 0, -.04, -10, 0) }],
  ];
  return { clip: new Clip(tidy(keys)), ball: [Bx, h, Bz + .03], go: (t) => Math.min(X(t), end), axis: 0, down: [land, g + .62], up: g + 1.25, kind: 'dive', one };
}
/** superman dive straight ahead (+z) for a ball dropping short */
export function frontDive(v: number, h: number, bat = false): Move {
  v = clamp(v, 1.4, 5.6); h = clamp(h, .05, .8); const low = 1 - smooth(.12, .5, h), off = lerp(-.25, -.21, low), land = lerp(.13, .02, low), Z = path(v, off, land), z0 = Z(0), hip = lerp(.42, .22, low), Bz = z0 + 1.08, end = Z(3), stop = land + v * .8 / 8.2, g = Math.max(stop, land + .32), ft = (x: number, y: number, z: number, p: number, yaw = 0) => [x, y, z, yaw, p];
  const two = (y: number, z: number, s = .055): Partial<Ctl> => ({ hl: [s, y, z], hr: [-s, y, z] });
  const keys: K[] = [
    [-.52, { ...READYF, pel: [0, .90, 0], pr: [22, 0, 0], sp: [12, 6, 0], hd: [-22, 0, 0], hl: [.24, .92, -.18], hr: [-.22, .88, .30], el: [.6, -.2, -.8], er: [-.6, -.2, -.6], fl: ft(.09, 0, .20, 0, 4), fr: ft(-.10, .12, -.36, 50, -4), gl: .2, gr: .2 }],
    [-.34, { pel: [0, .76, Z(-.34)], pr: [42, 0, 0], sp: [18, 0, 0], hd: [-38, 0, 0], hl: [.18, .56, Z(-.34) + .42], hr: [-.18, .60, Z(-.34) + .44], el: [.8, .1, 0], er: [-.8, .1, 0], fl: ft(.10, .10, Z(-.34) - .52, 60), fr: ft(-.11, 0, Z(-.34) + .10, 0) }],
    [off, { pel: [0, lerp(.66, .56, low), Z(off)], pr: [62, 0, 0], sp: [2, 0, 0], hd: [-40, 0, 0], ...two(lerp(h, .5, .4), Z(off) + .84, .10), wl: [-20, 0, 0], wr: [-20, 0, 0], fl: ft(.12, .36, Z(off) - .78, 74), fr: ft(-.11, .02, Z(off) - .40, 56), gl: .1, gr: .1 }],
    [0, { pel: [0, hip, z0], pr: [82, 0, 0], sp: [-14, 0, 0], hd: [-40, 0, 0], ...two(h, Bz - .085), el: [.9, .1, 0], er: [-.9, .1, 0], wl: [-10, 0, 0], wr: [-10, 0, 0], fl: ft(.13, hip * .8, z0 - .99, 80), fr: ft(-.14, hip + .10, z0 - .90, 84), gl: .6, gr: .6 }],
    [land + .06, { pel: [0, .16, Z(land + .06)], pr: [86, 0, 0], sp: [-16, 0, 0], ...two(.09, Z(land + .06) + .92), el: [1, -.1, 0], er: [-1, -.1, 0], fl: ft(.14, .20, Z(land + .06) - .97, 82), fr: ft(-.16, .36, Z(land + .06) - .86, 86), gl: .8, gr: .8 }],
    [land + .24, { pel: [0, .14, Z(land + .24)], pr: [87, 0, 0], sp: [-15, 0, 0], ...two(.10, Z(land + .24) + .86), fl: ft(.15, .07, Z(land + .24) - 1.0, 78), fr: ft(-.17, .16, Z(land + .24) - .95, 82) }],
    [g, { pel: [0, .14, Z(g)], pr: [86, 0, 0], sp: [-14, 0, 0], ...two(.12, Z(g) + .74, .07), fl: ft(.15, .05, Z(g) - 1.0, 76), fr: ft(-.17, .05, Z(g) - .98, 76) }],
    [g + .14, { pel: [0, .27, Z(g) - .02], pr: [74, 0, 0], sp: [-8, 0, 0], hd: [-42, 0, 0], hl: [.24, .10, end + .50], hr: [-.20, .12, end + .52], el: [.9, .2, -.1], er: [-.9, .2, -.1], fl: ft(.14, .05, end - .92, 72), fr: ft(-.15, .05, end - .90, 72) }],
    [g + .32, { pel: [0, .50, end - .14], pr: [62, 0, 0], sp: [6, 0, 0], hd: [-40, 0, 0], hl: [.24, .12, end + .44], hr: [-.18, .20, end + .42], fl: ft(.13, .05, end - .62, 70, 4), fr: ft(-.13, .05, end - .56, 70, -4), gl: .1, gr: .8 }],
    [g + .62, { pel: [0, .58, end - .10], pr: [34, 0, 0], sp: [14, 0, 0], hd: [-30, 0, 0], hl: [.26, .62, end + .22], hr: [-.14, .86, end + .30], el: [.35, 0, -1], er: [-.35, -.2, -1], fl: ft(.12, .05, end - .48, 62, 4), fr: ft(-.13, 0, end + .22, 0, -8) }],
    [g + .95, { pel: [0, .83, end], pr: [18, 0, 0], sp: [10, 0, 0], hd: [-18, 0, 0], hl: [.28, .84, end + .12], hr: [-.18, 1.06, end + .28], fl: ft(.12, .03, end - .20, 34, 6), fr: ft(-.13, 0, end + .14, 0, -10) }],
    [g + 1.25, { pel: [0, .965, end], pr: [3, 0, 0], sp: [3, 0, 0], hd: [-4, 0, 0], hl: [.27, .88, end + .06], hr: [-.20, 1.06, end + .24], fl: ft(.12, 0, end - .03, 0, 10), fr: ft(-.13, 0, end + .04, 0, -10) }],
  ];
  if (bat) { // a runner diving for the crease: the bat goes in first, face up, sliding along the ground at arm's length
    const lay = (z: number, y: number, tip = 0): Partial<Ctl> => ({ bat: [-.17, y, z], bd: [.03, tip, 1], bf: [.05, 1, -tip], hl: [.36, Math.max(.07, y - .02), z - .34], er: [-.7, .1, 0], el: [.9, .3, -.3], gl: .5, gr: 1 }), hold: Partial<Ctl> = { at: [0, 1] };
    const how: Partial<Ctl>[] = [{ bat: [-.28, .84, .16], bd: [.0, -.62, .78], bf: [0, .78, .62] }, { bat: [-.24, .60, Z(-.34) + .44], bd: [0, -.42, .90], bf: [0, .90, .42] }, lay(Z(off) + .70, .30, -.24), lay(z0 + .86, .10, -.06), lay(Z(land + .06) + .84, .075, -.03), lay(Z(land + .24) + .82, .07, -.03), lay(Z(g) + .78, .07, -.03), { ...lay(end + .50, .12, -.10), hl: [.24, .10, end + .50] }, { bat: [-.20, .34, end + .40], bd: [0, -.45, .9], bf: [0, .9, .45], hl: [.24, .12, end + .44] }, { bat: [-.26, .72, end + .26], bd: [0, -.9, .42], bf: [0, .42, .9] }, { bat: [-.30, .84, end + .18], bd: [-.05, -.93, .36], bf: [0, .36, .93] }, { bat: [-.29, .88, end + .10], bd: [-.06, -.95, .28], bf: [0, .28, .95] }];
    keys.forEach((k, n) => Object.assign(k[1], hold, how[n]));
  }
  return { clip: new Clip(tidy(keys)), ball: [0, h, Bz], go: (t) => Math.min(Z(t), end), axis: 2, down: [land, g + .62], up: g + 1.25, kind: 'dive' };
}
/** feet first on one hip beside a rolling ball: one hand picks it up on the way past, the front foot digs in and the slide itself brings the player up */
export function slide(v: number, h: number): Move {
  v = clamp(v, 1.6, 5.6); h = clamp(h, .036, .4); const off = -.20, land = -.05, Z = path(v, off, land, 7.4), z0 = Z(0), end = Z(3), ft = (x: number, y: number, z: number, yaw: number, p: number) => [x, y, z, yaw, p], z1 = Z(.16), z2 = Z(.34);
  const keys: K[] = [
    [-.52, { ...READYF, pel: [0, .90, 0], pr: [20, 0, 0], sp: [12, 6, 0], hd: [-22, 0, 0], hl: [.24, .92, -.16], hr: [-.22, .88, .28], el: [.6, -.2, -.8], er: [-.6, -.2, -.6], fl: ft(.09, 0, .18, 0, 4), fr: ft(-.10, .12, -.36, -4, 50), gl: .2, gr: .2 }],
    [-.32, { pel: [.02, .66, Z(-.32) - .06], pr: [10, 6, 8], sp: [18, 0, 0], hd: [-24, 0, 0], hl: [.38, .60, Z(-.32) + .16], hr: [-.36, .84, Z(-.32) - .06], fl: ft(.10, .02, Z(-.32) - .06, 10, 40), fr: ft(-.12, .10, Z(-.32) + .42, 0, -8), kn: [10, -4] }],
    [-.12, { pel: [.02, .30, Z(-.12) - .06], pr: [-6, 10, 14], sp: [24, 4, -4], hd: [-14, 6, -6], hl: [.40, .26, Z(-.12) + .30], hr: [-.40, .46, Z(-.12) - .22], el: [.8, .2, -.5], er: [-.7, .1, -.7], fl: ft(-.02, .07, Z(-.12) + .16, -38, 62), fr: ft(-.13, .07, Z(-.12) + .72, -4, -18), kn: [62, -8], gl: .15, gr: .1 }],
    [0, { pel: [.02, .18, z0 - .04], pr: [-8, 12, 16], sp: [30, 6, -6], hd: [-12, 8, -6], hl: [.36, h + .07, z0 + .34], hr: [-.42, .30, z0 - .28], fl: ft(-.03, .07, z0 + .20, -44, 66), fr: ft(-.13, .06, z0 + .80, -4, -22), kn: [70, -8], gl: .62, gr: .1 }],
    [.16, { pel: [.02, .18, z1 - .02], pr: [0, 8, 12], sp: [30, 0, -4], hd: [-18, 0, 0], hl: [.26, .40, z1 + .42], hr: [-.34, .14, z1 - .10], el: [.8, -.5, -.4], er: [-.8, -.4, -.5], fl: ft(-.02, .07, z1 + .16, -42, 66), fr: ft(-.13, .05, z1 + .76, -4, -14), gl: .85 }],
    [.34, { pel: [.01, .36, z2 + .04], pr: [22, 4, 6], sp: [24, 0, 0], hd: [-24, 0, 0], hl: [.16, .56, z2 + .50], hr: [-.18, .50, z2 + .44], el: [.8, -.6, -.3], er: [-.8, -.6, -.3], fl: ft(.06, .06, z2 - .12, -16, 70), fr: ft(-.13, 0, z2 + .52, -4, 0), kn: [24, -4], gl: .85, gr: .3 }],
    [.60, { pel: [0, .74, end + .02], pr: [18, 0, 0], sp: [14, 0, 0], hd: [-20, 0, 0], hl: [.11, .90, end + .38], hr: [-.11, .90, end + .36], el: [.7, -.7, -.3], er: [-.7, -.7, -.3], fl: ft(.10, .04, end - .24, 4, 44), fr: ft(-.13, 0, end + .22, -6, 0), kn: [4, 0], gr: .5 }],
    [.90, { pel: [0, .955, end], pr: [4, 0, 0], sp: [4, 0, 0], hd: [-6, 0, 0], hl: [.12, 1.08, end + .26], hr: [-.12, 1.08, end + .26], fl: ft(.13, 0, end - .04, 8, 4), fr: ft(-.13, 0, end + .06, -10, 0), gr: .7 }],
  ];
  return { clip: new Clip(tidy(keys)), ball: [.36, h, z0 + .42], go: (t) => Math.min(Z(t), end), axis: 2, down: [land, .78], up: .90, kind: 'dive', one: true };
}
/** jump for a ball going overhead: gather, two-foot spring, one hand at full stretch, soft landing. h: 2.1 to 2.75 m */
export function leap(h: number, drift = 0): Move {
  h = clamp(h, 2.0, 2.8); const rise = h - 2.02, T = Math.sqrt(2 * Math.max(.06, rise) / 9.81), y0 = 1.0, d = drift, x = (t: number) => d * (t + T + .3), foot = (X: number, y: number, z: number, yaw: number, p: number) => [X, y, z, yaw, p];
  const keys: K[] = [
    [-T - .34, { ...READYF, pel: [x(-T - .34), .92, 0], pr: [12, 0, 0], sp: [6, 0, 0], hd: [-34, 0, 0], hl: [x(-T - .34) + .24, .96, .24], hr: [x(-T - .34) - .24, .96, .24] }],
    [-T - .12, { pel: [x(-T - .12), .70, -.04], pr: [28, 0, 0], sp: [14, 0, 0], hd: [-46, 0, 0], hl: [x(-T - .12) + .30, .62, -.14], hr: [x(-T - .12) - .30, .62, -.14], el: [.6, .1, -.9], er: [-.6, .1, -.9], fl: foot(.17, 0, .06, 10, 0), fr: foot(-.17, 0, .0, -10, 0) }],
    [-T, { pel: [x(-T), y0, 0], pr: [2, 0, 0], sp: [-6, 0, 0], hd: [-38, 0, 0], hl: [x(-T) + .20, 1.62, .20], hr: [x(-T) - .22, 1.30, .28], el: [.7, -.4, .2], er: [-.8, -.4, .1], fl: foot(.14, .03, .02, 10, 50), fr: foot(-.14, .03, -.04, -10, 50), gl: .1, gr: .2 }],
    [0, { pel: [x(0), y0 + rise, 0], pr: [-6, 8, -5], sp: [-10, 4, -8], hd: [-34, 0, 4], hl: [x(0) + .13, h - .09, .10], hr: [x(0) - .42, 1.24 + rise, .22], el: [.6, 0, .4], er: [-.8, -.4, -.2], wl: [-14, 0, 0], fl: foot(x(0) + .12, rise + .10, -.12, 10, 66), fr: foot(x(0) - .12, rise + .22, -.34, -8, 74), gl: .62, gr: .15 }],
    [T * .75, { pel: [x(T * .75), y0 + rise * .45 - .03, 0], pr: [4, 4, 0], sp: [-2, 0, 0], hd: [-20, 0, 0], hl: [x(T * .75) + .20, 1.86 + rise * .4, .16], hr: [x(T * .75) - .40, 1.16, .22], fl: foot(x(T * .75) + .15, rise * .45 + .02, .0, 10, 34), fr: foot(x(T * .75) - .16, rise * .45 + .05, -.10, -10, 40), gl: .85 }],
    [T + .14, { pel: [x(T + .10), .72, -.04], pr: [22, 0, 0], sp: [14, 0, 0], hd: [-22, 0, 0], hl: [x(T + .1) + .26, 1.22, .30], hr: [x(T + .1) - .36, .80, .26], fl: foot(x(T + .1) + .19, 0, .06, 12, 0), fr: foot(x(T + .1) - .19, 0, -.02, -12, 0) }],
    [T + .55, { pel: [x(T + .10), .95, 0], pr: [4, 0, 0], sp: [3, 0, 0], hd: [-6, 0, 0], hl: [x(T + .1) + .24, 1.24, .26], hr: [x(T + .1) - .28, .88, .08], el: [.8, -.4, -.2] }],
  ];
  return { clip: new Clip(tidy(keys)), ball: [x(0) + .13, h, .13], go: () => 0, axis: 0, down: [9, 9], up: T + .55, kind: 'leap' };
}
/** keys in order and never closer than 20 ms, whatever the parameters did to them */
function tidy(k: K[]): K[] { for (let i = 1; i < k.length; i++) if (k[i][0] < k[i - 1][0] + .02) k[i][0] = k[i - 1][0] + .02; return k; }
