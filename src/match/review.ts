// Leg-before decisions: what truly happened, what the umpire thought, and the ball-tracking pictures that settle it.
import * as THREE from 'three';
import { BallState, H, HARD, step, Surface, copyBall } from '../sim/ball';
import { STUMP_Z } from '../world/field';
import type { Rng, V3 } from '../core/math';
import type { Actor } from './actor';

const W = .1143, TOP = .711, R = .036;
export type Tone = 'red' | 'amber' | 'green';
export interface Call { label: string; text: string; tone: Tone }
export interface Tracking { path: V3[]; /** index in path where the pad was hit */ hit: number; /** index of the bounce, -1 for a full toss */ pitch: number; calls: Call[]; /** every check red */ out: boolean; /** at least one check is too close to overturn */ close: boolean }
/** the flight as it would have carried on past the pad */
export function onwards(b0: BallState, s: Surface = HARD): V3[] { const b = copyBall(b0), o: V3[] = []; for (let i = 0; i < 900 && b.p[2] < STUMP_Z; i++) { step(b, H, s); if (i % 3 === 0 || b.p[2] >= STUMP_Z) o.push([...b.p]); } return o; }
export interface Seen { pitchX: number | null; hitX: number; x: number; y: number; shot: boolean }
/** the laws, in the order the third umpire reads them; x is positive on the off side */
export function judge(v: Seen): { calls: Call[]; out: boolean; close: boolean } {
  const calls: Call[] = [], add = (label: string, text: string, tone: Tone) => calls.push({ label, text, tone }); let dead = false, close = false;
  if (v.pitchX === null) add('Pitching', 'Full toss', 'red'); else if (v.pitchX < -W) { add('Pitching', 'Outside leg', 'green'); dead = true; } else add('Pitching', v.pitchX > W ? 'Outside off' : 'In line', 'red');
  const h = Math.abs(v.hitX); if (h <= W) add('Impact', 'In line', 'red'); else if (v.hitX > 0 && !v.shot) add('Impact', 'No shot offered', 'red'); else if (h < W + R) { add('Impact', "Umpire's call", 'amber'); close = true; } else { add('Impact', v.hitX > 0 ? 'Outside off' : 'Outside leg', 'green'); dead = true; }
  const ax = Math.abs(v.x); if (ax <= W && v.y <= TOP) add('Wickets', 'Hitting', 'red'); else if (ax < W + R && v.y < TOP + R) { add('Wickets', "Umpire's call", 'amber'); close = true; } else { add('Wickets', 'Missing', 'green'); dead = true; }
  return { calls, out: !dead && !close, close: !dead && close };
}
/** what somebody in the middle thinks they saw: `blur` is their error in metres at the stumps */
export function impression(v: Seen, blur: number, r: Rng): boolean { const s: Seen = { pitchX: v.pitchX === null ? null : v.pitchX + r.gauss(blur * .7), hitX: v.hitX + r.gauss(blur * .5), x: v.x + r.gauss(blur), y: v.y + r.gauss(blur), shot: v.shot }; const j = judge(s); return j.out || (j.close && r.chance(.35)); }
/** the umpire at the other end: the batter gets the benefit of the doubt, so it has to look out again and again, and now and then a good shout is simply missed */
export function onField(v: Seen, r: Rng): boolean { let n = 0; for (let i = 0; i < 5; i++) if (impression(v, .055, r)) n++; return n >= 4 && !r.chance(.08); }
/** how sure bowler and keeper are, 0 to 1. They saw it from their own places, so one shared error on top of the usual blur; a noise off the bat makes them think twice */
export function sureness(d: { how: 'lbw' | 'caught' | 'run out' | 'stumped'; out: boolean; bat: boolean }, v: Seen | null, r: Rng): number {
  if (d.how !== 'lbw' || !v) return d.out ? r.range(.70, .98) : r.range(.05, .64); const e: Seen = { pitchX: v.pitchX === null ? null : v.pitchX + r.gauss(.02), hitX: v.hitX + r.gauss(.015), x: v.x + r.gauss(.028), y: v.y + r.gauss(.03), shot: v.shot }; let n = 0; for (let i = 0; i < 24; i++) if (impression(e, .03, r)) n++; return n / 24 * (d.bat && r.chance(.7) ? .35 : 1);
}
/** how sure a side has to be: careful with its last review, freer with two in hand, and near the end there is nothing to save them for. `gone` is the share of the innings played */
export const nerve = (left: number, gone: number) => (left <= 0 ? 9 : gone > .9 ? .32 : (left > 1 ? .48 : .64) - (gone > .7 ? .12 : 0));
/** the decision after the pictures: umpire's call leaves it as it was */
export const verdict = (t: { out: boolean; close: boolean }, onField: boolean) => (t.close ? onField : t.out);

/** what went upstairs, and what truly happened */
export interface Doubt {
  how: 'lbw' | 'caught' | 'run out' | 'stumped'; out: boolean; close: boolean; by: Actor | null; striker: boolean; /** the umpires asked for it themselves */ tv: boolean; /** there was bat in it */ bat: boolean;
  /** recorder time the ball met or passed the bat */ at: number; /** and the pad */ pad?: number; /** metres short of the line, negative when home */ short: number; runner: number; end: number;
}
export type Stage = 'foot' | 'edge' | 'heat' | 'track' | 'line';
/** the order the third umpire works in: anything that settles it ends it */
export const stagesOf = (d: { how: Doubt['how']; bat: boolean }): Stage[] => (d.how === 'lbw' ? (d.bat ? ['foot', 'edge'] : ['foot', 'edge', 'track']) : d.how === 'caught' ? ['foot', 'edge', 'heat'] : ['line']);
/** the panel, line by line, in the same order */
export function linesOf(d: Doubt, foot: number, track: Call[]): Call[] {
  const cm = (v: number) => (v < 1 ? `${Math.max(1, Math.round(v * 100))} cm` : `${v.toFixed(1)} m`); return stagesOf(d).flatMap((s): Call[] => { switch (s) {
    case 'foot': return [{ label: 'Front foot', text: `Legal, ${cm(foot)}`, tone: 'green' }];
    case 'edge': return [{ label: 'Sound', text: d.bat ? 'Bat on ball' : 'No bat', tone: d.bat === (d.how === 'caught') ? 'red' : 'green' }];
    case 'heat': return [{ label: 'Heat', text: d.bat ? 'Mark on the edge' : 'Nothing', tone: d.bat ? 'red' : 'green' }];
    case 'line': return [{ label: d.how === 'stumped' ? 'Back foot' : 'Crease', text: d.short > 0 ? `Short, ${cm(d.short)}` : `Home, ${cm(-d.short)}`, tone: d.short > 0 ? 'red' : 'green' }];
    case 'track': return track; } });
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** ball track, stump-to-stump strip and markers; built for one review and thrown away */
export class Tracker {
  group = new THREE.Group(); private tube: THREE.Mesh; private rest: THREE.Mesh; private spot: THREE.Mesh; private ends: number[]; private len: number[] = [0]; total: number;
  constructor(private t: Tracking) {
    const P = t.path, V = P.map((p) => new THREE.Vector3(p[0], Math.max(p[1], .038), p[2])); for (let i = 1; i < V.length; i++) this.len.push(this.len[i - 1] + V[i].distanceTo(V[i - 1])); this.total = this.len[V.length - 1]; const mat = (color: string, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 });
    const tube = (a: number, b: number, m: THREE.Material) => { const pts = V.slice(a, b + 1); if (pts.length < 2) pts.push(pts[0].clone().add(new THREE.Vector3(0, 0, .01))); const c = new THREE.CurvePath<THREE.Vector3>(); for (let i = 1; i < pts.length; i++) c.add(new THREE.LineCurve3(pts[i - 1], pts[i])); return new THREE.Mesh(new THREE.TubeGeometry(c, Math.max(2, (b - a) * 2), .034, 10, false), m); };
    this.tube = tube(0, t.hit, mat('#c41f28')); this.rest = tube(t.hit, P.length - 1, mat('#2f7de0')); this.ends = [this.len[t.hit], this.total];
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, STUMP_Z * 2).rotateX(-Math.PI / 2), mat('#3d8bff', .30)); strip.position.y = .022; strip.renderOrder = 61; this.spot = new THREE.Mesh(new THREE.CircleGeometry(.075, 28).rotateX(-Math.PI / 2), mat('#ffffff', .85)); this.spot.position.y = .026; this.spot.renderOrder = 62; this.spot.visible = false; const q = P[Math.max(0, t.pitch)]; this.spot.position.x = q[0]; this.spot.position.z = q[2]; this.group.add(strip, this.tube, this.rest, this.spot);
  }
  at(i: number) { return this.len[Math.max(0, i)]; }
  /** show the track up to `d` metres along; returns the ball's place */
  draw(d: number, o: V3): V3 {
    const cut = (m: THREE.Mesh, a: number, b: number) => { const g = m.geometry as THREE.TubeGeometry, n = g.parameters.tubularSegments, k = Math.floor(n * Math.min(1, Math.max(0, (d - a) / Math.max(.01, b - a)))); m.visible = k > 0; g.setDrawRange(0, k * g.parameters.radialSegments * 6); }; cut(this.tube, 0, this.ends[0]); cut(this.rest, this.ends[0], this.ends[1]); if (this.t.pitch >= 0) this.spot.visible = d >= this.len[this.t.pitch];
    let i = 1; while (i < this.len.length - 1 && this.len[i] < d) i++; const a = this.t.path[i - 1], b = this.t.path[i], u = Math.min(1, Math.max(0, (d - this.len[i - 1]) / Math.max(1e-4, this.len[i] - this.len[i - 1]))); for (let k = 0; k < 3; k++) o[k] = a[k] + (b[k] - a[k]) * u; return o;
  }
  dispose() { this.group.traverse((m) => { const x = m as THREE.Mesh; x.geometry?.dispose(); (x.material as THREE.Material | undefined)?.dispose(); }); this.group.removeFromParent(); }
}
/** where the review has got to `s` seconds after the pictures start: distance along the track, checks revealed, camera position and target */
export function timeline(s: number, T: Tracker, t: Tracking) {
  const p = t.pitch >= 0 ? T.at(t.pitch) : T.at(t.hit) * .6, h = T.at(t.hit), e = T.total, a = smooth(.4, 1.9, s), b = smooth(2.7, 3.7, s), c = smooth(4.6, 5.6, s), d = p * a + (h - p) * b + (e - h) * c, near = smooth(2.6, 4.4, s);
  return { d, calls: s > 5.8 ? 3 : s > 3.9 ? 2 : s > 2.0 ? 1 : 0, done: s > 6.7, cam: [(-.5) * (1 - near) + .55 * near, 2.9 - 1.65 * near, -17.5 + 21.7 * near] as V3, look: [0, .25 + .1 * near, 6 + 3.6 * near] as V3, fov: 13.5 + 8.5 * near };
}
