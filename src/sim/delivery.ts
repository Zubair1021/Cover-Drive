import { V3, Rng, clamp } from '../core/math';
import { DeliverySpec, HARD, Surface } from './ball';
export type BowlStyle = 'fast' | 'medium' | 'offspin' | 'legspin';
export interface BallType { id: string; name: string; hint: string; speed: number; swing: number; /** spin about travel (z): + turns to +x */ side: number; /** topspin + / backspin - about x */ top: number; seam: number; /** the bowler's best ball: only when the rhythm is there */ best?: boolean }
const b = (id: string, name: string, hint: string, speed: number, swing: number, side: number, top: number, seam = 0, best = false): BallType => ({ id, name, hint, speed, swing, side, top, seam, best });
/** place in the list of the one that has to be earned */
export const BEST = 5;
/** lateral signs are written for a right-arm bowler to a right-hander: off side is +x */
export const TYPES: Record<BowlStyle, BallType[]> = {
  fast: [b('out', 'Outswinger', 'Curves away late', 1, .95, 0, -90), b('in', 'Inswinger', 'Curves back in', .99, -.95, 0, -90), b('seam', 'Seam up', 'Nips off the pitch', 1.02, 0, 0, -110, 1), b('slow', 'Slower ball', '25 km/h off the pace', .80, 0, -40, 30), b('knuck', 'Knuckle ball', 'Floats, then dips', .84, 0, 0, 150), b('rev', 'Reverse swing', 'Late and sharp', 1.03, -1.6, 0, -60, 0, true)],
  medium: [b('out', 'Outswinger', 'Curves away late', 1, 1.05, 0, -80), b('in', 'Inswinger', 'Curves back in', .99, -1.05, 0, -80), b('offc', 'Off cutter', 'Grips and cuts in', .95, 0, -120, 10), b('legc', 'Leg cutter', 'Grips and cuts away', .95, 0, 120, 10), b('knuck', 'Knuckle ball', 'Floats, then dips', .84, 0, 0, 150), b('wob', 'Wobble seam', 'Jags either way', 1.01, 0, 0, -90, 1.7, true)],
  offspin: [b('off', 'Off break', 'Turns in', 1, 0, -230, 60), b('arm', 'Arm ball', 'Skids straight on', 1.08, .5, 0, -60), b('doos', 'Doosra', 'Turns the other way', .97, 0, 190, 60), b('top', 'Top spinner', 'Dips and bounces', .98, 0, -30, 230), b('carr', 'Carrom ball', 'Flicked, skids away', 1.05, 0, 140, -60), b('rip', 'Big turner', 'Turns a long way', .97, 0, -360, 110, 0, true)],
  legspin: [b('leg', 'Leg break', 'Turns away', 1, 0, 245, 60), b('goog', 'Googly', 'Turns back in', .98, 0, -220, 80), b('top', 'Top spinner', 'Dips and bounces', .98, 0, 30, 235), b('flip', 'Flipper', 'Skids on low', 1.13, 0, 30, -210), b('slid', 'Slider', 'Quicker, hardly turns', 1.07, 0, 80, -110), b('rip', 'Ripper', 'Turns a long way', .98, 0, 370, 110, 0, true)],
};
export const isSpin = (s: BowlStyle) => s === 'offspin' || s === 'legspin';
export const BASE_SPEED: Record<BowlStyle, number> = { fast: 39.4, medium: 35.2, offspin: 24.2, legspin: 23.4 };
export const releasePoint = (s: BowlStyle, left: boolean): V3 => [left ? -.5 : .5, isSpin(s) ? 2.08 : 2.16, -8.7];
/** `power` 0..1 from the run-up meter, `acc` 0..1 accuracy. mirror: left-handed batter swaps the meaning of off and leg */
export function makeDelivery(t: BallType, style: BowlStyle, tx: number, tz: number, power: number, acc: number, rng: Rng, left = false, surface: Surface = HARD): DeliverySpec {
  const e = 1 - acc, sp = BASE_SPEED[style] * t.speed * (.90 + .10 * power) * (1 + rng.gauss(.006)); const x = clamp(tx + rng.gauss(.04 + .30 * e), -1.5, 1.5), z = clamp(tz + rng.gauss(.10 + 1.15 * e), -2, 9.6);
  return { release: releasePoint(style, left), tx: x, tz: z, speed: sp, w: [t.top, isSpin(style) ? t.side * .22 : 0, -t.side], swing: t.swing * (.7 + .3 * acc), kick: t.seam ? rng.gauss(.85 * t.seam) : rng.gauss(.10), surface };
}
