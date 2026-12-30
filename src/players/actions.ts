// Hand-authored cricket technique for the control rig. All batting and bowling is written for
// right-handers with the opponent at +z; left-handers are mirrored at solve time.
import { Clip, Ctl, BASE, ctlFrom } from './rig';
import { V3 } from '../core/math';
import { arm } from './bowling';
import { blade, curve, Swing, swingClip } from './swing';
import { Stroke, STROKES } from './strokes';

// ---------------------------------------------------------------- batting
// Time 0 is bat-ball contact. The batsman stands side-on: chest to the off side (-x), left shoulder to the bowler.
const n3 = (x: number, y: number, z: number): V3 => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
/** what every stroke falls back on where a key says nothing */
export const BASIS: Ctl = ctlFrom({
  pel: [.13, .845, -.01], pr: [22, -72, 0], sp: [17, 14, 3], hd: [-14, 50, 16], gl: 1, gr: 1, at: [1, 1],
  el: [0.22, 0.08, 0.97], er: [0.07, 0.83, 0.56], fl: [0, 0, .11, -70, 0], fr: [.0, 0, -.35, -88, 0], kn: [6, 6],
  bat: [-0.31, 0.78, 0.02], bd: n3(0.09, -0.81, -0.58), bf: n3(-0.84, 0.55, -0.03),
});
/** Waiting for the ball: feet a shoulder apart along the crease line, knees soft, chest to the off side, both gloves together over the front
 * thigh and the toe of the bat resting behind the back foot. */
export const STANCE: Ctl = ctlFrom({ pel: [0.1, 0.9, -0.08], pr: [18, -76, 0], sp: [15, 4, 0], hd: [-17, 60, 3], kn: [4, 4], fl: [0.09, 0, 0.24, -54, 0], bat: [-0.154, 0.742, -0.112], bd: n3(0.273, -0.797, -0.539), bf: n3(-0.986, -0.029, 0.166), el: [0.359, -0.716, 0.599], er: [0.507, -0.86, 0.061] }, BASIS);
/** bat picked up as the bowler lets go: hands by the back hip, blade towards second slip, front elbow at the bowler */
export const READY: Ctl = ctlFrom({ pel: [0.1, 0.875, -0.11], pr: [19, -79, 0], sp: [14, 2, 0], hd: [-14, 64, 3], kn: [4, 4], fl: [0.09, 0, 0.24, -54, 0], bat: [-0.401, 0.856, -0.239], bd: n3(-0.1, 0.609, -0.787), bf: n3(-0.573, -0.164, 0.803), el: [-0.667, -0.316, 0.675], er: [-0.378, 0.501, 0.779] }, BASIS);
/** where the bat passes on its way down again after a ball left alone */
const LOWER = { bat: [-.31, .99, -.14] as V3, bd: n3(-.04, .61, -.79), bf: n3(-.87, .14, .47), el: [-.12, .08, .99] as V3, er: [-.81, .03, .58] as V3 };
/** relaxed stand between strokes: upright, the top hand has let go and the bat hangs from the bottom hand, as it does when running */
export const RELAX: Ctl = ctlFrom({ pel: [.0, .955, -.13], pr: [4, -40, 2], sp: [6, 8, -2], hd: [-4, 22, 2], el: [.6, -.3, -.75], er: [-.45, -.2, -.85], hl: [.25, .90, .02], gl: .35, at: [0, 1], fl: [.09, 0, .10, -26, 0], fr: [-.02, 0, -.21, -66, 0], kn: [6, 0], bat: [-.33, .84, -.04], bd: n3(.20, -.57, .80), bf: n3(.08, -.80, -.59) }, BASIS);
export const LIFT: Partial<Ctl> = { pel: [0.09, 0.85, -0.15], pr: [20, -82, 0], sp: [14, -2, 1], hd: [-13, 66, 5], kn: [4, 4], fl: [0.09, 0, 0.24, -54, 0], bat: [-0.416, 1.119, -0.358], bd: n3(-0.049, 0.897, -0.44), bf: n3(-0.777, -0.332, 0.535), el: [-0.911, -0.058, 0.408], er: [-0.49, 0.523, 0.697] };
/** the partner at the bowler's end while nothing happens: weight on one leg, a hand on the hip, the other on the bat with its toe on the ground */
export const LEAN: Ctl = ctlFrom({ pel: [-0.02, 0.955, 0], pr: [2, -14, -3], sp: [5, 4, 4], hd: [0, 10, 0], hl: [0.235, 0.985, -0.02], el: [1, 0.05, -0.45], gl: 0.5, er: [-0.778, 0.616, 0.122], fl: [0.17, 0, 0.09, 16, 0], fr: [-0.09, 0, -0.02, -20, 0], kn: [6, 0], at: [0, 1], bat: [-0.425, 0.901, 0.196], bd: n3(0.263, -0.948, 0.179), bf: n3(-0.285, 0.942, -0.179) }, RELAX);
/** and as the bowler comes past: low, leaning up the pitch, bat stretched out behind him with its toe inside the crease */
export const BACKUP: Ctl = ctlFrom({ pel: [0, 0.835, 0.1], pr: [15, -20, 0], sp: [17, 6, 0], hd: [-20, 12, 0], hl: [0.25, 0.8, 0.36], el: [0.6, -0.2, -0.75], gl: 0.45, er: [-0.294, 0.458, 0.839], fl: [0.12, 0, 0.4, 2, 0], fr: [-0.11, 0.01, -0.18, -34, 12], kn: [4, 0], at: [0, 1], bat: [-0.401, 0.647, 0.184], bd: n3(0.048, -0.683, -0.729), bf: n3(-0.701, -0.524, 0.484) }, RELAX);
export const LIFTC = ctlFrom(LIFT, READY);
export type ShotName = keyof typeof STROKES;
export interface ShotDef { clip: Clip; ref: V3; back: boolean; /** what drives the bat, for strokes that swing it */ w?: Swing; /** time the bat starts to come down */ swing: number }
const REF = (c: Partial<Ctl>): V3 => { const b = c.bat!, d = c.bd!; return [b[0] + d[0] * .69, b[1] + d[1] * .69, b[2] + d[2] * .69]; };
type Key = Partial<Ctl>;
/** how the bat sits in the bottom hand alone on the way down from the finish */
const HANG = new Set<ShotName>(['defend', 'backdefend', 'glance', 'leave']);
const DROP = { hang: { bat: [-.32, .86, .16], bd: n3(.18, -.62, .76), bf: n3(.10, -.77, -.62) }, stand: { bat: [-.27, .89, .34], bd: n3(.63, .32, .71), bf: n3(.26, -.95, .19) }, low: { bat: [-.22, .80, .44], bd: n3(.68, .51, .54), bf: n3(.41, -.86, .29) }, back: { bat: [-.29, .91, .08], bd: n3(.59, .30, .75), bf: n3(.18, -.96, .24) } } satisfies Record<string, Key>;
/** lift: weight goes back as the bat goes up. step: front (or back) foot lands, bat on its way down. hit: contact. thru, end: follow-through.
 * Then the pose is held for a moment, the feet step back under the body and the batter stands easy. The numbers are in strokes.ts. */
function shot(name: ShotName, o: Stroke): ShotDef {
  const W = o.swing, d = o.down ?? .15, t1 = o.t1 ?? .13, t2 = o.t2 ?? .27, t3 = t2 + .40, v = o.rest?.via ?? 0, t4 = t3 + v, w = o.slow ?? 1, last = W.arc[W.arc.length - 1][0], c = blade(W, 0), h = curve(W.hands, 0), e = blade(W, last), eh = curve(W.hands, last) as V3;
  const mid: Key = o.mid ?? (o.back ? { pel: [.05, .92, -.20], pr: [8, -50, 0], sp: [8, 12, 0], fr: [.02, .07, -.42, -78, 12], fl: [.08, 0, .02, -40, 0] } : { pel: [.04, .92, .12], pr: [8, -54, 0], sp: [8, 14, 0], fl: [-.02, .08, .34, -46, 10], fr: [.05, 0, -.28, -76, 6] }), hold: Key = { bat: eh, bd: e.d, bf: e.f, el: curve(W.front, last) as V3, er: curve(W.rear, last) as V3 };
  const keys: [number, Key][] = [[-.62, READY], [-.36, { ...LIFT, ...o.pre, bat: LIFT.bat, bd: LIFT.bd, bf: LIFT.bf, el: LIFT.el, er: LIFT.er }], [-d, o.step], [0, o.hit], [t1, o.thru], [t2, { ...o.end, ...hold }], [t3, {}], ...(o.rest?.free ? [[t3 + o.rest.free, { at: [0, 1], hl: curve(W.hands, last) as V3 }] as [number, Key]] : []), ...(v ? [[t3 + v * .5, { ...LOWER, fl: [-.05, .07, .28, -66, 6] }], [t4, STANCE]] as [number, Key][] : []), [t4 + .36 * w, { ...(o.rest?.drop ? DROP[o.rest.drop] : HANG.has(name) ? DROP.hang : o.mid ? DROP.low : o.back ? DROP.back : DROP.stand), at: [0, 1], hl: [.24, .98, .26], gl: .5, el: [.7, -.6, -.4], er: o.rest?.er ?? [-.6, -.6, -.5], ...mid }], [t4 + .74 * w, RELAX]];
  return { back: !!o.back, swing: d, w: W, ref: REF({ bat: h as V3, bd: c.d }), clip: swingClip(keys, BASIS, W, -.36, last) };
}
export const SHOTS = Object.fromEntries(Object.entries(STROKES).map(([n, o]) => [n, shot(n as ShotName, o as Stroke)])) as Record<ShotName, ShotDef>;

// ---------------------------------------------------------------- fielding, umpiring, reactions. Time 0 is ball contact where relevant.
const CROUCH: Partial<Ctl> = { pel: [0, .74, -.10], pr: [32, 0, 0], sp: [22, 0, 0], hd: [-42, 0, 0], hl: [.20, .56, .34], hr: [-.20, .56, .34], el: [.7, -.1, -.5], er: [-.7, -.1, -.5], fl: [.23, 0, .06, 16, 0], fr: [-.23, 0, .02, -16, 0], kn: [6, 6] };
export const READYF = ctlFrom({ pel: [0, .85, -.10], pr: [30, 0, 0], sp: [16, 0, 0], hd: [-34, 0, 0], hl: [.19, .62, .25], hr: [-.19, .62, .25], el: [.9, .1, -.4], er: [-.9, .1, -.4], fl: [.21, 0, .04, 14, 0], fr: [-.21, 0, .02, -14, 0], gl: .25, gr: .25 });
export const KEEP = ctlFrom({ pel: [0, .47, -.12], pr: [24, 0, 0], sp: [26, 0, 0], hd: [-40, 0, 0], hl: [.075, .34, .40], hr: [-.075, .34, .40], wl: [-40, 0, 0], wr: [-40, 0, 0], el: [.8, -.2, -.2], er: [-.8, -.2, -.2], fl: [.20, 0, .02, 24, 10], fr: [-.20, 0, .02, -24, 10], kn: [18, 18], gl: .2, gr: .2 });
const c = (k: [number, Partial<Ctl>][], b: Ctl = BASE) => new Clip(k, b);
export const FIELD = {
  ready: c([[0, READYF], [1, { ...READYF, pel: [0, .84, -.09] }]]),
  keep: c([[0, KEEP], [1, KEEP]]),
  keepGather: c([[-.35, KEEP], [-.12, { pel: [0, .66, -.08], pr: [28, 0, 0], sp: [22, 0, 0], hl: [.06, .62, .46], hr: [-.06, .62, .46] }], [0, { pel: [0, .74, -.10], hl: [.05, .70, .44], hr: [-.05, .70, .44], gl: .6, gr: .6 }], [.16, { pel: [0, .82, -.10], pr: [18, 0, 0], sp: [12, 0, 0], hd: [-14, 0, 0], hl: [.05, .92, .22], hr: [-.05, .92, .22] }], [.7, { ...BASE, hl: [.10, 1.0, .26], hr: [-.10, 1.0, .26], gl: .6, gr: .7 }]], KEEP),
  /** long barrier style pick-up at a run */
  pickup: c([[-.30, { pel: [0, .86, 0], pr: [26, 0, 0], sp: [18, 0, 0], hd: [-26, 0, 0], hl: [.16, .5, .42], hr: [-.16, .5, .42], fl: [.12, 0, .30, 6, 0], fr: [-.12, .05, -.32, -10, 40] }], [0, { pel: [0, .60, .02], pr: [50, 0, 0], sp: [42, 0, 0], hd: [-50, 0, 0], hl: [.04, .12, .46], hr: [-.05, .11, .44], el: [.6, .2, -.6], er: [-.6, .2, -.6], fl: [.16, 0, .36, 12, 0], fr: [-.14, 0, -.28, -20, 44], kn: [10, 4], gl: .5, gr: .8 }], [.22, { pel: [0, .84, .10], pr: [24, -10, 0], sp: [18, -10, 0], hd: [-20, 10, 0], hl: [.06, .82, .36], hr: [-.08, .86, .28], fr: [-.12, .04, .05, -14, 20] }]]),
  throw: c([[-.42, { pel: [0, .93, -.06], pr: [8, -30, 0], sp: [6, -14, 0], hd: [-4, 34, 0], rel: [1, 1], hl: [-.10, -.14, .36], hr: [.05, -.20, .20], fl: [.10, .14, .22, -10, 10], fr: [-.10, 0, -.16, -60, 0], gr: .8 }], [-.20, { pel: [-.02, .92, -.12], pr: [-2, -62, 4], sp: [-4, -16, 4], hd: [2, 78, 0], hl: arm(18, .06, .56), hr: [-.34, .10, -.24], er: [-.4, -.5, -.9], fl: [.06, .06, .50, -20, -6], fr: [-.10, 0, -.18, -84, 0] }], [-.07, { pel: [0, .90, .10], pr: [4, -26, 2], sp: [-4, -6, 2], hd: [0, 32, 0], hl: arm(-40, .10, .44), hr: [-.38, .26, -.12], er: [-.7, .1, -.6], fl: [.06, 0, .54, -10, 0], fr: [-.10, 0, -.16, -60, 40] }], [0, { pel: [.02, .90, .24], pr: [14, 4, 0], sp: [8, 8, 0], hd: [-8, -10, 0], hl: arm(-100, .2, .36), hr: [-.22, .44, .34], er: [-.8, -.2, -.3], wr: [20, 0, 0], fr: [-.10, .02, -.12, -36, 58], gr: .5 }], [.14, { pel: [.03, .88, .36], pr: [28, 24, 0], sp: [22, 22, 0], hd: [-22, -24, 0], hl: arm(-150, .3, .4), hr: [.24, -.22, .46], fr: [-.12, .16, .14, -6, 50], gr: .2 }], [.42, { pel: [0, .94, .44], pr: [12, 0, 0], sp: [10, 0, 0], hd: [-10, 0, 0], hl: [.05, -.40, .22], hr: [-.05, -.40, .22], fl: [.12, 0, .50, 4, 0], fr: [-.12, 0, .44, -4, 0] }]]),
  catchHigh: c([[-.55, { pel: [0, .92, 0], sp: [-4, 0, 0], hd: [-40, 0, 0], hl: [.12, 1.30, .30], hr: [-.12, 1.30, .30], el: [.8, -.6, 0], er: [-.8, -.6, 0], wl: [-46, 0, 0], wr: [-46, 0, 0], fl: [.18, 0, .10, 8, 0], fr: [-.18, 0, -.08, -12, 0], gl: .15, gr: .15 }], [0, { pel: [0, .90, 0], hl: [.055, 1.62, .32], hr: [-.055, 1.62, .32], gl: .55, gr: .55 }], [.18, { pel: [0, .84, 0], sp: [6, 0, 0], hd: [-10, 0, 0], hl: [.06, 1.20, .24], hr: [-.06, 1.20, .24], wl: [0, 0, 0], wr: [0, 0, 0] }], [.6, { pel: [0, .95, 0], hd: [0, 0, 0], hl: [.10, 1.14, .24], hr: [-.10, 1.14, .24] }]]),
  catchLow: c([[-.30, CROUCH], [0, { pel: [0, .70, 0], hl: [.05, .62, .50], hr: [-.05, .62, .50], wl: [-30, 0, 0], wr: [-30, 0, 0], gl: .55, gr: .55 }], [.2, { pel: [0, .80, -.04], pr: [20, 0, 0], sp: [14, 0, 0], hd: [-14, 0, 0], hl: [.06, .92, .24], hr: [-.06, .92, .24], wl: [0, 0, 0], wr: [0, 0, 0] }], [.6, { ...BASE, hl: [.09, 1.10, .24], hr: [-.09, 1.10, .24], gl: .6, gr: .6 }]]),
  /** dive to the player's left (+x); mirrored for the right. The root travels ~1.9 m */
  dive: c([[-.42, READYF], [-.24, { pel: [.26, .78, .05], pr: [24, 0, -22], sp: [14, 0, -10], hd: [-20, 0, 10], hl: [.62, .70, .30], hr: [.20, .62, .34], fl: [.36, 0, .04, 40, 0], fr: [-.22, 0, .02, 0, 34] }], [0, { pel: [1.05, .44, .06], pr: [14, 8, -74], sp: [4, 0, -14], hd: [-10, 0, 40], hl: [1.92, .32, .28], hr: [1.80, .52, .30], el: [0, 1, -.3], er: [0, 1, .3], wl: [-20, 0, 0], wr: [-20, 0, 0], fl: [.30, .20, -.06, 60, 60], fr: [.12, .52, .0, 50, 60], gl: .6, gr: .5 }], [.16, { pel: [1.36, .19, .06], pr: [20, 10, -86], sp: [2, 0, -6], hl: [2.12, .12, .26], hr: [2.02, .24, .30], fl: [.56, .10, -.08, 70, 70], fr: [.50, .26, .04, 60, 70] }], [.55, { pel: [1.60, .17, .06], hl: [2.26, .12, .30], hr: [2.10, .20, .34], hd: [-24, 0, 34], fl: [.80, .08, -.10, 70, 70], fr: [.76, .20, .06, 60, 70] }], [1.05, { pel: [1.62, .44, 0], pr: [34, 0, -24], sp: [20, 0, 0], hd: [-26, 0, 0], hl: [1.98, .10, .34], hr: [1.50, .40, .34], fl: [1.50, .04, -.30, 20, 60], fr: [1.30, 0, .26, 0, 0] }], [1.5, { ...BASE, pel: [1.6, .95, 0], hl: [1.86, .9, .16], hr: [1.35, .9, .16], fl: [1.72, 0, .02, 8, 0], fr: [1.48, 0, .02, -8, 0] }]]),
  celebrate: c([[0, {}], [.25, { pel: [0, .88, 0], sp: [10, 0, 0], hl: [.28, 1.1, .3], hr: [-.28, 1.1, .3], gl: .9, gr: .9 }], [.5, { pel: [0, 1.02, 0], sp: [-10, 0, 0], hd: [-14, 0, 0], hl: [.42, 1.98, .12], hr: [-.42, 1.98, .12], el: [1, -.4, 0], er: [-1, -.4, 0], fl: [.16, .06, .02, 10, 30], fr: [-.16, .06, .02, -10, 30], gl: 1, gr: 1 }], [.8, { pel: [0, .94, 0], hl: [.46, 1.86, .16], hr: [-.40, 1.92, .16], fl: [.17, 0, .04, 10, 0], fr: [-.17, 0, .0, -10, 0] }], [1.3, { sp: [-8, 10, 0], hl: [.44, 1.94, .10], hr: [-.44, 1.86, .18] }], [2.0, { sp: [-4, -8, 0], hl: [.40, 1.80, .2], hr: [-.36, 1.5, .34] }], [2.8, {}]]),
  appeal: c([[0, READYF], [.25, { pel: [0, .80, 0], pr: [10, 0, 0], sp: [-6, 0, 0], hd: [-8, 0, 0], hl: [.50, 1.50, .34], hr: [-.50, 1.50, .34], el: [1, -.4, 0], er: [-1, -.4, 0], fl: [.28, 0, .08, 16, 0], fr: [-.28, 0, 0, -16, 0], gl: .1, gr: .1 }], [1.4, { hl: [.48, 1.62, .30], hr: [-.48, 1.62, .30] }], [2.0, {}]]),
  despair: c([[0, {}], [.4, { sp: [14, 0, 0], hd: [18, 0, 0], hl: [.13, 1.62, .06], hr: [-.13, 1.62, .06], el: [1, .1, .3], er: [-1, .1, .3], gl: .4, gr: .4 }], [1.5, { sp: [10, 8, 0] }], [2.1, {}]]),
  clap: c([[0, {}], [.3, { hl: [.10, 1.24, .32], hr: [-.10, 1.24, .32], wl: [0, 60, 0], wr: [0, -60, 0] }], [.42, { hl: [.035, 1.24, .34], hr: [-.035, 1.24, .34] }], [.56, { hl: [.12, 1.24, .32], hr: [-.12, 1.24, .32] }], [.68, { hl: [.035, 1.24, .34], hr: [-.035, 1.24, .34] }], [.82, { hl: [.12, 1.24, .32], hr: [-.12, 1.24, .32] }], [.94, { hl: [.035, 1.24, .34], hr: [-.035, 1.24, .34] }], [1.3, {}]]),
};
const UB: Partial<Ctl> = { hl: [.10, .92, -.16], hr: [-.10, .92, -.16], el: [.9, 0, -.4], er: [-.9, 0, -.4] };
export const UMPIRE = {
  stand: c([[0, { ...UB }], [1, { ...UB }]]), bend: c([[0, { ...UB }], [.5, { pel: [0, .90, -.14], pr: [34, 0, 0], sp: [14, 0, 0], hd: [-40, 0, 0], hl: [.18, .60, .22], hr: [-.18, .60, .22], el: [.9, 0, -.4], er: [-.9, 0, -.4], fl: [.17, 0, .02, 10, 0], fr: [-.17, 0, .02, -10, 0] }]]),
  out: c([[0, { ...UB }], [.35, { hl: [.27, .88, .06], hr: [-.30, 1.36, .40], er: [-.7, -.6, 0] }], [.7, { hr: [-.26, 1.86, .30], er: [-1, -.2, .2], hd: [-4, 0, 0], gr: 2 }], [2.4, { hr: [-.26, 1.86, .30], gr: 2 }], [2.9, { ...UB }]]),
  six: c([[0, { ...UB }], [.6, { hl: [.30, 1.98, .10], hr: [-.30, 1.98, .10], el: [1, 0, .3], er: [-1, 0, .3], gl: .7, gr: .7, hd: [-6, 0, 0] }], [2.2, { hl: [.30, 1.98, .10] }], [2.8, { ...UB }]]),
  four: c([[0, { ...UB }], [.35, { hr: [-.62, 1.18, .28], hl: [.27, .88, .06], er: [-.5, -.8, -.3], gr: .1 }], [.65, { hr: [.18, 1.18, .54] }], [.95, { hr: [-.62, 1.18, .28] }], [1.25, { hr: [.18, 1.18, .54] }], [1.55, { hr: [-.62, 1.18, .28] }], [1.9, { hr: [.10, 1.18, .54] }], [2.4, { ...UB }]]),
  wide: c([[0, { ...UB }], [.4, { hl: [.86, 1.42, .06], hr: [-.86, 1.42, .06], el: [0, -1, -.2], er: [0, -1, -.2], gl: .05, gr: .05 }], [1.8, { hl: [.86, 1.42, .06] }], [2.3, { ...UB }]]),
  noball: c([[0, { ...UB }], [.4, { hr: [-.86, 1.42, .06], hl: [.27, .88, .06], er: [0, -1, -.2], gr: .05 }], [1.8, { hr: [-.86, 1.42, .06] }], [2.3, { ...UB }]]),
  bye: c([[0, { ...UB }], [.4, { hr: [-.24, 1.96, .10], hl: [.27, .88, .06], er: [-1, 0, .3], gr: .05 }], [1.7, { hr: [-.24, 1.96, .10] }], [2.2, { ...UB }]]),
};
