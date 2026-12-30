import './ui/style.css';
import * as THREE from 'three';
import { Engine, Quality, QUALITY } from './core/engine';
import { Sound } from './core/audio';
import { Input } from './core/input';
import { count } from './core/count';
import { bakeCrowdAtlas, Crowd } from './world/crowd';
import { buildField, Grass, setMow, tex, VENUE, Wicket } from './world/field';
import { Stadium } from './world/stadium';
import { PlayerAssets } from './players/assets';
import { Game, Hud, MatchSetup } from './match/game';
import { Prelude } from './match/prelude';
import { Team, TEAMS, teamById, VENUES, fieldProblem, setEleven, SOIL, venueOf } from './match/teams';
import { MatchHud } from './ui/hud'; import { onUiClick } from './ui/dom'; import { pauseMenu, type Page } from './ui/pause';
import { CareerRecord, Menu, Options } from './ui/menu';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!, ui = document.querySelector<HTMLElement>('#ui')!, boot = document.querySelector<HTMLElement>('#boot')!;
const params = new URLSearchParams(location.search);
const progress = (v: number, t?: string) => { boot.style.setProperty('--p', v.toFixed(3)); boot.querySelector('em')!.textContent = String(Math.round(v * 100)); if (t) boot.querySelector('span')!.textContent = t; };
/** cover the screen again, or let the ball rush past the camera to reveal the game */
const openBoot = (t: string) => { boot.classList.remove('off', 'go'); progress(.1, t); };
const closeBoot = async () => { progress(1); await new Promise((r) => setTimeout(r, 350)); boot.classList.add('go'); await new Promise((r) => setTimeout(r, 480)); boot.classList.add('off'); };
const fail = (t: string) => { boot.classList.remove('off', 'go'); boot.classList.add('bad'); boot.querySelector('span')!.textContent = t; };

/** a sensible first guess; the player can change it and resolution adapts on its own */
function guessQuality(gl: WebGL2RenderingContext | null): Quality {
  if (!gl) return 'low'; const x = gl.getExtension('WEBGL_debug_renderer_info'), name = x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : ''; if (matchMedia('(pointer: coarse)').matches || /Mali|Adreno|PowerVR|SwiftShader|llvmpipe/i.test(name)) return 'low'; return /NVIDIA|GeForce|RTX|Radeon (RX|Pro)|Apple M\d/i.test(name) ? 'high' : 'medium';
}
const KEY = 'cover-drive.options', RECORD = 'cover-drive.record';
function loadOptions(q: Quality): Options {
  const d: Options = { me: 'PAK', them: 'IND', picked: false, overs: 5, difficulty: 'normal', night: true, venue: VENUES[0].id, quality: q, volume: .8, music: true, ball: true, steps: true, crowd: true, calls: true, autoRun: false, replays: true, guide: true, intro: true, reviews: 2, pitch: 'own' };
  try { Object.assign(d, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* private mode or bad data: use defaults */ } if (!d.picked && d.me === 'IND' && d.them === 'AUS') { d.me = 'PAK'; d.them = 'IND'; } if (!TEAMS.some((t) => t.id === d.me)) d.me = 'PAK'; if (!TEAMS.some((t) => t.id === d.them) || d.them === d.me) d.them = TEAMS.find((t) => t.id !== d.me)!.id; if (!(d.quality in QUALITY)) d.quality = q; if (!VENUES.some((v) => v.id === d.venue)) d.venue = VENUES[0].id; for (const t of TEAMS) setEleven(t, d.elevens?.[t.id]); if (d.field && (d.field.length !== 9 || fieldProblem(d.field, false))) d.field = undefined; return d;
}
const FILMS = [['PAK', 'IND'], ['AUS', 'PAK'], ['IND', 'PAK'], ['PAK', 'AUS']] as const;
const ADS = [{ text: 'KESTREL BATS', bg: '#c8202c', fg: '#fff' }, { text: 'NORTHLINE BANK', bg: '#0a3a7a', fg: '#fff' }, { text: 'ORIVO MOBILE', bg: '#f2b705', fg: '#111' }, { text: 'HALDEN TYRES', bg: '#101214', fg: '#ff7a1a' }, { text: 'MERIDIAN AIR', bg: '#e9edf0', fg: '#0a3a7a' }, { text: 'TALLOW TEA', bg: '#0c6b3d', fg: '#f6efd9' }];

class App {
  opts: Options; record: CareerRecord = { played: 0, won: 0, best: '', bestRuns: -1 }; E: Engine; A = new PlayerAssets(); snd = new Sound(); input: Input; stadium!: Stadium; crowd!: Crowd; grass: Grass | null = null; wickets!: [Wicket, Wicket]; game: Game | null = null; pre: Prelude | null = null; hud: MatchHud | null = null; menu: Menu | null = null; private last = 0; private venueKey = ''; private skies = new Map<string, THREE.Texture>(); private atlas!: THREE.Texture; private paused = false; private time = 0;
  constructor() {
    const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) throw new Error('This browser does not support WebGL 2.'); const q = guessQuality(probe); probe.getExtension('WEBGL_lose_context')?.loseContext(); this.opts = loadOptions(q); const fq = params.get('q') as Quality | null; if (fq && fq in QUALITY) this.opts.quality = fq;
    this.E = new Engine(canvas, this.opts.quality); this.input = new Input(canvas); this.input.onPause = () => this.pause(!this.paused); this.input.onCard = () => this.pause(!this.paused, 'card'); this.snd.volume = this.opts.volume; this.sounds(); onUiClick((strong) => { this.snd.unlock(); if (strong) this.snd.confirm(); else this.snd.tick(); }); this.input.onGuide = () => this.toggleGuide(); try { Object.assign(this.record, JSON.parse(localStorage.getItem(RECORD) ?? '{}')); } catch { /* start fresh */ } const un = () => this.snd.unlock(); addEventListener('pointerdown', un); addEventListener('keydown', un);
    addEventListener('resize', () => this.E.resize()); document.addEventListener('visibilitychange', () => { this.last = 0; if (document.hidden) { this.snd.suspend(true); if (this.hud && this.game!.phase !== 'done') this.pause(true); } else if (!this.paused) this.snd.suspend(false); }); canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('The graphics driver was reset. Reload the page to continue.'); });
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !this.input.pad) this.input.touchUi(ui); if (this.input.pad) this.input.pad.style.display = this.game ? '' : 'none'; }, true);
  }
  async load() {
    progress(.05); await document.fonts.load('800 40px "Archivo Variable"'); await this.A.loadShared(); progress(.3, 'Rolling the pitch'); const crowdLooks = ['a', 'b', 'd', 'f']; await Promise.all(crowdLooks.map((l) => this.A.loadLook(l))); progress(.55); this.atlas = bakeCrowdAtlas(this.E.R, this.A, crowdLooks); const Q = QUALITY[this.opts.quality];
    this.E.scene.add(await buildField(Q.aniso)); if (Q.grass) { this.grass = new Grass(Q.grass); this.E.scene.add(this.grass.mesh); } const st = stumpTexture(); this.wickets = [new Wicket(10.06, st), new Wicket(-10.06, st)]; this.E.scene.add(this.wickets[0].group, this.wickets[1].group); progress(.7, 'Opening the gates'); await this.setVenue(); progress(.9); await this.toMenu(); this.tick(1 / 60); progress(1);
  }
  /** seats, sky and lights for the chosen ground and time of day */
  async setVenue() {
    const o = this.opts, v = venueOf(o.venue, o.pitch), Q = QUALITY[o.quality]; if (this.venueKey !== `${v.id}|${o.quality}`) { if (this.stadium) { this.E.scene.remove(this.stadium.group, this.crowd.mesh, this.crowd.seats); this.stadium.dispose(); this.crowd.mesh.geometry.dispose(); this.crowd.seats.geometry.dispose(); this.crowd.seats.dispose(); (this.crowd.mesh.material as THREE.Material).dispose(); (this.crowd.seats.material as THREE.Material).dispose(); } this.stadium = new Stadium(); await this.stadium.build(ADS, ...v.seats); this.crowd = new Crowd(); this.crowd.build(this.atlas, Q.crowd, ...v.seats); this.E.scene.add(this.stadium.group, this.crowd.mesh, this.crowd.seats); this.venueKey = `${v.id}|${o.quality}`; }
    setMow(v.mow); VENUE.uSoil.value.fromArray(SOIL[v.pitch]); const f = o.night ? 'sky_dusk.webp' : 'sky_day.webp'; if (!this.skies.has(f)) this.skies.set(f, await tex(f, true, 1)); this.stadium.setNight(o.night); this.E.setSky(this.skies.get(f)!, o.night, this.stadium.lamps); this.crowd.u.uL.value.setScalar(o.night ? .46 : .8); const a = teamById(o.me).kit, b = teamById(o.them).kit; this.crowd.setTeams(a.primary, a.accent, b.primary, b.accent);
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.opts)); } catch { /* storage unavailable */ } }

  // --- menu with a batter from the chosen side
  async toMenu() { this.menu?.dispose(); this.endMatch(); document.body.classList.remove('playing'); this.menu = new Menu(ui, this); this.wickets.forEach((w) => w.reset()); this.crowd.u.uEx.value = .12; this.snd.setMusic(true); await this.showTeams(); }
  private showing = 0;
  private cover = 0; inset(px: number) { this.cover = px; }
  light() { void this.setVenue(); }
  /** hand the sound switches to the mixer */
  sounds() { const { music, ball, steps, crowd, calls } = this.opts; this.snd.mix = { music, ball, steps, crowd, calls }; }
  toggleGuide() { this.opts.guide = !this.opts.guide; this.save(); if (this.hud) this.hud.guideOn = this.opts.guide; }
  /** the opening titles: real computer-played cricket filmed by the cinematic cameras. Until the player has chosen sides it moves between
   * Pakistan's meetings with India and Australia; afterwards it shows the chosen match. */
  private film = 0;
  async showTeams() {
    const n = ++this.showing, k = this.film++, reel = this.opts.picked ? (k % 2 ? [this.opts.them, this.opts.me] : [this.opts.me, this.opts.them]) : FILMS[k % FILMS.length], teams: [Team, Team] = [teamById(reel[0]), teamById(reel[1])], view = this.E.R.domElement.style, looks = new Set(teams.flatMap((t) => [...t.looks])); if (this.game) { view.opacity = '0'; await new Promise((r) => setTimeout(r, 420)); } if (n !== this.showing) return; await Promise.all([...looks].map((l) => this.A.loadLook(l))); if (n !== this.showing || this.hud) return;
    this.game?.dispose(); this.crowd.setTeams(teams[0].kit.primary, teams[0].kit.accent, teams[1].kit.primary, teams[1].kit.accent); const again = () => { if (n === this.showing && !this.hud) void this.showTeams(); };
    this.game = new Game(this.E, this.A, this.stadium, this.crowd, this.wickets, this.snd, silentHud(again), { overs: 20, difficulty: 'hard', teams, user: -1, batFirst: 0, autoRun: true, replays: false, surface: VENUES.find((v) => v.id === this.opts.venue)!.surface }); this.game.rig.cine = true; this.game.reel(k * 4, 4, again); this.game.start(); this.game.update(.016); this.A.retain(looks); requestAnimationFrame(() => { view.opacity = ''; });
  }
  quality(q: Quality) { this.E.setQuality(q); const Q = QUALITY[q]; if (this.grass) { this.E.scene.remove(this.grass.mesh); this.grass.mesh.geometry.dispose(); this.grass.mesh.dispose(); (this.grass.mesh.material as THREE.Material).dispose(); this.grass = null; } if (Q.grass) { this.grass = new Grass(Q.grass); this.E.scene.add(this.grass.mesh); } void this.setVenue(); }
  volume(v: number) { this.snd.setVolume(v); }

  // --- before the match: a short clip that can be skipped, then the toss in the middle
  toss(clip = this.opts.intro) { void this.prelude(clip).catch((e) => { console.error(e); this.play(Math.random() < .5 ? 0 : 1); }); }
  async prelude(clip: boolean) {
    this.E.R.domElement.style.opacity = ''; openBoot('Teams are getting ready'); await new Promise((r) => setTimeout(r, 60)); this.menu?.dispose(); this.menu = null; this.endMatch(); this.showing++; const o = this.opts, teams: [Team, Team] = [teamById(o.me), teamById(o.them)], looks = new Set(teams.flatMap((t) => [...t.looks])); this.A.retain(looks); await Promise.all([...looks].map((l) => this.A.loadLook(l))); progress(.6); await this.setVenue(); this.wickets.forEach((w) => w.reset()); this.snd.setMusic(false);
    const pre = (this.pre = new Prelude(this.E, this.A, this.stadium, this.crowd, this.snd, ui, { teams, venue: venueOf(o.venue, o.pitch), overs: o.overs, night: o.night, clip, start: (bat) => this.play(bat) })); pre.hold = true; pre.update(.016); progress(.9); try { await this.E.R.compileAsync(this.E.scene, this.E.cam); } catch { /* driver without parallel compile */ } await closeBoot(); pre.hold = false; this.last = 0;
  }
  // --- match
  play(batFirst: number) { void this.begin(batFirst).catch((e) => { console.error(e); fail('The match could not start. Reload the page to try again.'); }); }
  async begin(batFirst: number, demo = false, superOver = false) {
    this.E.R.domElement.style.opacity = '';
    if (!demo) count('match'); openBoot('Players are walking out'); await new Promise((r) => setTimeout(r, 60)); this.menu?.dispose(); this.menu = null; this.endMatch(); this.showing++; const o = this.opts, teams: [Team, Team] = [teamById(o.me), teamById(o.them)], looks = new Set(teams.flatMap((t) => [...t.looks])); this.A.retain(looks); await Promise.all([...looks].map((l) => this.A.loadLook(l))); progress(.7); await this.setVenue();
    const setup: MatchSetup = { overs: o.overs, difficulty: o.difficulty, teams, user: demo ? -1 : 0, batFirst, autoRun: o.autoRun, replays: o.replays, reviews: o.reviews, field: o.field, surface: venueOf(o.venue, o.pitch).surface, ...(superOver ? { overs: 1, wickets: 2 } : {}) }; this.snd.setMusic(false); const hud = (this.hud = new MatchHud(ui)); hud.guideOn = o.guide; hud.touch = !!this.input.pad; hud.onGuide = () => this.toggleGuide(); hud.onResult = (w) => { if (demo) return; const R = this.record, i = g.match.inns.find((x) => x.team === 0)!; if (!superOver) R.played++; if (w === 0) R.won++; if (i.runs > R.bestRuns) { R.bestRuns = i.runs; R.best = `${i.runs}/${i.wkts}`; } try { localStorage.setItem(RECORD, JSON.stringify(R)); } catch { /* not saved */ } }; hud.pad.host = { aim: (d) => this.input.wheelAim(d), shift: (d) => { this.input.shift = d; this.input.push(); }, aiming: false }; hud.onField = (f) => { o.field = f; this.save(); }; hud.onPause = () => this.pause(true); hud.onReview = (yes) => { if (yes) this.game?.reviewKey(); else this.game?.skip(); }; hud.onQuit = () => void this.toMenu(); hud.onRematch = () => this.toss(false); /* whoever batted second goes first */ hud.onSuper = () => void this.begin(1 - g.match.first, false, true); const g = (this.game = new Game(this.E, this.A, this.stadium, this.crowd, this.wickets, this.snd, hud, setup)); hud.onCam = () => g.toggleCam(); this.input.game = g; this.input.enabled = true; document.body.classList.add('playing'); g.start(); g.update(.016); progress(.9); try { await this.E.R.compileAsync(this.E.scene, this.E.cam); } catch { /* driver without parallel compile */ } this.last = 0; g.paused = true; void closeBoot().then(() => { if (this.game === g && !this.paused) g.paused = false; }); if (this.input.pad) this.input.pad.style.display = '';
  }
  private endMatch() { this.pre?.dispose(); this.pre = null; this.E.pipRect = null; this.game?.dispose(); this.game = null; this.input.game = null; this.hud?.dispose(); this.hud = null; this.paused = false; this.snd.suspend(false); if (this.input.pad) this.input.pad.style.display = 'none'; }
  pause(on: boolean, page: Page = 'match') {
    const g = this.game, h = this.hud; if (!g || !h) return; if (h.closeField) { h.closeField(); return; } if (on === this.paused || (on && h.busy)) return; this.paused = g.paused = on; this.input.enabled = !on; this.snd.suspend(on); if (!on) { h.overlay(null); return; }
    h.overlay(pauseMenu(g, this, page, () => this.pause(false), () => void this.toMenu())); g.setup.autoRun = this.opts.autoRun;
  }
  frame = (now: number) => {
    requestAnimationFrame(this.frame); if (document.hidden || (!this.hud && !this.pre && now - this.last < (document.hasFocus() ? 0 : 90))) return; /* the titles slow down when another window is in use */ const dt = this.last ? Math.min(.1, (now - this.last) / 1000) : 1 / 60; this.last = now; this.tick(dt); if (this.hud && !this.paused) this.E.adapt(dt);
  };
  tick(dt: number) {
    this.time += dt; this.snd.pump(); if (this.pre && !this.pre.hold) this.pre.update(dt); const g = this.game; if (g) { g.rig.inset = this.hud ? 0 : this.cover; if (this.hud) { g.setup.autoRun = this.opts.autoRun; g.setup.replays = this.opts.replays; } g.update(dt); if (this.hud) { this.input.frame(); this.hud.guideOn = this.opts.guide; this.hud.touch = !!this.input.pad; this.hud.guide(g); } } this.grass?.update(this.E.cam, this.time); this.E.render(this.time);
  }
}
/** a match that nobody is scoring on screen */
function silentHud(done: () => void): Hud { const f = () => {}; return { setField: () => Promise.resolve(null), score: f, banner: f, moment: f, caption: f, speed: f, timing: f, bowling: f, meter: f, prompt: f, review: f, wave: f, replay: f, tech: f, powerplayOver: f, overEnd: f, pickBowler: (g) => Promise.resolve(g.match.bowlerOptions()[0]), inningsEnd: () => Promise.resolve(), finish: () => {}, result: () => setTimeout(done, 5000) }; }
function stumpTexture() { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d')!; x.fillStyle = '#f2efe6'; x.fillRect(0, 0, 64, 256); x.fillStyle = '#c8202c'; x.fillRect(0, 40, 64, 150); x.fillStyle = '#fff'; x.font = '800 40px "Archivo Variable", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; for (const X of [16, 48]) { x.save(); x.translate(X, 115); x.rotate(-Math.PI / 2); x.scale(1, .55); x.fillText('ORIVO', 0, 2); x.restore(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

try {
  const app = new App(); if (import.meta.env.DEV || params.has('debug')) (window as unknown as { app: App }).app = app; await app.load(); count('open'); if (params.has('demo')) await app.begin(0, true); else void closeBoot(); if (params.has('still') && app.game) app.game.paused = false; if (!params.has('still')) requestAnimationFrame(app.frame); (window as unknown as { ready: boolean }).ready = true;
} catch (e) { console.error(e); fail(e instanceof Error && /WebGL/.test(e.message) ? `${e.message} Try a current version of Chrome, Edge, Firefox or Safari.` : 'The game could not load. Check your connection and reload.'); }
