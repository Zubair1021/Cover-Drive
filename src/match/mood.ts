// How hard the two are going at each other, and how each of them is feeling. Pure numbers, no rendering.
import { clamp, lerp } from '../core/math';
import type { BallEvent } from './score';
import type { Windows } from '../sim/shot';

/** 0 careful, 1 normal, 2 attack */
export type Mood = 0 | 1 | 2;
export const BAT_MOOD = ['Careful', 'Normal', 'Attack'] as const;
export const BOWL_MOOD = ['Tight', 'Normal', 'Attack'] as const;
/** time: how much room there is to time the ball. power: how hard it goes when hit */
export const BAT = [{ time: 1.24, power: .88 }, { time: 1, power: 1 }, { time: .80, power: 1.13 }] as const;
/** move: swing and turn. stray: how far it can miss the marker. green: width of the release zone. tire: energy spent on a ball */
export const BOWL = [{ pace: .972, move: .78, stray: .70, green: 1.35, tire: .022 }, { pace: 1, move: 1, stray: 1, green: 1, tire: .034 }, { pace: 1.032, move: 1.30, stray: 1.35, green: .70, tire: .058 }] as const;

export class Form {
  /** by batter and by bowler of this innings, 0 to 1 */
  private bat = new Map<number, number>(); private bowl = new Map<number, number>();
  /** a new batter is nervous; the best settle at once */
  confidence(who: number, skill: number) { return this.bat.get(who) ?? clamp(.12 + skill * .22, 0, 1); }
  energy(who: number) { return this.bowl.get(who) ?? 1; }
  /** a ball has been bowled. shaken: it beat the bat, took the edge or hit him */
  ball(e: BallEvent, striker: number, skill: number, bowler: number, mood: Mood, shaken: boolean) {
    const c = this.confidence(striker, skill); this.bat.set(striker, clamp(c + (shaken ? -.10 : .022) + (e.bat ? e.runs * .016 : 0) + (e.boundary ? .05 : 0), .05, 1)); this.bowl.set(bowler, clamp(this.energy(bowler) - BOWL[mood].tire + (e.wicket && e.wicket.how !== 'run out' ? .16 : 0), .15, 1));
  }
  /** a breather for everybody who did not bowl the over */
  rest(bowler: number) { for (const [k, v] of this.bowl) if (k !== bowler) this.bowl.set(k, Math.min(1, v + .14)); }
}
/** a settled batter sees it bigger, a nervous one has to be more exact */
export const windows = (w: Windows, mood: Mood, conf: number): Windows => { const k = BAT[mood].time * lerp(.92, 1.14, conf); return { perfect: w.perfect * k, good: w.good * k, poor: w.poor * lerp(1, k, .6) }; };
/** the place to let go, on the run-up gauge */
export const greenZone = (z: { lo: number; hi: number }, mood: Mood, energy: number) => { const mid = (z.lo + z.hi) / 2, half = (z.hi - z.lo) / 2 * BOWL[mood].green * lerp(.78, 1.06, energy); return { lo: mid - half, hi: mid + half }; };
/** what the computer does: chases the rate, goes after a tired bowler, looks after itself when wickets have gone */
export const batterMood = (ag: number): Mood => (ag < .24 ? 0 : ag < .56 ? 1 : 2);
export function bowlerMood(s: { conf: number; energy: number; ballsLeft: number; powerplay: boolean; justOut: boolean; lastTwo: number }): Mood { if (s.energy < .35) return 0; if (s.justOut || s.conf < .26) return 2; if (s.ballsLeft < 13 || s.lastTwo >= 8) return 0; return s.powerplay && s.energy > .6 ? 2 : 1; }
