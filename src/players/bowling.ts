// Bowling actions. Two hand-authored deliveries, one off a run and one off a few steps, and the ways real bowlers differ from them:
// how far the arm goes round, how side-on the chest is, how high they bound, what the front arm does, how deep they follow through.
// Time 0 is release, the front foot lands at about -.10 s. Hands use rel=1 (relative to the shoulder joint) so the arm circle is exact.
import { smooth, V3 } from '../core/math';
import { Clip, Ctl, ctlFrom } from './rig';
type Keys = [number, Partial<Ctl>][];
/** degrees: 0 = straight ahead (+z), 90 = up, 180 = behind, -90 = down */
export const arm = (deg: number, side = 0, r = .60): V3 => { const a = deg * Math.PI / 180; return [side * r, Math.sin(a) * r * Math.sqrt(1 - side * side), Math.cos(a) * r * Math.sqrt(1 - side * side)]; };
const RUN: Keys = [
  [-.52, { pel: [0, 1.0, -1.72], pr: [2, 0, 0], sp: [4, 8, 0], hd: [0, 0, 0], rel: [1, 1], hl: [-.02, -.30, .30], hr: [-.02, -.34, .24], el: [.6, -.6, -.6], er: [-.6, -.6, -.6], fl: [.10, .02, -1.50, 0, 40], fr: [-.08, .30, -2.05, 0, 40], gr: .7 }],
  [-.40, { pel: [0, 1.10, -1.38], pr: [-4, -30, 0], sp: [-2, -14, 4], hd: [0, 40, 0], hl: [-.12, .20, .30], hr: [.10, -.14, .30], fl: [.08, .22, -1.05, -12, 30], fr: [-.06, .24, -1.42, -40, 20] }],
  [-.27, { pel: [-.02, 1.06, -.98], pr: [-8, -72, 4], sp: [-8, -14, 8], hd: [2, 78, 0], hl: arm(82, .12, .56), hr: arm(-100, -.15, .48), el: [.8, -.2, -.6], er: [-.5, -.3, -1], fl: [.02, .42, -.55, -30, 20], fr: [-.05, 0, -1.02, -88, 0], kn: [0, 0] }],
  [-.17, { pel: [-.02, 1.0, -.62], pr: [-8, -70, 6], sp: [-10, -8, 8], hd: [4, 76, 0], hl: arm(50, .06, .62), hr: arm(-150, -.10, .60), fl: [.02, .22, .06, -10, -22], fr: [-.05, 0, -.98, -80, 24] }],
  [-.10, { pel: [-.02, .965, -.36], pr: [-4, -58, 6], sp: [-10, -2, 8], hd: [4, 60, 0], hl: arm(8, .02, .62), hr: arm(-196, -.08, .66), fl: [.02, 0, .30, -6, -6], fr: [-.05, .01, -.94, -62, 52] }],
  [-.05, { pel: [-.01, .965, -.14], pr: [4, -28, 4], sp: [-6, 6, 8], hd: [4, 26, 0], hl: arm(-62, .06, .50), hr: arm(-232, -.12, .66), fl: [.02, 0, .30, -4, 0], fr: [-.05, .06, -.80, -36, 66] }],
  [0, { pel: [0, .97, .06], pr: [16, 2, 2], sp: [10, 12, 8], hd: [-6, -6, 0], hl: arm(-120, .12, .42), hr: arm(84, -.16, .67), wr: [22, 0, 0], fr: [-.06, .16, -.52, -14, 70], gr: .55 }],
  [.07, { pel: [.02, .95, .26], pr: [30, 18, 0], sp: [26, 22, 4], hd: [-22, -20, 0], hl: arm(-150, .22, .42), hr: arm(14, .10, .64), wr: [40, 0, 0], fr: [-.08, .30, -.08, 6, 60], gr: .2 }],
  [.17, { pel: [.03, .92, .52], pr: [40, 26, 0], sp: [34, 26, 0], hd: [-36, -28, 0], hl: arm(-190, .30, .46), hr: arm(-62, .42, .60), el: [.6, .3, -.8], fl: [.02, 0, .32, 0, 26], fr: [-.08, .20, .54, 4, 10], wr: [20, 0, 0] }],
  [.30, { pel: [.02, .90, .98], pr: [34, 14, 0], sp: [26, 14, 0], hd: [-34, -10, 0], hl: arm(-170, .3, .44), hr: arm(-112, .30, .52), fl: [.04, .16, .50, 0, 60], fr: [-.10, 0, 1.12, 2, 0] }],
  [.48, { pel: [0, .94, 1.62], pr: [20, 0, 0], sp: [14, 0, 0], hd: [-18, 0, 0], hl: [.12, -.34, .22], hr: [-.12, -.36, .16], er: [-.6, -.2, -1], el: [.6, -.2, -1], fl: [.10, 0, 1.86, 0, 0], fr: [-.10, .08, 1.24, 0, 55] }],
  [.70, { pel: [0, .97, 2.24], pr: [10, 0, 0], sp: [8, 0, 0], hd: [-8, 0, 0], hl: [.14, -.30, .26], hr: [-.14, -.42, .04], fl: [.10, .06, 1.98, 0, 45], fr: [-.10, 0, 2.42, 0, 0] }],
];
const STEP: Keys = [
  [-.70, { pel: [0, .97, -1.15], pr: [2, -6, 0], sp: [4, 0, 0], hd: [0, 6, 0], rel: [1, 1], hl: [-.06, -.22, .30], hr: [.04, -.26, .28], el: [.6, -.6, -.6], er: [-.6, -.6, -.6], fl: [.08, 0, -.98, 0, 10], fr: [-.08, .10, -1.40, -10, 30], gr: .8 }],
  [-.48, { pel: [0, 1.01, -.82], pr: [-4, -44, 2], sp: [-2, -14, 4], hd: [0, 54, 0], hl: arm(66, .10, .50), hr: arm(-70, .10, .40), fl: [.06, .22, -.62, -20, 30], fr: [-.05, 0, -.78, -70, 0] }],
  [-.28, { pel: [-.02, .99, -.52], pr: [-6, -78, 4], sp: [-6, -14, 6], hd: [2, 86, 0], hl: arm(84, .10, .58), hr: arm(-140, -.15, .52), er: [-.4, -.2, -1], fl: [0, .26, -.08, -24, -10], fr: [-.05, 0, -.78, -92, 6] }],
  [-.13, { pel: [-.01, .97, -.24], pr: [-2, -64, 5], sp: [-6, -4, 8], hd: [2, 66, 0], hl: arm(24, .04, .60), hr: arm(-196, -.10, .62), fl: [.02, 0, .24, -14, 0], fr: [-.05, 0, -.76, -70, 34] }],
  [-.05, { pel: [0, .985, -.06], pr: [4, -28, 4], sp: [0, 4, 8], hd: [0, 26, 0], hl: arm(-60, .08, .48), hr: arm(-236, -.14, .64), fr: [-.05, .02, -.70, -50, 58] }],
  [0, { pel: [0, .99, .06], pr: [10, 4, 2], sp: [6, 10, 8], hd: [-4, -6, 0], hl: arm(-120, .14, .40), hr: arm(88, -.18, .66), wr: [16, 0, 10], fr: [-.05, .08, -.58, -34, 66], gr: .6 }],
  [.10, { pel: [.01, .97, .22], pr: [20, 26, 0], sp: [16, 24, 2], hd: [-14, -28, 0], hl: arm(-150, .22, .42), hr: arm(10, .14, .62), wr: [40, 0, 0], fr: [-.08, .14, -.20, -4, 50], gr: .25 }],
  [.24, { pel: [.02, .95, .36], pr: [22, 30, 0], sp: [18, 24, 0], hd: [-18, -28, 0], hl: arm(-160, .3, .44), hr: arm(-64, .40, .58), fl: [.02, 0, .24, -6, 14], fr: [-.12, 0, .30, 8, 0] }],
  [.55, { pel: [0, .93, .46], pr: [14, 4, 0], sp: [14, 2, 0], hd: [-16, -2, 0], hl: [.10, -.34, .26], hr: [-.10, -.34, .26], er: [-.6, -.2, -.8], el: [.6, -.2, -.8], fl: [.14, 0, .52, 6, 0], fr: [-.16, 0, .36, -6, 0] }],
];

interface Vary {
  /** degrees the arm circle leans away from the head at release; 0 brushes the ear */ round?: number;
  /** 1 = chest turned to the side as authored, 0 = square to the batter all the way */ side?: number;
  /** extra height of the bound, metres */ leap?: number; /** taller (+) or lower (-) at release, metres */ tall?: number;
  /** depth of the follow-through, 1 = as authored */ bend?: number; /** the body falls away from the arm, degrees */ lean?: number;
  /** degrees the front arm is held higher and longer */ front?: number; /** how far the front leg kicks out before it lands, metres */ kick?: number;
  /** extra bend and turn of the bowling wrist just before release */ cock?: V3; /** length of everything before release, 1 = as authored */ slow?: number; /** the back leg whips through higher */ whip?: number;
}
const near = (t: number, a: number, b: number, c: number, d: number) => smooth(a, b, t) * (1 - smooth(c, d, t));
/** turn about the line of the pitch: + takes a raised right arm away from the head */
const roll = (v: V3, deg: number): V3 => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]; };
const pitch = (v: V3, deg: number): V3 => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [v[0], v[1] * c + v[2] * s, v[2] * c - v[1] * s]; };
function vary(base: Keys, o: Vary): Clip {
  let cur = ctlFrom({ rel: [1, 1] }); const side = o.side ?? 1, bend = o.bend ?? 1, slow = o.slow ?? 1;
  return new Clip(base.map(([t, k]) => {
    cur = { ...cur, ...k }; const c = structuredClone(cur), rel = near(t, -.17, -.05, .05, .20), pre = near(t, -.60, -.27, -.13, -.02), after = smooth(.02, .17, t);
    if (c.rel[1]) c.hr = roll(c.hr, (o.round ?? 0) * rel); if (c.rel[0] && o.front) c.hl = pitch(c.hl, o.front * near(t, -.40, -.17, -.09, .0));
    const turn = side + (1 - side) * after; c.pr = [c.pr[0] * (1 + (bend - 1) * after), c.pr[1] * turn, c.pr[2] - (o.lean ?? 0) * .45 * rel]; c.sp = [c.sp[0] * (1 + (bend - 1) * after), c.sp[1] * turn, c.sp[2] - (o.lean ?? 0) * .55 * rel]; c.hd = [c.hd[0] * (1 + (bend - 1) * after), c.hd[1] * turn, c.hd[2] + (o.lean ?? 0) * .5 * rel];
    if (side < 1) c.fr[3] *= 1 - (1 - side) * (1 - after) * .55; const air = near(t, -.60, -.40, -.34, -.25) * (o.leap ?? 0); c.pel = [c.pel[0], c.pel[1] + air + (o.tall ?? 0) * near(t, -.27, -.05, .10, .30), c.pel[2]]; c.fl[1] += air * .9; c.fr[1] += air * .9;
    const K = near(t, -.27, -.17, -.17, -.10) * (o.kick ?? 0); c.fl[1] += K * .9; c.fl[2] += K * .5; c.fr[1] += (o.whip ?? 0) * near(t, 0, .07, .10, .30); c.wr = [c.wr[0] + (o.cock?.[0] ?? 0) * pre - (o.cock?.[0] ?? 0) * .5 * rel, c.wr[1] + (o.cock?.[1] ?? 0) * pre, c.wr[2] + (o.cock?.[2] ?? 0) * pre];
    return [t < 0 ? t * slow : t, c] as [number, Partial<Ctl>];
  }), ctlFrom({ rel: [1, 1] }));
}
export interface Action {
  name: string; clip: Clip; /** playback rate */ rate: number; /** where the run starts (z), its speed (m/s) and how quickly it builds */ from: number; pace: number; build: number;
  /** sideways start: + comes in from wide of the crease */ wide: number; /** ball speed against the average for the type */ quick: number; spin: boolean;
}
const fast = (name: string, o: Vary, rate: number, from: number, pace: number, quick: number, wide = .35, build = 3.6): Action => ({ name, clip: vary(RUN, o), rate, from, pace, build, wide, quick, spin: false });
const slow = (name: string, o: Vary, rate: number, from: number, pace: number, quick: number, wide = .5, build = 3): Action => ({ name, clip: vary(STEP, o), rate, from, pace, build, wide, quick, spin: true });
export const ACTIONS = {
  /** side-on, high arm, full bound */ classic: fast('High arm', {}, 1.12, -25.5, 6.1, 1),
  /** chest square to the batter, very quick through the crease */ express: fast('Front-on express', { side: .30, leap: .03, front: 10, bend: 1.1, whip: .08, kick: .05 }, 1.2, -26.5, 6.5, 1.045, .15),
  /** the arm comes round at shoulder height plus a bit, the head falls away */ sling: fast('Slinging round-arm', { round: 44, lean: 9, side: .85, front: -26, tall: -.06, bend: .85, cock: [-14, 0, 0] }, 1.12, -23.5, 5.7, .985, .1),
  /** tall and upright: long front leg, little bend */ tower: fast('Tall, steep', { tall: .02, round: -3, side: .75, bend: .58, kick: .14, front: 6 }, 1.06, -25, 5.7, 1.01, .7),
  /** long run, high front arm, big leap and a deep follow-through */ gallop: fast('Long run, big leap', { leap: .15, front: 16, kick: .10, bend: 1.12, whip: .14 }, 1.12, -27.5, 6.6, 1.025, .8, 3),
  /** skids on from a lower arm */ skid: fast('Low, skiddy', { round: 25, lean: 4, side: .55, tall: -.04, bend: 1.05, front: -12 }, 1.2, -23.5, 6.1, 1.03, .25, 4.4),
  /** short bustling run, small jump, fast arm */ bustle: fast('Short run, quick arm', { leap: -.05, side: .5, front: -30, round: 9, bend: .85 }, 1.2, -20.5, 5.4, 1, .3, 5),
  /** swing bowler: rhythm rather than effort */ rhythm: fast('Easy rhythm', { leap: -.04, bend: .6, front: 4, slow: 1.06 }, 1.02, -22.5, 5.2, 1, .45),
  /** finger spin off a side-on pivot */ pivot: slow('Side-on finger spin', { front: 6 }, 1.12, -14.6, 2.3, 1),
  /** upright, quick through the air, few steps */ dart: slow('Upright and flat', { side: .62, tall: .01, bend: .7, front: -10 }, 1.24, -13.6, 2.7, 1.05, .35),
  /** wrist spin with a big shoulder turn and a leap */ loop: slow('Looping wrist spin', { leap: .03, front: 10, cock: [-16, 0, -14], round: 10, bend: 1.12, slow: 1.08 }, 1.08, -15.4, 2.6, .97, .7),
  /** short, busy approach, low arm */ scurry: slow('Busy leg spin', { round: 27, lean: 5, side: .7, bend: .95, front: -14, cock: [-12, 0, -12] }, 1.24, -14.2, 3.3, 1.04, .6),
  /** chest-on, flicked off the fingers, every ball looks the same */ flick: slow('Front-on, finger flick', { side: .30, bend: .72, front: -16, cock: [12, 0, 8], tall: .01 }, 1.2, -13.8, 2.9, 1.04, .15),
  /** wrist spin with the arm straight up past the ear */ steep: slow('Wrist spin, arm upright', { round: -5, side: .8, cock: [-14, 0, -12], front: 6 }, 1.14, -14.8, 2.5, 1, .4),
} satisfies Record<string, Action>;
export type ActionName = keyof typeof ACTIONS;
export const PACE = ACTIONS.classic.clip, SPIN = ACTIONS.pivot.clip;
/** what somebody with no known action bowls like */
export const usualAction = (style: string, no: number): ActionName => { const of: Record<string, ActionName[]> = { fast: ['classic', 'gallop', 'skid', 'express'], medium: ['rhythm', 'bustle'], offspin: ['pivot', 'dart'], legspin: ['loop', 'scurry'] }, l = of[style] ?? of.medium; return l[no % l.length]; };
