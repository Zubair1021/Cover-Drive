// Taking the ball: catches at any height, pick-ups on the run, from a knee and one-handed. Every clip is built for the height the
// ball will really have at time 0, so the hands are already there and only close round it; afterwards they give with the ball.
import { clamp, lerp, smooth, V3 } from '../core/math';
import { Clip, Ctl } from './rig';
import { KEEP, READYF } from './actions';

export interface TakeClip { clip: Clip; /** where the hands meet the ball, metres for a 1.8 m player, in the player's own space */ ball: V3; both: boolean; /** momentum left over at the take, share of the run-in */ carry: number; /** longest useful wind-up, seconds */ wind: number; /** seconds after the take until the ball can be thrown */ free: number }
type K = [number, Partial<Ctl>];
const foot = (x: number, y: number, z: number, yaw: number, p = 0): [number, number, number, number, number] => [x, y, z, yaw, p], v = (x: number, y: number, z: number): V3 => [x, y, z];
/** ball held in front of the chest by both hands, then in the right hand alone */
const CHEST: Partial<Ctl> = { pel: [0, .93, 0], pr: [5, 0, 0], sp: [6, 0, 0], hd: [-6, 0, 0], hl: [.09, 1.10, .27], hr: [-.09, 1.08, .27], el: [.75, -.3, -.5], er: [-.75, -.3, -.5], wl: [0, 0, 0], wr: [0, 0, 0], fl: foot(.15, 0, .06, 10), fr: foot(-.15, 0, -.06, -12), kn: [2, 2], gl: .5, gr: .75 };
const EASY: Partial<Ctl> = { ...CHEST, pel: [0, .955, 0], pr: [2, 0, 0], sp: [3, 0, 0], hd: [0, 0, 0], hl: [.27, .92, .08], hr: [-.20, 1.04, .24], gl: .3, gr: .85 };

/** a catch at height h with both hands, standing; low ones from a deep crouch, high ones over the forehead */
export function catchClip(h: number): TakeClip {
  h = clamp(h, .12, 2.12); const low = 1 - smooth(.25, 1.0, h), high = smooth(1.2, 1.85, h), z = lerp(lerp(.47, .40, low), .34, high), hip = lerp(.89, .56, low), open = lerp(.13, .10, high);
  const legs = { fl: foot(.20, 0, .06 + .16 * low, 14), fr: foot(-.21, 0, -.06 - .16 * low, -16, 30 * low), kn: [6 * low + 2, 6 * low + 2] as [number, number] }, el = { el: v(.85, lerp(.05, -.5, high), -.35), er: v(-.85, lerp(.05, -.5, high), -.35) };
  const keys: K[] = [
    [-1.0, { ...READYF, pel: [0, lerp(.88, .93, high), lerp(-.06, 0, high)], pr: [lerp(20, 2, high), 0, 0], sp: [lerp(12, -4, high), 0, 0], hd: [lerp(-24, -26, high), 0, 0], hl: [.18, lerp(.86, 1.22, high), .30], hr: [-.18, lerp(.86, 1.22, high), .30], ...el, fl: legs.fl, fr: legs.fr, gl: .15, gr: .15 }],
    [-.42, { pel: [0, lerp(hip, .88, .55), -.05 * low], pr: [lerp(8, 28, low), 0, 0], sp: [lerp(4, 16, low), 0, 0], hl: [open, lerp(h, 1.0, .35 - .15 * high), z - .06], hr: [-open, lerp(h, 1.0, .35 - .15 * high), z - .06], ...el, ...legs }],
    [-.10, { pel: [0, hip + .02, -.10 * low], pr: [lerp(6, 40, low), 0, 0], sp: [lerp(lerp(8, 26, low), -8, high), 0, 0], hl: [.06, h - .02, z - .06], hr: [-.06, h - .02, z - .06], ...el, ...legs, gl: .12, gr: .12 }],
    [0, { pel: [0, hip, -.10 * low], hl: [.04, h - .05, z - .07], hr: [-.04, h - .05, z - .07], gl: .55, gr: .55 }],
    [.16, { pel: [0, hip - .035 * (1 - low), -.09 * low], sp: [lerp(12, 28, low), 0, 0], hl: [.05, lerp(h, 1.02, .42), z - .16], hr: [-.05, lerp(h, 1.02, .42), z - .16], gl: .66, gr: .66 }],
    [.46, { ...CHEST, fl: legs.fl, fr: legs.fr, pel: [0, lerp(.92, .80, low), -.04 * low], pr: [lerp(6, 18, low), 0, 0] }],
    [.95, { ...EASY, fl: foot(.16, 0, .05, 10), fr: foot(-.16, 0, -.06, -12) }],
  ];
  return { clip: new Clip(keys, READYF), ball: [0, h, z], both: true, carry: 0, wind: 1.0, free: .30 };
}
/** attacking pick-up: running at the ball, front foot beside it, both hands under it, straight up into the throw */
export function scoopClip(h: number): TakeClip {
  h = clamp(h, .036, .85); const u = smooth(.05, .8, h), hip = lerp(.60, .80, u), z = lerp(.40, .46, u), a = foot(.19, 0, .30, 14), b = foot(-.17, .02, -.34, -16, lerp(50, 30, u)), kn: [number, number] = [10, 4];
  const keys: K[] = [
    [-.42, { pel: [0, .86, 0], pr: [22, 0, 0], sp: [14, 0, 0], hd: [-26, 0, 0], hl: [.18, .74, .26], hr: [-.18, .74, .26], el: [.8, .1, -.6], er: [-.8, .1, -.6], fl: a, fr: b, kn, gl: .15, gr: .15 }],
    [-.16, { pel: [0, hip + .08, 0], pr: [lerp(44, 24, u), 0, 0], sp: [lerp(32, 18, u), 0, 0], hd: [-40, 0, 0], hl: [.09, h + .16, z - .04], hr: [-.09, h + .15, z - .04], el: [.6, .2, -.6], er: [-.6, .2, -.6], fl: a, fr: b, kn }],
    [0, { pel: [0, hip, .03], pr: [lerp(54, 30, u), 0, 0], sp: [lerp(40, 22, u), 0, 0], hd: [-44, 0, 0], hl: [.04, h + .07, z - .04], hr: [-.05, h + .07, z - .04], fl: a, fr: b, gl: .5, gr: .6 }],
    [.14, { pel: [0, hip + .06, .06], pr: [lerp(44, 24, u), 0, 0], sp: [30, 0, 0], hd: [-32, 0, 0], hl: [.05, lerp(h, .8, .42), .34], hr: [-.05, lerp(h, .8, .42), .32], gl: .65, gr: .8 }],
    [.36, { ...CHEST, pel: [0, .88, .02], pr: [14, 0, 0], sp: [12, 0, 0], fl: foot(.13, 0, .10, 6), fr: foot(-.14, 0, -.02, -18) }],
    [.80, { ...EASY, fl: foot(.14, 0, .08, 8), fr: foot(-.15, 0, -.04, -16) }],
  ];
  return { clip: new Clip(keys, READYF), ball: [0, h, z], both: true, carry: .32, wind: .46, free: .28 };
}
/** long barrier: time to get behind a hard-hit ball, back knee down so that it cannot go through */
export function barrierClip(h: number): TakeClip {
  h = clamp(h, .036, .5); const a = foot(.17, 0, .14, 24), b = foot(-.10, .05, -.30, -34, 74), kn: [number, number] = [16, -6];
  const keys: K[] = [
    [-.60, { ...READYF, fl: a, fr: foot(-.18, 0, -.16, -20, 20) }],
    [-.18, { pel: [0, .50, -.06], pr: [30, 0, 0], sp: [30, 0, 0], hd: [-38, 0, 0], hl: [.10, .26, .30], hr: [-.09, .25, .30], el: [.7, .2, -.5], er: [-.7, .2, -.5], fl: a, fr: b, kn, gl: .15, gr: .15 }],
    [0, { pel: [0, .42, -.05], pr: [34, 0, 0], sp: [36, 0, 0], hl: [.04, h + .07, .28], hr: [-.05, h + .07, .28], fl: a, fr: b, kn, gl: .5, gr: .6 }],
    [.18, { pel: [0, .46, -.05], pr: [28, 0, 0], sp: [26, 0, 0], hd: [-24, 0, 0], hl: [.05, .52, .26], hr: [-.05, .52, .25], fl: a, fr: b, gl: .65, gr: .8 }],
    [.56, { ...CHEST, pel: [0, .84, .0], pr: [16, 0, 0], sp: [12, 0, 0], fl: foot(.15, 0, .12, 12), fr: foot(-.15, 0, -.14, -22, 18) }],
    [.95, { ...EASY, fl: foot(.15, 0, .10, 10), fr: foot(-.15, 0, -.06, -16) }],
  ];
  return { clip: new Clip(keys, READYF), ball: [0, h, .34], both: true, carry: 0, wind: .60, free: .50 };
}
/** running down a ball that rolls away, or cutting across one: right hand beside the right foot without breaking stride */
export function swoopClip(h: number): TakeClip {
  h = clamp(h, .036, .7); const u = smooth(.05, .6, h), hip = lerp(.56, .80, u), a = foot(.10, 0, .26, 4), b = foot(-.12, .02, -.40, -10, 56), kn: [number, number] = [6, 2];
  const keys: K[] = [
    [-.40, { pel: [0, .84, 0], pr: [26, 0, 0], sp: [16, 0, 0], hd: [-24, 0, 0], hl: [.26, .92, .10], hr: [-.24, .66, .16], el: [.8, 0, -.8], er: [-.8, 0, -.8], fl: a, fr: b, kn, gl: .3, gr: .12 }],
    [-.15, { pel: [-.02, hip + .07, 0], pr: [lerp(48, 28, u), 0, 6], sp: [lerp(30, 18, u), -10, 6], hd: [-36, 6, 0], hl: [.36, .80, -.12], hr: [-.23, h + .16, .24], el: [.6, .2, -.8], er: [-.5, .3, -.8], fl: a, fr: b, kn }],
    [0, { pel: [-.03, hip, .02], pr: [lerp(58, 34, u), 0, 8], sp: [lerp(36, 22, u), -14, 8], hd: [-38, 8, 0], hl: [.42, .84, -.22], hr: [-.21, h + .09, .24], el: [.6, .2, -.8], er: [-.5, .3, -.8], fl: a, fr: b, gl: .3, gr: .6 }],
    [.16, { pel: [-.02, hip + .08, .05], pr: [40, 0, 4], sp: [24, -8, 4], hd: [-26, 4, 0], hl: [.32, .86, .04], hr: [-.22, lerp(h, .8, .45), .26], gr: .85 }],
    [.42, { ...CHEST, pel: [0, .90, .02], pr: [14, 0, 0], sp: [10, 0, 0], hl: [.20, .98, .24], hr: [-.16, 1.02, .26], fl: foot(.12, 0, .06, 6), fr: foot(-.13, 0, -.02, -14), gr: .85 }],
    [.80, { ...EASY, fl: foot(.14, 0, .06, 8), fr: foot(-.15, 0, -.04, -16) }],
  ];
  return { clip: new Clip(keys, READYF), ball: [-.21, h, .27], both: false, carry: .45, wind: .42, free: .30 };
}
/** the keeper: up out of the crouch with the ball, gloves together, giving back towards the hip. `x`: how far to the side it is taken */
export function gloveClip(h: number, x = 0): TakeClip {
  h = clamp(h, .10, 2.05); x = clamp(x, -.42, .42); const low = 1 - smooth(.30, .95, h), high = smooth(1.2, 1.8, h), z = lerp(.46, .28, high), hip = lerp(lerp(.78, .52, low), .94, high), st = lerp(.23, .20, high), a = foot(st + Math.max(0, x) * .3, 0, .03, 20), b = foot(-st + Math.min(0, x) * .3, 0, .03, -20), el = { el: v(.8, -.1 - .4 * high, -.3), er: v(-.8, -.1 - .4 * high, -.3) };
  const keys: K[] = [
    [-.42, {}],
    [-.14, { pel: [x * .3, lerp(hip, .56, .3), -.09], pr: [lerp(20, 32, low), x * 20, 0], sp: [lerp(14, 24, low) - 14 * high, 0, 0], hd: [-34, 0, 0], hl: [x + .08, h - .02, z - .06], hr: [x - .08, h - .02, z - .06], wl: [0, 0, 0], wr: [0, 0, 0], ...el, fl: a, fr: b, kn: [10, 10], gl: .15, gr: .15 }],
    [0, { pel: [x * .45, hip, -.08], hl: [x + .04, h - .05, z - .07], hr: [x - .04, h - .05, z - .07], gl: .55, gr: .55 }],
    [.16, { pel: [x * .5, hip + .02, -.09], hl: [x * .8 + .05, lerp(h, .9, .3), z - .22], hr: [x * .8 - .05, lerp(h, .9, .3), z - .22], gl: .65, gr: .65 }],
    [.50, { ...CHEST, pel: [x * .3, .88, 0], fl: a, fr: b, pr: [10, 0, 0] }],
    [.95, { ...EASY, fl: a, fr: b }],
  ];
  return { clip: new Clip(keys, KEEP), ball: [x, h, z], both: true, carry: 0, wind: .42, free: .34 };
}
