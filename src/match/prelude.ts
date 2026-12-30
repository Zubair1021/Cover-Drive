// Before the first ball: the ground from the air, both sides walking out, the cup, and the toss in the middle.
// Everything is played by the match's own players in the real stadium, so there is no film to download, and it is all thrown away at the start.
import * as THREE from 'three';
import { Engine, QUALITY } from '../core/engine';
import type { Sound } from '../core/audio';
import { clamp, Rng, smooth, V3 } from '../core/math';
import type { PlayerAssets } from '../players/assets';
import { Character } from '../players/character';
import { skinMaterial } from '../players/materials';
import { Clip, Ctl, ctlFrom } from '../players/rig';
import { JOY } from '../players/joy';
import { UMPIRE } from '../players/actions';
import type { Crowd } from '../world/crowd';
import { ContactShadows } from '../world/field';
import type { Stadium } from '../world/stadium';
import { btn, el } from '../ui/dom';
import { Actor } from './actor';
import { Handshake } from './handshake';
import { capped, printAtlas, UMP_KIT } from './game';
import { Pyro } from './pyro';
import type { Team, VenueInfo } from './teams';

export interface PreludeSetup { teams: [Team, Team]; venue: VenueInfo; overs: number; night: boolean; /** show the walk-out, or go straight to the toss */ clip: boolean; /** 0: the user's side bats first */ start(batFirst: number): void }
/** seconds at which each picture of the clip begins; the last one is the toss */
export const CUTS = [0, 4.0, 7.6, 11.2, 14.0] as const;
export type Side = 'Heads' | 'Tails';
/** seconds from the thumb to the pitch, and how high it goes */
const AIR = 1.55, TOP = 3.3, HAND = 1.18;
/** height and turn of the coin `t` seconds after it leaves the thumb; it comes to rest with the called face up. Radians, a whole number of turns for heads */
export function coinAt(t: number, side: Side): { y: number; a: number; still: boolean } {
  const rest = .004, g = 8 * (TOP - HAND) / AIR ** 2, up = Math.sqrt(2 * g * (TOP - HAND)), fall = (up + Math.sqrt(up * up + 2 * g * (HAND - rest))) / g, end = Math.PI * (side === 'Heads' ? 14 : 15), hop = .34, T = fall + hop, u = clamp(t / T, 0, 1);
  const y = t <= 0 ? HAND : t < fall ? HAND + up * t - g * t * t / 2 : t < T ? rest + .10 * 4 * ((t - fall) / hop) * (1 - (t - fall) / hop) : rest; return { y: Math.max(rest, y), a: end * u, still: t >= T };
}
/** the side that did not call decides like a captain would: spinners' pitches are batted on first, green ones are bowled on */
export const theirChoice = (v: VenueInfo, r: number) => (r < (v.pitch === 'Green' ? .3 : v.pitch === 'Dry' ? .7 : .5) ? 1 : 0);
export const pitchTip = (v: VenueInfo) => ({ Green: 'The green pitch helps fast bowlers early on.', Dry: 'The dry pitch will turn more and more for the spinners.' }[v.pitch] ?? 'A true pitch. Runs on the board count here.');

const up = ctlFrom({ pel: [0, .97, 0], sp: [-2, 0, 0], hd: [2, 0, 0], hl: [.25, .88, .04], hr: [-.25, .88, .04], el: [.5, -.1, -.85], er: [-.5, -.1, -.85], fl: [.12, 0, .03, 9, 0], fr: [-.12, 0, 0, -9, 0], gl: .5, gr: .5 });
const c = (k: [number, Partial<Ctl>][]) => new Clip(k, up), REST = c([[0, {}]]), BEHIND = c([[0, { hl: [.09, .92, -.20], hr: [-.09, .92, -.20], el: [.8, -.1, -.6], er: [-.8, -.1, -.6] }]]);
/** the coin sits on the thumb, then off it goes and the eyes follow it. It leaves at .62 */
const LEAVE = .62, FLIP = c([[0, {}], [.32, { pel: [0, .95, 0], hr: [-.13, 1.00, .36], er: [-.5, -.85, -.1], gr: .85, hd: [16, 0, 0] }], [.50, { pel: [0, .93, 0], hr: [-.13, .97, .36], er: [-.5, -.85, -.1], gr: .85, hd: [16, 0, 0] }], [LEAVE, { pel: [0, .975, 0], hr: [-.13, 1.16, .38], er: [-.5, -.85, -.1], gr: .6, hd: [0, 0, 0] }], [.95, { hr: [-.14, 1.20, .36], er: [-.5, -.85, -.1], gr: .4, hd: [-30, 0, 0] }], [1.6, { hr: [-.22, 1.0, .20], hd: [-12, 0, 0] }], [2.1, { hd: [22, 0, 0] }], [4, { hd: [22, 0, 0] }]]);
/** a word with the other captain: open hands, small nods */
const TALK = c([[0, {}], [.5, { hr: [-.22, 1.10, .30], er: [-.6, -.7, -.2], gr: .25, hd: [3, 5, 0] }], [.9, { hr: [-.27, 1.04, .30], gr: .2, hd: [-2, 4, 0] }], [1.4, { hr: [-.20, 1.12, .32], er: [-.6, -.7, -.2], gr: .25, hd: [4, 6, 0] }], [2.0, {}]]);

/** a coin with a helmet on one side and the stumps on the other */
function coinMesh() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const x = cv.getContext('2d')!; for (let i = 0; i < 2; i++) {
    x.save(); x.translate(i * 256 + 128, 128); const g = x.createRadialGradient(-38, -44, 8, 0, 0, 128); g.addColorStop(0, '#fbe9b4'); g.addColorStop(.6, '#d9ab45'); g.addColorStop(1, '#9d7424'); x.fillStyle = g; x.fillRect(-128, -128, 256, 256); x.lineWidth = 7; x.strokeStyle = '#7d5a18'; x.beginPath(); x.arc(0, 0, 108, 0, 7); x.stroke(); x.fillStyle = x.strokeStyle = '#5f430e'; x.lineCap = 'round'; x.lineJoin = 'round';
    if (!i) { x.beginPath(); x.arc(-4, -18, 48, Math.PI, 0); x.lineTo(74, -14); x.lineTo(74, -4); x.lineTo(-52, -4); x.closePath(); x.fill(); x.lineWidth = 6; for (const y of [10, 26, 42]) { x.beginPath(); x.moveTo(-14, y); x.lineTo(48 - (y - 10) * .3, y); x.stroke(); } x.beginPath(); x.moveTo(48, 0); x.lineTo(36, 48); x.moveTo(-34, 0); x.lineTo(-14, 48); x.stroke(); }
    else { x.lineWidth = 13; for (const q of [-32, 0, 32]) { x.beginPath(); x.moveTo(q, -44); x.lineTo(q, 48); x.stroke(); } x.lineWidth = 9; x.beginPath(); x.moveTo(-34, -56); x.lineTo(-4, -56); x.moveTo(4, -56); x.lineTo(34, -56); x.stroke(); }
    x.font = '850 24px "Archivo Variable", Arial'; x.textAlign = 'center'; x.fillText(i ? 'TAILS' : 'HEADS', 0, 80); x.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const R = .05, h = .0035, m = new THREE.MeshStandardMaterial({ map: t, metalness: .55, roughness: .34 }), rim = new THREE.MeshStandardMaterial({ color: '#c79a3a', metalness: .8, roughness: .3 }), g = new THREE.Group();
  const face = (down: boolean) => { const q = new THREE.CircleGeometry(R, 40), uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * .5 + (down ? .5 : 0)); q.rotateX(down ? Math.PI / 2 : -Math.PI / 2); q.translate(0, down ? -h : h, 0); return new THREE.Mesh(q, m); };
  const e = new THREE.Mesh(new THREE.CylinderGeometry(R, R, h * 2, 40, 1, true), rim); e.castShadow = true; g.add(face(false), face(true), e); return g;
}
/** the cup on its stand, turned on a lathe */
function cupMesh(a: string, b: string) {
  const g = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: '#f0bd52', metalness: .62, roughness: .26, envMapIntensity: 1.8 }), dark = new THREE.MeshStandardMaterial({ color: '#14181d', roughness: .45 }), v = (p: number[][]) => p.map(([x, y]) => new THREE.Vector2(x, y));
  const lathe = (p: number[][], m: THREE.Material) => { const q = new THREE.Mesh(new THREE.LatheGeometry(v(p), 40), m); q.castShadow = true; g.add(q); return q; };
  lathe([[0, 1.0], [.105, 1.0], [.105, 1.035], [.085, 1.055], [.085, 1.085], [0, 1.085]], dark); lathe([[0, 1.085], [.062, 1.088], [.05, 1.11], [.017, 1.14], [.014, 1.19], [.026, 1.205], [.014, 1.222], [.03, 1.25], [.074, 1.30], [.096, 1.37], [.104, 1.45], [.109, 1.455], [.105, 1.462], [.098, 1.45], [.088, 1.37], [.066, 1.305], [0, 1.27]], gold); gold.side = THREE.DoubleSide;
  for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.TorusGeometry(.052, .0075, 10, 28, Math.PI * 1.25), gold); q.position.set(s * .098, 1.375, 0); q.rotation.set(0, 0, s > 0 ? -Math.PI * .62 : Math.PI * .37); q.castShadow = true; g.add(q); }
  // ribbons in both sides' colours
  for (const [s, col] of [[-1, a], [1, b]] as const) { const q = new THREE.Mesh(new THREE.PlaneGeometry(.022, .15, 1, 6), new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: .6 })), p = q.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getY(i) * 34) * .007); q.geometry.computeVertexNormals(); q.position.set(s * .112, 1.26, .012); q.rotation.z = s * .12; g.add(q); }
  const pl = new THREE.Mesh(new THREE.BoxGeometry(.36, 1.0, .36), dark); pl.position.y = .5; pl.castShadow = pl.receiveShadow = true; g.add(pl); for (const [y, h] of [[.985, .03], [.02, .04]]) { const q = new THREE.Mesh(new THREE.BoxGeometry(.385, h, .385), gold); q.position.y = y; g.add(q); }
  return g;
}

export class Prelude {
  /** nothing moves until the picture is up */ hold = false; private t = 0; private cut = -1; private actors: Actor[] = []; private sides: Actor[][] = []; private caps: [Actor, Actor]; private ump: Actor; private prints: THREE.CanvasTexture[]; private coin = coinMesh(); private cup: THREE.Group; private shade = new ContactShadows(24); private pyro = new Pyro(); private rng = new Rng((Math.random() * 1e9) | 0);
  private root = el('div', 'pre'); private card = el('div', 'precard'); private panel = el('div', 'tosscard'); private msg = el('p', 'call'); private acts = el('div', 'pick'); private tip = el('p', 'tip'); private side: Side | null = null; private called: Side = 'Heads'; private flip = -1; private told = false; private off = false; private step = 0; private keys: AbortController = new AbortController(); private excite = .3; private hands: Handshake | null = null;
  constructor(private E: Engine, private A: PlayerAssets, private stadium: Stadium, private crowd: Crowd, private snd: Sound, host: HTMLElement, private S: PreludeSetup) {
    this.prints = S.teams.map(printAtlas); this.cup = cupMesh(S.teams[0].ink, S.teams[1].ink); const T = S.teams;
    // five of each side, the captain in front
    T.forEach((team, k) => { const cap = Math.max(0, team.players.findIndex((p) => p.name === team.captain)), five = [cap, ...team.players.map((_, i) => i).filter((i) => i !== cap)].slice(0, 5); this.sides.push(five.map((i, n) => this.spawn(k, i, n === 0))); });
    this.caps = [this.sides[0][0], this.sides[1][0]]; const u = new Character(A, { look: T[0].players[2].look, outfit: { gear: 'hat' }, kit: UMP_KIT, print: null, cell: [0, 0, 0, 0], front: [0, 0, 0, 0], skin: skinMaterial }); this.ump = new Actor(u, A.motion); this.ump.rest = UMPIRE.stand; this.actors.push(this.ump); E.scene.add(u.mesh, this.cup, this.coin, this.shade.mesh, this.pyro.points); this.coin.visible = false;
    crowd.setTeams(T[0].kit.primary, T[0].kit.accent, T[1].kit.primary, T[1].kit.accent); this.panel.append(this.msg, this.acts, this.tip); this.panel.hidden = true; const skip = btn('Skip <kbd>Space</kbd>', () => this.skip(), 'skip'); this.root.append(this.card, this.panel, skip); host.append(this.root);
    addEventListener('keydown', (e) => { if (e.repeat) return; if (e.code === 'Space' && this.cut < 4) { e.preventDefault(); this.skip(); return; } const b = [...this.acts.querySelectorAll<HTMLButtonElement>('button[data-key]')].find((x) => x.dataset.key === e.code); if (b) { e.preventDefault(); b.click(); } }, { signal: this.keys.signal });
    this.screen(); this.show(S.clip ? 0 : 4);
  }
  /** both names on the big screens */
  private screen() { const x = this.stadium.screenCtx; this.S.teams.forEach((T, i) => { x.fillStyle = T.kit.primary; x.fillRect(i * 256, 0, 256, 256); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = 10; x.font = '900 104px "Archivo Variable", Arial'; x.strokeText(T.short, 128 + i * 256, 104, 220); x.fillText(T.short, 128 + i * 256, 104, 220); }); x.fillStyle = 'rgba(0,0,0,.75)'; x.fillRect(0, 186, 512, 70); x.fillStyle = '#fff'; x.font = '700 34px "Archivo Variable", Arial'; x.fillText(this.S.venue.name, 256, 222, 480); this.stadium.screenTex.needsUpdate = true; }
  private spawn(team: number, i: number, cap: boolean) {
    const T = this.S.teams[team], p = T.players[i], ch = new Character(this.A, { look: p.look, outfit: { gear: cap ? 'cap' : capped(i) }, kit: T.kit, print: this.prints[team], cell: [(i % 4) / 4, Math.floor(i / 4) / 3, .25, 1 / 3], front: [.75, 2 / 3, .25, 1 / 3], skin: skinMaterial }), a = new Actor(ch, this.A.motion); a.info = i; a.phase = this.rng.next(); a.rest = REST; this.E.scene.add(ch.mesh); this.actors.push(a); return a;
  }
  /** Space or the button: straight to the toss */
  skip() { if (this.cut < 4) this.show(4); }
  get tossing() { return this.cut === 4; }
  private title(big: string, small: string, color = '', on = '#fff') { this.card.className = 'precard'; this.card.replaceChildren(el('b', '', big), el('span', '', small)); this.card.style.setProperty('--c', color || '#11161c'); this.card.style.setProperty('--on', on); void this.card.offsetWidth; this.card.classList.add('in'); }
  private show(n: number) {
    this.cut = n; this.t = CUTS[n]; this.step = 0; const S = this.S, [me, them] = S.teams, far = () => this.actors.forEach((a, i) => { a.stopAct(0); a.place(30 + i * 2, 40, 0); });
    this.cup.position.set(0, 0, 0); this.cup.visible = n >= 3; this.root.classList.toggle('toss', n === 4);
    if (n === 0) { far(); this.title(S.venue.name, `${me.name} v ${them.name}, ${S.overs} overs ${S.night ? 'under lights' : 'in the afternoon'}`); this.snd.drums(13.5); this.excite = .35; }
    if (n === 1 || n === 2) {
      far(); const s = n === 1 ? 1 : -1, five = this.sides[n - 1], T = S.teams[n - 1]; five.forEach((a, i) => { const x = i ? ((i - 1) % 2 ? 1 : -1) * (.62 + .1 * i) : 0, z = -59 - (i ? 1.25 + Math.floor((i - 1) / 2) * 1.6 : 0); a.place(x + s * 1.5, z, 0); a.goto(x + s * 1.5, z + 40, 2.35, .3); a.speed = 2.35; a.vel = [0, 0, 2.35]; a.look = [s * 8, 9, 70]; a.lookW = i ? .3 : .5; a.update(.01); a.update(.4); });
      this.title(T.name, `Captain ${T.captain}`, T.ink, T.on); this.pyro.fire(Math.PI, T.ink, 2.2); this.excite = n === 1 ? .95 : .7; if (n === 1) this.snd.boundary(true, true); else this.snd.boundary(false, true);
    }
    if (n === 3) { far(); this.title('Winner takes this', `${S.overs} overs a side`); this.line(); this.excite = .5; }
    if (n === 4) {
      this.card.classList.remove('in'); far(); this.cup.position.set(1.95, 0, -1.7); const [a, b] = this.caps; a.place(-.80, .25, 0); b.place(.80, .25, 0); a.yaw = a.yawT = .95; b.yaw = b.yawT = -.95; a.rest = b.rest = REST; this.ump.place(0, -.42, 0); for (const q of [a, b]) { q.look = [0, 1.45, -.2]; q.lookW = .8; } this.ump.look = null;
      this.sides.forEach((five, k) => five.slice(1).forEach((q, i) => { const s = k ? 1 : -1; q.place(s * (2.9 + i * .62), -4.6 - i * .5, 0); q.yaw = q.yawT = -s * .5; q.rest = i % 2 ? BEHIND : REST; q.look = [0, 1.2, 0]; q.lookW = .6; }));
      for (const q of this.actors) { q.update(.01); q.update(.3); } this.excite = .32; b.act('talk', TALK, { t: .1 }); this.panel.hidden = false; this.tip.textContent = pitchTip(S.venue); this.ask();
    }
  }
  /** both sides stand facing the cup */
  private line() { this.sides.forEach((five, k) => five.forEach((a, i) => { const s = k ? 1 : -1; a.place(s * (1.25 + i * .66), -1.5 - i * .14, 0); a.yaw = a.yawT = -s * .5; a.rest = i % 2 ? BEHIND : REST; a.look = [0, 1.4, 0]; a.lookW = .5; a.update(.01); a.update(.3); })); this.ump.place(26, 40, 0); }
  private buttons(...b: [string, string, () => void, string][]) { this.acts.replaceChildren(...b.map(([t, key, f, cls]) => { const q = btn(`${t} <kbd>${key.replace('Key', '')}</kbd>`, f, `go ${cls}`); q.dataset.key = key; return q; })); }
  private ask() { this.msg.textContent = `${this.S.teams[0].captain}, your call`; this.buttons(['Heads', 'KeyH', () => this.call('Heads'), ''], ['Tails', 'KeyT', () => this.call('Tails'), 'alt']); }
  /** the user has called: up it goes */
  call(s: Side, land?: Side) { if (this.flip >= 0) return; this.called = s; this.side = land ?? (this.rng.next() < .5 ? 'Heads' : 'Tails'); this.flip = 0; this.told = false; this.acts.replaceChildren(); this.msg.textContent = `${s} is the call`; this.ump.act('flip', FLIP, { hold: true }, .12); this.caps[1].stopAct(.2); }
  private tell() {
    this.told = true; const S = this.S, won = this.side === this.called, [me, them] = this.caps; if (won) { this.msg.textContent = `It is ${this.side!.toLowerCase()}. You have won the toss`; this.buttons(['Bat first', 'KeyB', () => this.go(0), ''], ['Bowl first', 'KeyF', () => this.go(1), 'alt']); this.excite = .9; this.snd.boundary(false, true); }
    else { const bat = theirChoice(S.venue, this.rng.next()); this.msg.textContent = `It is ${this.side!.toLowerCase()}. ${S.teams[1].name} won it and will ${bat ? 'bat' : 'bowl'}`; this.buttons(['Take the field', 'Space', () => this.go(bat), '']); if (!bat) this.acts.firstElementChild!.innerHTML = 'Pad up <kbd>Space</kbd>'; this.excite = .55; this.snd.crowdOoh(.7); }
    // hands are shaken, and the winner tells the umpire
    me.place(-.60, .10, 0); them.place(.60, .10, 0); this.hands = new Handshake(me, them, .22); this.ump.stopAct(0); this.ump.place(-1.55, -.95, .5); const w = this.sides[won ? 0 : 1]; w.slice(1).forEach((a, i) => a.act('joy', JOY.clap, { t: i * .13 }, .2)); this.step = 1;
  }
  private go(bat: number) { if (this.off) return; this.off = true; this.acts.replaceChildren(); this.S.start(bat); }
  update(dt: number) {
    this.t += dt; const E = this.E, cam = E.cam, t = this.t, n = this.cut; if (n < 4 && t >= CUTS[n + 1]) { this.show(n + 1); this.update(0); return; }
    if (this.flip >= 0) { const was = this.flip; this.flip += dt; if (was < LEAVE && this.flip >= LEAVE) this.snd.coin(); if (this.flip > LEAVE + 2.0 && was <= LEAVE + 2.0) this.msg.textContent = this.side!; if (!this.told && this.flip > LEAVE + 3.1) this.tell(); }
    this.hands?.update(dt); for (const a of this.actors) a.update(dt);
    // ---- the camera
    const u = t - CUTS[n], tall = clamp(1.6 / (innerWidth / innerHeight), 1, 2.1), q = (a: number, b: number, s: number) => a + (b - a) * smooth(0, 1, clamp(u / s, 0, 1)); let p: V3, l: V3, fov: number, F = 20, A = 0, air = n === 4 && this.flip >= LEAVE && !this.told; const f = this.flip - LEAVE, k = coinAt(f, this.side ?? 'Heads');
    if (n === 0) { const a = 2.3 + u * .16, R = q(74, 46, 4.4); p = [Math.sin(a) * R, q(33, 13, 4.2), Math.cos(a) * R]; l = [0, q(4, 1, 4), 0]; fov = 46; }
    else if (n < 3) { const s = n === 1 ? 1 : -1, z = this.sides[n - 1][0].pos[2]; p = [s * (1.5 + .9 - u * .22), .78 + u * .14, z + 5.6 - u * .12]; l = [s * 1.5 - s * .1, 1.30, z - .8]; fov = 36; F = 5.6; A = .3; }
    else if (n === 3) { const a = -.55 + u * .34; p = [Math.sin(a) * q(2.3, 1.75, 2.8), q(1.12, 1.42, 2.8), Math.cos(a) * q(2.3, 1.75, 2.8)]; l = [0, 1.24, 0]; fov = 27; F = 1.9; A = .55; }
    else if (air && f < 1.5) { const e = smooth(0, .35, f); p = [.25, 1.25, 4.2 - 1.5 * e]; l = [-.13, 1.25 + (k.y - 1.25) * e, .1]; fov = 34 - 14 * e; F = 2.7; A = .4 * e; }
    else if (air) { const e = smooth(1.5, 2.6, f); p = [-.13, .85 - .30 * e, .92 - .16 * e]; l = [-.13, .02, .43]; fov = 25; F = .7; A = .25; }
    else if (this.step) { const e = smooth(.1, 1.1, this.flip - LEAVE - 3.1); p = [.30 - .12 * e, 1.40, 4.1 - 1.1 * e]; l = [0, 1.20, 0]; fov = 30; F = 4.0 - 1.1 * e; A = .35; }
    else { const w = Math.min(u, 9); p = [.55 - w * .05, 1.5, 5.4 - w * .08]; l = [.06, 1.14, 0]; fov = 32; F = 5.2; A = .3; }
    if (cam.view?.enabled) cam.clearViewOffset(); cam.position.set(...p); cam.lookAt(...l); fov = Math.min(74, fov * (n === 4 && !(air && f > 1.5) ? tall ** .8 : tall ** .5)); if (Math.abs(cam.fov - fov) > .001) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); E.focus.dist = F; E.focus.amount = A;
    // ---- the coin: on the thumb, in the air, on the pitch
    this.coin.visible = n === 4 && this.flip > .2; if (this.coin.visible) { if (f < 0) { const o: V3 = [0, 0, 0]; this.ump.ch.palm(o, true); this.coin.position.set(o[0], o[1] + .05, o[2]); this.coin.rotation.set(0, 0, 0); } else { const e = clamp(f / 1.6, 0, 1); this.coin.position.set(-.13, k.y, -.04 + .47 * e); this.coin.rotation.set(k.a, 0, 0); } this.coin.scale.setScalar(air && f < 1.5 ? 1.5 : 1); }
    // ---- light, crowd, contact
    const c = n === 0 ? [0, 0, 40] : n < 3 ? [p[0], this.sides[n - 1][0].pos[2] - 1.5, 6] : air && f > 1.5 ? [-.1, .4, 3] : [0, -1, 6]; E.aimShadows(c[0], c[1], c[2]); const bias = QUALITY[E.q].lod; this.shade.begin(); for (const a of this.actors) { a.ch.autoLod(cam, bias); a.ch.mesh.visible = n > 0; if (n) for (const o of [-.1, .1]) this.shade.add(a.pos[0] + Math.cos(a.yaw) * o, a.pos[2] - Math.sin(a.yaw) * o, .10, .17, a.yaw, .5); } if (this.cup.visible) this.shade.add(this.cup.position.x, this.cup.position.z, .27, .27, 0, .75); this.shade.end();
    this.excite += (.28 - this.excite) * Math.min(1, dt * .28); const U = this.crowd.u; U.uT.value += dt; U.uEx.value = this.excite; this.stadium.update(U.uT.value); this.snd.crowd(this.excite); this.pyro.update(dt);
  }
  dispose() {
    this.keys.abort(); this.root.remove(); const S = this.E.scene; for (const a of this.actors) { S.remove(a.ch.mesh); a.ch.dispose(); } S.remove(this.cup, this.coin, this.shade.mesh); this.pyro.dispose(); this.shade.dispose(); this.prints.forEach((t) => t.dispose()); for (const g of [this.cup, this.coin]) g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); const q = m.material as THREE.MeshStandardMaterial; q.map?.dispose(); q.dispose(); });
  }
}
