// The match director: puts players in place, runs each delivery through bowling, batting, fielding and scoring,
// and tells the camera, crowd, sound and scoreboard what just happened.
import * as THREE from 'three';
import { clamp, damp, lerp, Rng, smooth, V3, v3, wrapPi } from '../core/math';
import { Engine, QUALITY } from '../core/engine';
import type { Sound } from '../core/audio';
import { BEATEN, BOUNCE, JOY, markOf, NOD, ROAR, SALUTE, SIGN } from '../players/joy';
import { Party } from './party';
import { begin, choose, run } from './gather'; import { Pyro } from './pyro'; import { AimLine } from './aimline'; import { Broadcast, closest, choose as pickTech, Facts, TechKind, TechView } from './tech'; import { floorAt, inAir, landing, standStep, toCrowd } from '../sim/stands'; import { frontDive } from '../players/dives';
import { BACKUP, FIELD, KEEP, LEAN, SHOTS, STANCE, UMPIRE, READY } from '../players/actions'; import { BAT, BOWL, batterMood, bowlerMood, drive, Form, greenZone, groove, RHYTHM, windows, ZONE, type Mood } from './mood'; import { ACTIONS } from '../players/bowling';
import type { PlayerAssets } from '../players/assets';
import { drawnOnce, press } from '../core/press';
import { Character } from '../players/character';
import { skinMaterial } from '../players/materials';
import { Doubt, impression, judge, linesOf, nerve, onField, onwards, sureness, Seen, Stage, stagesOf, timeline, Tracker, Tracking, verdict, Call } from './review';
import { BALL_R, ballMesh, batGeometry, batMaterial } from '../players/props';
import { Bn, Clip, Sd } from '../players/rig';
import { atPlane, BallState, H, newBall, solveDelivery, solveThrow, step, Surface } from '../sim/ball';
import { BallType, BASE_SPEED, BEST, isSpin, makeDelivery, TYPES } from '../sim/delivery';
import { Aim, Contact, fromMenu, pickShot, ShotPick, strike, Windows, WINDOWS, pickSpecial, Special, chooseStroke, STROKE_NAMES } from '../sim/shot'; import type { Mode, Order } from '../sim/shot';
import { ContactShadows, ROPE, STUMP_Z, Wicket } from '../world/field';
import type { Crowd } from '../world/crowd';
import type { Stadium } from '../world/stadium';
import { Actor, batRetarget, strokeStart } from './actor';
import { Handshake } from './handshake';
import { CameraRig, ReplayAngle } from './camera';
import { catchChance, FieldPlan, Intercept, lastDitch, planField, regionName, runsAvailable } from './fielding';
import { Recorder } from './replay';
import { Trail } from './trail';
import { ballOnBody, solidBodies } from './bodies';
import { BallEvent, Dismissal, Match, oversText } from './score';
import { bowlersOf, fieldProblem, keeperOf, movesFrom, powerplay, RING, FIELDS, FieldSet, Team } from './teams';

export type Difficulty = 'easy' | 'normal' | 'hard';
export type FieldName = keyof typeof FIELDS | 'mine';
export interface MatchSetup { /** the user's own field */ field?: FieldSet; overs: number; difficulty: Difficulty; teams: [Team, Team]; /** index the user controls, -1 for a demo match */ user: number; batFirst: number; autoRun: boolean; replays: boolean; surface: Surface; /** reviews a side gets in an innings */ reviews?: number; /** wickets that end an innings: two in a super over */ wickets?: number }
export interface ReviewView { /** a question to the player, or the pictures */ ask: boolean; team: string; left: number; color: string; onField: string; calls: Call[]; shown: number; final: string; note: string; /** how sure the fielding side is, 0 to 1 */ sure?: number; /** goes upstairs on its own when nobody says no */ auto?: boolean; hint?: string }
export type Phase = 'idle' | 'ready' | 'runup' | 'flight' | 'play' | 'dead' | 'replay' | 'review' | 'wait' | 'done';
export interface Hud {
  score(g: Game): void; banner(kind: 'four' | 'six' | 'out' | 'info', title: string, sub?: string, color?: string): void; setField(g: Game): Promise<FieldSet | null>; moment(kind: 'four' | 'six' | 'out', word: string, sub: string, color: string, accent: string): void; caption(text: string): void; /** the map of the field opening up; null takes it away */ powerplayOver(team: Team | null, old?: FieldSet, now?: FieldSet, h?: number, flip?: boolean): void; speed(kmh: number, what: string): void; timing(t: string, q: number): void;
  bowling(g: Game, on: boolean): void; meter(v: number | null): void; prompt(t: string | null): void; review(v: ReviewView | null): void; /** sound picture inside the review panel */ wave(w: TechView['wave'] | null): void; replay(on: boolean): void; /** broadcast technology: name, numbers and which of them are up */ tech(v: TechView | null, color: string): void;
  overEnd(g: Game): void; pickBowler(g: Game): Promise<number>; inningsEnd(g: Game): Promise<void>; result(g: Game, winner: number): void; finish(g: Game, winner: number, on: boolean): void;
}
export const PLANS = [{ id: 'yorker', name: 'Yorker', x: .05, z: 8.0 }, { id: 'good', name: 'Good length', x: .12, z: 3.7 }, { id: 'bouncer', name: 'Bouncer', x: .02, z: -.9 }, { id: 'wide', name: 'Wide yorker', x: .62, z: 7.7 }] as const;
export interface WagonLine { x: number; z: number; runs: number; inn: number; who: number }

/** fielders wear the team cap or nothing; the wide hat belongs to the umpires */
/** the opening film: every clip is a big moment, none is a ball rolling past a man standing still */
const REEL = ['bullet', 'bowled', 'catch', 'six', 'bowled', 'bullet', 'catch', 'six'] as const;
export const capped = (idx: number) => (['cap', 'none', 'cap', 'cap', 'none'] as const)[(idx * 3) % 5];
const CREASE = 8.84, SWING = .235, TS: Record<Difficulty, number> = { easy: .74, normal: .87, hard: 1 };
const AI_ERR: Record<Difficulty, number> = { easy: .056, normal: .043, hard: .033 };
/** sweet spot on the run-up meter; past NO_BALL the bowler oversteps */
export const METER = { lo: .80, hi: .90, over: .975 };
const stanceClip = new Clip([[0, STANCE]]), readyClip = new Clip([[0, READY]]), leanClip = new Clip([[0, LEAN]]), backupClip = new Clip([[0, BACKUP]]), keepClip = new Clip([[0, KEEP]]);
const standClip = UMPIRE.stand;
/** what the umpire can say with his arms: the words under the picture, and how long it is shown */
const SIGNALS = { out: ['Out', 2.0], six: ['Six runs', 2.1], four: ['Four runs', 2.1], wide: ['Wide ball', 1.8], noball: ['No ball', 1.5], freehit: ['Free hit next ball', 1.9], bye: ['Byes', 1.7], legbye: ['Leg byes', 1.8], tv: ['Asking the third umpire', 1.95] } as const; type Signal = keyof typeof SIGNALS;
export const UMP_KIT = { primary: '#a9cbe4', secondary: '#7ba6c6', accent: '#1b2028', trouser: '#191c22', pads: '#191c22', pattern: 0 };
const spinQ = new THREE.Quaternion(), spinA = new THREE.Vector3(), tmp = v3();

export class Game {
  phase: Phase = 'idle'; match: Match; rng = new Rng(); t = 0; ts = 1; rig: CameraRig; rec = new Recorder(); paused = false;
  bat: [Team, Team]; field: Actor[] = []; ump: Actor[] = []; batters = new Map<number, Actor>(); actors: Actor[] = []; wickets: [Wicket, Wicket];
  ball: BallState = newBall(); ballMesh: THREE.Mesh; holder: Actor | null = null; live = false; private acc = 0; surface: Surface;
  aim: Aim = 'none'; move: [number, number] = [0, 0]; marker: { x: number; z: number } = { x: .12, z: 4 }; typeIndex = 0; fieldName: FieldName = 'balanced'; /** the user is moving fielders about */ editing = false; meter = 0; private power = .85; private acc01 = .9; private locked = false; private noBall = false;
  kmh = 0; excite = .16; private exT = .16; wagon: WagonLine[] = []; private ring: THREE.Mesh; private print: THREE.CanvasTexture[] = []; private batG = batGeometry(); private batM: THREE.Material[] = []; private jobs: { t: number; f: () => void }[] = []; private gen = 0;
  /** reviews left this innings: batting side, fielding side */ reviews: [number, number] = [2, 2]; /** how sure the fielding side is about the appeal just turned down, 0 to 1 */ private sure = 0; /** when the umpire said not out */ private saidAt = 0; /** the other side has made up its mind to review: pressing on goes to the pictures, not past them */ private going = false; /** the ball has just been dropped or fumbled: everything after it is done in a hurry */ private hurry = false;
  private shadows = new ContactShadows(64);
  // --- state of the current ball
  private seen: Seen | null = null; private track: Tracking | null = null; private given = false; private asked = false; private reviewed = false; private askEnd = 0; private rt = 0; private tracker: Tracker | null = null; private flown: V3[] = []; private flownPitch = -1; private rview: ReviewView | null = null;
  private pick: ShotPick | null = null; private contact: { at: number; c: Contact; p: V3 } | null = null; private touched = false; private beaten = false; private padHit = false; private aiPlan: { at: number; aim: Aim; loft: boolean; defend: boolean; special?: Special } | null = null; private pitchAt: V3 | null = null; private kick = 0; private relT = 0;
  private plan: FieldPlan | null = null; private planT = 0; private catcher: Intercept | null = null; private runs = { n: 0, going: false, back: false, want: 0, t: 0 }; private A!: Actor; private B!: Actor; private hitAngle = 0; private gather = 0; private throwing: { to: number; t: number; actor: Actor } | null = null; private outcome: BallEvent | null = null; private replayT = 0; private replayEnd = 0; private replayRate = .4; private replayCut: { t: number; a: ReplayAngle }[] = []; private skipReplay = false; private lastText = ''; private contactRec = 0; private keyRec = 0; private bigMoment: 'four' | 'six' | 'out' | null = null; private outHow: Dismissal | null = null;

  constructor(public E: Engine, private A0: PlayerAssets, public stadium: Stadium, public crowd: Crowd, wickets: [Wicket, Wicket], public snd: Sound, public hud: Hud, public setup: MatchSetup) {
    this.surface = setup.surface; this.wickets = wickets; this.rig = new CameraRig(E); this.bat = setup.teams;
    this.match = new Match(setup.teams.map((t) => ({ name: t.name, short: t.short, players: t.players.map((p) => p.name), bowlers: bowlersOf(t) })), setup.overs, setup.batFirst, setup.wickets);
    this.ballMesh = ballMesh(); this.ballMesh.visible = false; E.scene.add(this.ballMesh); E.scene.add(this.trail.mesh, this.shadows.mesh); this.batM = [batMaterial('KESTREL')]; this.print = setup.teams.map(printAtlas);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(.12, .17, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })); this.ring.position.y = .012; this.ring.visible = false; E.scene.add(this.ring);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(.045, 20).rotateX(-Math.PI / 2), this.ring.material); this.ring.add(inner);
  }
  // ------------------------------------------------------------------ cast
  get batting() { return this.setup.teams[this.match.i.team]; } get bowling() { return this.setup.teams[1 - this.match.i.team]; }
  get userBats() { return this.setup.user === this.match.i.team; } get userBowls() { return this.setup.user === 1 - this.match.i.team; }
  get striker() { return this.batting.players[this.match.i.striker]; } get bowler() { return this.bowling.players[this.match.i.bowler]; }
  get hand() { return this.striker.left ? -1 : 1; } get armSide() { return this.bowler.leftArm ? -1 : 1; }
  /** bowling from the other side of the stumps */ around = false; get bowlSide() { return this.around ? -this.armSide : this.armSide; }
  get types() { return TYPES[this.bowler.style]; } get type() { return this.types[this.typeIndex]; }
  get win(): Windows { const w = WINDOWS[this.setup.difficulty]; return this.userBats ? windows(w, this.moods.bat, this.confidence) : w; }
  // ---- how hard they go at each other
  moods: { bat: Mood; bowl: Mood } = { bat: 1, bowl: 1 }; private form = new Form(); private justOut = false;
  get confidence() { return this.form.confidence(this.match.i.striker, this.striker.bat); } get energy() { return this.form.energy(this.match.i.bowler); } get rhythm() { return this.form.rhythm(this.match.i.bowler, this.bowler.bowl); }
  /** the best ball is there to be bowled */ get ripe() { return this.rhythm >= RHYTHM; }
  get zone() { return this.userBowls ? greenZone(METER, this.moods.bowl, this.energy, this.rhythm) : METER; }
  /** Z and X: calmer or fiercer, for whichever the user is doing */
  mood(d: number, to?: Mood) { if (this.setup.user < 0) return; const k = this.userBats ? 'bat' : 'bowl', n = to ?? (clamp(this.moods[k] + d, 0, 2) as Mood); if (n === this.moods[k] || /flight|runup/.test(this.phase) && k === 'bowl') return; this.moods[k] = n; this.snd.tick(); this.hud.caption(k === 'bat' ? ['Careful: more time, softer hits', 'Normal batting', 'Attack: harder hits, less room for error'][n] : ['Tight: accurate, a little slower', 'Normal bowling', 'Attack: quicker, more movement, harder to land'][n]); }
  private spawn(team: number, idx: number, role: 'field' | 'bat' | 'keep') {
    const T = this.setup.teams[team], p = T.players[idx], cell: [number, number, number, number] = [(idx % 4) / 4, Math.floor(idx / 4) / 3, .25, 1 / 3];
    const outfit = role === 'bat' ? { gear: 'helmet' as const, pads: true, gloves: 'bat' as const } : role === 'keep' ? { gear: 'cap' as const, pads: true, gloves: 'keep' as const } : { gear: capped(idx) };
    const ch = new Character(this.A0, { look: p.look, outfit, kit: T.kit, print: this.print[team], cell, front: [.75, 2 / 3, .25, 1 / 3], skin: skinMaterial }), a = new Actor(ch, this.A0.motion); a.info = idx; a.role = role; a.phase = this.rng.next(); a.maxSpeed = 6.7;
    if (role === 'bat') { const b = new THREE.Mesh(this.batG, this.batM[0]); b.castShadow = true; a.bat = b; this.E.scene.add(b); } this.E.scene.add(ch.mesh); return a;
  }
  private kill(a: Actor) { this.E.scene.remove(a.ch.mesh); if (a.bat) this.E.scene.remove(a.bat); a.ch.dispose(); }
  /** build both sides for the current innings */
  cast() {
    { const n = this.setup.reviews ?? 2; this.reviews = [n, n]; }
    for (const a of this.actors) this.kill(a); const f = 1 - this.match.i.team, T = this.setup.teams[f], keep = keeperOf(T); this.field = T.players.map((_, i) => this.spawn(f, i, i === keep ? 'keep' : 'field'));
    this.ump = [0, 1].map((i) => { const ch = new Character(this.A0, { look: i ? T.players[4].look : T.players[2].look, outfit: { gear: 'hat' }, kit: UMP_KIT, print: null, cell: [0, 0, 0, 0], front: [0, 0, 0, 0], skin: skinMaterial }), a = new Actor(ch, this.A0.motion); a.role = 'ump'; a.rest = standClip; this.E.scene.add(ch.mesh); return a; }); this.batters.clear(); this.gather++;
    this.crowd.setTeams(this.setup.teams[0].kit.primary, this.setup.teams[0].kit.accent, this.setup.teams[1].kit.primary, this.setup.teams[1].kit.accent);
  }
  private batter(idx: number) { let a = this.batters.get(idx); if (!a) { a = this.spawn(this.match.i.team, idx, 'bat'); this.batters.set(idx, a); } return a; }
  dispose() { this.endTech(); this.endPictures(); this.pyro.dispose(); this.aimLine.dispose(); this.crowd.u.uHit.value.set(0, -99, 0, 9); this.party?.dispose(); this.party = null; for (const a of this.actors) this.kill(a); this.E.scene.remove(this.ballMesh, this.ring, this.shadows.mesh); this.shadows.dispose(); this.print.forEach((t) => t.dispose()); this.batM.forEach((m) => { (m as THREE.MeshStandardMaterial).map?.dispose(); m.dispose(); }); this.E.scene.remove(this.trail.mesh); this.trail.dispose(); this.batG.dispose(); for (const m of [this.ballMesh, this.ring, ...this.ring.children] as THREE.Mesh[]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.gen++; }

  /** run `f` after `s` seconds of game time unless the ball has been reset */
  private after(s: number, f: () => void) { this.jobs.push({ t: this.t + s, f }); }

  // ------------------------------------------------------------------ between balls
  start() { this.E.scene.add(this.pyro.points, this.aimLine.mesh); this.cast(); this.exT = .5; this.nextBall(true); }
  private nextBall(first = false) {
    const m = this.match, i = m.i, h = this.hand; this.jobs = []; this.hands = []; this.adv = 0; this.wantOut = false; this.near = null; this.ropeT = 0; this.relay = ''; this.ropeSee = null; this.techNext = this.keepTech ? this.techNext : null; this.doubt = null; this.sure = this.saidAt = 0; this.hurry = this.going = false; this.over = false; this.landT = 0; this.land = inAir(); this.crowd.u.uHit.value.set(0, -99, 0, 9); this.phase = 'ready'; this.t = 0; this.ts = 1; this.live = false; this.holder = null; this.shying = null; this.pick = this.contact = this.aiPlan = null; this.touched = this.beaten = this.padHit = this.locked = this.noBall = false; this.pitchAt = null; this.plan = null; this.catcher = null; this.throwing = null; this.outcome = null; this.bigMoment = null; this.outHow = null; this.runs = { n: 0, going: false, back: false, want: 0, t: 0 }; this.meter = 0; this.gather = 0; this.lastText = '';
    const film = this.rig.cine ? REEL[this.sceneN++ % REEL.length] : null; this.bullet = film === 'bullet'; this.scene = film === 'bullet' ? 'six' : film; if (this.scene && --this.scenesLeft < 0) { this.scenesLeft = 99; this.reelDone?.(); } this.chances = []; this.seen = this.track = null; this.asked = this.reviewed = false; this.askEnd = 0; this.flown = []; this.flownPitch = -1; this.endPictures(); this.trail.reset(); this.chaser = -1; this.hud.caption(''); this.wickets.forEach((w) => w.reset()); this.ball = newBall(); this.A = this.batter(i.striker); this.B = this.batter(i.nonStriker); for (const [k, a] of this.batters) if (k !== i.striker && k !== i.nonStriker) { this.kill(a); this.batters.delete(k); }
    const spin = isSpin(this.bowler.style), kIdx = this.field.findIndex((a) => a.role === 'keep'), bIdx = i.bowler; if (!this.userBowls) this.fieldName = this.aiField(); else if (fieldProblem(this.fieldSet, this.pp)) this.fieldName = 'attack';
    const before = this.lastSet, spread = this.powerplayOver();
    // batters
    const A = this.A, B = this.B; this.stand = 0; A.place(-.215 * h, 8.80, Math.PI); A.rest = readyClip; A.rest = stanceClip; A.restMir = h < 0; A.look = [this.bowlSide * .5, 1.8, -9]; A.lookW = 1; B.place(-1.35 * this.bowlSide, -9.35, 0); B.rest = leanClip; B.restMir = this.batting.players[i.nonStriker].left; B.still = true; B.look = [0, 1, 9]; B.lookW = .8;
    // fielders
    const set: FieldSet = this.lastSet = this.fieldSet; let k = 0; this.field.forEach((a, n) => {
      a.rest = null; a.ready = 0; a.look = [0, 1, 8.8]; a.lookW = .7; const gear = n === bIdx ? 'none' : n === kIdx ? (spin ? 'helmet' : 'cap') : capped(n); if (a.ch.outfit.gear !== gear) a.ch.setGear(gear);
      if (n === kIdx) { const back = spin ? 1.15 : this.bowler.style === 'fast' ? 11.5 : 7.5; a.place(.42 * h, STUMP_Z + back, Math.PI); a.rest = keepClip; return; }
      if (n === bIdx) { const s = this.startOfRun(); a.place(s[0], this.scene ? lerp(s[1], -9, .6) : s[1], 0); a.lookW = 1; a.hasBall = true; this.holder = a; return; }
      const [deg, d] = set[k++], r = deg * Math.PI / 180, x0 = Math.sin(r) * d * h + this.rng.gauss(.4), z0 = 8.8 - Math.cos(r) * d + this.rng.gauss(.4), q = Math.min(1, 61.5 / Math.hypot(x0, z0)); a.place(x0 * q, z0 * q, Math.atan2(-x0 * q, 8.8 - z0 * q)); a.ready = 0;
    });
    this.ump[0].place(-.25 * this.bowlSide, -12.7, 0); this.ump[1].place(-23 * h, 8.9, Math.PI / 2 * h); for (const u of this.ump) { u.look = [0, 1, 8]; u.lookW = .5; u.rest = standClip; }
    this.actors = [...this.field, A, B, ...this.ump]; for (const a of this.actors) { a.update(.01); a.update(.3); } this.rec.clear(this.actors);
    this.rig.hand = h; this.rig.cut(this.userBowls ? 'bowling' : 'batting'); this.exT = m.cur && m.target - i.runs < 14 ? .30 : .17; if (first) this.exT = .45;
    if (this.userBowls) { if (this.typeIndex === BEST && !this.ripe) this.typeIndex = 0; this.marker.x = clamp(this.marker.x, -1.2, 1.2); this.hud.bowling(this, true);  } else { this.aiBowl(); this.hud.bowling(this, false); this.hud.prompt(null); }
    if (spread && before) this.spreadOut(before, set);
    if (i.freeHit) this.hud.banner('info', 'Free hit', 'Only a run out counts');
    this.hud.score(this); this.stadium.boards.clear(); this.stadiumScreen(); this.tellForm();
  }
  /** said once each time somebody reaches the top of their game */
  private told = new Set<string>();
  private tellForm() { if (this.setup.user < 0) return; const i = this.match.i, say = (k: string, on: boolean, t: string) => { if (!on) { this.told.delete(k); return false; } if (this.told.has(k)) return false; this.told.add(k); this.after(.5, () => { if (this.phase === 'ready') this.hud.caption(t); }); return true; }; if (!say(`t${i.striker}`, this.confidence >= ZONE, `${this.striker.name} is in the zone: seeing it early, hitting it harder`)) say(`w${i.bowler}`, this.ripe, `${this.bowler.name} has found rhythm: ${this.types[BEST].name.toLowerCase()} ready`); }
  /** the innings whose powerplay is on, so that its end is told once */
  private ppOf = -1; private lastSet: FieldSet | null = null; /** the field set before the match, put away while the powerplay does not allow it */ private later: FieldSet | null = null; /** until when the field is on its way out after the powerplay */ private spreadT = 0; /** where the man on camera is running to */ private rope: V3 = [0, 0, 60];
  /** true for the first ball after the powerplay. The fielding side may send men out now, so it does */
  private powerplayOver(): boolean {
    if (this.spreadT) this.hud.powerplayOver(null); this.spreadT = 0; const cur = this.match.cur; if (this.scene || this.rig.cine) return false; if (this.pp) { this.ppOf = cur; return false; } if (this.ppOf !== cur) return false; this.ppOf = -1;
    if (this.userBowls && this.fieldSet.filter(([, d]) => d > RING).length <= 2) { if (this.later) this.setup.field = this.later; this.fieldName = this.setup.field && this.setup.field.filter(([, d]) => d > RING).length > 2 ? 'mine' : isSpin(this.bowler.style) ? 'spin' : 'balanced'; } this.later = null; return true;
  }
  /** seen from high up: men leave the ring for the rope */
  private spreadOut(old: FieldSet, now: FieldSet) {
    const h = this.hand, from = movesFrom(old, now), men = this.field.filter((a, n) => a.role !== 'keep' && n !== this.match.i.bowler); let last = 0, far = 0, star = men[0];
    men.forEach((a, i) => { const x = a.pos[0], z = a.pos[2], [deg, d] = old[from[i]], r = deg * Math.PI / 180, ox = Math.sin(r) * d * h, oz = 8.8 - Math.cos(r) * d, gap = Math.hypot(ox - x, oz - z); if (gap < 2) return; if (d > RING && gap > far) { far = gap; star = a; this.rope = [x, 0, z]; } const v = clamp(gap / 4.6, 2.2, 6.6), k = Math.min(1, v * 4.4 / gap), wait = .5 + this.rng.next() * .45; a.place(x + (ox - x) * k, z + (oz - z) * k, Math.atan2(-ox, 8.8 - oz)); a.update(.01); this.after(wait, () => { a.accel = 6; a.goto(x, z, v, .2); }); last = Math.max(last, wait + gap * k / v + .7); });
    this.spreadT = Math.min(last, 5.8); { const [x, , z] = this.rope, k = Math.min(64.5, Math.hypot(x, z) + 7) / Math.hypot(x, z), c = Math.cos(.05), s = Math.sin(.05); this.rig.rope = [(x * c - z * s) * k, 2.3, (x * s + z * c) * k]; } this.rig.subject = star; this.rig.cut('spread'); this.hud.powerplayOver(this.bowling, from.map((j) => old[j]), now, h * (this.userBowls ? -1 : 1), this.userBowls); this.snd.drums(3); this.after(this.spreadT, () => this.endSpread());
  }
  /** everybody is in his new place, and play goes on. Also when the player will not wait for it */
  private endSpread(): boolean { if (!this.spreadT) return false; this.spreadT = 0; this.hud.powerplayOver(null); const now = this.fieldSet, h = this.hand; let k = 0; this.field.forEach((a, n) => { if (a.role === 'keep' || n === this.match.i.bowler) return; const [deg, d] = now[k++], r = deg * Math.PI / 180, x = Math.sin(r) * d * h, z = 8.8 - Math.cos(r) * d, q = Math.min(1, 61.5 / Math.hypot(x, z)); if (a.target || a.distTo(x * q, z * q) > 2.5) { a.target = null; a.place(x * q, z * q, Math.atan2(-x * q, 8.8 - z * q)); } }); this.jobs = []; this.rig.cut(this.userBowls ? 'bowling' : 'batting'); this.t = 0; return true; }
  /** the first overs of an innings, when only two may stand outside the ring */
  get pp() { return this.match.i.balls < powerplay(this.match.overs); }
  get fieldSet(): FieldSet { return this.fieldName === 'mine' && this.setup.field ? this.setup.field : FIELDS[this.fieldName === 'mine' ? 'balanced' : this.fieldName]; }
  private aiField(): FieldName { const i = this.match.i, o = i.balls / 6, last = this.match.overs - o; if (this.pp) return 'attack'; if (isSpin(this.bowler.style)) return 'spin'; if (o < 1 && this.match.overs > 2) return 'attack'; return last < Math.max(1, this.match.overs * .3) ? 'defend' : 'balanced'; }
  private startOfRun(): [number, number] { const a = this.style; return [this.runX() + a.wide * this.bowlSide, a.from]; }
  private get style() { return ACTIONS[this.bowler.action]; }
  private runX() { return this.around ? -.62 * this.armSide : .86 * this.armSide; }
  private bowlRootZ = -9.22; /** where he lands this time: a few centimetres either way, or over the line */ private landZ = -9.22;
  /** the computer decides what to bowl */
  private aiBowl() {
    const r = this.rng, s = this.bowler.style, h = this.hand, sk = this.bowler.bowl, i = this.match.i, death = this.match.overs * 6 - i.balls < 12, last = i.over.slice(-2).reduce((n, x) => n + (+x || 0), 0); this.moods.bowl = this.scene ? 1 : bowlerMood({ conf: this.confidence, energy: this.energy, ballsLeft: this.match.ballsLeft, powerplay: this.pp, justOut: this.justOut, lastTwo: last }); const hot = this.moods.bowl === 2; this.typeIndex = !this.scene && this.ripe && r.chance(.34) ? BEST : r.chance(.34) ? 0 : r.chance(.4) ? 1 : r.chance(.4) ? 2 : r.chance(.55) ? 3 : 4;
    const tactic = r.next(); let z: number, x: number; if (isSpin(s)) { z = tactic < .72 ? r.range(4.4, 6.1) : tactic < .88 ? r.range(6.3, 7.6) : r.range(2.2, 3.6); x = r.range(-.05, .42); const t = this.types[this.typeIndex], turn = Math.sign(t.side) * this.armSide * h; if (turn < 0 && Math.abs(t.side) > 100) x = r.range(.25, .62); else if (Math.abs(t.side) > 100) x = r.range(-.15, .2); }
    else { z = death && tactic < .5 ? r.range(7.2, 8.3) : tactic < .62 ? r.range(2.0, 4.2) : tactic < .80 ? r.range(4.6, 6.4) : tactic < .92 ? r.range(-1.6, .6) : r.range(7.0, 8.2); if (hot && tactic > .55 && tactic < .72) z = r.range(-1.6, .3); x = r.range(-.02, .46); }
    this.marker = { x: x * h, z }; this.power = r.range(.7, 1); this.acc01 = clamp(sk * .9 + r.gauss(.07) - (this.setup.difficulty === 'easy' ? .1 : 0), .3, .98); this.noBall = r.chance(.012);
    if (this.scene) { this.noBall = false; this.acc01 = .97; this.power = 1; this.marker = this.scene === 'bowled' ? { x: .10 * h, z: isSpin(s) ? 6.2 : 7.0 } : { x: .16 * h, z: isSpin(s) ? 5.2 : 4.6 }; }
  }

  // ------------------------------------------------------------------ user input
  /** bowling: first press starts the run-up, second press fixes the meter */
  bowlKey() { if (this.editing) return; if (this.phase === 'ready' && this.t > .6 && this.endSpread()) return; if (this.phase === 'ready' && this.userBowls && this.t > .25) { this.beginRun(); return; } if (this.phase === 'runup' && this.userBowls && !this.locked) { this.lockMeter(); return; } this.skip(); }
  private lockMeter() { this.locked = true; const v = this.meter, Z = this.zone, mid = (Z.lo + Z.hi) / 2, half = (Z.hi - Z.lo) / 2, e = Math.max(0, Math.abs(v - mid) - half); this.noBall = v > METER.over; this.acc01 = clamp(1 - e * 2.6, .15, 1) * lerp(.82, 1, this.bowler.bowl) * lerp(.94, 1, this.energy); this.power = clamp(v / mid, .35, 1); this.hud.timing(e <= 0 ? 'Perfect release' : v < mid ? 'Released early' : this.noBall ? 'Overstepped' : 'Released late', e <= 0 ? 1 : 1 - e * 3); }
  /** where the next stroke goes, degrees on screen from straight up the pitch, + to the right; null leaves it to the batter */
  aimDeg: number | null = null; mode: Mode = 'stroke';
  private get canPlay() { return this.phase === 'flight' && this.userBats && !this.pick && !this.touched && !this.beaten; }
  private order(o: Partial<Order> = {}): Order { return { deg: this.aimDeg === null ? null : this.aimDeg * this.hand, mode: this.mode, foot: 'auto', ...o }; }
  /** play the ball now */
  strokeKey(o: Partial<Order> = {}) { if (this.canPlay) { const q = this.order(o); this.playPick((x, y, len, spin) => chooseStroke(q, x, y, len, spin)); if (this.pick && o.special) this.hud.caption(STROKE_NAMES[(this.pick as ShotPick).name]); } else if (this.phase === 'play') this.runKey(); else this.skip(); }
  /** let it go through to the keeper */
  leaveKey() { if (this.canPlay) { this.leave(); this.hud.caption('Leaves it alone'); } }
  setMode(m: Mode) { if (this.mode !== m) { this.mode = m; this.snd.tick(); } }
  /** -1, 0, 1: the batter shuffles across the crease while the bowler comes in; right on the screen is + */
  moveBat = 0; private stand = 0;
  private shuffle(dt: number) { if (!this.userBats || (this.phase !== 'ready' && this.phase !== 'runup')) return; const h = this.hand, was = this.stand; this.stand = clamp(was + this.moveBat * h * dt * .62, -.34, .42); this.A.pos[0] = (-.215 + this.stand) * h; }
  runKey() { if (!this.userBats) return; const R = this.runs; if ((this.phase !== 'play' && this.phase !== 'flight') || !this.live || this.outHow || !(this.touched || this.padHit || this.beaten)) return; if (R.want < 3) { R.want = R.going && !R.back ? R.n + 2 : R.n + 1; if (!R.going) this.go();  } }
  backKey() { const R = this.runs; if (!this.userBats || !R.going) return; if (R.want > R.n + 1) R.want = R.n + 1; else if (!R.back && this.progress() < .55) this.turnBack();  }
  skip() { if (this.phase === 'ready' && this.t > .6 && this.endSpread()) return; if (this.phase === 'done') { if (this.ending && this.t > this.ending + 1.2) this.closeMatch(); return; } if (this.phase === 'review') { if (this.stageN < 0) this.rt = 9; else if (this.rview?.final) this.endT = Math.min(this.endT, .1); else this.nextStage = true; return; } if (this.askEnd) { if (this.t > this.askEnd - 6) { this.askEnd = 0; this.hud.review(null); this.deadT = Math.min(this.deadT, this.t + .1); } return; } if (this.phase === 'replay') this.skipReplay = true; else if (this.phase === 'dead' && this.going) { if (this.t > this.deadAt + .5) this.startReview(); } else if (this.phase === 'dead' && this.t > this.deadAt + .5) this.deadT = Math.min(this.deadT, this.t); }
  setType(n: number) { if (!this.editing && this.phase === 'ready' && this.userBowls && n >= 0 && n < this.types.length) { if (n === BEST && !this.ripe) { this.hud.caption(`${this.types[n].name} needs rhythm: dot balls and wickets build it`); return; } this.typeIndex = n; this.hud.bowling(this, true); this.snd.tick(); } }
  /** places worth aiming at, named the way captains name them */
  planTo(n: number) { if (this.phase !== 'ready' || !this.userBowls || this.editing) return; const p = PLANS[n]; this.planN = n; const h = this.hand; this.marker = { x: p.x * h, z: isSpin(this.bowler.style) && p.id === 'good' ? 5.4 : p.z }; this.snd.tick(); this.hud.bowling(this, true); this.hud.caption(p.name); }
  planN = -1;
  /** over or round the wicket */
  setSide(on = !this.around) { if (this.phase !== 'ready' || !this.userBowls || this.editing || on === this.around) return; this.around = on; this.reset(); this.snd.tick(); this.hud.caption(on ? 'Round the wicket' : 'Over the wicket'); }
  cycleField() { if (this.phase !== 'ready' || !this.userBowls || this.editing) return; const k: FieldName[] = [...(Object.keys(FIELDS) as FieldName[]), ...(this.setup.field ? ['mine' as const] : [])]; let n = k.indexOf(this.fieldName); for (let q = 0; q < k.length; q++) { n = (n + 1) % k.length; this.fieldName = k[n]; if (!fieldProblem(this.fieldSet, this.pp)) break; } this.reset(); }
  /** let the user drag the fielders to where they want them */
  async editField() { if (this.phase !== 'ready' || !this.userBowls || this.editing) return; this.endSpread(); this.editing = true; const g = this.gen, f = await this.hud.setField(this); if (g !== this.gen) return; this.editing = false; if (f) { if (this.pp && this.setup.field && fieldProblem(this.setup.field, true)) this.later ??= this.setup.field; this.setup.field = f; this.fieldName = 'mine'; this.reset(); } }
  /** the same ball again with the fielders in their new places */
  private reset() { const keep = this.marker, sh = this.t; this.nextBall(); this.marker = keep; this.t = sh; }
  toggleCam() { this.rig.high = !this.rig.high; }

  // ------------------------------------------------------------------ delivery
  private beginRun() { this.phase = 'runup'; this.t = 0; this.hud.prompt(null); this.hud.bowling(this, false); const b = this.field[this.match.i.bowler], K = this.style, spin = K.spin, s = b.ch.body.s, clip = K.clip, z = this.bowlRootZ + clip.v[0][1 + 1] * s; b.goto(this.runX(), z, K.pace * (this.scene || spin ? 1 : [.96, 1, 1.05][this.moods.bowl]), .0); b.accel = K.build; b.look = [0, .5, 8.8]; this.runZ = z; this.runStart = b.pos[2]; this.field.forEach((a) => { if (a.role !== 'keep' && a !== b) { a.ready = 0; a.goto(a.pos[0] + (0 - a.pos[0]) * .045, a.pos[2] + (8.8 - a.pos[2]) * .045, 1.3); } }); this.exT = Math.max(this.exT, .24); this.snd.rise(spin ? 1.6 : 3.2); }
  private runZ = 0; private runStart = 0; private deadT = 0; private deadAt = 0;
  private deliver() {
    const b = this.field[this.match.i.bowler], K = this.style, spin = K.spin, clip = K.clip, z0 = b.pos[2]; this.landZ = this.bowlRootZ + (this.scene ? 0 : this.noBall ? this.rng.range(.20, .28) : this.rng.range(-.10, .10)); b.pos[0] = this.runX(); b.pos[2] = this.landZ; b.yaw = b.yawT = 0; b.speed = 0; b.target = null;
    if (this.rig.cine) this.after(spin ? .2 : .1, () => this.rig.cineBat(this.scene === 'bowled' ? 4 : this.scene === 'six' ? 5 : -1)); b.act('bowl', clip, { mir: this.bowler.leftArm, rate: K.rate, root: [0, 0, clip.v[clip.v.length - 1][2]], cue: [[0, () => this.release(b)]], onEnd: () => { b.goto(b.pos[0] * .6, b.pos[2] + 1.5, 2.2); b.look = this.ballPos; } }, .14); b.rebase([0, 0, this.landZ - z0]); this.field.forEach((a) => { if (a !== b && a.role !== 'keep') a.ready = 1; });
  }
  private ballPos: V3 = v3(); /** where the ball is drawn: between physics steps in flight, easing into the palm when caught */ private shown: V3 = v3(); private slack: V3 = v3(); private heldBy: Actor | null = null; /** how far the ball was from the hands when it was taken; for the tests */ grabbed = 0; private heldLeft = false;
  private release(b: Actor) {
    if (this.userBowls && !this.locked) { this.meter = 1; this.acc01 = .3; this.power = 1; this.noBall = this.rng.chance(.35); this.hud.timing('No release', 0); } this.hud.meter(null); this.hud.prompt(null);
    const P = this.bowler, h = this.hand, arm = this.armSide, T: BallType = { ...this.type }; T.swing *= T.id === 'arm' ? arm : h; T.side *= arm; const M = BOWL[this.moods.bowl]; { const G = groove(this.rhythm).move * M.move; T.swing *= G; T.side *= G; } const d = makeDelivery(T, P.style, this.marker.x, this.marker.z, this.power, clamp(1 - (1 - this.acc01) * M.stray * groove(this.rhythm).stray, .1, 1), this.rng, P.leftArm, this.surface), G = groove(this.rhythm); if (this.around) d.release[0] = this.runX() - .36 * arm; if (T.best) this.form.spend(this.match.i.bowler, P.bowl); d.speed *= (.965 + .05 * P.bowl) * this.style.quick * (this.scene ? 1 : M.pace * G.pace * lerp(.965, 1.005, this.energy)); d.kick *= .5 + P.bowl * .5;
    b.ch.palm(d.release, !P.leftArm); d.release[1] += .02; const B = (this.ball = newBall()); B.p = [...d.release]; if (this.scene === 'bowled') for (let k = 0; k < 4; k++) { B.v = solveDelivery(d); B.w = d.w; B.swing = d.swing; const q = atPlane(B, STUMP_Z, this.surface, d.kick); if (q) d.tx += (.075 * h - q.p[0]) * .9; } B.v = solveDelivery(d); B.w = d.w; B.swing = d.swing; this.kick = d.kick; this.kmh = Math.round(d.speed * 3.6 * 10) / 10; this.holder = null; b.hasBall = false; this.live = true; this.phase = 'flight'; this.t = 0; this.acc = 0; this.relT = this.rec.time; { const w = v3(); let z = -99, x = b.pos[0]; for (const j of [Bn.L + Sd.Foot, Bn.R + Sd.Foot]) { b.ch.toWorld(w, b.ch.pose.p[j]); if (w[2] > z) { z = w[2]; x = w[0]; } } this.landed = { t: this.relT, x, z: z - .05, arm: this.bowlSide }; } this.ts = this.userBats ? TS[this.setup.difficulty] : 1; this.snd.grunt(); if (this.noBall && !this.scene) this.after(.16, () => { this.ump[0].act('sig', UMPIRE.noball, {}, .15); this.hud.caption('No ball'); this.snd.call(false); }); // called at once, with the ball still on its way
   
    this.A.look = this.ballPos; for (const a of [...this.field, this.B, ...this.ump]) a.look = this.ballPos; 
    // back-lift as the ball is let go; the stroke itself is chosen later
    const lift = SHOTS.straight.clip; this.A.act('lift', lift, { t: -.62, end: -.36, hold: true, mir: h < 0, rate: spinRate(P.style) }, .22);
    { const near = atPlane(this.ball, 8.5, this.surface, this.kick); this.idealAt = near ? this.ball.t + near.t - SWING : 0; this.cueTotal = Math.max(.1, this.idealAt - this.ball.t); this.playedErr = null; this.cueN = 0; } if (!this.userBats) { if (!this.scene && isSpin(this.bowler.style) && this.moods.bat > 0 && this.rng.chance(this.moods.bat === 2 ? .22 : .08)) this.goOut(); this.planBat(); } else if (this.wantOut) this.after(.03, () => { if (this.phase === 'flight' && !this.pick) this.goOut(); }); if (this.noBall) { this.snd.crowdOoh(.3); this.after(.25, () => this.hud.banner('info', 'No ball', 'Overstepped')); }
  }
  /** computer batting: read the ball, choose a stroke and a timing error */
  private planBat() {
    const h = this.hand, a = atPlane(this.ball, 8.3 - this.adv, this.surface, this.kick); if (!a) return; if (this.scene) { const loft = this.scene === 'six' || this.scene === 'catch', aim: Aim = this.rng.pick(this.scene === 'six' ? ['N', 'W', 'NW'] : ['N', 'NE']), pre = pickShot(aim, loft, false, a.p[0] * h, a.p[1], 8.8 - this.pitchLen(), isSpin(this.bowler.style)), c = atPlane(this.ball, this.planeFor(pre), this.surface, this.kick) ?? a; this.aiPlan = { at: Math.max(.05, c.t - SWING + (this.scene === 'bowled' ? .07 : 0)), aim, loft, defend: false }; return; } const x = a.p[0] * h, y = a.p[1], m = this.match, i = m.i, left = Math.max(1, m.ballsLeft), sk = this.striker.bat, r = this.rng; const need = m.cur ? (m.target - i.runs) / left : 1.25 + (1 - left / (m.overs * 6)) * .55; const wk = (m.wickets - i.wkts) / m.wickets; let ag = clamp(.18 + (need - .9) * .42 + (wk - .5) * .2 + (left < 13 ? .22 : 0), .05, .95); ag = clamp(ag + (this.confidence - .4) * .22 + (.6 - this.energy) * .12, .05, .95); if (i.freeHit) ag = 1; this.moods.bat = batterMood(ag);
    if (Math.abs(x) > .98 || (x > .55 && r.chance(.5 - ag * .4)) || y > 1.95) { this.aiPlan = null; if (x > .3) this.after(Math.max(0, a.t - .34), () => { if (!this.pick) this.leave(); }); return; }
    const threat = clamp(1 - Math.abs(x) / .4, 0, 1) * (this.pitchLen() > 2 && this.pitchLen() < 7 ? 1 : .5), defend = r.chance(clamp(threat * .55 - ag * .5, .02, .6)); let loft = r.chance(clamp(ag * .62 - .08, .02, .75)); const opts: Aim[] = y > .95 ? (x > .15 ? ['E', 'SE', 'W', 'NE'] : ['W', 'NW', 'SW']) : x > .28 ? ['NE', 'E', 'N', 'NE'] : x > -.08 ? ['N', 'NE', 'NW', 'W'] : ['W', 'NW', 'SW', 'S'];
    let best: Aim = 'N', bs = -9; for (const o of opts) { const s = pickShot(o, loft, false, x, y, 8.8 - this.pitchLen(), isSpin(this.bowler.style)), g = this.gap(s.angle); const v = g * (loft ? .4 : 1) + r.next() * .55; if (v > bs) { bs = v; best = o; } } if (loft && y > 1.4) loft = r.chance(.4);
    const diff = AI_ERR[this.setup.difficulty], hard = 1 + (this.bowler.bowl - .75) * .8 + (Math.abs(this.type.side) > 100 || Math.abs(this.type.swing) > .5 ? .14 : 0), err = r.gauss(diff * (1.42 - sk * .62) * hard * lerp(1.13, .82, this.confidence) * [.94, 1, 1.06][this.moods.bat] * (this.moods.bowl === 2 ? 1.05 : 1)); const sp = defend ? undefined : this.fancy(x, y, ag), pre = sp ? pickSpecial(sp) : pickShot(best, loft, defend, x, y, 8.8 - this.pitchLen(), isSpin(this.bowler.style)), at = this.planeFor(pre); const c = atPlane(this.ball, at, this.surface, this.kick) ?? a; this.aiPlan = { at: Math.max(.05, c.t - SWING + err), aim: best, loft, defend, special: sp };
  }
  private pitchLen() { const B = { ...this.ball, p: [...this.ball.p] as V3, v: [...this.ball.v] as V3, w: [...this.ball.w] as V3 }; for (let k = 0; k < 400; k++) if (step(B, H, this.surface) || B.p[2] > 9) return B.p[2]; return 9; }
  /** how open is this direction? 0..1 */
  private gap(angle: number) { const a = angle * Math.PI / 180; let n = Math.PI; for (const f of this.field) { if (f.role === 'keep') continue; const fa = Math.atan2(f.pos[0] * this.hand, 8.8 - f.pos[2]), d = Math.hypot(f.pos[0], f.pos[2] - 8.8); n = Math.min(n, Math.abs(wrapPi(fa - a)) * (d > 45 ? 1.5 : 1)); } return clamp(n / .5, 0, 1); }
  private planeFor(p: ShotPick) { return clamp(this.A.pos[2] - this.A.toGo - SHOTS[p.name].ref[2] * this.A.ch.body.s, 7.5 - this.adv, 9.3); }
  /** the computer's cheeky side: now and then an attacking batter plays something unorthodox to a ball that suits it */
  private fancy(x: number, y: number, ag: number): Special | undefined { const r = this.rng, spin = isSpin(this.bowler.style); if (!r.chance(.03 + ag * .14 + this.confidence * .10)) return undefined; if (y < .30 && Math.abs(x) < .28 && ag > .4) return 'heli'; if (y > 1.15 && x < .2) return 'hook'; if (y > .95 && x > .2) return 'upper'; if (x > .32 && y > .4) return 'latecut'; if (y > .85) return undefined; if (spin) return ag > .55 ? r.pick(['inside', 'switchhit'] as const) : x > .05 ? 'reverse' : 'halfsweep'; return Math.abs(x) < .3 && ag > .5 ? (y > .5 ? 'ramp' : 'scoop') : undefined; }
  private leave() { const c = SHOTS.leave.clip; this.pick = { name: 'leave', angle: 0, loft: false, power: 0 }; this.A.act('shot', c, { t: -.3, mir: this.hand < 0 }, .16); }

  /** how far down the pitch the batter has gone or is going, metres */ adv = 0; private wantOut = false;
  /** walk down the pitch: asked for during the run-up it starts as the ball is let go. Meets the ball earlier and hits harder, but there is no way back if it is missed */
  stepOut() {
    if (!this.userBats || this.adv || this.pick || this.touched || this.beaten) return; if (this.phase === 'ready' || this.phase === 'runup') { this.wantOut = !this.wantOut; this.snd.tick(); this.hud.caption(this.wantOut ? 'Ready to step out' : 'Stays in the crease'); return; } if (this.phase === 'flight') this.goOut();
  }
  get steppingOut() { return this.wantOut || this.adv > 0; }
  private goOut() {
    const c = atPlane(this.ball, this.A.pos[2] - 1.6, this.surface, this.kick); this.wantOut = false; if (!c || c.t < .40) { if (this.userBats) this.hud.caption('Too late to step out'); return; } const d = clamp((c.t - .24) * 2.4, .55, 1.3); this.adv = d; this.A.stride = { t: 0, T: clamp(.26 + d * .16, .34, .46), d, gone: 0 };
  }
  /** back behind the line once the stroke is over, unless they are running */
  private goHome() { const A = this.A; if (!this.adv || this.runs.going || this.runs.n || this.outHow || !this.live) return; if (A.play && /shot|settle/.test(A.play.kind)) { A.play.hold = false; A.play.end = Math.min(A.play.end, A.play.t + .05); } A.accel = 7; A.goto(A.pos[0], 8.8, 3.4, .1); this.after(.75, () => { if (this.live && !this.runs.going && !this.outHow) { A.target = null; A.face(0, -10); } }); }
  /** a stroke chosen by name, whatever the aim */
  specialKey(s: Special) { if (!this.canPlay) return; this.playPick((_x, y) => pickSpecial(fromMenu(s, y))); if (this.pick) this.hud.caption(STROKE_NAMES[(this.pick as ShotPick).name]); }
  /** where the ball on its way will be when it reaches the bat, for the buttons that light up; null before it is bowled */
  get arriving(): { x: number; y: number } | null { return this.phase === 'flight' && this.userBats && !this.pick ? this.near : null; }
  private near: { x: number; y: number } | null = null;
  playShot(aim: Aim, loft: boolean, defend: boolean, special?: Special) { this.playPick((x, y, len, spin) => (special ? pickSpecial(special) : pickShot(aim, loft, defend, x, y, len, spin))); }
  private playPick(choose: (x: number, y: number, len: number, spin: boolean) => ShotPick) {
    const h = this.hand, near = atPlane(this.ball, 8.3 - this.adv, this.surface, this.kick); if (!near) return; const spin = isSpin(this.bowler.style), len = 8.8 - this.adv - (this.pitchAt?.[2] ?? this.pitchLen()); const p = (this.pick = choose(near.p[0] * h - this.stand, near.p[1], len, spin)), D = SHOTS[p.name], c = atPlane(this.ball, this.planeFor(p), this.surface, this.kick) ?? near;
    const x = c.p[0] * h - this.stand, y = c.p[1], err = (this.playedErr = SWING - c.t), hit = strike(p.name === 'defend' ? p : { ...p, power: p.power * BAT[this.scene ? 1 : this.moods.bat].power * (this.scene ? 1 : drive(this.confidence)) * (1 + this.adv * .07) }, err, this.win, x, y, Math.abs(c.v[2]), this.striker.bat, this.rng); if (this.scene === 'bowled') hit.kind = 'miss'; else if (this.scene && hit.kind === 'miss') hit.kind = 'middle'; if (this.userBats) this.hud.timing(hit.timing, hit.kind === 'miss' ? 0 : hit.q);
    const A = this.A, rest = A.toGo; A.ch.yaw = A.yaw; A.pos[2] -= rest; /* where the feet will be by then */ const lead = hit.kind === 'miss' ? SWING : Math.max(.03, c.t), local = A.ch.toLocal(v3(), c.p), s = A.ch.body.s; A.pos[2] += rest; const ref: V3 = [D.ref[0] * s * h, D.ref[1] * s, D.ref[2] * s]; const wild = hit.kind === 'edge' ? .06 : hit.kind === 'miss' ? .10 : 0; const delta: V3 = [local[0] - ref[0] + wild * h, local[1] - ref[1] + wild * .5, local[2] - ref[2]]; if (hit.kind === 'miss') this.after(SWING * .55, () => this.snd.swish()); const go = (at: number) => A.act('shot', D.clip, { ...strokeStart(at, p.name === 'defend' || p.name === 'reverse' || p.name === 'switchhit'), mir: h < 0, edit: mirrorSafe(batRetarget(delta, s, .16, .16, D.back ? .38 : .2, Math.min(.36, Math.max(.12, lead)))), hold: false }, .09);
    if (lead > .40) this.after(lead - .40, () => go(.40)); else go(lead); if (hit.kind !== 'miss') this.contact = { at: this.ball.t + c.t, c: hit, p: c.p };
  }

  private strikeBall() {
    const { c, p } = this.contact!, h = this.hand, B = this.ball; this.lastHit = c; this.struck = []; this.contact = null; this.touched = true; B.p = [...p]; B.v = [c.v[0] * h, c.v[1], -c.v[2]]; B.w = h > 0 ? [-c.w[0], -c.w[1], c.w[2]] : [-c.w[0], c.w[1], -c.w[2]]; B.swing = 0; B.bounces = 0; B.rolling = false; this.kick = 0; this.ts = 1; this.contactRec = this.rec.time; if (this.scene) this.stageHit(); if (this.adv) this.after(1.0, () => this.goHome()); const sp = Math.hypot(...B.v); this.hitAngle = Math.atan2(B.v[0] * h, -B.v[2]) * 180 / Math.PI;
    this.snd.bat(c.kind === 'edge' ? .25 : c.q, sp); this.rig.shake = c.kind === 'middle' && sp > 24 ? .5 : 0; if (sp > 27 && c.q > .7) this.exT = .55; this.beginPlay(); const it = this.catcher, thin = !!it && this.field[it.who].role === 'keep' && it.t < 1 && B.v[2] > 6 && it.p[2] > STUMP_Z + .4; if (thin) this.seeKeeper(it.t); const loose = sp > 7 && !thin; if (loose && this.scene !== 'six') this.after(this.userBats ? .30 : .36, () => { if (this.phase === 'play' && this.rig.shot !== 'replay') this.rig.glide('follow'); }); if (this.scene) this.filmCatch();
  }
  /** ball is loose: send the field after it */
  private beginPlay(busy = .12) {
    this.phase = 'play'; this.planT = this.t; const men = this.men(busy); const P = (this.plan = planField(this.ball, men)); this.catcher = P.best && (!P.boundary || P.best.t < P.boundary.t || P.best.take === 'flick') ? P.best : null; this.ropeT = this.catcher?.take === 'flick' ? this.t + this.catcher.t + .05 : 0; this.filmRope();
    { const c = this.catcher, q = c ? Math.min(Math.hypot(c.p[0], c.p[2] - STUMP_Z), Math.hypot(c.p[0], c.p[2] + STUMP_Z)) : 0; this.backAt = c ? this.t + c.t + .75 + q / 25 + (c.take === 'dive' ? 1.25 : 0) : this.t + 9; } const main = (this.chaser = this.catcher ? this.catcher.who : P.chaser); { const b = this.field[this.match.i.bowler]; if (b.play?.kind === 'bowl') b.play.end = Math.min(b.play.end, Math.max(.55, b.play.t + .08)); } this.field.forEach((a) => { a.ready = 0; a.look = this.ballPos; a.lookW = 1; if (a.role === 'keep') a.rest = null; }); if (this.catcher) this.approach(this.catcher); else { const e = P.boundary!.p, a = this.field[main], r = Math.hypot(e[0], e[2]); if (P.boundary!.six || !this.ropeDive(P, men)) { a.accel = 9; a.goto(e[0] * 63 / r, e[2] * 63 / r, 7.1, .5); } }
    // support: nearest free man backs up, keeper and bowler (or mid-off) cover the stumps
    const tgt = this.catcher?.p ?? P.boundary!.p, others = this.field.map((a, i) => i).filter((i) => i !== main && this.field[i].role !== 'keep' && i !== this.match.i.bowler).sort((a, b) => this.field[a].distTo(tgt[0], tgt[2]) - this.field[b].distTo(tgt[0], tgt[2])); const b2 = this.field[others[0]]; if (b2 && this.catcher) b2.goto(lerp(b2.pos[0], tgt[0] * 1.08, .7), lerp(b2.pos[2], tgt[2] * 1.08, .7), 5.6, 2.5);
    if (this.catcher || (!this.plan.boundary!.six && this.plan.boundary!.t > 3.2)) for (const e of [1, -1]) { const g = this.guard(e, main); if (g) { g.goto(0, e * (STUMP_Z + .55), 5.8, .15); } } if (this.B.play === null) this.B.look = this.ballPos;
    if (!this.userBats || this.setup.autoRun) this.after(.42, () => this.aiCall());
    this.lunge(P, main);
    // a four beating the field: pick it up from a low camera on the rope, looking back at the chase
    const F = P.boundary; if (F && !F.six && !this.catcher && F.t > 2.1) this.after(F.t - 1.5, () => { if (!this.live || this.phase !== 'play') return; const an = Math.atan2(F.p[0], F.p[2]) + (this.rng.chance(.5) ? .20 : -.20); this.rig.rope = [Math.sin(an) * 65.2, 1.05, Math.cos(an) * 65.2]; this.rig.cut('rope'); });
  }
  /** the ball wins the race to the rope, but the man closest to it goes full length to stop it. True when somebody tries */
  private ropeDive(P: FieldPlan, men: ReturnType<Game['men']>): boolean {
    if (this.scene || !this.touched && !this.padHit && !this.beaten) return false; const q = lastDitch(P, men); if (!q) return false; const it = q.it, a = this.field[it.who], g = choose(a, it, this.rng), gen = this.planT; this.chaser = it.who; a.accel = 10; run(a, g, it.t);
    for (let u = .35; u < it.t - g.lead - .25; u += .35) this.after(u, () => { if (this.planT === gen && a.target) run(a, g, it.t - (this.t - gen)); });
    this.after(Math.max(0, it.t - g.lead), () => { if (this.planT === gen && this.live && !a.play) begin(a, g, it, () => false); }); return true;
  }
  /** a hard hit just past somebody: he throws himself at it all the same, and it beats his fingers */
  private lunge(P: FieldPlan, main: number) {
    if (this.scene || !this.touched) return; const stop = Math.min(1.5, (P.best?.t ?? 9) - .15); let who = -1, gap = 3.3, at: FieldPlan['path'][number] | null = null;
    this.field.forEach((a, i) => { if (i === main || i === this.match.i.bowler || a.play && a.play.kind !== 'ready') return; let d = 9, q = at; for (const s of P.path) { if (s.t < .28) continue; if (s.t > stop) break; const e = a.distTo(s.p[0], s.p[2]); if (e < d) { d = e; q = s; } } if (q && d > 1.35 && d < gap && q.p[1] < 1.3 && Math.hypot(q.v[0], q.v[2]) > 10) { gap = d; who = i; at = q; } });
    const s = at as FieldPlan['path'][number] | null; if (!s || !this.rng.chance(.85)) return; const a = this.field[who], tips = gap < 2.8 && s.t > .42 && s.bounced && this.rng.chance(.6), k = tips ? 1 : Math.max(1.02, gap - .55) / gap, p: V3 = [a.pos[0] + (s.p[0] - a.pos[0]) * k, Math.max(.06, s.p[1] * (tips ? 1 : .8)), a.pos[2] + (s.p[2] - a.pos[2]) * k], it: Intercept = { who, t: s.t, p, v: s.v, take: tips ? 'dive' : 'diveCatch', margin: 0 }, g = choose(a, it, this.rng), gen = this.planT;
    this.after(Math.max(0, s.t - g.lead), () => { if (this.planT === gen && this.live && !a.play) begin(a, g, it, (short) => { if (tips && short < .35 && this.planT === gen && this.phase === 'play' && this.live && !this.holder && !this.throwing && this.here(it)) this.halfStop(a); return false; }); });
  }
  /** a hand gets to it but cannot hold it: most of the pace is gone, and he scrambles after it */
  private halfStop(a: Actor) { const B = this.ball, r = this.rng, k = r.range(.10, .26), n = r.gauss(.5), x = B.v[0], z = B.v[2]; B.v = [(x * Math.cos(n) - z * Math.sin(n)) * k, r.range(.3, 1.1), (x * Math.sin(n) + z * Math.cos(n)) * k]; B.bounces = Math.max(1, B.bounces); B.rolling = false; this.snd.glove(.5); this.snd.crowdOoh(.6); this.hurry = true; if (a.play) a.play.rate = 1.35; this.beginPlay(.10); }
  /** the player receiving throws at end e (+1 striker's end) */
  private guard(e: number, not: number): Actor | null { const keep = this.field.findIndex((a) => a.role === 'keep'), first = e > 0 ? keep : this.match.i.bowler; if (first !== not) return this.field[first]; let b: Actor | null = null, d = 1e9; this.field.forEach((a, i) => { if (i === not || i === keep || i === this.match.i.bowler) return; const q = a.distTo(0, e * STUMP_Z); if (q < d) { d = q; b = a; } }); return b; }
  /** run to the interception point and time the right action onto it */
  private approach(it: Intercept) {
    const a = this.field[it.who], gen = this.planT, g = choose(a, it, this.rng); a.accel = this.hurry || Math.hypot(a.pos[0], a.pos[2]) > 38 ? 10 : 7.5; run(a, g, it.t); /* only a ball that is coming to him is worth waiting for */ if (it.t - g.lead > .5 && g.kind !== 'dive' && Math.hypot(...it.v) > 3) a.ready = 1;
    // eyes on the ball: the pace is judged again on the way
    for (let q = .35; q < it.t - g.lead - .25; q += .35) this.after(q, () => { if (this.planT === gen && a.target) run(a, g, it.t - (this.t - gen)); });
    this.after(Math.max(0, it.t - g.lead), () => { if (this.planT !== gen) return; /* too far away to reach it from here: he does not bend for nothing, he runs on and picks it up a little later */ if (it.take === 'pickup' && this.live && this.phase === 'play' && it.t > g.lead && a.distTo(g.x, g.z) > 2.55) { this.beginPlay(0); return; } begin(a, g, it, (short) => { if (this.planT !== gen || this.phase !== 'play' || !this.here(it)) return false; if (short < .35 && this.inReach(a)) return this.take(it, a, g.free); /* not there in time: the ball runs on and somebody has to go after it */ if (this.live && !this.outHow && this.phase === 'play') { const P = a.play; if (P && !P.ground) P.end = Math.min(P.end, P.t + .2); this.beginPlay(.12); } return false; }); });
  }
  /** a ball lying about while the man sent for it stands still: send somebody now */
  private stood = 0;
  private nobodyWaits(dt: number) {
    const a = this.catcher && this.field[this.catcher.who], B = this.ball, still = !!a && this.phase === 'play' && this.live && !this.outHow && !this.holder && !this.throwing && !this.shying && !a.play && a.speed < .5 && B.p[1] < .4 && Math.hypot(...B.v) < 2 && a.distTo(B.p[0], B.p[2]) > .9;
    /* or nobody was sent at all, and it has nearly stopped */ const lost = !this.catcher && this.phase === 'play' && this.live && !this.outHow && !this.holder && !this.throwing && !this.shying && (this.touched || this.padHit || this.beaten) && this.t > this.ropeT && this.t - this.planT > .3 && B.p[1] < .4 && Math.hypot(...B.v) < 4; this.stood = still || lost ? this.stood + dt : 0; if (this.stood > .2) { this.stood = 0; this.beginPlay(0); }
  }
  /** a hand really is at the ball, give or take what an arm still has to give: nothing is caught from further away than that */
  private inReach(a: Actor, far = .75) { const b = this.ball.p, p = this.palmAt; for (const left of [true, false]) { a.ch.palm(p, left); if (Math.hypot(p[0] - b[0], p[1] - b[1], p[2] - b[2]) < far) return true; } return false; }
  private palmAt: V3 = v3();
  /** he went for it and it is past him: up again quickly */
  private missed(a: Actor) { const P = a.play; if (P) { if (P.ground) P.rate = 1.3; else P.end = Math.min(P.end, P.t + .25); } }
  /** the ball really is where this take was planned for: it may have come off a bat, a body or the stumps since */
  private here(it: { p: V3; v: V3 }) { const p = this.ball.p; return Math.hypot(p[0] - it.p[0], p[1] - it.p[1], p[2] - it.p[2]) < .4 + Math.hypot(...it.v) * .03; }
  private take(it: Intercept, a: Actor, free: number): boolean {
    if (!this.live || this.phase === 'dead') return false; const isCatch = it.take === 'catchHigh' || it.take === 'catchLow' || it.take === 'diveCatch', r = this.rng, d = a.distTo(0, 8.8); if (this.onRope(it, a)) return false;
    const ok = this.scene ? true : isCatch ? r.chance(this.touched ? catchChance(it, Math.min(40, Math.hypot(it.p[0], it.p[2] - 8.8)), this.userBowls ? (this.setup.difficulty === 'easy' ? 1 : 0) : 0) : 1) : r.chance(it.take === 'dive' ? Math.hypot(it.p[0], it.p[2]) > ROPE - 12 ? .92 : .84 : .975); void d;
    if (!ok) { const B = this.ball, k = isCatch ? .10 : .18, w = isCatch ? .75 : 1.0; this.hurry = true; B.v = [B.v[0] * k + r.gauss(w), isCatch ? r.range(.6, 1.7) : r.range(.2, 1.0), B.v[2] * k + r.gauss(w)]; B.bounces = Math.max(1, B.bounces); B.rolling = false; this.snd.crowdOoh(.8); this.snd.glove(.5); if (isCatch) { this.hud.banner('info', 'Dropped', this.nameOf(a)); this.keyRec = this.rec.time; } { const P = a.play; if (P) { if (P.ground) P.rate = 1.35; else P.end = Math.min(P.end, P.t + .20); } } this.beginPlay(.10); return false; }
    this.holder = a; a.hasBall = true; this.ball.v = [0, 0, 0]; this.snd.glove(isCatch ? 1 : .5); this.gather = this.t;
    if (isCatch && this.touched && !this.noBall && !this.match.i.freeHit) { if (a.role === 'keep' && this.lastHit?.kind === 'edge' && !this.scene && this.setup.user >= 0) { this.doubt = { how: 'caught', out: true, close: false, by: a, striker: true, tv: false, bat: true, at: this.contactRec, short: 0, runner: -1, end: 1 }; this.given = !r.chance(.26); if (!this.given) { this.appeal(); this.endPlay(2.8); this.after(1.2, () => this.notOut()); return true; } } if (this.relay) this.techNext = this.ropeSee ? 'rope' : null; this.wicket('caught', a, true); return true; }
    this.after(this.hurry ? free * .6 : free, () => this.decideThrow(a)); return true;
  }
  /** until then a ball beyond the rope is still in somebody's reach */ private ropeT = 0; private relay = ''; private ropeSee: { t: number; p: V3; gap: number } | null = null;
  /** a take right at the rope: held on the line, thrown up and caught again after stepping back in, palmed back to a team-mate, or a four turned into a two. True when the ball is loose again */
  private onRope(it: Intercept, a: Actor): boolean {
    const B = this.ball, p = it.p, R = Math.hypot(p[0], p[2]), r = this.rng, out = (p[0] * it.v[0] + p[2] * it.v[2]) / R; if (this.scene || !this.touched && !this.padHit && !this.beaten || R < ROPE - 2.4 || out < 2) return false; const ground = it.take === 'dive' || it.take === 'pickup', easy = this.userBowls && this.setup.difficulty === 'easy' ? .1 : 0; if (ground && (it.take === 'pickup' || R < ROPE - 1.7)) return false;
    const how = ground ? 'save' : it.take === 'flick' ? 'back' : it.take === 'diveCatch' ? 'back' : 'up'; if (it.take !== 'flick' && !ground && r.chance(how === 'up' ? .5 : .55)) return false; // he keeps his balance
    this.ropeT = 0; this.planT = this.t; this.catcher = null; this.snd.glove(.6); { let far = 0; const w = v3(); for (const j of [Bn.L + Sd.Toe, Bn.R + Sd.Toe]) { a.ch.toWorld(w, a.ch.pose.p[j]); far = Math.max(far, Math.hypot(w[0], w[2]) + .07); } this.ropeSee = ground ? null : { t: this.rec.time, p: [...a.pos], gap: Math.max(.03, ROPE - far) }; } if (!r.chance((how === 'up' ? .88 : how === 'save' ? .82 : .74) + easy)) { B.v = [B.v[0] * .8, B.v[1] * .6 + .8, B.v[2] * .8]; this.snd.crowdOoh(1); return true; }
    const ix = -p[0] / R, iz = -p[2] / R, foot = [p[0] + ix * (R - ROPE + 7), p[2] + iz * (R - ROPE + 7)], mate = this.field.filter((m) => m !== a && m.role !== 'keep').sort((m, n) => m.distTo(foot[0], foot[1]) - n.distTo(foot[0], foot[1]))[0], near = mate && mate.distTo(foot[0], foot[1]) < 11, T = how === 'up' ? 1.45 : how === 'back' ? 1.0 : .5; let to = [p[0] + ix * (R - ROPE + 2.1), p[2] + iz * (R - ROPE + 2.1)]; if (how !== 'up') { to = foot; if (near) to = [lerp(foot[0], mate.pos[0], .6), lerp(foot[1], mate.pos[2], .6)]; }
    B.v = how === 'save' ? [ix * 5.5 + r.gauss(.5), r.range(.6, 1.4), iz * 5.5 + r.gauss(.5)] : [(to[0] - p[0]) / T, (1.35 - B.p[1]) / T + 4.905 * T, (to[1] - p[2]) / T]; B.w = [0, 0, 0]; B.swing = 0; B.rolling = false; B.bounces = how === 'save' ? 1 : 0; this.acc = 0; this.ropeT = this.t + .6; this.relay = how === 'save' ? '' : this.nameOf(a); this.exT = 1; this.snd.crowdOoh(1); this.hud.caption(how === 'up' ? `${this.nameOf(a)} throws it up and steps over the rope` : how === 'back' ? `${this.nameOf(a)} palms it back inside` : `${this.nameOf(a)} keeps it in`);
    if (how === 'up') this.after(.10, () => { a.stopAct(.22); a.goto(p[0] - ix * (ROPE + 1.1 - R), p[2] - iz * (ROPE + 1.1 - R), 4.6, .2); a.look = this.ballPos; a.lookW = 1; }); this.after(how === 'up' ? .42 : .30, () => { if (this.phase === 'play' && this.live && !this.holder) this.beginPlay(0); }); return true;
  }
  /** a take near the rope is worth a low camera inside it and a beat of slow motion */
  private filmRope() {
    const c = this.catcher, gen = this.t; if (!c || this.scene || c.take === 'pickup' || Math.hypot(c.p[0], c.p[2]) < ROPE - 5) return; const on = () => this.planT === gen && this.phase === 'play' && this.live; if (c.t > 1.2) this.after(c.t - 1.1, () => { if (!on()) return; const an = Math.atan2(c.p[0], c.p[2]) + (this.rng.chance(.5) ? .13 : -.13); this.rig.rope = [Math.sin(an) * 58.5, 1.25, Math.cos(an) * 58.5]; this.rig.cut('rope'); });
    if (this.setup.user >= 0) { this.after(Math.max(0, c.t - .16), () => { if (on()) this.ts = .5; }); this.after(c.t + .22, () => { this.ts = 1; }); }
  }
  private nameOf(a: Actor) { return this.bowling.players[a.info]?.name ?? ''; }

  // ------------------------------------------------------------------ running
  private progress() { const A = this.A.pos[2], from = this.runs.n % 2 === 0 ? 1 : -1; return clamp((8.8 - from * A) / 17.6, 0, 1); }
  private hands: Handshake[] = [];
  private go() { const R = this.runs, dirA = R.n % 2 === 0 ? -1 : 1; this.snd.call(true); R.going = true; R.back = false; R.t = this.t; const lane = 1.35; for (const [a, d, x] of [[this.A, dirA, 1.95 * this.armSide], [this.B, -dirA, -lane * this.armSide]] as [Actor, number, number][]) { if (a.play && (/shot|lift|settle/.test(a.play.kind))) { a.play.end = Math.min(a.play.end, Math.max(a.play.t + .05, .22)); a.play.hold = false; } a.rest = null; a.still = false; a.accel = 9; a.goto(x, d * 9.35, 7.3, .25); a.turn = 12; a.look = this.ballPos; a.lookW = .5; } }
  private turnBack() { this.snd.call(false); const R = this.runs, dirA = R.n % 2 === 0 ? 1 : -1; R.back = true; R.want = R.n; this.A.goto(this.A.pos[0], dirA * 9.35, 7.3, .25); this.B.goto(this.B.pos[0], -dirA * 9.35, 7.3, .25); }
  private aiCall() {
    if (this.phase !== 'play' || !this.live || this.outHow) return; const P = this.plan!; if (this.runs.n || this.runs.going) return; const el = this.t - this.planT; if (P.boundary && !this.catcher) { if (!P.boundary.six) { this.runs.want = 1; this.go(); } return; } const it = this.catcher!; if (it.take === 'catchHigh' || it.take === 'catchLow' || it.take === 'diveCatch' || it.take === 'flick') { if (it.t > 2.4) { this.runs.want = 1; this.go(); } return; }
    const d = Math.min(Math.hypot(it.p[0], it.p[2] - STUMP_Z), Math.hypot(it.p[0], it.p[2] + STUMP_Z)), back = it.t - el + .75 + d / 25 + (it.take === 'dive' ? 1.25 : 0), n = runsAvailable(back, this.setup.autoRun && this.userBats ? -.10 : this.rng.gauss(.3) - .02); if (n > 0) { this.runs.want = this.over ? 1 : n; this.go(); }
  }
  /** what a good partner would shout: used by the on-screen coach */
  runHint(): '' | 'air' | 'boundary' | 'safe' | 'risky' | 'more' | 'hold' | 'back' {
    if (this.phase !== 'play' || !this.live || !this.userBats || this.outHow || !(this.touched || this.padHit || this.beaten)) return ''; const P = this.plan, it = this.catcher, R = this.runs; if (!P) return ''; const inAir = it && !this.holder && !this.ball.rolling && this.ball.bounces === 0 && /atch|flick/.test(it.take); if (inAir && !R.going) return 'air'; if (P.boundary && !it) return 'boundary';
    const left = (this.throwing ? this.throwing.t : this.backAt) - this.t; if (!R.going) return left > 3.1 ? 'safe' : 'risky'; const run = 2.95, rest = (1 - clamp(this.progress(), 0, 1)) * run; if (R.back) return 'hold'; if (left < rest - .25 && this.progress() < .4) return 'back'; return left > rest + run + .15 && R.want < R.n + 2 ? 'more' : 'hold';
  }
  get running() { return this.runs.going; } get released() { return this.locked; }
  private backAt = 0;
  /** seconds until the ideal moment to play the stroke, and the whole wait from release; null when no ball is on its way */
  strokeCue(): { left: number; total: number } | null { return this.phase === 'flight' && this.userBats && !this.pick && this.idealAt > 0 ? { left: this.idealAt - this.ball.t, total: this.cueTotal } : null; }
  /** how far off the last stroke was, seconds, + late; null before one is played */ playedErr: number | null = null; cueTotal = 1; private cueN = 0;
  /** the stroke the held direction would give decides where bat and ball meet, so the moment to press is worked out for that one */
  private readCue() { if (!this.userBats || this.pick || this.phase !== 'flight' || this.cueN++ % 3) return; const h = this.hand, n = atPlane(this.ball, 8.3 - this.adv, this.surface, this.kick); if (!n) return; this.near = { x: n.p[0] * h - this.stand, y: n.p[1] }; const p = chooseStroke(this.order(), n.p[0] * h - this.stand, n.p[1], 8.8 - this.adv - (this.pitchAt?.[2] ?? this.pitchLen()), isSpin(this.bowler.style)), c = atPlane(this.ball, this.planeFor(p), this.surface, this.kick) ?? n; this.idealAt = this.ball.t + c.t - SWING; }
  private idealAt = 0;
  private stepRuns() {
    const R = this.runs; if (!R.going) return; const A = this.A, B = this.B, dirA = (R.n % 2 === 0 ? -1 : 1) * (R.back ? -1 : 1), done = dirA * A.pos[2] > CREASE - .9 && -dirA * B.pos[2] > CREASE - .9;
    // the throw is coming to the end a runner is making for and it will be tight: full stretch, bat first
    const T = this.throwing; if (T && !R.back) for (const [a, d] of [[A, dirA], [B, -dirA]] as [Actor, number][]) { const left = CREASE - d * a.pos[2]; if (d !== T.to || a.play || a.speed < 4.4 || left > 3.3 || left < 1.9) continue; const need = left / a.speed, has = T.t - this.t; if (has > need + .55 || has < -.2) continue; const m = frontDive(clamp(a.speed, 3, 5.6), .06, true); a.yaw = a.yawT = d > 0 ? 0 : Math.PI; a.target = null; a.speed = 0; a.act('dive', m.clip, { t: -.44, ground: m, end: m.up - .28, mir: this.hand < 0 && a === A }, .14); this.snd.crowdOoh(.6); }
    if (!done) return; if (R.back) { R.going = R.back = false; return; } R.n++; R.going = false; if (R.want > R.n && this.live) this.go(); else for (const [a, d] of [[A, dirA], [B, -dirA]] as [Actor, number][]) { a.maxSpeed = 3.2; void d; }
    
  }

  // ------------------------------------------------------------------ returning the ball
  private decideThrow(a: Actor) {
    if (!this.live || this.outHow || this.holder !== a) return; const R = this.runs, d = a.distTo(0, STUMP_Z), d2 = a.distTo(0, -STUMP_Z); let e = d < d2 ? 1 : -1; if (R.going) { const dirA = (R.n % 2 === 0 ? -1 : 1) * (R.back ? -1 : 1), gA = this.A.distTo(this.A.pos[0], dirA * CREASE), gB = this.B.distTo(this.B.pos[0], -dirA * CREASE); if (Math.abs(gA - gB) > 1.5) e = gA > gB ? dirA : -dirA; }
    const near = a.distTo(0, e * STUMP_Z), g = this.guard(e, this.field.indexOf(a)); if (near < 1.5) { this.atStumps(e, a); return; }
    // nobody running: the bowler looks the batter back into the crease and returns it cleanly to the keeper, now and then he just keeps it
    const bowls = this.field.indexOf(a) === this.match.i.bowler; if (!R.going && bowls && !this.hurry) { const k = this.guard(1, this.field.indexOf(a)); if (!k || d < 3 || this.rng.chance(.15)) { a.face(0, 8.8); this.endPlay(.8); return; } a.look = [0, 1.2, 8.8]; a.lookW = 1; this.returnTo(a, k, 1, .35); return; }
    // close to the wicket there is time for one thing only: throw the stumps down
    if (R.going && (near < 5 || near < (this.hurry ? 24 : 17) && this.rng.chance(this.hurry ? .75 : .62))) { this.shy(a, e); return; }
    if (!g) { this.endPlay(.5); return; } if (!R.going && !this.hurry && near < 14 && !this.userBats && this.rng.chance(.4)) { this.endPlay(.7); return; }
    const late = g.distTo(0, e * (STUMP_Z + .35)) / 6.6 - near / clamp(13 + near * .55, 15, 31) - .45; this.windUp(a, e, clamp(Math.max(this.squareUp(a, e), late), 0, this.hurry ? .45 : R.going ? .7 : 1.3), this.hurry ? 1.4 : 1.15, () => this.throwTo(a, g, e));
  }
  /** the thrower turns to the stumps he is aiming at and keeps his eyes on the man there; returns how long the turn takes, the last bit of it goes into the wind-up */
  private squareUp(a: Actor, e: number) { a.face(0, e * STUMP_Z); a.look = [0, 1.15, e * STUMP_Z]; a.lookW = 1; const d = Math.abs(wrapPi(a.yawT - a.yaw)), k = 11 / 9; return Math.max(0, d - k) / 11 + Math.max(0, Math.log(Math.min(d, k) / .45)) / 9; }
  private windUp(a: Actor, e: number, wait: number, rate: number, release: () => void, more = 14) {
    this.after(wait, () => { if (!this.live || this.holder !== a || this.outHow) return; if (this.squareUp(a, e) > .05 && more > 0) { this.windUp(a, e, .04, rate, release, more - 1); return; } a.inLeft = false; a.act('throw', FIELD.throw, { mir: this.lefty(a), root: [0, 0, .44], rate, cue: [[0, release]] }, .15); });
  }
  /** a throw has got past everybody */ private over = false;
  /** turn, a step, and a firm throw at chest height to the man at the stumps */
  private returnTo(a: Actor, g: Actor, e: number, pause: number) {
    const near = a.distTo(0, e * STUMP_Z), late = g.distTo(0, e * (STUMP_Z + .35)) / 6.6 - near / clamp(13 + near * .55, 15, 31) - .45, wait = clamp(Math.max(this.squareUp(a, e) + pause, late), 0, 1.3);
    if (g.distTo(0, e * (STUMP_Z + .35)) > 1.2 && e > 0) { g.goto(.4 * this.hand, e * (STUMP_Z + .9), 5.5, .2); g.look = this.ballPos; g.lookW = 1; }
    this.windUp(a, e, wait, 1.05, () => this.throwTo(a, g, e));
  }
  private shying: { e: number; t: number } | null = null;
  /** pick up, turn and throw at the stumps; whoever is behind them backs up */
  private shy(a: Actor, e: number) {
    const A = this.A, h = this.hand, g = this.guard(e, this.field.indexOf(a)); if (g) g.goto(0, e * (STUMP_Z + (this.runs.going ? .8 : 1.6)), 6.4, .15);
    if (e > 0 && !this.runs.going) { if (A.play?.kind === 'shot') A.play.end = Math.min(A.play.end, A.play.t + .1); A.goto(-1.0 * h, 9.15, 2.6, .1); A.look = this.ballPos; A.lookW = 1; } // the batter gets out of the line, bat and feet inside the crease
    this.rig.end = e; this.rig.cut('shy');
    this.windUp(a, e, clamp(this.squareUp(a, e), .04, .45) + (this.runs.going ? 0 : .30), this.runs.going ? 1.3 : 1.12, () => this.atWicket(a, e, g));
  }
  private atWicket(a: Actor, e: number, g: Actor | null) {
    const from = a.ch.palm(v3(), !this.lefty(a)), Z = e * STUMP_Z, D = Math.hypot(from[0], from[2] - Z), r = this.rng, A = e * this.A.pos[2] > 7 ? this.A : e * this.B.pos[2] > 7 ? this.B : null, u = A ? (A.pos[2] - from[2]) / (Z - from[2] || 1) : -1; if (A && g && u > .1 && u < 1 && Math.abs(from[0] * (1 - u) - A.pos[0]) < .36) { this.throwTo(a, g, e); return; }
    const on = r.chance(clamp(1.0 - D * .035, .3, .86) * (this.runs.going ? .8 : 1)); if (!on && g && r.chance(.85)) { this.throwTo(a, g, e); return; } // wide of the stumps, into the hands of the man behind them
    const to: V3 = on ? [clamp(r.gauss(.045), -.09, .09), r.range(.22, .56), Z] : [(r.chance(.5) ? 1 : -1) * r.range(.19, .42), r.range(.25, .8), Z], s = solveThrow(from, to, clamp(17 + D * .3, 17, 24)), B = this.ball;
    this.holder = null; a.hasBall = false; this.after(.3, () => { a.look = this.ballPos; }); B.p = from; B.v = s.v; B.w = [0, 0, 0]; B.swing = 0; B.bounces = 1; B.rolling = false; this.acc = 0; this.snd.throwBall(); this.shying = { e, t: this.t + s.t };
    this.after(s.t + .03, () => { const S = this.shying; if (!S || !this.live || this.outHow) return; this.shying = null; this.snd.crowdOoh(.7); this.over = true; this.beginPlay(.05); });
  }
  /** a throw has hit the stumps */
  private direct(e: number) {
    const R = this.runs, a = this.field[this.chaser] ?? null; this.shying = null; this.exT = .7; if (R.going) { const dirA = (R.n % 2 === 0 ? -1 : 1) * (R.back ? -1 : 1), runner = dirA === e ? this.A : this.B; const s = CREASE - this.reachOf(runner, e); if (this.upstairs('run out', a, runner, e, s)) return; if (s > 0) { this.wicket('run out', a, runner === this.A); return; } }
    this.snd.crowdOoh(1); this.endPlay(1.3); this.hud.caption(this.lastText = 'Direct hit. ' + this.lastText);
  }
  /** a left-arm bowler throws with the hand he bowls with */
  private lefty(a: Actor) { return this.bowler.leftArm && a === this.field[this.match.i.bowler]; }
  private throwTo(a: Actor, g: Actor, e: number) {
    const from = a.ch.palm(v3(), !this.lefty(a)), D = Math.hypot(from[0], from[2] - e * STUMP_Z), r = this.rng, sp = clamp(13 + D * .55, 15, 31), tz = e * (STUMP_Z + .35), gd = g.distTo(0, tz), gv = 6.6, tx = this.beside(from, e), eta = D / (sp * .9), can = Math.max(0, eta - .30) * gv, u = gd < .01 ? 1 : Math.min(1, can / gd), gx = lerp(g.pos[0], tx, u), gz = lerp(g.pos[2], tz, u), to: V3 = [gx + r.gauss(.08 + D * .003), .95 + r.gauss(.06 + D * .003), gz], s = solveThrow(from, to, sp); this.holder = null; a.hasBall = false; this.after(.3, () => { a.look = this.ballPos; }); const B = this.ball; B.p = from; B.v = s.v; B.w = [0, 0, 0]; B.swing = 0; B.bounces = 0; B.rolling = false; this.acc = 0; this.snd.throwBall(); if (this.rig.shot === 'rope') this.after(.3, () => { if (this.rig.shot === 'rope' && this.phase === 'play') this.rig.cut('follow'); }); this.throwing = { to: e, t: this.t + s.t, actor: g }; if (this.runs.going && !this.userBowls) { this.rig.end = e; if (D > 24) this.rig.glide('runs'); } else if (this.runs.going) { this.rig.end = e; this.rig.glide('runs'); }
    { const q = Math.hypot(from[0] - gx, from[2] - gz) || 1; g.goto(gx - (from[0] - gx) / q * .42, gz - (from[2] - gz) / q * .42, 7, .1); g.accel = 12; } g.look = this.ballPos;
    const q = Math.hypot(to[0] - from[0], to[2] - from[2]) || 1, it = { t: s.t, p: [...to] as V3, v: [(to[0] - from[0]) / q * sp * .85, -2.5, (to[2] - from[2]) / q * sp * .85] as V3, take: 'catchLow' as const, margin: 0 };
    this.after(Math.max(0, s.t - .42), () => { if (this.throwing?.actor !== g) return; it.t = Math.min(.42, s.t); const c = choose(g, it, r); c.lead = it.t; begin(g, c, it, () => true); });
  }
  /** where the man at the stumps should stand so that the throw goes past the batter, not through him */
  private beside(from: V3, e: number) {
    const p = [this.A, this.B].find((b) => Math.abs(b.pos[2] - e * 9) < 1.6 && Math.abs(b.pos[0]) < 1.1); if (!p) return 0; const Z = e * (STUMP_Z + .35), u = clamp((p.pos[2] - from[2]) / (Z - from[2] || 1), 0, 1), at = from[0] * (1 - u); if (Math.abs(at - p.pos[0]) > .75) return 0;
    const side = p === this.A ? this.hand : Math.sign(-p.pos[0]) || 1; return clamp((p.pos[0] + side * .8 - from[0] * (1 - u)) / Math.max(.4, u), -1.3, 1.3);
  }
  private atStumps(e: number, a: Actor) {
    this.holder = a; a.hasBall = true; a.inLeft = false; this.throwing = null; this.ball.v = [0, 0, 0]; const R = this.runs, dirA = (R.n % 2 === 0 ? -1 : 1) * (R.back ? -1 : 1);
    if (R.going) { const runner = dirA === e ? this.A : this.B; if (e * runner.pos[2] < CREASE - .2) this.after(.13, () => { if (!this.live || this.outHow) return; const w = this.wickets[e > 0 ? 0 : 1]; w.hit(0, this.rng.gauss(3), e * -5); this.snd.stumps(); this.keyRec = this.rec.time; const s = CREASE - this.reachOf(runner, e); if (this.runs.going && this.upstairs('run out', a, runner, e, s)) return; if (s > 0 && this.runs.going) this.wicket('run out', a, runner === this.A); else { this.snd.crowdOoh(.8); this.endPlay(1.0); } }); else this.after(.25, () => this.endPlay(.6)); } else this.endPlay(.55);
  }

  // ------------------------------------------------------------------ outcomes
  private wicket(how: Dismissal, fielder: Actor | null, strikerOut: boolean) {
    if (this.outHow) return; this.outHow = how; const n = this.match.i.striker, runs = how === 'run out' ? this.runs.n : 0; this.outcome = { runs, bat: this.touched && !this.padHit && runs > 0, extra: this.noBall ? 'noball' : !this.touched && runs > 0 ? 'bye' : undefined, wicket: { how, fielder: fielder ? this.nameOf(fielder) : undefined, striker: strikerOut } }; void n; this.keyRec = this.keyRec || this.rec.time; this.bigMoment = 'out'; this.live = false; this.snd.wicket(this.userBowls || this.setup.user < 0); this.exT = 1; const out = strikerOut ? this.batting.players[this.match.i.striker] : this.batting.players[this.match.i.nonStriker];
    const text = how === 'bowled' ? `${this.bowler.name} hits the stumps` : how === 'caught' ? `c ${this.outcome.wicket!.fielder}${this.relay && this.relay !== this.outcome.wicket!.fielder ? `, set up by ${this.relay},` : ''} b ${this.bowler.name}` : how === 'lbw' ? `lbw ${this.bowler.name}` : how === 'stumped' ? `st ${this.outcome.wicket!.fielder} b ${this.bowler.name}` : `Run out by ${this.outcome.wicket!.fielder}`; const st = this.match.i.bat[strikerOut ? this.match.i.striker : this.match.i.nonStriker];
    const from = this.ballPos, first = !this.scene && (how === 'lbw' || this.given || this.reviewed); this.after(first ? 1.2 : .45, () => this.light('out', `${out.name} · ${text}`, from[0], from[2])); this.after(first ? 1.15 : .35, () => this.hud.moment('out', 'OUT', how === 'lbw' ? 'LBW' : how[0].toUpperCase() + how.slice(1), this.bowling.kit.primary, this.bowling.kit.accent)); this.after(first ? 3.0 : 2.3, () => this.hud.banner('out', how === 'lbw' ? 'LBW' : how[0].toUpperCase() + how.slice(1), `${out.name} ${st.runs + (strikerOut && this.outcome?.bat ? runs : 0)} (${st.balls + 1})  ${text}`, this.bowling.kit.primary)); this.lastText = text;
    const w = strikerOut ? this.A : this.B; this.after(.5, () => { w.stopAct(.3); w.target = null; w.act('sad', FIELD.despair, {}, .4); }); const lead = how === 'run out' || how === 'caught' || how === 'stumped' ? fielder ?? this.field[this.match.i.bowler] : this.field[this.match.i.bowler], sign = this.celebrate(lead);
    // an appeal is answered first; when everybody can see that it is out, the finger comes after the cheering
    const seen = first ? .12 + this.signal(.12, 'out') : 0, own = sign > 0 ? Math.max(sign + .12, seen) : this.scene ? 1.35 : Math.max(3.1, seen + 1.6), all = sign > 0 ? own + (this.scene ? 2.4 : 2.9) : this.scene ? 3.0 : own + 1.9;
    if (!this.scene && own - Math.max(.55, seen) > .8) this.after(Math.max(.55, seen), () => { this.rig.subject = lead; this.rig.cut('huddle'); }); this.after(own, () => { this.rig.full = sign > 0; this.rig.subject = sign > 0 ? lead : !this.scene && this.rng.chance(.4) ? w : this.scene || this.rng.chance(.5) ? lead : this.field[this.match.i.bowler]; this.rig.cut('close'); }); this.kill2(first ? all : all + this.signal(this.scene ? .5 : all, 'out'));
  }
  /** the catcher or bowler lets rip, the nearest men run in and form a ring round them, the rest applaud from where they are */
  private celebrate(lead: Actor): number {
    const bw = this.field[this.match.i.bowler], own = lead === bw && this.outHow !== 'run out', mark = markOf(this.bowler.name, isSpin(this.bowler.style)); const r = this.rng, from: V3 = [...lead.pos], dist = Math.hypot(from[0], from[2]), runs = this.outHow !== 'run out' && lead.role !== 'keep', far = dist > 24, reach = own && this.scene ? 3.4 : own ? (mark.run === 'sprint' ? 13 : mark.run === 'wings' ? 9.5 : 4.5) : far ? 9 : 8, s0 = Math.sign(from[0]) || (r.chance(.5) ? 1 : -1), ways = (far ? [[-from[0] / dist, -from[2] / dist]] : [s0, -s0].map((k) => [k * .86, from[2] < 0 ? .5 : -.5])).flatMap((g) => [1, .75, .5].map((k) => ({ g, L: reach * k }))), crowd = this.actors.filter((a) => a !== lead && a.ch.mesh.visible),
      // a run that ends clear of everybody, and does not go through anybody
      clash = (w: { g: number[]; L: number }) => crowd.reduce((m, a) => { const x = a.pos[0] - from[0], z = a.pos[2] - from[2], u = clamp(x * w.g[0] + z * w.g[1], 0, w.L), d = Math.hypot(x - w.g[0] * u, z - w.g[1] * u); return m + Math.max(0, (u > w.L - .5 ? 2.6 : 1.1) - d); }, 0), way = ways.reduce((b, w) => (clash(w) < clash(b) - .05 ? w : b)), go = way.g, L = way.L, p: V3 = runs ? [from[0] + go[0] * L, 0, from[2] + go[1] * L] : from, mine = lead.play && /dive|catch|bowl|take|gather/.test(lead.play.kind) ? (lead.play.kind === 'dive' ? Math.max(.9, lead.up - .2) : .5) : .3;
    const act = own && !runs ? mine : own ? mine + L / ((mark.run === 'sprint' ? 7 : 6.2) - .6) : mine;
    lead.ready = 0; this.after(mine, () => { lead.reach = null; lead.reachW = 0; lead.target = null; lead.look = null; lead.lookW = 0; lead.stopAct(.3); const roar = () => { lead.target = null; lead.cheer = 0; if (own) { lead.act('joy', SIGN[mark.sign], { rate: r.range(.96, 1.06), end: 2.9 }, .2); return; } lead.act('joy', this.holder === lead ? r.pick([JOY.aloft, JOY.pump]) : r.pick([JOY.pump, JOY.wide]), { rate: r.range(.92, 1.08), end: 2.3 }, .22); }; if (!runs) { roar(); return; } lead.cheer = far && this.holder === lead ? 2 : own && mark.run !== 'wings' ? 0 : 1; const v = own && mark.run === 'sprint' ? 7 : 6.2; lead.goto(p[0], p[2], v, .3); this.after(L / (v - .6), roar); });
    // caught or stumped: the bowler has a wicket too, and marks it on the spot before joining the others
    const solo = !own && this.outHow !== 'run out' && bw !== lead; if (solo) this.after(.5, () => { bw.target = null; bw.look = null; bw.lookW = 0; bw.stopAct(.3); this.face2(bw); bw.act('joy', SIGN[mark.sign], { end: 2.9 }, .25); });
    const men = this.field.filter((a) => a !== lead && !(solo && a === bw)).sort((x, y) => x.distTo(p[0], p[2]) - y.distTo(p[0], p[2])), near = men.filter((a) => a.distTo(p[0], p[2]) < 42).slice(0, 5), ang = (a: Actor) => Math.atan2(a.pos[0] - p[0], a.pos[2] - p[2]); near.sort((x, y) => ang(x) - ang(y));
    const eyes: V3 = [p[0], 1.62, p[2]], face = own && runs ? Math.atan2(go[0], go[1]) : lead.yaw, gap = .82, clear = own ? 1.25 : .55 /* nobody stands between him and the camera */, spread = near.map((a, i) => { let o = wrapPi(ang(a) - face); if (Math.abs(o) < clear) o = (o || (i % 2 ? -1 : 1)) < 0 ? -clear : clear; return face + o; }).sort((x, y) => x - y); for (let k = 0; k < 6; k++) for (let i = 1; i < spread.length; i++) { const o = spread[i] - spread[i - 1]; if (o < gap) { spread[i] += (gap - o) / 2; spread[i - 1] -= (gap - o) / 2; } }
    for (const a of men) {
      a.ready = 0; a.look = eyes; a.lookW = .9; const i = near.indexOf(a), busy = a.play && /dive|bowl/.test(a.play.kind) ? .5 : 0; if (i < 0) { this.after(busy + .4 + r.next() * .8, () => { a.target = null; a.face(p[0], p[2]); a.act('joy', r.chance(.6) ? JOY.clap : JOY.wide, { rate: r.range(.9, 1.1) }, .25); }); continue; }
      const R = r.range(1.45, 1.85) + (own ? .45 : 0) /* room for the bowler's own act */, x = p[0] + Math.sin(spread[i]) * R, z = p[2] + Math.cos(spread[i]) * R, d = a.distTo(x, z), v = d < 22 ? 5.6 : 6.3; const wait = own ? L / 6.5 + .5 : this.scene ? 1.1 : 0; this.after(wait + busy + .2 + r.next() * .35, () => { a.stopAct(); a.goto(x, z, v, .35); });
      const there = wait + busy + .55 + d / v; const cap = 2.2 + (own ? wait : 0); this.after(Math.min(there, cap), () => { if (there > cap && a.distTo(x, z) > 3) return; a.target = null; a.face(p[0], p[2]); a.act('joy', r.pick([JOY.pump, JOY.clap, JOY.wide]), { rate: r.range(.92, 1.12) }, .28); });
    }
    return own ? act : -1;
  }
  /** turn towards the camera that is about to watch, near enough to look like the crowd */
  private face2(a: Actor) { const c = this.E.cam.position, an = Math.atan2(c.x - a.pos[0], c.z - a.pos[2]), d = clamp(wrapPi(an - a.yaw), -1.2, 1.2); a.yawT = a.yaw + d; }
  private boundary(six: boolean) {
    this.live = false; this.bigMoment = six ? 'six' : 'four'; const bat = this.touched, B = this.ball, off = this.batting; this.wagon.push({ x: B.p[0] * this.hand, z: 8.8 - B.p[2], runs: six ? 6 : 4, inn: this.match.cur, who: this.match.i.striker }); this.outcome = { runs: six ? 6 : 4, bat, extra: this.noBall ? 'noball' : bat ? undefined : this.padHit ? 'legbye' : 'bye', boundary: bat ? (six ? 6 : 4) : undefined };
    const K = off.kit, who = bat ? `${this.striker.name}, ${regionName(this.hitAngle, 60)}` : 'Extras', cine = !!this.scene, home = this.userBats || this.setup.user < 0, glow = K.accent === K.primary ? '#ffffff' : K.accent; this.lastText = `${this.striker.name} ${this.shotText()} ${regionName(this.hitAngle, 60)}`; if (this.runs.going) this.after(.6, () => { this.A.maxSpeed = this.B.maxSpeed = 3; });
    this.land = inAir(); let at = 1.7; this.exT = .82; if (six) { // the pictures go with the ball into the seats
      const q = bat ? toCrowd(B) : landing(B), T = q.after, m = Math.round(Math.hypot(q.p[0], q.p[2] - 8.8) + q.p[1] * .8); this.landT = this.t + T; this.crowd.u.uHit.value.set(q.p[0], q.crowd ? q.p[1] - 1.1 : -99, q.p[2], -T); this.after(Math.max(0, T - .85), () => { this.rig.stand = q.p; this.rig.cut('stand'); }); this.after(T, () => { this.light('six', bat ? `${this.striker.name} · ${m} metres` : off.name, q.p[0], q.p[2]); this.exT = 1; this.snd.boundary(true, home); this.pyro.fire(Math.atan2(q.p[0], q.p[2]), K.accent); });
      this.after(T + .55, () => this.hud.moment('six', 'SIX', bat ? `${this.striker.name}, ${m} metres` : 'Extras', K.primary, glow)); at = T + (cine ? 1.5 : 2.5);
    } else { this.landT = 0; this.light('four', bat ? `${this.striker.name} · ${regionName(this.hitAngle, 60)}` : off.name, B.p[0], B.p[2]); this.snd.boundary(false, home); this.after(.25, () => this.hud.moment('four', 'FOUR', who, K.primary, glow)); if (cine) at = .75; }
    { const s: Signal[] = [six ? 'six' : 'four']; if (!bat) s.unshift(this.padHit ? 'legbye' : 'bye'); if (this.noBall) s.push('freehit'); at += this.signal(cine ? .2 : at, ...s); }
    this.after(at, () => { const A = this.A; this.rig.subject = A; A.stopAct(.4); A.target = null; A.speed *= .3; if (bat) A.act('salute', six ? this.rng.pick([SALUTE, ROAR]) : NOD, { mir: this.hand < 0 }, .4); this.rig.cut('close'); if (!cine) this.after(.3, () => this.hud.banner(six ? 'six' : 'four', six ? 'Six' : 'Four', who, K.primary)); }); this.kill2(at + (cine ? 1.6 : six ? 2.4 : 1.9)); this.after(at, () => this.hud.caption(this.lastText));
  }
  private land = inAir(); /** game time at which a six comes down */ private landT = 0; private pyro = new Pyro(); private aimLine = new AimLine();
  /** a ball beyond the rope: the boards, the seats, and in the end a supporter's hands */
  private strayBall(dt: number) {
    const L = this.land, B = this.ball; for (let n = Math.max(1, Math.round(dt / H)); n > 0; n--) if (standStep(B, L, () => this.rng.next())) { if (L.crowd) this.snd.stand(this.userBats || this.setup.user < 0); else this.snd.board(); }
    if (L.crowd && L.state === 1 && L.t > .7) { L.state = 2; L.t = 0; const r = Math.hypot(B.p[0], B.p[2]); L.p = [B.p[0], floorAt(r, B.p[1]) + 1.98, B.p[2]]; B.v = [0, 0, 0]; } if (L.state === 2) { L.t += dt; for (let k = 0; k < 3; k++) B.p[k] = damp(B.p[k], L.p[k] + (k === 1 ? Math.abs(Math.sin(L.t * 7)) * .10 : 0), 9, dt); }
  }
  private shotText() { const n = this.pick?.name; return ({ defend: 'pushes', backdefend: 'defends', straight: 'drives', cover: 'drives', square: 'drives', cut: 'cuts', pull: 'pulls', sweep: 'sweeps', flick: 'flicks', glance: 'glances', loft: 'lifts it', slog: 'swings it', leave: 'leaves', scoop: 'scoops it', ramp: 'scoops it back', upper: 'upper-cuts', heli: 'whips the helicopter', hook: 'hooks', switchhit: 'switches and hits', latecut: 'late-cuts', inside: 'goes inside out', reverse: 'reverse-sweeps', halfsweep: 'paddles' } as Record<string, string>)[n ?? 'defend']; }
  /** nothing more can happen: settle runs and extras */
  private endPlay(wait: number) {
    if (this.outcome || this.phase === 'dead') return; if (this.runs.going) { this.after(.15, () => this.endPlay(wait)); return; } this.live = false; const n = this.runs.n; const wide = !this.touched && !this.padHit && this.isWide; this.outcome = { runs: n, bat: this.touched, extra: this.noBall ? 'noball' : wide ? 'wide' : this.touched || !n ? undefined : this.padHit ? 'legbye' : 'bye' };
    if (this.touched) { const p = this.ball.p; this.wagon.push({ x: p[0] * this.hand, z: 8.8 - p[2], runs: n, inn: this.match.cur, who: this.match.i.striker }); this.lastText = n ? `${this.striker.name} ${this.shotText()} ${regionName(this.hitAngle, Math.hypot(p[0], p[2] - 8.8))} for ${n}` : `${this.striker.name} ${this.shotText()}, no run`; } else this.lastText = wide ? 'Wide' : this.pick?.name === 'leave' ? 'Left alone' : 'Beaten';
    if (wide) { this.hud.banner('info', 'Wide'); this.snd.crowdOoh(.25); } const s: Signal[] = this.doubt?.tv ? [] : wide ? ['wide'] : this.noBall ? ['noball', 'freehit'] : this.outcome.extra === 'legbye' || this.outcome.extra === 'bye' ? [this.outcome.extra] : []; if (s.length) wait = Math.max(wait, .35 + this.signal(.35, ...s)); this.exT = Math.min(this.exT, .22); this.kill2(wait);
  }
  private isWide = false;
  /** the umpire's signals one after another, `at` seconds from now, with the picture on him. Tells how long that takes */
  private signal(at: number, ...list: Signal[]) {
    const U = this.ump[0]; if (this.scene || this.rig.cine) { this.after(at, () => U.act('sig', UMPIRE[list[0]], {}, .2)); return 0; }
    this.after(at, () => this.watchUmpire()); let t = at; for (const s of list) { const [says, hold] = SIGNALS[s]; this.after(t + .08, () => { U.act('sig', UMPIRE[s], {}, .22); this.hud.caption(says); }); t += hold; } return t - at;
  }
  private watchUmpire() { const U = this.ump[0]; U.look = null; U.lookW = 0; U.target = null; this.rig.subject = U; this.rig.cut('umpire'); }
  /** the appeal is turned down */
  private notOut() { this.saidAt = this.t; if (this.doubt && !this.doubt.tv) this.sure = sureness(this.doubt, this.seen, this.rng); this.ump[0].act('sig', UMPIRE.notout, {}, .2); this.hud.caption('Not out'); if (this.phase === 'dead' && !this.scene && !this.rig.cine) this.watchUmpire(); }
  private kill2(t: number) { this.phase = 'dead'; this.deadAt = this.t; this.deadT = this.t + t; this.hud.caption(this.lastText); if (this.B.rest === backupClip && this.B.play?.kind === 'settle') { this.B.act('stand', new Clip([[0, BACKUP], [.7, LEAN]]), { mir: this.B.restMir }, .12); this.B.rest = leanClip; } }

  /** apply the ball to the scorecard and move on */
  private async settle() {
    const g = this.gen, m = this.match, ev = this.outcome ?? { runs: 0, bat: false }, r = (this.form.ball(ev, m.i.striker, this.striker.bat, m.i.bowler, this.moods.bowl, this.beaten && !!this.pick && (this.pick as ShotPick).name !== 'leave' || this.padHit || this.lastHit?.kind === 'edge' && this.touched, this.bowler.bowl), this.justOut = !!ev.wicket, m.ball(ev)); this.outcome = null; this.phase = 'wait'; this.hud.score(this); this.hud.replay(false);
    if (r.inningsEnd) { this.exT = .6; const more = m.cur === 0; this.rig.cut('orbit'); if (more) { await this.hud.inningsEnd(this); if (g !== this.gen) return; m.nextInnings(); this.form = new Form(); this.moods = { bat: 1, bowl: 1 }; this.cast(); this.typeIndex = 0; this.around = false; this.planN = -1; this.told.clear(); this.marker = { x: .12, z: 4 }; this.nextBall(true); } else { m.nextInnings(); this.finale(m.runsWinner); } return; }
    if (r.overEnd) { this.form.rest(m.i.bowler); m.endOver(); this.snd.drums(this.userBowls ? 9 : 5); const opts = m.bowlerOptions(); this.hud.overEnd(this); let n = opts[0]; if (this.userBowls) { this.rig.cut('orbit'); n = await this.hud.pickBowler(this); if (g !== this.gen) return; } else { const best = opts.map((o) => ({ o, w: this.bowling.players[o].bowl + this.rng.gauss(.09) })).sort((a, b) => b.w - a.w); n = best[0].o; } m.setBowler(n); this.typeIndex = 0; this.planN = -1; this.around = !this.userBowls && this.rng.chance(isSpin(this.bowler.style) ? .2 : .14); this.marker = { x: .12 * this.hand, z: isSpin(this.bowler.style) ? 5.4 : 3.6 }; }
    this.nextBall();
  }

  // ------------------------------------------------------------------ the end of the match
  private party: Party | null = null; private ending = 0; private winner = -1;
  /** the last ball is done: the winners go wild, the losers take it in, hands are shaken, and only then comes the scorecard */
  private finale(w: number) {
    const m = this.match, r = this.rng, h = this.hand, chased = w === m.i.team, tie = w < 0, F = this.field, [A, B] = this.pair, bowler = F[m.i.bowler], user = this.setup.user, home = w === user || user < 0; this.phase = 'done'; this.winner = w; this.jobs = []; this.ts = 1; this.live = false; this.ending = this.t; this.exT = 1; this.throwing = null; this.shying = null; void h;
    for (const a of this.actors) { a.stopAct(.3); a.reach = null; a.reachW = 0; a.target = null; a.look = null; a.lookW = 0; a.ready = 0; a.hasBall = false; if (a.role !== 'bat' && a.role !== 'ump') a.rest = null; } this.holder = null; this.wickets.forEach((k) => k.reset()); this.ball.p = [0, BALL_R, -14]; this.ball.v = [0, 0, 0]; this.ball.w = [0, 0, 0];
    const T = this.setup.teams[Math.max(0, w)]; if (!tie) { this.party = new Party([T.kit.primary, T.kit.accent, '#ffffff', '#ffd45a'], () => this.snd.firework()); this.E.scene.add(this.party.group); } if (tie) this.snd.crowdOoh(1); else if (home) this.snd.victory(); else this.snd.defeat(); this.hud.finish(this, w, true);
    const put = (a: Actor, x: number, z: number, to: [number, number]) => { a.stopAct(0); a.place(x, z, Math.atan2(to[0] - x, to[1] - z)); }, loop = (a: Actor, clips: Clip[], from: number, until: number) => { let t = from + r.next() * .35; while (t < until) { const c = r.pick(clips), rate = r.range(.94, 1.1); this.after(t, () => a.act('joy', c, { rate, end: 2.25 }, .25)); t += 2.25 / rate; } };
    const sad = (a: Actor, at: number) => this.after(at, () => { a.act('sad', r.chance(.45) && a.role !== 'bat' ? FIELD.despair : BEATEN, { rate: r.range(.85, 1.05), hold: true, end: 2.0 }, .4); }), near = F.filter((a) => a !== bowler).sort((a, b) => a.distTo(0, 0) - b.distTo(0, 0));
    // the two who are in the pictures first: the winner of the match and one of the beaten side
    const hero = chased || tie ? A : bowler, glum = chased ? bowler : A; put(A, -.6 * this.armSide, 6.4, [0, -6]); put(B, .75 * this.armSide, 5.4, [0, 12]); put(bowler, chased ? 3.2 : 4.6, chased ? -5.5 : 1.5, chased ? [0, 9] : [12, -20]);
    if (chased) { A.act('joy', SALUTE, {}, 0); this.after(.2, () => B.act('joy', SALUTE, {}, .25)); sad(bowler, .3); near.forEach((a, i) => sad(a, .2 + i * .12)); this.after(3.0, () => { A.face(B.pos[0], B.pos[2]); B.face(A.pos[0], A.pos[2]); }); }
    else if (!tie) {
      bowler.act('joy', JOY.wide, { end: 2.3 }, 0); sad(A, .4); sad(B, .6); near.forEach((a, i) => { const an = i / near.length * Math.PI * 2, x = 4.6 + Math.sin(an) * 1.95, z = 1.5 + Math.cos(an) * 1.95, d = a.distTo(x, z); if (d > 15) { const k = 15 / d; a.place(x + (a.pos[0] - x) * k, z + (a.pos[2] - z) * k, 0); } this.after(.15 + r.next() * .3, () => a.goto(x, z, 6.4, .2)); this.after(.6 + Math.min(d, 15) / 6.2, () => { a.target = null; a.face(4.6, 1.5); }); loop(a, [BOUNCE, BOUNCE, JOY.wide, JOY.pump], .8 + Math.min(d, 15) / 6.2, 8.2); }); loop(bowler, [BOUNCE, JOY.aloft, JOY.wide], 2.4, 8.2);
    } else for (const a of near) loop(a, [JOY.clap], .4, 8);
    const close = (a: Actor) => { this.rig.subject = a; this.rig.cut('close'); }; close(hero); this.after(3.0, () => { if (!tie) close(glum); });
    this.after(5.4, () => { const c: V3 = chased || tie ? [.1, 0, 5.9] : [4.6, 0, 1.5]; if (this.party && home) this.party.shower(c); if (chased) { put(A, -.5, 6.0, [.5, 5.8]); put(B, .5, 5.8, [-.5, 6.0]); A.yaw = A.yawT = -.35; B.yaw = B.yawT = .35; A.act('joy', SALUTE, {}, 0); B.act('joy', SALUTE, { t: .3 }, 0); } this.rig.angle = { pos: [c[0] + 1.2, .75, c[2] + (chased ? 5.4 : 7.6)], look: [c[0], chased ? 1.75 : 2.0, c[2]], track: 0, fov: 36, blur: .25 }; this.rig.cut('replay'); });
    // hands are shaken in the middle, whoever won
    this.after(8.4, () => { const X = -3.2, mates = [bowler, near[0]]; [A, B].forEach((p, i) => { const q = mates[i], z = 1.4 + i * 1.5; put(p, X - .57, z, [X + .5, z]); put(q, X + .57, z, [X - .5, z]); this.hands.push(new Handshake(p, q, .08 + .14 * i)); }); near.slice(1, 6).forEach((a, i) => { put(a, X + 1.7 + i * .25, -.6 + i * 1.15, [X, 2]); a.act('joy', JOY.clap, { t: i * .13, end: 2.3 }, 0); }); near.slice(6).forEach((a, i) => put(a, 22 + i * 5, -20 + i * 9, [0, 0])); this.rig.angle = { pos: [X - .9, 1.35, 7.4], look: [X + .1, 1.12, 1.9], track: 0, fov: 27, blur: .45 }; this.rig.cut('replay'); });
    this.after(11.3, () => this.closeMatch());
  }
  private closeMatch() { if (!this.ending) return; this.ending = 0; this.jobs = []; this.rig.cut('orbit'); this.exT = .5; this.hud.finish(this, this.winner, false); this.hud.result(this, this.winner); }
  /** the best all-round day of the match: runs, how fast they came, and wickets */
  get bestPlayer(): { name: string; team: number; note: string } {
    let best = { name: '', team: 0, note: '' }, top = -1; for (const team of [0, 1]) this.setup.teams[team].players.forEach((p, k) => { const b = this.match.inns.find((i) => i.team === team)?.bat[k], w = this.match.inns.find((i) => i.team !== team)?.bowl[k], runs = b?.runs ?? 0, wk = w?.wkts ?? 0, s = runs + Math.max(0, runs - (b?.balls ?? 0)) * .5 + wk * 21 + (w?.balls ? Math.max(0, w.balls * 1.3 - w.runs) * .6 : 0) + (team === this.winner ? 12 : 0); if (s <= top) return; top = s; best = { name: p.name, team, note: [runs || !wk ? `${runs} off ${b?.balls ?? 0}` : '', wk ? `${wk} for ${w!.runs}` : ''].filter(Boolean).join(' and ') }; }); return best;
  }

  // ------------------------------------------------------------------ reviews
  /** once the ball is dead, the side that lost a leg-before decision may send it upstairs */
  private offerReview() {
    if (this.askEnd && this.t >= this.askEnd) { if (this.rview?.auto) { this.startReview(); return; } this.askEnd = 0; this.hud.review(null); }
    if (this.phase === 'review') return; const D = this.doubt; if (D && !D.tv && !this.given && !this.outHow && !this.asked && !this.scene && !this.rig.cine) { /* nothing is offered before the umpire has answered */ if (!this.saidAt || this.t < this.saidAt + .75) { this.deadT = Math.max(this.deadT, this.t + .4); return; } } if (!D || this.asked || this.rig.cine || (this.given ? this.outHow !== D.how : !!this.outHow) || this.t < this.deadAt + (D.tv ? 2.3 : this.given ? 1.2 : .15)) return; this.asked = true; const side = this.given ? 0 : 1, left = this.reviews[side], mine = side ? this.userBowls : this.userBats, team = side ? this.bowling : this.batting, calls = linesOf(D, Math.max(.02, -8.84 - this.landed.z), this.track?.calls ?? []);
    this.rview = { ask: true, team: D.tv ? 'Third umpire' : `${team.name} review`, left: D.tv ? -1 : left, color: team.kit.primary, onField: D.tv ? 'Not sure' : this.given ? 'Out' : 'Not out', calls, shown: 0, final: '', note: '', hint: this.hintOf(D, mine), sure: side && !D.tv ? this.sure : undefined, auto: !!side && !D.tv && mine && this.sure >= .75 }; if (D.tv) { this.startReview(); return; } if (!left) return;
    if (side) { const gone = this.match.i.balls / (this.match.overs * 6); if (!mine) { if (this.sure >= nerve(left, gone)) this.confer(true); else if (this.sure > .3) this.confer(false); return; } this.confer(null); }
    if (mine) { this.askEnd = this.t + 7; this.deadT = Math.max(this.deadT, this.askEnd + .1); this.hud.review(this.rview); }
    else if (D.how === 'lbw' ? D.bat || !impression(this.seen!, .045, this.rng) : this.rng.chance(D.out ? .12 : .92)) { this.going = true; this.deadT = Math.max(this.deadT, this.t + 2.5); this.hud.caption(`${team.name} review the decision`); this.after(1.3, () => this.startReview()); }
  }
  /** bowler, keeper and captain put their heads together. True: the captain asks for the pictures. False: they leave it. Null: the player is the captain */
  private confer(go: boolean | null) {
    const F = this.field, bowler = F[this.match.i.bowler], keep = F.find((a) => a.role === 'keep')!, name = this.bowling.captain, cap = F.find((a) => this.nameOf(a) === name) ?? bowler, chief = cap.distTo(bowler.pos[0], bowler.pos[2]) < 26 ? cap : bowler, mid: V3 = [bowler.pos[0], 0, bowler.pos[2]], call = this.bowling.name;
    for (const a of new Set([keep, chief, ...F.filter((m) => m !== bowler && m !== keep && m !== chief).sort((m, n) => m.distTo(mid[0], mid[2]) - n.distTo(mid[0], mid[2])).slice(0, 2)])) { if (a === bowler || a.play && /dive/.test(a.play.kind)) continue; a.stopAct(.2); a.rest = null; a.ready = 0; const dx = a.pos[0] - mid[0], dz = a.pos[2] - mid[2], d = Math.hypot(dx, dz) || 1, r = Math.min(d, 1.7 + (a === keep ? .2 : 0)); if (d > 2.2) a.goto(mid[0] + dx / d * r, mid[2] + dz / d * r, 5.2, .3); else a.face(mid[0], mid[2]); a.look = bowler.pos; a.lookW = .6; }
    bowler.stopAct(.3); bowler.ready = 0; bowler.target = null; bowler.face(chief === bowler ? keep.pos[0] : chief.pos[0], chief === bowler ? keep.pos[2] : chief.pos[2]); if (go === null) { this.rig.subject = bowler; this.rig.full = false; this.rig.cut('huddle'); return; }
    this.deadT = Math.max(this.deadT, this.t + (go ? 5 : 2.2)); this.hud.caption(`${call} talk it over`); this.after(.55, () => { if (this.phase !== 'dead') return; this.rig.subject = bowler; this.rig.cut('huddle'); if (!go) this.after(.8, () => this.hud.caption(`${call} are not sure enough to review`)); });
    if (go) { this.going = true; this.after(1.75, () => { chief.stopAct(.15); chief.target = null; chief.face(this.ump[0].pos[0], this.ump[0].pos[2]); chief.act('tee', FIELD.tee, {}, .22); this.rig.subject = chief; this.rig.full = false; this.rig.cut('close'); this.exT = .55; this.hud.caption(this.sure > .85 ? `${call} are certain. They review it` : `${call} review the decision`); }); this.after(3.5, () => this.startReview()); }
  }
  /** what the players tell their captain; they are not always sure, and not always asked */
  private hintOf(D: Doubt, mine: boolean) { if (mine && !this.given && !D.tv) { const s = this.sure, w = D.how === 'caught' ? ['The keeper heard a clear noise', 'The keeper thinks there was something', 'Only the bowler heard anything'] : ['Bowler and keeper are certain it was hitting', 'The bowler likes it, the keeper is not sure', 'The keeper thinks it was missing']; return s >= .75 ? w[0] : s >= .45 ? w[1] : w[2]; } if (!mine || !this.rng.chance(.65)) return ''; return this.given ? (D.how === 'lbw' ? (D.bat ? 'The batter felt bat on it' : D.out ? 'The batter is not sure' : 'The batter thinks it was missing') : D.out ? 'The batter says nothing' : 'The batter says there was no bat') : D.how === 'caught' ? (D.out ? 'The keeper heard a clear noise' : 'The keeper is not certain') : D.out ? 'The bowler is certain' : 'The keeper is not certain'; }
  /** too close to give from the middle: the umpires ask for the pictures. False when everybody can see it */
  private upstairs(how: 'run out' | 'stumped', by: Actor | null, runner: Actor, e: number, short: number): boolean {
    if (this.setup.user < 0 || this.scene || !this.setup.replays || Math.abs(short) > .42 || Math.abs(short) < .012) return false; this.doubt = { how, out: short > 0, close: false, by, striker: runner === this.A, tv: true, bat: false, at: this.rec.time, short, runner: this.actors.indexOf(runner), end: e }; this.given = false; this.keyRec = this.rec.time;
    if (short > 0) this.runs.going = false; this.snd.crowdOoh(1); this.exT = .9; this.endPlay(3.4); this.lastText = 'The umpires go upstairs'; this.hud.caption(this.lastText); this.signal(.35, 'tv'); return true;
  }
  /** how far a player's body and bat reach towards end e */
  private reachOf(a: Actor, e: number, feet = false) { let far = -9; const w = v3(), P = a.ch.pose.p; if (feet) { for (const j of [Bn.L + Sd.Foot, Bn.R + Sd.Foot, Bn.L + Sd.Toe, Bn.R + Sd.Toe]) far = Math.max(far, a.ch.toWorld(w, P[j])[2] * e + (j === Bn.L + Sd.Foot || j === Bn.R + Sd.Foot ? .05 : .07)); return far; } for (const p of P) far = Math.max(far, a.ch.toWorld(w, p)[2] * e); if (a.bat) { a.bat.updateMatrix(); const m = a.bat.matrix.elements; far = Math.max(far, (m[14] - m[6] * .89) * e); } return far; }
  private appeal() { this.snd.appeal(); this.exT = .6; for (const i of [this.match.i.bowler, this.field.findIndex((a) => a.role === 'keep')]) this.after(i === this.match.i.bowler ? .35 : .15, () => { const a = this.field[i]; /* the ball is loose and it is his: fetch it first */ if (this.phase === 'play' && this.live && !this.outHow && !this.holder && this.catcher?.who === i) return; a.stopAct(.1); a.target = null; a.act('appeal', FIELD.appeal, {}, .15); }); }
  /** past a swinging bat and into the gloves: sometimes there was the faintest of edges, sometimes they hear a noise that was not there, and the umpire can be wrong about both */
  private falseAppeal(k: Actor, at: number, side: number): boolean {
    if (this.setup.user < 0 || this.scene || this.noBall || this.match.i.freeHit || this.isWide || !this.pick || this.pick.name === 'leave' || side < -.16 || side > .46 || !this.rng.chance(.85)) return false; /* only a ball that really went close to the bat can be heard */ const C = closest(this.rec, this.actors.indexOf(this.A), at - .14, at + .06); if (C && (C.gap > .36 || C.along < .3)) return false; if (C) at = C.t; const nick = this.rng.chance(!C || C.gap < .2 ? .5 : .3); this.doubt = { how: 'caught', out: nick, close: false, by: k, striker: true, tv: false, bat: nick, at, short: 0, runner: -1, end: 1 }; this.given = this.rng.chance(nick ? .45 : .18); this.appeal(); if (this.given) this.after(1.25, () => this.wicket('caught', k, true)); else { this.endPlay(2.8); this.after(1.2, () => this.notOut()); } return true;
  }
  get pair(): [Actor, Actor] { return [this.A, this.B]; }
  get asking() { return this.askEnd > 0; }
  reviewKey() { if (this.askEnd) this.startReview(); }
  private doubt: Doubt | null = null; private stages: Stage[] = []; private stageN = -1; private stageT = 0; private nextStage = false; private endT = 0; private picture: Broadcast | null = null; private landed = { t: 0, x: 0, z: -9, arm: 1 };
  private startReview() {
    this.going = false; if (!this.doubt || this.phase !== 'dead') return; this.askEnd = 0; this.jobs = []; this.phase = 'review'; this.reviewed = true; this.rec.hold = true; this.rt = 0; this.stages = stagesOf(this.doubt); this.stageN = -1; this.nextStage = false; this.skipReplay = false; this.ts = 1; this.hud.caption(''); this.rview = { ...this.rview!, ask: false }; this.hud.review(this.rview); this.exT = .5; this.snd.drums(3); this.watchUmpire(); if (!this.doubt.tv) this.ump[0].act('sig', UMPIRE.tv, {}, .2);
  }
  private showPlayers(on: boolean) { for (const a of this.actors) { a.ch.mesh.visible = on; if (a.bat) a.bat.visible = on; } }
  private endPictures() { this.hud.wave(null); if (this.tracker) { this.tracker.dispose(); this.tracker = null; this.showPlayers(true); } if (this.picture) { this.picture.dispose(); this.picture = null; this.E.heat = 0; } }
  private openStage(n: number) {
    this.endPictures(); this.stageN = n; this.stageT = 0; this.nextStage = false; const k = this.stages[n], D = this.doubt!; this.snd.swish(); if (k === 'track') { const T = this.track!; this.tracker = new Tracker(T); this.E.scene.add(this.tracker.group); this.showPlayers(false); this.wickets.forEach((w) => w.reset()); this.rig.angle = { pos: [0, 0, 0], look: [0, 0, 0], track: 0, fov: 17, blur: 0 }; const q = timeline(0, this.tracker, T); Object.assign(this.rig.angle, { pos: q.cam, look: q.look, fov: q.fov }); this.rig.cut('replay'); return; }
    const f: Facts = { ...this.facts(D.how), quick: true, contact: k === 'line' ? this.keyRec : D.at, bat: D.bat, edge: D.bat, pad: D.pad, short: D.short, runner: D.runner, end: D.end, foot: this.landed }; const T = (this.picture = new Broadcast(k, f)); this.E.scene.add(T.group); T.update(0, this.E.cam); this.rig.angle = T.angle; this.rig.cut('replay');
  }
  private stepReview(dt: number) {
    const D = this.doubt!, v = this.rview!; this.rt += dt; if (this.rt < (D.tv ? .15 : 2.0)) { this.ump[0].update(dt); return; } if (this.stageN < 0) this.openStage(0);
    this.stageT += dt; const k = this.stages[this.stageN], size = (s: Stage) => (s === 'track' ? 3 : 1), base = this.stages.slice(0, this.stageN).reduce((n, s) => n + size(s), 0); let n = 0, done = false;
    if (k === 'track') { const q = timeline(this.stageT, this.tracker!, this.track!), a = this.rig.angle!; a.pos = q.cam; a.look = q.look; a.fov = q.fov; this.tracker!.draw(q.d, this.ballPos); this.ballMesh.visible = true; this.ballMesh.position.set(this.ballPos[0], this.ballPos[1], this.ballPos[2]); n = q.calls; done = q.done; }
    else { const T = this.picture!; T.update(dt, this.E.cam); this.rec.show(T.at, this.ballMesh, this.wickets); const b = this.ballMesh.position; T.settle(b); this.ballPos[0] = b.x; this.ballPos[1] = b.y; this.ballPos[2] = b.z; this.E.heat = T.heat; this.hud.wave(T.view.wave ?? null); n = T.view.shown ? 1 : 0; done = T.done; }
    if (!v.final && (done || this.nextStage)) { n = size(k); this.nextStage = false; if (this.stageN < this.stages.length - 1) { v.shown = base + n; this.hud.review(v); this.openStage(this.stageN + 1); return; } v.shown = base + n; this.decide(); } else if (base + n > v.shown) { v.shown = base + n; this.snd.tick(); this.hud.review(v); }
    if (v.final && (this.endT -= dt) <= 0) this.resolve(v.final === 'Out');
  }
  private decide() {
    const D = this.doubt!, v = this.rview!, out = D.how === 'lbw' ? verdict(D, this.given) : D.out, kept = out === this.given; v.final = out ? 'Out' : 'Not out'; this.endT = 2.7; if (D.tv) v.note = D.how === 'stumped' ? (out ? 'Out of the crease' : 'Foot back in time') : out ? 'Short of the crease' : 'Home in time'; else { v.note = kept ? (D.close ? "Umpire's call. The review is kept" : 'Decision stands. Review lost') : 'Decision overturned'; if (kept && !D.close) { const s = this.given ? 0 : 1; this.reviews[s] = Math.max(0, this.reviews[s] - 1); v.left = this.reviews[s]; } } this.hud.review(v); if (out) this.snd.wicket(this.userBowls); else this.snd.crowdOoh(.7);
  }
  private resolve(out: boolean) {
    const D = this.doubt!; this.endPictures(); this.rec.show(1e9, this.ballMesh, this.wickets); this.hud.wave(null); this.hud.review(null); this.phase = 'dead'; this.track = null; this.doubt = null; this.deadAt = this.t;
    if (out && !this.given) { this.outcome = null; this.wicket(D.how, D.by, D.striker); }
    else if (!out && this.given) { this.outHow = null; this.bigMoment = null; this.outcome = { runs: 0, bat: false }; this.stadium.boards.clear(); this.stadiumScreen(); this.lastText = 'Not out. Decision overturned'; this.exT = .3; this.ump[0].act('sig', UMPIRE.revoke, {}, .2); this.deadT = this.t + 2.4; this.hud.caption(this.lastText); }
    else { this.bigMoment = null; this.deadT = this.t + 2.0; this.ump[0].act('sig', out ? UMPIRE.out : UMPIRE.notout, {}, .2); } this.watchUmpire();
  }

  // ------------------------------------------------------------------ replays
  // broadcast technology: numbers and pictures about the ball just played
  private tech: Broadcast | null = null; private lastHit: Contact | null = null; private struck: { t: number; p: V3 }[] = []; private pitches: { x: number; z: number; tone: 'dot' | 'four' | 'out'; by: number; inn: number; at?: [number, number] }[] = []; private techPast = { last: [] as TechKind[], run: 0, dry: 1 }; /** the one to show next */ techNext: TechKind | null = null; /** tests and pictures set this so that the choice survives to the next ball */ keepTech = false;
  private facts(how: Dismissal | null = this.outHow): Facts {
    const i = this.match.i, six = this.bigMoment === 'six', hit = this.touched ? this.lastHit : null, v = hit?.v ?? [0, 0, 0], q = this.rig.stand, end = this.rig.end, last = this.pitches.at(-1), own = (p: { by: number; inn: number }) => p.by === i.bowler && p.inn === this.match.cur; if (last && this.pitchAt && last.x === this.pitchAt[0]) last.tone = how && how !== 'run out' && how === this.outHow ? 'out' : this.bigMoment !== 'out' ? 'four' : 'dot'; let short = .3, runner = -1;
    if (how === 'run out' || how === 'stumped') { this.rec.show(this.keyRec, this.ballMesh, this.wickets); const a = how === 'stumped' || this.A.pos[2] * end > this.B.pos[2] * end ? this.A : this.B; runner = this.actors.indexOf(a); short = clamp(CREASE - this.reachOf(a, how === 'stumped' ? 1 : end, how === 'stumped'), .02, 9); }
    return { rec: this.rec, relT: this.relT, contact: this.touched ? this.contactRec : this.keyRec, key: this.keyRec, six, how, hand: this.hand, out: this.touched ? this.struck : [], flown: this.touched ? [] : this.flown, pitch: this.flownPitch, batter: this.actors.indexOf(this.A), hero: this.holder ? this.actors.indexOf(this.holder) : -1, exit: Math.hypot(v[0], v[1], v[2]), launch: Math.atan2(v[1], Math.hypot(v[0], v[2])) * 180 / Math.PI, metres: Math.round(Math.hypot(q[0], q[2] - 8.8) + q[1] * .8), kmh: this.kmh, timing: hit?.timing ?? '', edge: hit?.kind === 'edge', name: this.striker.name, color: this.batting.kit.primary, lines: this.wagon.filter((w) => w.inn === this.match.cur && w.who === i.striker), pitches: this.pitches.filter(own), end: how === 'stumped' ? 1 : end, short, runner, cast: this.actors.length, bat: this.touched, rope: this.ropeSee ?? undefined };
  }
  /** true when a piece of technology takes the place of the ordinary replay */
  private startTech(): boolean {
    const f = this.facts(), k = this.techNext ?? pickTech(f, this.techPast, () => this.rng.next()); this.techNext = null; if (!k) return false; const T = (this.tech = new Broadcast(k, f)); this.E.scene.add(T.group); this.phase = 'replay'; this.skipReplay = false; this.ts = 1; this.ring.visible = false; this.trail.reset(); T.update(0, this.E.cam); this.rig.angle = T.angle; this.rig.cut('replay'); this.hud.replay(true); this.hud.tech(T.view, this.bigMoment === 'out' ? this.bowling.kit.primary : this.batting.kit.primary); this.snd.swish(); return true;
  }
  private stepTech(dt: number) {
    const T = this.tech!, more = T.update(dt, this.E.cam); this.rec.show(T.at, this.ballMesh, this.wickets); T.settle(this.ballMesh.position); if (T.hide) this.showPlayers(false); if (T.ball) { this.ballMesh.visible = true; this.ballMesh.position.set(T.ball[0], T.ball[1], T.ball[2]); this.ballMesh.scale.setScalar(T.kind === 'arc' ? 3.2 : 1); } const b = this.ballMesh.position; this.ballPos[0] = b.x; this.ballPos[1] = b.y; this.ballPos[2] = b.z; this.E.heat = T.heat;
    if (more || T.view.wave) { if (more) this.snd.tick(); this.hud.tech(T.view, ''); } if (T.done || this.skipReplay) { this.endTech(); void this.settle(); }
  }
  private endTech() { if (!this.tech) return; if (this.tech.hide) this.showPlayers(true); this.tech.dispose(); this.tech = null; this.E.heat = 0; this.ballMesh.scale.setScalar(1); this.hud.tech(null, ''); }
  private startReplay(): boolean {
    if (this.bigMoment && this.setup.replays && !this.reviewed && this.setup.user >= 0) { if (this.startTech()) return true; if (this.bigMoment === 'four' && this.rng.chance(.4)) return false; }
    const k = this.bigMoment; if (!k || !this.setup.replays || this.reviewed) return false; const h = this.hand, t0 = this.contactRec > this.relT ? this.contactRec : this.keyRec, how = this.outHow; this.phase = 'replay'; this.skipReplay = false; this.hud.replay(true); this.ts = 1; const c: { t: number; a: ReplayAngle }[] = [];
    if (k === 'out' && how === 'bowled') { c.push({ t: -1, a: { pos: [1.9 * h, .62, 12.6], look: [0, .55, 9.6], track: .12, fov: 25, blur: .9 } }); this.replayT = this.keyRec - .62; this.replayEnd = this.keyRec + 1.0; this.replayRate = .24; }
    else if (k === 'out' && how === 'run out') { c.push({ t: -1, a: { pos: [9.5, 1.7, this.rig.end * 9.0], look: [0, .8, this.rig.end * 9.2], track: 0, fov: 26, blur: .6 } }); this.replayT = this.keyRec - 1.0; this.replayEnd = this.keyRec + .6; this.replayRate = .30; }
    else if (k === 'out' && how === 'caught') { const f = this.holder?.pos ?? [0, 0, 0], y = this.holder?.yaw ?? 0, near = this.keyRec - t0 < 1.1; if (!near) c.push({ t: -1, a: { pos: [-3.6 * h, 1.05, 4.2], look: [0, 1, 8.6], track: .1, fov: 32, blur: .7 } }); c.push({ t: near ? -1 : t0 + .35, a: { pos: [f[0] + Math.sin(y + .6) * 7.5, 1.3, f[2] + Math.cos(y + .6) * 7.5], look: [f[0], 1.15, f[2]], track: .35, fov: 27, blur: .8 } }); this.replayT = near ? t0 - .45 : t0 - .35; this.replayEnd = this.keyRec + .9; this.replayRate = near ? .3 : .55; if (!near) this.replaySkip = [t0 + .35, Math.max(t0 + .36, this.keyRec - .85)]; }
    else if (k === 'out') { c.push({ t: -1, a: { pos: [.0, 1.5, -13.5], look: [0, .6, 9], track: .1, fov: 9, blur: .5 } }); this.replayT = this.relT; this.replayEnd = this.keyRec + .5; this.replayRate = .4; }
    else { const side = this.hitAngle > 0 ? -1 : 1; c.push({ t: -1, a: { pos: [side * -4.4 * h * (Math.abs(this.hitAngle) < 25 ? -1 : 1), .95, 5.2], look: [0, .98, 8.7], track: .06, fov: 31, blur: .85 } }); c.push({ t: t0 + .32, a: { pos: [side * 6 * h, 3.0, 17], look: null, track: 1, fov: 30, blur: .2 } }); this.replayT = t0 - .62; this.replayEnd = Math.min(this.rec.time, t0 + (k === 'six' ? 2.9 : 2.3)); this.replayRate = .34; if (k === 'six' && this.landT) { const at = this.rec.time - (this.t - this.landT), q = this.rig.stand, r = Math.hypot(q[0], q[2]) || 1, u = [q[0] / r, q[2] / r]; if (at > t0 + 2) { this.replaySkip = [t0 + 1.1, at - .9]; c.push({ t: at - .91, a: { pos: [u[0] * (r - 24) - u[1] * 9, q[1] + 2.5, u[1] * (r - 24) + u[0] * 9], look: [q[0], q[1] + .8, q[2]], track: .5, fov: 22, blur: .1 } }); this.replayEnd = Math.min(this.rec.time, at + 1.3); this.replayRate = .42; } } }
    this.replayT = Math.max(this.replayT, this.rec.oldest); this.replayCut = c; this.nextCut(); return true;
  }
  private replaySkip: [number, number] | null = null;
  private nextCut() { this.rig.angle = this.replayCut.shift()!.a; this.rig.cut('replay'); }
  private stepReplay(dt: number) {
    if (this.tech) { this.stepTech(dt); return; }
    let rate = this.replayRate; if (this.replayCut.length === 0 && this.bigMoment !== 'out') rate = .8; this.replayT += dt * rate; if (this.replaySkip && this.replayT > this.replaySkip[0]) { this.replayT = this.replaySkip[1]; this.replaySkip = null; } if (this.replayCut.length && this.replayT >= this.replayCut[0].t) this.nextCut();
    this.rec.show(this.replayT, this.ballMesh, this.wickets); const b = this.ballMesh.position; this.ballPos[0] = b.x; this.ballPos[1] = b.y; this.ballPos[2] = b.z; if (this.replayT >= this.replayEnd || this.skipReplay) { this.replaySkip = null; void this.settle(); }
  }

  // ------------------------------------------------------------------ per-ball simulation
  private stepBall(dt: number) {
    const B = this.ball; this.acc += dt; while (this.acc >= H) {
      this.acc -= H; if (this.phase === 'flight' && this.contact && B.t >= this.contact.at) { this.strikeBall(); return; }
      const z0 = B.p[2], y0 = B.p[1], x0 = B.p[0], bounced = step(B, H, this.surface, this.phase === 'flight' && B.bounces === 0 ? this.kick : 0); if (bounced) { this.onBounce(); }
      if (this.phase === 'flight' && !this.padHit) this.checkPads(z0); if (!this.touched || this.phase === 'play') this.checkStumps(x0, y0, z0); if (!this.live) return; if (this.phase === 'play' && this.touched && !this.throwing && !this.shying && this.offBody()) return;
      if (this.phase === 'play' && !this.throwing && this.t >= this.ropeT && Math.hypot(B.p[0], B.p[2]) >= ROPE) { this.boundary(B.bounces === 0 && this.touched); return; } if (Math.hypot(B.p[0], B.p[2]) > 69.4) { this.snd.board(); B.v = [0, B.v[1], 0]; }
    }
    if (this.throwing && this.t >= this.throwing.t && !this.inReach(this.throwing.actor, .85)) { /* the throw went past him: he does not have it, and somebody has to fetch it */ this.missed(this.throwing.actor); this.throwing = null; this.over = true; this.snd.crowdOoh(.6); this.beginPlay(.15); return; }
    if (this.throwing && this.t >= this.throwing.t) { this.snd.glove(.8); this.atStumps(this.throwing.to, this.throwing.actor); }
  }
  private onBounce() { const v = Math.hypot(...this.ball.v); if (this.phase === 'flight' && !this.pitchAt) { this.pitchAt = [...this.ball.p]; this.pitches.push({ x: this.ball.p[0], z: this.ball.p[2], tone: 'dot', by: this.match.i.bowler, inn: this.match.cur, at: ((q) => (q ? [q.p[0], q.p[1]] as [number, number] : undefined))(atPlane(this.ball, 8.3, this.surface)) }); this.flownPitch = this.flown.length; this.flown.push([...this.ball.p]); this.snd.bounce(clamp(v / 40, .2, 1)); this.hud.speed(this.kmh, this.type.name); } else if (v > 5) this.snd.bounce(.18); }
  /** a struck ball can hit the other batter, the bowler or an umpire on its way */
  private offBody(): boolean {
    if (this.t - this.planT < .12) return false; const B = this.ball; for (const a of [this.B, this.ump[0], this.ump[1], this.field[this.match.i.bowler]]) { if (this.catcher && a === this.field[this.catcher.who]) continue; if (!ballOnBody(B.p, B.v, a)) continue; this.snd.pad(); this.snd.crowdOoh(.5); B.bounces = Math.max(1, B.bounces); B.rolling = false; B.w[0] = B.w[1] = B.w[2] = 0; this.beginPlay(.3); return true; } return false;
  }
  private checkPads(z0: number) {
    if (this.scene === 'bowled') return; const B = this.ball, A = this.A, h = this.hand, legZ = A.pos[2] - (this.pick && !SHOTS[this.pick.name].back ? .34 : .06), legX = A.pos[0] + (this.pick && !SHOTS[this.pick.name].back ? .10 : -.02) * h; if (!(z0 < legZ && B.p[2] >= legZ)) return; if (Math.abs(B.p[0] - legX) > .155 || B.p[1] > .78) { this.beaten = true; this.ts = 1; this.afterBat(); return; }
    const inLine = B.p[0] * h, stump = atPlane(this.ball, STUMP_Z, this.surface), hits = !!stump && Math.abs(stump.p[0]) < .15 && stump.p[1] < .75, seen: Seen = { pitchX: this.pitchAt ? this.pitchAt[0] * h : null, hitX: inLine, x: (stump?.p[0] ?? 9) * h, y: stump?.p[1] ?? 9, shot: !!this.pick && this.pick.name !== 'leave' }, legal = !this.noBall && !this.match.i.freeHit, nick = legal && !this.scene && this.setup.user >= 0 && seen.shot && this.rng.chance(.11), lbw = legal && !(nick && this.rng.chance(.5)) && onField(seen, this.rng), hit = this.flown.length; this.flown.push([...B.p]); if (legal) { this.seen = seen; this.given = lbw; this.track = { path: [...this.flown, ...onwards(B, this.surface)], hit, pitch: this.flownPitch, ...judge(seen) }; const T = this.track; this.doubt = { how: 'lbw', out: T.out && !nick, close: T.close && !nick, by: null, striker: true, tv: false, bat: nick, at: this.rec.time - (nick ? .035 : 0), pad: this.rec.time, short: 0, runner: -1, end: 1 }; } this.padHit = true; this.snd.pad(); this.keyRec = this.rec.time; const r = this.rng; B.v = [r.gauss(1.6) + B.v[0] * .2, r.range(.2, 1.6), -Math.abs(B.v[2]) * r.range(.05, .14)]; B.w = [0, 0, 0]; B.swing = 0;
    const near = hits || lbw || (Math.abs(stump?.p[0] ?? 1) < .28 && stump!.p[1] < .95); if (!near) this.track = this.doubt = null; if (near) { this.appeal(); if (lbw) { this.phase = 'play'; this.live = true; this.after(1.35, () => this.wicket('lbw', null, true)); return; } this.after(1.25, () => this.notOut()); }
    this.beginPlay(.1);
  }
  private checkStumps(x0: number, y0: number, z0: number) {
    const B = this.ball; for (const e of [1, -1]) { const Z = e * STUMP_Z; if (this.wickets[e > 0 ? 0 : 1].broken || !((z0 - Z) * (B.p[2] - Z) <= 0 && z0 !== B.p[2])) continue; const u = (Z - z0) / (B.p[2] - z0), x = lerp(x0, B.p[0], u), y = lerp(y0, B.p[1], u); if (Math.abs(x) > .0965 + .018 + BALL_R || y > .735 + BALL_R * .6) continue; if (this.throwing) continue;
      const w = this.wickets[e > 0 ? 0 : 1]; w.hit(x, B.v[0], B.v[2]); this.snd.stumps(); this.keyRec = this.rec.time; if (this.scene) { this.rig.cineBat(9); this.ts = .11; this.after(.13, () => { this.ts = .5; }); this.after(.36, () => { this.ts = 1; }); } B.v = [B.v[0] * .4 + this.rng.gauss(1.2), 1.4, B.v[2] * .28]; if (this.shying) this.direct(e); else if (e > 0 && this.phase === 'flight' && !this.noBall && !this.match.i.freeHit) this.wicket('bowled', null, true); else if (e > 0 && this.phase === 'play' && this.touched && this.t - this.planT < .5 && !this.noBall && !this.match.i.freeHit) this.wicket('bowled', null, true); }
  }
  /** past the bat: the keeper takes it, or it runs away for byes */
  /** cut to the keeper as the ball reaches them, with a touch of slow motion so the take can be seen */
  private seeKeeper(t: number) { if (this.scene) return; this.rig.cut('keeper'); this.ts = clamp(t / .75, .5, 1); this.after(t + .04, () => { this.ts = 1; }); }
  private afterBat() {
    const h = this.hand, B = this.ball, side = B.p[0] * h, k = this.field.find((a) => a.role === 'keep')!; this.isWide = side > .90 || side < -.42 && Math.abs(B.p[0]) > .30 || atPlane(B, STUMP_Z, this.surface)!.p[1] > 2.1; if (this.pick && this.pick.name !== 'leave' && Math.abs(side) < .5) { this.snd.crowdOoh(.5); const b = this.field[this.match.i.bowler]; /* a fierce bowler follows through towards the batter and has a look at him, the others hold their heads */ this.after(.75, () => { if (this.outHow || this.scene || this.holder === b) return; if (this.moods.bowl === 2) { b.look = this.A.pos; b.lookW = 1; b.goto(b.pos[0] + .3 * this.armSide, Math.min(b.pos[2] + 5, 2), 1.9); } else if (!b.play && this.rng.chance(.5)) b.act('rue', FIELD.despair, {}, .35); }); }
    const passed = this.rec.time, kz = k.pos[2] - .46, a = atPlane(B, kz, this.surface); const st = atPlane(B, STUMP_Z, this.surface); if (st && Math.abs(st.p[0]) < .152 && st.p[1] < .757) return; // it is hitting
    if (!a || Math.abs(a.p[0] - k.pos[0]) > 1.9 || a.p[1] > 2.3) { if (a) this.seeKeeper(a.t); this.after(.02, () => { if (this.phase === 'flight') this.beginPlay(.05); }); this.after((a?.t ?? .2) + 1.0, () => { if (this.phase === 'play' && this.live && this.rig.shot !== 'replay') this.rig.glide('follow'); }); return; }
    const dt = a.t, wide = Math.abs(a.p[0] - k.pos[0]), it = { t: dt, p: a.p, v: a.v, take: wide > 1.05 ? 'diveCatch' as const : 'catchLow' as const, margin: 0 }, g = choose(k, it, this.rng, wide <= 1.05); this.seeKeeper(dt); k.look = this.ballPos;
    this.after(Math.max(0, dt - g.lead), () => begin(k, g, it, (short) => { if (this.holder || !this.live || !this.here(it)) return false; if (short > .35 || !this.inReach(k)) { this.missed(k); this.after(.02, () => { if (this.phase === 'flight') this.beginPlay(.1); }); return false; } this.holder = k; k.hasBall = true; this.snd.glove(1); if (this.stumping(k)) return true; if (g.kind !== 'dive' && this.falseAppeal(k, passed, side)) return true; this.after(.05, () => this.endPlay((this.isWide ? 1.3 : .95) + (g.kind === 'dive' ? .7 : 0))); return true; }));
  }

  /** nobody home: a keeper standing up whips the bails off, one standing back can only look at it */
  private stumping(k: Actor): boolean {
    const A = this.A, gap = CREASE - A.pos[2]; if (this.adv && gap > .4) this.after(.18, () => this.goHome()); if (gap < .15 || k.distTo(0, STUMP_Z) > 2.4 || this.noBall || this.match.i.freeHit || Math.abs(k.pos[0]) > 1.3) return false;
    k.stopAct(.05); k.act('stump', FIELD.stump, { t: -.24 }, .08); k.face(0, STUMP_Z); this.after(.24, () => { if (!this.live || this.outHow) return; const w = this.wickets[0]; w.hit(0, this.rng.gauss(2), -4); this.snd.stumps(); this.keyRec = this.rec.time; this.exT = 1; const s = CREASE - this.reachOf(this.A, 1, true); if (this.upstairs('stumped', k, this.A, 1, s)) return; if (s > 0) this.wicket('stumped', k, true); else { this.snd.crowdOoh(.9); this.endPlay(1.2); this.hud.caption(this.lastText = 'Back just in time'); } }); return true;
  }

  // ------------------------------------------------------------------ frame
  update(raw: number) {
    if (this.paused) return; const dt = Math.min(.05, raw) * this.ts;
    if (this.phase === 'replay') this.stepReplay(Math.min(.05, raw)); else if (this.phase === 'review') this.stepReview(Math.min(.05, raw));
    else {
      this.t += dt; if (this.jobs.length) { const due = this.jobs.filter((j) => j.t <= this.t); if (due.length) { this.jobs = this.jobs.filter((j) => j.t > this.t); for (const j of due) j.f(); } }
      const b = this.field[this.match.i.bowler];
      this.shuffle(dt); this.aimLine.update(dt, this.userBats && !this.pick && this.aimDeg !== null && /ready|runup|flight/.test(this.phase), this.A.pos[0], this.A.pos[2], -(this.aimDeg ?? 0) * Math.PI / 180, this.mode); if (this.phase === 'ready' && !this.spreadT) { if (this.userBowls) { const k = 2.6 * dt; this.marker.x = clamp(this.marker.x + this.move[0] * k * .55, -1.15, 1.15); this.marker.z = clamp(this.marker.z + this.move[1] * k * 1.6, -2.5, 8.5); } else if (this.t > (this.scene ? 0 : this.userBats ? 1.25 : .7)) { this.beginRun(); if (this.scene) b.speed = 4.5; } }
      if (this.scene === 'catch' && (this.phase === 'runup' || this.phase === 'flight') && !this.touched) { this.findCatch(); this.findCatch(); }
      if (this.phase === 'runup') { const beat = Math.floor(b.phase * 2); if (beat !== this.foot && b.speed > 1.5) { this.foot = beat; this.snd.footstep(clamp(b.speed / 6, .3, 1) * (this.userBowls ? .7 : .45)); } const u = clamp((b.pos[2] - this.runStart) / Math.max(.1, this.runZ - this.runStart), 0, 1); if (this.userBowls && !this.locked) { this.meter = clamp(u * .72 + (b.play ? smooth(-.55, 0, b.play.t) * .28 : 0), 0, 1); this.hud.meter(this.meter); } if (!b.play && (b.pos[2] >= this.runZ - .12 || !b.target)) this.deliver(); if (this.A.rest === stanceClip && u > .55) { this.A.act('settle', new Clip([[0, STANCE], [.35, READY]]), { mir: this.hand < 0, hold: true }, .1); this.A.rest = readyClip; this.B.act('settle', new Clip([[0, LEAN], [.55, BACKUP]]), { mir: this.B.restMir, hold: true }, .1); this.B.rest = backupClip; this.ump[0].act('bend', UMPIRE.bend, { hold: true }, .2); } }
      if (this.phase === 'flight') { this.readCue(); if (this.aiPlan && !this.pick && this.ball.t >= this.aiPlan.at) this.playShot(this.aiPlan.aim, this.aiPlan.loft, this.aiPlan.defend, this.aiPlan.special); if (this.userBats && !this.pick && !this.touched && this.ball.p[2] > 4 && this.ball.p[0] * this.hand - this.stand > .62) this.leave(); }
      if (this.phase === 'flight' && this.live) this.flown.push([...this.ball.p]); if (this.live && !this.holder) this.stepBall(dt); else if (!this.holder && this.ballMesh.visible && this.phase !== 'wait') this.strayBall(dt);
      this.stepRuns(); if (this.hands.length) { for (const q of this.hands) q.update(dt); if (this.hands.every((q) => q.done)) this.hands = []; } solidBodies(this.actors, this.runs.going ? this.A : null, this.runs.going ? this.B : null, dt); for (const a of this.actors) a.update(dt);
      const p = this.ball.p, V = this.ball.v, S = this.shown; if (this.holder) {
        const H = this.holder, left = H === b && this.bowler.leftArm || H.inLeft; if (H.cradle > 0) { if (H.ch.hold(p, !left) <= 0) H.cradle = 0; } else H.ch.palm(p, !left); if (this.heldBy !== H || this.heldLeft !== left) { if (!this.heldBy && H.reach) for (let k = 0; k < 3; k++) S[k] = H.reach[k]; /* the ball got here between two pictures */ const gap = Math.hypot(S[0] - p[0], S[1] - p[1], S[2] - p[2]); this.heldBy = H; this.heldLeft = left; this.grabbed = gap; for (let k = 0; k < 3; k++) this.slack[k] = this.phase === 'ready' || gap > 1.2 ? 0 : S[k] - p[k]; } const f = Math.exp(-dt * 22); for (let k = 0; k < 3; k++) { this.slack[k] *= f; S[k] = p[k] + this.slack[k]; }
      } else { this.heldBy = null; const a = this.live ? this.acc : 0; for (let k = 0; k < 3; k++) S[k] = p[k] + V[k] * a; if (S[1] < BALL_R) S[1] = BALL_R; }
      this.ballPos[0] = S[0]; this.ballPos[1] = S[1]; this.ballPos[2] = S[2]; this.ballMesh.visible = true; this.ballMesh.position.set(S[0], S[1], S[2]); this.ballMesh.scale.setScalar(this.land.crowd || this.rig.shot === 'stand' ? 1.7 : 1); const w = this.ball.w, wl = Math.hypot(...w); if (!this.holder && wl > .5) this.ballMesh.quaternion.premultiply(spinQ.setFromAxisAngle(spinA.set(w[0] / wl, w[1] / wl, w[2] / wl), wl * dt));
      if (this.touched && !this.holder && !this.land.crowd && !this.throwing && (this.phase === 'play' || this.phase === 'dead') && this.struck.length < 500 && this.rec.time - (this.struck.at(-1)?.t ?? -1) > .028) this.struck.push({ t: this.rec.time, p: [S[0], S[1], S[2]] });
      if (this.bigMoment && !this.rec.hold && this.rec.oldest > Math.min(this.keyRec, Math.max(this.contactRec, this.relT)) - .75) this.rec.hold = true;
      this.wickets.forEach((k) => k.update(dt)); if (this.phase !== 'wait' && this.phase !== 'done') this.rec.capture(dt, this.ballMesh, this.wickets); if (this.phase === 'play' && this.t - this.planT > 14) this.endPlay(.2); this.nobodyWaits(dt); if (this.phase === 'flight' && this.t > 4) { this.beaten = true; this.endPlay(.3); }
      if (this.phase === 'dead') this.offerReview(); if (this.phase === 'dead' && this.t >= this.deadT) { if (!this.startReplay()) void this.settle(); }
    }
    if (this.party) this.party.update(Math.min(.05, raw), this.E.cam); this.present(Math.min(.05, raw));
  }
  // ------------------------------------------------------------------ opening titles
  /** the reel only shows the good bits: each ball is set up to end in one of these, then left to the physics */
  private bullet = false; private scene: 'six' | 'bowled' | 'catch' | null = null; private sceneN = 0; private chances: { q: number; v: V3 }[] = [];
  private scenesLeft = 99; private reelDone: (() => void) | null = null;
  /** titles: start at scene `from` and call back after `count` of them */
  reel(from: number, count: number, done: () => void) { this.sceneN = from; this.scenesLeft = count; this.reelDone = done; }
  private men(busy: number) { return this.field.map((a, i) => ({ x: a.pos[0], z: a.pos[2], busy: busy + (a.play && a.play.kind === 'bowl' ? Math.max(.10, .62 - a.play.t) : 0) + (a.play && /dive|catch|pickup/.test(a.play.kind) ? clamp((a.play.end - a.play.t) / a.play.rate, .1, 1.7) : 0) + (i === this.match.i.bowler ? .06 : 0), speed: a.role === 'keep' ? 5.9 : 6.7, keeper: a.role === 'keep' })); }
  /** one guess per frame during the run-up: a stroke that gives a fielder a spectacular chance */
  private findCatch() {
    const r = this.rng, B = newBall(), an = r.range(-1.25, 1.25), el = r.range(.10, .75), sp = r.range(17, 31); B.p = [0, .7, 8.4]; B.v = [Math.sin(an) * Math.cos(el) * sp, Math.sin(el) * sp, -Math.cos(an) * Math.cos(el) * sp]; const P = planField(B, this.men(.12)), it = P.best; if (!it || this.field[it.who].role === 'keep' || it.who === this.match.i.bowler || !/atch/.test(it.take) || (P.boundary && P.boundary.t < it.t)) return;
    const run = this.field[it.who].distTo(it.p[0], it.p[2]), q = (it.take === 'diveCatch' ? 10 : it.take === 'catchHigh' ? 3 : 1) + Math.min(run, 14) * .25 - Math.abs(it.t - 2) * 1.2; this.chances.push({ q, v: [...B.v] }); this.chances.sort((a, b) => b.q - a.q); this.chances.length = Math.min(6, this.chances.length);
  }
  private stageHit() {
    const B = this.ball, r = this.rng, men = this.men(.12), plan = (v: V3) => planField({ ...B, p: [...B.p], v: [...v], w: [...B.w] }, men); if (this.scene === 'catch') { const c = this.chances.find((k) => { const P = plan(k.v); return P.best && /atch/.test(P.best.take) && (!P.boundary || P.best.t < P.boundary.t); }); if (c) B.v = [...c.v]; else this.scene = 'six'; }
    if (this.scene === 'six') { const six = true; for (let k = 0; k < 12; k++) { const an = r.pick([-.85, -.5, .5, .85]) + r.gauss(.06), el = six ? r.range(.55, .68) : .07, sp = 34 + k; B.v = [Math.sin(an) * Math.cos(el) * sp, Math.sin(el) * sp, -Math.cos(an) * Math.cos(el) * sp]; const P = plan(B.v); if (P.boundary?.six === six && (!P.best || P.best.t > P.boundary.t)) break; } }
    // time all but stops while the camera walks round the batter; other hits get a beat of slow motion
    if (this.bullet) { this.rig.cineBat(7); this.ts = .014; this.after(.036, () => { this.ts = .35; }); this.after(.16, () => { this.ts = 1; }); } else { this.ts = .13; this.after(.055, () => { this.ts = 1; }); }
    if (this.scene === 'six') { this.after(this.bullet ? .42 : .34, () => this.rig.cineBat(8)); this.after(this.bullet ? 1.15 : 1.0, () => { if (this.rig.shot === 'cine') this.rig.cineBat(10); }); }
  }
  private filmCatch() {
    const it = this.catcher; if (this.scene !== 'catch' || !it || !/atch/.test(it.take)) return; const a = this.field[it.who]; this.after(Math.max(.35, it.t - 1.0), () => { const dx = it.p[0] - a.pos[0], dz = it.p[2] - a.pos[2], d = Math.hypot(dx, dz) || 1, R = Math.hypot(it.p[0], it.p[2]) || 1; const nx = -dz / d, nz = dx / d, inw = nx * -it.p[0] + nz * -it.p[2] < 0 ? -1 : 1, far = 4.7, busy = (k: number) => { let n = 0; for (const o of this.actors) { if (o === a) continue; const ex = o.pos[0] - it.p[0], ez = o.pos[2] - it.p[2], u = ex * nx * k + ez * nz * k, v = Math.abs(ex * dx / d + ez * dz / d - 1); if (u > -3 && u < far + 1.2 && v < 1.6) n++; } return n; };
      let k = inw; if (busy(k) > busy(-k)) k = -k; const sx = nx * k, sz = nz * k; void R; this.rig.angle = { pos: [it.p[0] + sx * far + dx / d * 1.8, .95, it.p[2] + sz * far + dz / d * 1.8], look: [it.p[0] - dx / d * .9, Math.max(.75, it.p[1] * .75), it.p[2] - dz / d * .9], track: .22, fov: 34, blur: .4 }; this.rig.cut('replay'); this.after(.72, () => { this.ts = .38; }); this.after(1.12, () => { this.ts = 1; }); });
    this.after(Math.max(.4, it.t - .30), () => { this.ts = .38; }); this.after(it.t + .22, () => { this.ts = 1; });
  }
  /** visuals that do not affect the simulation */
  private present(dt: number) {
    const showRing = (this.phase === 'ready' || this.phase === 'runup') && this.userBowls || this.userBats && this.setup.difficulty !== 'hard' && (this.phase === 'flight' && !this.pitchAt || this.setup.difficulty === 'easy' && this.phase === 'runup'); this.ring.visible = showRing; if (showRing) { this.ring.position.x = this.marker.x; this.ring.position.z = this.marker.z; const m = this.ring.material as THREE.MeshBasicMaterial; m.color.set(this.userBowls ? '#ffffff' : this.type.id === 'slow' ? '#ffd23c' : '#ffffff'); this.ring.scale.setScalar(this.userBowls ? 1.25 : 1); }
    this.excite = damp(this.excite, this.exT, this.exT > this.excite ? 5 : .8, dt); if (this.exT > .3 && this.phase !== 'dead' && this.phase !== 'replay' && this.phase !== 'done') this.exT = damp(this.exT, .2, .25, dt); this.crowd.u.uEx.value = this.excite; this.crowd.u.uT.value += dt; this.crowd.u.uHit.value.w += this.phase === 'replay' ? 0 : dt; this.pyro.update(dt); if (this.phase === 'replay' && !this.tech && this.stadium.boards.on) { this.stadium.boards.clear(true); this.stadiumScreen(); } /* the pictures go back to before it happened */ this.stadium.update(this.crowd.u.uT.value); this.snd.crowd(this.excite);
    this.rig.bowler = this.field[this.match.i.bowler]; this.rig.batter = this.A; this.rig.keeper = this.field.find((a) => a.role === 'keep') ?? null; this.rig.others = this.actors; this.rig.chase = this.holder ? this.holder.pos : this.phase === 'play' && this.chaser >= 0 ? this.field[this.chaser].pos : null; this.rig.update(dt, this.ballPos); this.showBall(dt); const E = this.E, sub = this.rig.shot === 'close' || this.rig.shot === 'menu' ? this.rig.subject?.pos : null, f = this.rig.shot === 'follow' || (this.rig.shot === 'replay' && this.rig.angle?.track === 1); this.runWindow(dt); if (sub) E.aimShadows(sub[0], sub[2], 5); else if (this.rig.shot === 'keeper') E.aimShadows(0, this.rig.keeper?.pos[2] ?? 20, 9); else if (f) E.aimShadows(this.ballPos[0], this.ballPos[2], 17); else if (this.rig.shot === 'replay') E.aimShadows(this.rig.angle!.look?.[0] ?? 0, this.rig.angle!.look?.[2] ?? 9, 8); else if (this.rig.shot === 'bowling' || this.rig.shot === 'orbit' || this.rig.shot === 'shy') E.aimShadows(0, 0, 17); else E.aimShadows(0, 5, 12); const bias = QUALITY[E.q].lod; for (const a of this.actors) a.ch.autoLod(E.cam, bias); this.ground();
  }
  /** what the small running window shows: null when the main picture already has the runners */
  runView: { title: string; a: number; b: number } | null = null; private runT = 0; private runCam: V3 = [0, .85, 0]; private runSide = 1;
  private runWindow(dt: number) {
    const R = this.runs, A = this.A, B = this.B, on = this.setup.user >= 0 && this.phase === 'play' && R.going && /follow|rope|batting|bowling|keeper/.test(this.rig.shot); if (on) { if (this.runT <= 0) { this.runSide = this.ballPos[0] > 0 ? -1 : 1; this.runCam[2] = A.pos[2]; } this.runT = .8; } else this.runT = this.phase === 'play' && !/runs|shy|close|replay/.test(this.rig.shot) ? this.runT - dt : 0;
    if (this.runT <= 0) { this.runView = null; return; } const d = (R.n % 2 === 0 ? -1 : 1) * (R.back ? -1 : 1), T = this.throwing, a = !T || T.to === d ? A : B; this.runCam[2] = damp(this.runCam[2], a.pos[2] * .93, 6, dt); const c = this.E.pip, z = this.runCam[2]; c.position.set(this.runSide * 13.5, 3.3, z * .82); c.lookAt(0, .92, z); c.updateMatrixWorld();
    const at = (p: ArrayLike<number>) => clamp((p[2] + 10.06) / 20.12, 0, 1), n = R.going ? R.n : Math.max(0, R.n - 1); this.runView = { title: R.back ? 'Going back' : ['First run', 'Second run', 'Third run'][Math.min(2, n)], a: at(A.pos), b: at(B.pos) };
  }
  /** soft dark patches where feet and ball meet the turf */
  private ground() {
    const C = this.shadows; C.begin(); for (const a of this.actors) { if (!a.ch.mesh.visible) continue; for (const O of [Bn.L, Bn.R]) { const f = a.ch.toWorld(tmp, a.ch.pose.p[O + Sd.Foot]); C.lifted(f[0], f[1] - .085, f[2], .10, a.yaw, 1.6, .62); } const p = a.ch.toWorld(tmp, a.ch.pose.p[Bn.Hips]); C.lifted(p[0], Math.max(0, p[1] - .16) * .55, p[2], .30, a.yaw, 1.25, .5); }
    const b = this.ballMesh.position; if (this.ballMesh.visible && !this.holder) C.lifted(b.x, (b.y - BALL_R) * .25, b.z, .055, 0, 1, .7); C.end();
  }
  /** a real ball is under three pixels wide from broadcast distance, so it is drawn no smaller than about seven */
  private showBall(dt: number) {
    const c = this.E.cam, m = this.ballMesh, d = c.position.distanceTo(m.position), px = .072 / (2 * d * Math.tan(c.fov * Math.PI / 360)) * innerHeight, k = this.holder ? 1 : clamp(7 / px, 1, 5); m.scale.setScalar(k);
    const v = this.ball.v; this.trail.update(dt, m.position, c.position, m.visible && !this.holder && (this.phase === 'play' || this.phase === 'dead') && this.touched && Math.hypot(v[0], v[1], v[2]) > 9 && this.live, .034 * k);
  }
  private foot = 0; private trail = new Trail(); private chaser = -1;
  /** FOUR, SIX or WICKET on every board in the ground and on the big screens */
  private light(kind: 'four' | 'six' | 'out', detail: string, x: number, z: number) {
    if (this.bigMoment !== kind) return; const K = (kind === 'out' ? this.bowling : this.batting).kit, bg = kind === 'out' ? '#a80d14' : K.primary; this.stadium.boards.cue({ kind, detail, at: Math.atan2(x, z), bg, accent: K.accent });
    const c = this.stadium.screenCtx, word = { four: 'FOUR', six: 'SIX', out: 'WICKET' }[kind]; c.fillStyle = bg; c.fillRect(0, 0, 512, 256); c.fillStyle = kind === 'six' ? '#f2b705' : 'rgba(255,255,255,.16)'; for (let i = -1; i < 6; i++) { c.beginPath(); c.moveTo(i * 110, 256); c.lineTo(i * 110 + 70, 0); c.lineTo(i * 110 + 112, 0); c.lineTo(i * 110 + 42, 256); c.fill(); }
    c.fillStyle = 'rgba(0,0,0,.72)'; c.fillRect(0, 186, 512, 70); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.font = '900 150px "Archivo Variable", Arial'; c.strokeStyle = 'rgba(0,0,0,.75)'; c.lineWidth = 14; c.strokeText(word, 256, 100, 470); c.fillStyle = '#fff'; c.fillText(word, 256, 100, 470); c.font = '700 34px "Archivo Variable", Arial'; c.fillText(detail, 256, 222, 480); this.stadium.screenTex.needsUpdate = true;
  }
  private stadiumScreen() {
    const x = this.stadium.screenCtx, i = this.match.i, T = this.batting; x.fillStyle = T.kit.primary; x.fillRect(0, 0, 512, 256); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 150, 512, 106); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.font = '700 40px "Archivo Variable", Arial'; x.fillText(T.name.toUpperCase(), 28, 40, 300); x.font = '800 104px "Archivo Variable", Arial'; x.fillText(`${i.runs}/${i.wkts}`, 24, 104); x.textAlign = 'right'; x.font = '600 38px "Archivo Variable", Arial'; x.fillText(oversText(i.balls), 488, 104); x.textAlign = 'left'; x.font = '600 30px "Archivo Variable", Arial'; const s = i.bat[i.striker], n = i.bat[i.nonStriker]; x.fillText(`${s.name}*`, 28, 180, 330); x.fillText(n.name, 28, 224, 330); x.textAlign = 'right'; x.fillText(String(s.runs), 484, 180); x.fillText(String(n.runs), 484, 224); this.stadium.screenTex.needsUpdate = true;
  }
}
const spinRate = (s: string) => (s === 'fast' || s === 'medium' ? 1.1 : .6);
const mirrorSafe = (f: (c: Float32Array, t: number) => void) => f;
void BASE_SPEED;
/** shirt backs for one team, eleven cells and the chest name, single texture */
export function printAtlas(t: Team) { const T = press(drawnOnce(paintBacks(t))); T.flipY = false; T.anisotropy = 4; return T; }
function paintBacks(t: Team) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 576; const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, 768, 576); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  t.players.forEach((p, i) => { const X = (i % 4) * 192 + 96, Y = Math.floor(i / 4) * 192; x.font = '700 27px "Archivo Variable", Arial'; x.fillText((p.name.split(' ').slice(1).join(' ') || p.name).toUpperCase(), X, Y + 33, 180); x.font = '800 132px "Archivo Variable", Arial'; x.fillText(String(p.no), X, Y + 152, 180); }); x.font = '800 50px "Archivo Variable", Arial'; x.fillText(t.name.toUpperCase(), 672, 384 + 112, 184);
  return c;
}
