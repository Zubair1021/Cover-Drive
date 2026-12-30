import { clamp, DEG, lerp, Rng, V3 } from '../core/math';
import type { ShotName } from '../players/actions';
/** direction: degrees from the straight line back to the bowler; + is off side, - is leg side */
export interface ShotPick { name: ShotName; angle: number; loft: boolean; power: number; /** played with soft hands: safe, and it does not go far */ soft?: boolean; /** the back-foot block played as a stroke */ punch?: boolean }
export type Aim = 'none' | 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'; // E = off side
/** choose the textbook stroke for where the ball is. x: ball line relative to the batter's off (+), h: height at the bat, len: metres in front of the batter it pitched */
export function pickShot(aim: Aim, loft: boolean, defend: boolean, x: number, h: number, len: number, spin: boolean): ShotPick {
  const short = h > .95 || len > 7.6, s = (name: ShotName, angle: number, power = 1): ShotPick => ({ name, angle, loft, power });
  if (defend) return { ...s(short ? 'backdefend' : 'defend', x > .2 ? 18 : 0, .14), loft: false };
  switch (aim) {
    case 'N': case 'none': return loft ? s('loft', 0, 1.02) : short ? s('straight', 4, .72) : s('straight', 0);
    case 'NE': return loft ? s('loft', 40) : short && x > .25 ? s('cut', 62, .95) : s('cover', 42);
    case 'E': return short || h > .75 ? s('cut', 82) : s('square', 72, .95);
    case 'SE': return s('cut', 124, .72);
    case 'S': return s('glance', -158, .62);
    case 'SW': return spin && !short ? s('sweep', -116, .8) : h > .9 ? s('pull', -118, .85) : s('glance', -128, .7);
    case 'W': return h > .62 ? s('pull', -84) : spin ? s('sweep', -88, .9) : s('flick', -70, .9);
    case 'NW': return loft ? s('slog', -46, 1.05) : h > .85 ? s('pull', -58) : s('flick', -42, .95);
  }
}
/** strokes with a key of their own: played whatever the aim */
export type Special = 'scoop' | 'reverse' | 'halfsweep' | 'upper' | 'pull' | 'sweep' | 'heli' | 'ramp' | 'hook' | 'switchhit' | 'latecut' | 'inside';
const SPECIAL: Record<Special, ShotPick> = {
  scoop: { name: 'scoop', angle: -168, loft: true, power: .58 }, reverse: { name: 'reverse', angle: 106, loft: false, power: .84 }, halfsweep: { name: 'halfsweep', angle: -142, loft: false, power: .56 },
  upper: { name: 'upper', angle: 148, loft: true, power: .66 }, pull: { name: 'pull', angle: -84, loft: false, power: 1 }, sweep: { name: 'sweep', angle: -100, loft: false, power: .9 },
  heli: { name: 'heli', angle: -24, loft: true, power: 1.10 }, ramp: { name: 'ramp', angle: -180, loft: true, power: .64 }, hook: { name: 'hook', angle: -118, loft: true, power: .92 },
  switchhit: { name: 'switchhit', angle: 96, loft: true, power: 1.0 }, latecut: { name: 'latecut', angle: 152, loft: false, power: .56 }, inside: { name: 'inside', angle: 44, loft: true, power: 1.03 },
};
export const pickSpecial = (s: Special): ShotPick => ({ ...SPECIAL[s] });
/** the strokes with a key and a button each, in that order; the hook key plays the pull when the ball is not up at the shoulder */
export const MENU: readonly Special[] = ['heli', 'ramp', 'upper', 'hook', 'switchhit', 'latecut', 'inside'];
export const fromMenu = (s: Special, h: number): Special => (s === 'hook' && h < 1.12 ? 'pull' : s);
/** does this ball suit the stroke? */
export const suits = (s: Special, x: number, h: number) => { const f = FIT[SPECIAL[fromMenu(s, h)].name]; return x > f[0] && x < f[1] && h > f[2] && h < f[3]; };
/** where each stroke is comfortable: [min, max] line and height */
const FIT: Record<ShotName, [number, number, number, number]> = { defend: [-.25, .35, 0, .9], backdefend: [-.25, .4, .4, 1.5], straight: [-.22, .34, 0, .95], cover: [.0, .75, 0, .95], square: [.2, .95, 0, .8], cut: [.28, 1.05, .35, 1.4], pull: [-.5, .42, .6, 1.75], sweep: [-.5, .3, 0, .8], flick: [-.6, .12, 0, .95], glance: [-.75, .05, 0, 1.2], loft: [-.3, .5, .12, 1.0], slog: [-.5, .35, .10, 1.15], leave: [-9, 9, 0, 9], scoop: [-.40, .30, 0, 1.0], reverse: [-.30, .50, 0, .8], halfsweep: [-.55, .30, 0, .9], upper: [.10, 1.10, .85, 1.95],
  heli: [-.42, .30, 0, .66], ramp: [-.36, .36, .40, 1.70], hook: [-.5, .42, 1.02, 2.15], switchhit: [-.45, .42, 0, 1.05], latecut: [.20, 1.0, .22, 1.30], inside: [-.42, .32, .08, 1.0] };
export type Timing = 'Too early' | 'Early' | 'Good' | 'Perfect' | 'Late' | 'Too late';
export interface Contact { kind: 'middle' | 'mishit' | 'edge' | 'miss'; v: V3; w: V3; timing: Timing; q: number }
export interface Windows { perfect: number; good: number; poor: number }
export const WINDOWS: Record<'easy' | 'normal' | 'hard', Windows> = { easy: { perfect: .040, good: .090, poor: .170 }, normal: { perfect: .028, good: .066, poor: .130 }, hard: { perfect: .019, good: .048, poor: .100 } };
export const label = (e: number, w: Windows): Timing => { const a = Math.abs(e); return a <= w.perfect ? 'Perfect' : a <= w.good ? 'Good' : a <= w.poor ? (e < 0 ? 'Early' : 'Late') : e < 0 ? 'Too early' : 'Too late'; };
/** err: seconds, + is late. ball: incoming velocity. Result velocity is in batter space: +z to the bowler, off = +x (mirror for lefties) */
export function strike(p: ShotPick, err: number, win: Windows, x: number, h: number, vin: number, skill: number, rng: Rng): Contact {
  const a = Math.abs(err), t = label(err, win), f = FIT[p.name], off = Math.max(0, f[0] - x, x - f[1]) + Math.max(0, f[2] - h, h - f[3]) * .8; const none = (kind: 'miss'): Contact => ({ kind, v: [0, 0, 0], w: [0, 0, 0], timing: t, q: 0 });
  const def = p.name === 'defend' || (p.name === 'backdefend' && !p.punch); if (p.soft) win = { perfect: win.perfect * 1.2, good: win.good * 1.3, poor: win.poor * 1.25 }; if (a > win.poor * (def ? 1.5 : 1) || off > .42 || p.name === 'leave') return none('miss');
  // badly mistimed: the ball can beat the bat altogether, which is what brings bowled and lbw into play
  if (a > win.good && rng.chance(lerp(.06, .62, (a - win.good) / (win.poor - win.good)) * (def ? .35 : 1))) return none('miss');
  const tq = a <= win.perfect ? 1 : a <= win.good ? lerp(.94, .72, (a - win.perfect) / (win.good - win.perfect)) : lerp(.66, .18, (a - win.good) / Math.max(1e-3, win.poor * (def ? 1.5 : 1) - win.good)); let q = clamp(tq * (1 - off * 1.5) * (.90 + .10 * skill) + rng.gauss(.03), 0, 1);
  const thin = q < .34 && rng.chance((.36 - q) * 2.4); if (thin && !def) { if (rng.chance(.35)) return none('miss'); const side = rng.chance(.72) ? 1 : -1; return { kind: 'edge', timing: t, q, v: [side * rng.range(2, 8), rng.range(-1, 5), -vin * rng.range(.55, .8)], w: [40, 0, 0] }; }
  if (def) return { kind: 'middle', timing: t, q, v: [rng.range(-1.5, 2.5), rng.range(-2.2, -.4), rng.range(2.5, 6)], w: [0, 0, 0] };
  const ang = (p.angle + err * 1000 * .17 * (p.angle > 100 || p.angle < -110 ? .5 : 1) + rng.gauss(4 + 10 * (1 - q))) * DEG; const pace = (.30 * vin * (Math.abs(p.angle) > 100 ? 1.0 : .62)) + 23 * p.power; let sp = (p.soft ? .12 * vin + 16 * p.power : pace) * (.42 + .62 * q ** 1.25), el: number;
  if (p.loft) { sp *= 1.13; el = q > .7 ? (p.name === 'scoop' || p.name === 'ramp' ? rng.range(40, 50) : rng.range(27, 37)) : lerp(62, 40, clamp(q / .7, 0, 1)) + rng.gauss(5); if (q < .45) sp *= .8; } else { el = q > .88 ? rng.range(-5, 2) : q > .66 ? rng.range(-6, 7) : rng.gauss(8) + rng.range(2, 24) * (1 - q); if (h > 1.0 && (p.name === 'pull' || p.name === 'cut')) el += 4; if (p.soft) el = Math.min(el, 3); }
  const E = el * DEG, bs = p.loft ? -170 * q : 25; return { kind: q > .5 ? 'middle' : 'mishit', timing: t, q, v: [Math.sin(ang) * Math.cos(E) * sp, Math.sin(E) * sp, Math.cos(ang) * Math.cos(E) * sp], w: [bs * Math.cos(ang), rng.gauss(20), -bs * Math.sin(ang)] };
}

// ------------------------------------------------------------------ what the player asks for: a direction, how hard, which foot
export type Mode = 'push' | 'stroke' | 'loft';
export type Foot = 'auto' | 'front' | 'back';
/** deg: 0 straight back past the bowler, + off side, 180 behind; null = the natural stroke for the ball */
export interface Order { deg: number | null; mode: Mode; foot: Foot; special?: boolean; defend?: boolean }
const NAMES: Aim[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const octant = (deg: number | null): Aim => (deg === null ? 'none' : NAMES[((Math.round(deg / 45) % 8) + 8) % 8]);
/** the directions each stroke can really send the ball */
const REACH: Partial<Record<ShotName, [number, number]>> = { straight: [-24, 26], backdefend: [-30, 52], cover: [18, 66], square: [52, 98], cut: [52, 138], pull: [-142, -42], sweep: [-138, -66], flick: [-104, -14], glance: [-176, -104], loft: [-34, 66], slog: [-104, -18], scoop: [-182, -148], upper: [118, 172], reverse: [84, 138], halfsweep: [-168, -116], heli: [-62, 10], ramp: [-196, -164], hook: [-150, -84], switchhit: [70, 128], latecut: [132, 168], inside: [24, 64] };
export function chooseStroke(o: Order, x: number, h: number, len: number, spin: boolean): ShotPick {
  if (o.defend || (o.mode === 'push' && o.deg === null && !o.special)) return pickShot('none', false, true, x, h, len, spin);
  const a = octant(o.deg), loft = o.mode === 'loft', short = h > .95 || len > 7.6, s = (name: ShotName, angle: number, power = 1): ShotPick => ({ name, angle, loft, power }); let p: ShotPick;
  if (o.special) {
    const sp = (k: Special) => pickSpecial(k); switch (a) {
      case 'none': p = h < .20 ? sp('heli') : h > .92 ? sp(x > .22 ? 'upper' : fromMenu('hook', h)) : sp(spin ? (loft ? 'switchhit' : 'reverse') : 'scoop'); break; case 'N': case 'NW': p = h < .5 ? sp('heli') : a === 'N' ? { name: 'loft', angle: 0, loft: true, power: 1.08 } : { name: 'slog', angle: -52, loft: true, power: 1.08 }; break; case 'NE': p = sp('inside'); break;
      case 'E': p = sp(h > .82 ? 'upper' : loft ? 'switchhit' : 'reverse'); break; case 'SE': p = sp(h > .92 ? 'upper' : 'latecut'); break; case 'S': p = sp(h > .62 ? 'ramp' : 'scoop'); break; case 'SW': p = sp(h > .92 ? fromMenu('hook', h) : 'halfsweep'); break; default: p = sp(h > .75 ? fromMenu('hook', h) : 'sweep');
    }
  } else if (o.foot === 'front') p = { none: () => s(loft ? 'loft' : 'straight', 0), N: () => s(loft ? 'loft' : 'straight', 0), NE: () => s(loft ? 'loft' : 'cover', 42), E: () => (loft ? s('loft', 62, .95) : s('square', 74, .95)), SE: () => s('square', 98, .8), S: () => s('glance', -158, .62), SW: () => (spin || loft ? s('sweep', -112, .85) : s('flick', -100, .75)), W: () => (loft ? s('slog', -84) : spin ? s('sweep', -88, .9) : s('flick', -76, .9)), NW: () => s(loft ? 'slog' : 'flick', -44, loft ? 1.05 : .95) }[a]();
  else if (o.foot === 'back') p = { none: () => s('backdefend', 6, .62), N: () => s(loft ? 'loft' : 'backdefend', 4, loft ? .92 : .64), NE: () => (x > .24 || loft ? s('cut', 58, .92) : s('backdefend', 40, .64)), E: () => s('cut', 82), SE: () => (loft && h > .8 ? pickSpecial('upper') : s('cut', 122, .74)), S: () => s('glance', -156, .62), SW: () => (h > .55 ? s('pull', -118, .88) : s('glance', -126, .7)), W: () => s('pull', -84), NW: () => s('pull', -56, .96) }[a]();
  else { p = pickShot(a, loft, false, x, h, len, spin); if (loft) p = a === 'E' && !short ? s('loft', 62, .95) : a === 'SE' && h > .8 ? pickSpecial('upper') : a === 'W' && h <= .62 ? s('slog', -84) : p; if (short && p.name === 'straight') p = s('backdefend', 6, .66); }
  const r = REACH[p.name]; if (o.deg !== null && r) { let d = ((o.deg % 360) + 540) % 360 - 180; if (r[0] < -170 && d > 150) d -= 360; if (r[1] > 170 && d < -150) d += 360; p.angle = clamp(d, r[0], r[1]); }
  if (o.mode === 'push' && !o.special) { p.power *= .42; p.soft = true; } if (p.name === 'backdefend') p.punch = true; return p;
}
/** what the commentators would call it */
export const STROKE_NAMES: Record<ShotName, string> = { defend: 'Forward defence', backdefend: 'Back-foot punch', straight: 'Straight drive', cover: 'Cover drive', square: 'Square drive', cut: 'Cut', pull: 'Pull', sweep: 'Sweep', flick: 'Flick', glance: 'Leg glance', loft: 'Lofted drive', slog: 'Slog sweep', leave: 'Leave', scoop: 'Scoop', reverse: 'Reverse sweep', halfsweep: 'Half sweep', upper: 'Upper cut', heli: 'Helicopter shot', ramp: 'Back scoop', hook: 'Hook', switchhit: 'Switch hit', latecut: 'Late cut', inside: 'Inside out' };
