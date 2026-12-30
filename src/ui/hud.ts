// In-match graphics. Plain DOM, updated only when something changes.
import { ARROW, btn, el, FIELD_NAMES, ICON } from './dom';
import { MoodBar } from './pause';
import { fieldEditor } from './field';
import { RING, type FieldSet, type Team } from '../match/teams';
import { PLANS, type Game, type Hud, type ReviewView } from '../match/game'; import { RHYTHM, ZONE } from '../match/mood';
import { BatMeter, BowlArc } from './meters';
import { BatPad } from './batpad';
import type { TechView } from '../match/tech';
import { octant } from '../sim/shot';
import { oversText } from '../match/score';
import { isSpin, TYPES } from '../sim/delivery';
import { inks } from '../match/teams';
import { scorecard } from './card';

const AIMS: Record<string, string> = { none: '', N: 'straight', NE: 'through the covers', E: 'square on the right', SE: 'behind square, right', S: 'fine, behind you', SW: 'behind square, left', W: 'square on the left', NW: 'to the left of the bowler' };
const TELL: Record<string, string> = { Early: 'Early. Press a little later', Late: 'Late. Press a little sooner', 'Too early': 'Far too early', 'Too late': 'Far too late' };

/** black or white, whichever can be read on this colour */
const reads = (c: string) => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)); return r * .3 + g * .59 + b * .11 > 150 ? '#10161c' : '#fff'; };
/** the sound of the moment as it scrolls past: wood is a sharp spike, a pad a low lump, everything else only a murmur */
/** the microphone's trace: a murmur all the way, a hard crack for wood, a dull bump for pad or ground */
function drawWave(c: HTMLCanvasElement, w: NonNullable<TechView['wave']>) {
  const x = c.getContext('2d')!, W = c.width, H = c.height, M = H / 2, hiss = (n: number) => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); }; x.fillStyle = '#0a0e12'; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(255,255,255,.09)'; for (let i = 1; i < 20; i++) x.fillRect(Math.round(i * W / 20), 0, 1, i % 5 ? H * .12 : H); x.fillRect(0, M, W, 1);
  const end = Math.min(1, w.u) * W; for (let i = 0, n = 0; i < end; i += 3, n++) { const p = i / W, d = p - w.at, t = p - w.thud, wood = w.bat ? (d > -.004 ? Math.exp(-Math.max(0, d) * 30) : 0) : 0, pad = w.thud >= 0 && t > -.02 ? .46 * Math.exp(-(((t - .02) / .035) ** 2)) : 0, a = (.035 + .06 * hiss(n)) + wood * (.45 + .5 * hiss(n + 91)) + pad * (.55 + .45 * hiss(n + 47)); x.fillStyle = wood > .12 ? '#ff5b3d' : pad > .08 ? '#f2b13a' : '#cfe9d8'; const up = Math.min(.94, a * (.85 + .3 * hiss(n + 13))) * M, dn = Math.min(.94, a * (.85 + .3 * hiss(n + 29))) * M; x.fillRect(i, M - up, 2, up + dn); }
  const q = Math.round(w.now * W); x.fillStyle = '#fff'; x.fillRect(q - 1, 0, 3, H); x.beginPath(); x.moveTo(q - 8, 0); x.lineTo(q + 9, 0); x.lineTo(q + .5, 11); x.moveTo(q - 8, H); x.lineTo(q + 9, H); x.lineTo(q + .5, H - 11); x.fill();
}
const feel = (what: string, v: number, top: number) => `<u class="feel${v >= top ? ' top' : ''}" title="${what}"><i style="width:${Math.round(v * 100)}%"></i></u>`;
export class MatchHud implements Hud {
  root = el('div', 'hud'); private bug = el('div', 'bug'); private cap = el('div', 'caption'); private spd = el('div', 'speed'); private tim = el('div', 'timing'); private box = el('div', 'bowlbox'); private bat = new BatMeter(); private arc = new BowlArc(); pad = new BatPad(); private mood = new MoodBar(); private pr = el('div', 'prompt'); private rep = el('div', 'replaytag', 'Replay<small>Press space to skip</small>'); private timers = new Map<HTMLElement, number>(); private layer = el('div'); private guideBox = el('aside', 'guide'); private guideKey = ''; private coachBox = el('div', 'coach'); private coachKey = ''; private rev = el('div', 'review'); private radar = el('canvas', 'radar') as HTMLCanvasElement; private radarN = 0; onReview = (_yes: boolean) => {}; guideOn = true; private helpBtn: HTMLButtonElement;
  onPause = () => {}; onCam = () => {}; onGuide = () => {}; click = () => {}; onQuit = () => {}; onRematch = () => {}; onSuper = () => {}; touch = false;
  constructor(host: HTMLElement) {
    host.append(this.root); const top = el('div', 'top'); this.helpBtn = btn(ICON.help, () => this.onGuide()); this.helpBtn.setAttribute('aria-label', 'Show or hide the controls guide'); this.helpBtn.title = 'Controls guide (H)'; top.append(this.helpBtn, btn(ICON.cam, () => this.onCam()), btn(ICON.pause, () => this.onPause())); top.children[1].setAttribute('aria-label', 'Change camera'); (top.children[1] as HTMLElement).title = 'Camera (C)'; (top.children[2] as HTMLElement).title = 'Pause (Esc)'; top.children[2].setAttribute('aria-label', 'Pause');
    this.root.append(this.bug, this.cap, this.spd, this.tim, this.box, this.pad.el, this.mood.el, this.bat.el, this.arc.el, this.pr, this.rep, this.guideBox, this.coachBox, this.rev, this.radar, this.run, top, this.layer); for (const e of [this.box, this.pr, this.rep]) e.hidden = true; this.radar.width = this.radar.height = 264; this.radar.setAttribute('aria-hidden', 'true'); this.rev.setAttribute('role', 'status');
  }
  /** only the keys that matter right now; redrawn when the situation changes */
  guide(g: Game) {
    this.coach(g); this.drawRadar(g); this.drawRun(g); this.bat.update(g); this.arc.update(g); this.pad.update(g, this.guideOn && !this.touch); this.mood.update(g, this.guideOn && !this.touch); this.bowls = g.userBowls; const bowl = g.userBowls, st = !this.guideOn || this.touch || g.phase === 'replay' || g.phase === 'review' || g.asking || g.phase === 'wait' || g.phase === 'done' || g.setup.user < 0 ? '' : bowl ? (g.phase === 'ready' ? 'aim' : g.phase === 'runup' ? 'run' : 'watch') : '', key = `${st}|${this.guideOn}`; if (key === this.guideKey) return; this.guideKey = key; this.guideBox.hidden = !st; this.helpBtn.setAttribute('aria-pressed', String(this.guideOn)); if (!st) return;
    const k = (n: string, t: string) => `<div><kbd>${n}</kbd><span>${t}</span></div>`, pad = `<div class="wasd"><kbd>${ARROW.up}</kbd><kbd>${ARROW.left}</kbd><kbd>${ARROW.down}</kbd><kbd>${ARROW.right}</kbd></div>`;
    this.guideBox.innerHTML = { aim: `${pad}<p>Move the marker, or W A S D</p>${k('1-6', 'Delivery')}${k('B', 'Bowling plan')}${k('V', 'Side of the wicket')}${k('Z X', 'Aggression')}${k('F', 'Next field')}${k('G', 'Move fielders')}${k('Space', 'Start run-up')}`, run: k('Space', 'Release in the green'), watch: k('Space', 'Skip ahead') }[st]! + '<small><kbd>H</kbd> hides the help</small>';
  }
  /** one plain instruction at a time, at the moment it is useful */
  private coach(g: Game) {
    let key = '', html = '', tone = ''; const T = this.touch, K = (n: string) => T ? '' : `<kbd>${n}</kbd>`; if (this.guideOn && g.setup.user >= 0 && !g.paused && !g.asking) {
      if (g.userBats) {
        const cue = g.strokeCue(), hint = g.runHint(), where = AIMS[octant(g.aimDeg)];
        if (cue) { key = 'hit'; html = `${K('Space')}<b>${T ? 'Tap Play' : 'Hit'} on the green</b>`; tone = Math.abs(cue.left) < .05 ? 'go' : ''; key += tone; }
        else if (g.phase === 'ready' || g.phase === 'runup') { key = 'aim' + where + g.mode; html = g.aimDeg === null ? `<b>${T ? 'Turn the wheel to aim' : 'Point the mouse where you want to hit'}</b>` : `<b>${{ push: 'Soft push', stroke: 'Full stroke', loft: 'Over the top' }[g.mode]} ${where}</b>`; }
        else if (hint) { key = hint; [html, tone] = { air: ['<b>In the air. Wait</b>', 'warn'], boundary: ['<b>Racing to the rope</b>', ''], safe: [`${K(ARROW.up)}<b>${T ? 'Tap Run' : 'Run now'}</b>`, 'go'], risky: ['<b>No run there. Stay</b>', 'warn'], more: [`${K(ARROW.up)}<b>${T ? 'Tap Run again' : 'Run another'}</b>`, 'go'], hold: [`<b>${g.running ? 'Running' : 'Stay'}</b>`, ''], back: [`${K(ARROW.down)}<b>Go back</b>`, 'warn'] }[hint] as [string, string]; }
      } else if (g.phase === 'ready') { key = 'mark'; html = `${T ? '' : K(ARROW.left) + K(ARROW.right)}<b>Place the ball</b>${K('Space')}<b>${T ? 'then tap Bowl' : 'Run in'}</b>`; } else if (g.phase === 'runup' && !g.released) { key = 'rel'; html = `${K('Space')}<b>${T ? 'Tap Bowl' : 'Press'} in the green</b>`; tone = g.meter > .72 ? 'go' : ''; key += tone; }
    }
    if (key === this.coachKey) return; this.coachKey = key; this.coachBox.className = `coach ${tone}${key ? ' on' : ''}`; if (!key) return; this.coachBox.innerHTML = html;
  }
  dispose() { this.root.remove(); for (const t of this.timers.values()) clearTimeout(t); }
  private flash(e: HTMLElement, ms: number) { e.classList.add('on'); clearTimeout(this.timers.get(e)); this.timers.set(e, window.setTimeout(() => e.classList.remove('on'), ms)); }

  score(g: Game) {
    const pips = (n: number) => Array.from({ length: g.setup.reviews ?? 2 }, (_, k) => `<i class="rv${k < n ? '' : ' off'}"></i>`).join('');
    const m = g.match, i = m.i, T = g.batting, O = g.bowling, s = i.bat[i.striker], n = i.bat[i.nonStriker], b = i.bowl[i.bowler]; const css = document.documentElement.style, col = inks(g.setup.teams[0], g.setup.teams[1]), ti = i.team; css.setProperty('--bat', col[ti]); css.setProperty('--bowl', col[1 - ti]); css.setProperty('--bat-on', col[ti] === T.ink ? T.on : '#fff'); css.setProperty('--bowl-on', col[1 - ti] === O.ink ? O.on : '#fff');
    const over = i.over.map((x) => `<i class="${x === 'W' ? 'w' : x === '4' || x === '6' ? 'b' : ''}">${x === '0' ? '•' : x}</i>`).join('') + '<i class="e"></i>'.repeat(Math.max(0, 6 - i.over.filter((x) => !/wd|nb/.test(x)).length));
    const need = m.target - i.runs, tgt = m.cur ? `<div class="tgt"><b>${need > 0 ? `${need} from ${m.ballsLeft}` : 'Scores passed'}</b><span>Target ${m.target}</span></div>` : `<div class="tgt"><b>${(i.balls ? i.runs / i.balls * 6 : 0).toFixed(2)}</b><span>Run rate</span></div>`;
    this.bug.innerHTML = `<div class="tot"><em>${T.short}<s title="Reviews left">${pips(g.reviews[0])}</s></em><b>${i.runs}/${i.wkts}</b><span>${oversText(i.balls)}<small>/${m.overs}</small>${g.pp ? '<q title="Powerplay: only 2 fielders outside the ring">PP</q>' : ''}</span></div><div class="bats"><div class="on"><span>${s.name}</span><span>${s.runs}<i>${s.balls}</i></span></div>${feel('Confidence', g.confidence, ZONE)}<div><span>${n.name}</span><span>${n.runs}<i>${n.balls}</i></span></div></div><div class="bwl"><div><span class="nm">${b.name}</span><span>${b.wkts}/${b.runs} <small>${oversText(b.balls)}</small></span></div>${feel('Rhythm', g.rhythm, RHYTHM)}<div class="balls">${over}<s title="Reviews left">${pips(g.reviews[1])}</s></div></div>${tgt}`;
  }
  /** the big moments fill the screen for a second and a half, then hand over to the lower third */
  moment(kind: 'four' | 'six' | 'out', word: string, sub: string, color: string, accent: string) { this.root.querySelector('.moment')?.remove(); const b = el('div', `moment ${kind}`, `<i></i><i></i><b>${[...word].map((c, i) => `<span style="--i:${i}">${c === ' ' ? '&nbsp;' : c}</span>`).join('')}</b><em>${sub}</em>`); b.style.setProperty('--c', color); b.style.setProperty('--a', accent); b.style.setProperty('--on', reads(color)); this.root.append(b); setTimeout(() => b.remove(), 1950); }
  banner(kind: 'four' | 'six' | 'out' | 'info', title: string, sub = '', color?: string, extra = '') { this.root.querySelector('.banner')?.remove(); const b = el('div', `banner ${kind}`, `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}${extra}`); if (color) { b.style.setProperty('--c', color); b.style.setProperty('--on', reads(color)); } this.root.append(b); setTimeout(() => b.remove(), 2700); }
  /** the field opens up: a map of who goes where, over the pictures of them running. Null takes it away */
  powerplayOver(team: Team | null, old: FieldSet = [], now: FieldSet = [], h = 1, flip = false) {
    this.root.querySelector('.ppover')?.remove(); this.root.classList.toggle('spreading', !!team); if (!team) return; const at = ([deg, d]: FieldSet[number]) => { const r = deg * Math.PI / 180, q = Math.min(1, 61.5 / Math.hypot(Math.sin(r) * d, 8.8 - Math.cos(r) * d)); return `translate(${(Math.sin(r) * d * h * q).toFixed(1)}px,${((8.8 - Math.cos(r) * d) * (flip ? -1 : 1) * q).toFixed(1)}px)`; }, out = now.filter(([, d]) => d > RING).length;
    const b = el('div', 'ppover', `<b>Powerplay finished</b><span>Now 5 may stand outside the ring. ${team.name} put ${out} there</span><svg viewBox="-68 -68 136 136"><circle r="65" class="g"/><circle r="28.5" class="r"/><rect x="-1.6" y="-10" width="3.2" height="20"/>${now.map((f, i) => `<circle r="3.3" class="m${f[1] > RING ? ' o' : ''}" style="transform:${at(old[i])}" data-to="${at(f)}"/>`).join('')}</svg>`); b.style.setProperty('--c', team.kit.primary); b.style.setProperty('--on', reads(team.kit.primary)); this.root.append(b);
    b.querySelectorAll<SVGElement>('.m').forEach((m) => { void m.getBoundingClientRect(); m.style.transform = m.dataset.to!; });
  }
  caption(t: string) { if (!t) { this.cap.classList.remove('on'); return; } this.cap.textContent = t; this.flash(this.cap, 2300); }
  speed(k: number, what: string) { this.spd.innerHTML = `<b>${k.toFixed(1)}</b> km/h<span>${what}</span>`; this.flash(this.spd, 2600); }
  private bowls = false;
  timing(t: string, q: number) { (this.bowls ? this.arc : this.bat).result(t, q); if (this.bowls || !this.guideOn || !TELL[t]) return; this.tim.textContent = TELL[t]; this.tim.style.setProperty('--k', '#b3202a'); this.tim.classList.remove('on'); void this.tim.offsetWidth; this.tim.classList.add('on'); }
  bowling(g: Game, on: boolean) {
    this.box.hidden = !on; if (!on) return; const P = g.bowler, b = g.match.i.bowl[g.match.i.bowler], hand = g.hand * g.armSide; this.box.innerHTML = `<header><span>${P.name}</span><span>${b.wkts}/${b.runs}</span></header>`; const list = el('div', 'types'), hint = el('p', 'hint'); this.box.append(list, hint);
    TYPES[P.style].forEach((t, k) => { const turn = isSpin(P.style) && Math.abs(t.side) > 100 ? (t.side * hand > 0 ? 'Turns away from the batter' : 'Turns in to the batter') : t.hint, shut = !!t.best && !g.ripe; const x = btn(`<span class="n">${k + 1}</span><span>${t.name}</span>`, () => g.setType(k)); x.setAttribute('aria-pressed', String(k === g.typeIndex)); if (t.best) x.classList.add('best', shut ? 'shut' : 'ripe'); if (k === g.typeIndex) hint.textContent = turn; list.append(x); });
    const plans = el('div', 'plans'); PLANS.forEach((p, n) => { const b = btn(p.name, () => g.planTo(n)); b.setAttribute('aria-pressed', String(n === g.planN)); plans.append(b); }); this.box.append(plans);
    const key = this.touch ? '' : ' <kbd>F</kbd>', key2 = this.touch ? '' : ' <kbd>G</kbd>'; this.box.append(btn(`<b>Side${this.touch ? '' : ' <kbd>V</kbd>'}</b><span>${g.around ? 'Round the wicket' : 'Over the wicket'}</span>`, () => g.setSide(), 'f'), btn(`<b>Field${key}</b><span>${FIELD_NAMES[g.fieldName]}</span>`, () => g.cycleField(), 'f'), btn(`<b>Move fielders${key2}</b>${g.pp ? '<span>Powerplay</span>' : ''}`, () => void g.editField(), 'f'));
  }
  setField(g: Game) { return new Promise<FieldSet | null>((ok) => { const c = fieldEditor({ set: g.fieldSet, hand: g.hand, pp: g.pp, kit: g.bowling.ink, ink: g.bowling.on, done: (f) => { this.closeField = null; this.overlay(null); if (f) this.onField(f); ok(f); } }); this.closeField = () => c.querySelector<HTMLElement>('.go.alt')!.click(); this.overlay(c); }); }
  closeField: (() => void) | null = null; onField: (f: FieldSet) => void = () => {};
  meter(v: number | null) { if (v !== null) this.arc.set(v); }
  prompt(t: string | null) { this.pr.hidden = !t; if (t) this.pr.textContent = t; }
  review(v: ReviewView | null) {
    const R = this.rev; R.className = `review${v ? ' on' : ''}${v?.ask ? ' ask' : ''}`; this.root.classList.toggle('reviewing', !!v && !v.ask); if (!v) return; R.style.setProperty('--c', v.color); const left = `${v.left} review${v.left === 1 ? '' : 's'} left`;
    if (v.ask) { const key = (k: string) => (this.touch ? '' : `<kbd>${k}</kbd>`), box = el('div'); R.innerHTML = `<header><b>${v.onField === 'Out' ? 'Given out' : 'Given not out'}</b><span>${left}</span></header><p>${v.hint || 'Send it to the third umpire?'}</p>${v.sure === undefined ? '' : `<s style="--w:${Math.round(v.sure * 100)}%"><i></i><em>${v.auto ? 'Your team is sure. It goes upstairs unless you accept' : v.sure >= .45 ? 'Your team is in two minds' : 'Your team would leave it'}</em></s>`}`; box.append(btn(`${key('R')}Review`, () => this.onReview(true), 'go'), btn(`${key('Space')}Accept`, () => this.onReview(false), 'alt')); R.append(box, el('u', '', '<i></i>')); return; }
    R.innerHTML = `<header><b>${v.team}</b><span>${v.left < 0 ? '' : left}</span></header><div class="row on"><span>On field</span><em>${v.onField}</em></div>` + v.calls.map((c, i) => `<div class="row${i < v.shown ? ` on ${c.tone}` : ''}"><span>${c.label}</span><em>${i < v.shown ? c.text : ''}</em></div>`).join('') + (v.final ? `<footer class="${v.final === 'Out' ? 'red' : 'green'}"><b>${v.final}</b><span>${v.note}</span></footer>` : '');
  }
  private revWave = Object.assign(el('canvas'), { width: 1120, height: 190, className: 'edgewave' }) as HTMLCanvasElement; private waving = false;
  wave(w: TechView['wave'] | null) { const on = !!w; if (on !== this.waving) { this.waving = on; if (on) this.root.append(this.revWave); else this.revWave.remove(); } if (w) drawWave(this.revWave, w); }
  /** frame and pitch strip of the running window; the picture inside is drawn by the engine */
  private drawRun(g: Game) {
    const r = g.paused ? null : g.runView, box = this.run, on = !!r; if (box.classList.contains('on') !== on) { box.classList.toggle('on', on); if (on) { box.style.setProperty('--c', g.batting.kit.primary); this.runTitle = ''; } } if (!r) { g.E.pipRect = null; return; }
    if (r.title !== this.runTitle) { this.runTitle = r.title; box.querySelector('b')!.textContent = r.title; } const q = (box.querySelector('div') as HTMLElement).getBoundingClientRect(); g.E.pipRect = q.width ? { x: q.left, y: q.top, w: q.width, h: q.height } : null; const [a, b] = box.querySelectorAll<HTMLElement>('u i'); a.style.left = `${r.a * 100}%`; b.style.left = `${r.b * 100}%`;
  }
  private run = el('div', 'runwin', '<header><b></b><span>Between the wickets</span></header><div></div><u><i></i><i></i></u>'); private runTitle = '';
  /** where everyone is standing, drawn the way the camera looks; ten times a second is plenty */
  private drawRadar(g: Game) {
    const show = !!g.field.length && g.setup.user >= 0 && !g.userBats && /ready|runup|flight|play/.test(g.phase); if (this.radar.hidden === show) this.radar.hidden = !show; if (!show || this.radarN++ % 6) return; const x = this.radar.getContext('2d')!, k = 126 / 68, f = g.userBowls ? -1 : 1, put = (p: ArrayLike<number>, r: number, c: string) => { x.fillStyle = c; x.beginPath(); x.arc(132 + p[0] * f * k, 132 + p[2] * f * k, r, 0, 7); x.fill(); };
    x.clearRect(0, 0, 264, 264); x.fillStyle = 'rgba(17,22,28,.62)'; x.beginPath(); x.arc(132, 132, 130, 0, 7); x.fill(); x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 2.5; x.beginPath(); x.arc(132, 132, 66 * k, 0, 7); x.stroke(); x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 2; x.beginPath(); x.ellipse(132, 132, 27.4 * k, 37.5 * k, 0, 0, 7); x.stroke(); x.fillStyle = '#d8c39a'; x.fillRect(132 - 3.5, 132 - 10 * k, 7, 20 * k);
    for (const a of g.field) put(a.pos, 7, g.bowling.kit.primary === '#ffffff' ? '#c8202c' : '#ffffff'); for (const a of [g.pair[0], g.pair[1]]) if (a) put(a.pos, 6, '#ffb52e'); put(g.ballMesh.position.toArray(), 6, '#ff4b3e');
  }
  private techBox = el('div', 'tech'); private techRows: HTMLElement[] = []; private techWave: HTMLCanvasElement | null = null;
  /** name of the technology, then its numbers one by one as the pictures reach them */
  tech(v: TechView | null, color: string) {
    const T = this.techBox; if (!T.parentNode) this.root.append(T); if (!v) { T.className = 'tech'; T.replaceChildren(); this.techRows = []; this.techWave = null; return; }
    if (color) { T.style.setProperty('--c', color); T.style.setProperty('--on', reads(color)); T.className = 'tech on'; this.rep.hidden = true; T.innerHTML = `<i></i><header><b>${v.title}</b></header>`; if (v.wave) { this.techWave = el('canvas') as HTMLCanvasElement; this.techWave.width = 1040; this.techWave.height = 230; T.append(this.techWave); } this.techRows = v.rows.map(([a, b]) => { const r = el('div', 'r', `<span>${a}</span><em>${b}</em>`); T.append(r); return r; }); T.append(el('small', '', this.touch ? 'Tap to skip' : 'Space to skip')); }
    this.techRows.forEach((r, i) => r.classList.toggle('on', i < v.shown));
    if (v.wave && this.techWave) drawWave(this.techWave, v.wave);
  }
  replay(on: boolean) { this.rep.hidden = !on; this.bug.style.visibility = on ? 'hidden' : ''; if (on) this.cap.classList.remove('on'); }
  overEnd(g: Game) { const i = g.match.i, r = i.perOver[i.perOver.length - 2] ?? 0; this.banner('info', `End of over ${i.balls / 6}`, `${r} run${r === 1 ? '' : 's'} from it. ${g.batting.name} ${i.runs}/${i.wkts}`, undefined, this.odds(g)); }
  /** how likely each side is to win, as one split bar */
  private odds(g: Game) { const p = Math.round(g.match.chance * 100), T = g.batting, O = g.bowling, c = inks(T, O); return `<div class="odds"><u style="width:${p}%;background:${c[0]}"></u><u style="background:${c[1]}"></u></div><small class="oddsn"><span>${T.short} ${p}%</span><span>Chance to win</span><span>${100 - p}% ${O.short}</span></small>`; }
  private veil(card: HTMLElement) { const v = el('div', 'veil'); v.append(card); this.layer.replaceChildren(v); (v.querySelector('.go, .picks button:enabled') as HTMLElement | null)?.focus({ preventScroll: true }); return v; }
  pickBowler(g: Game): Promise<number> {
    return new Promise((ok) => { const m = g.match, T = g.bowling, c = el('div', 'card small', `<header><div><h2>Next bowler</h2><p>${g.batting.name} ${m.i.runs}/${m.i.wkts} after ${m.i.balls / 6}</p></div></header>`), p = el('div', 'picks'); c.style.setProperty('--c', T.ink); c.style.setProperty('--on', T.on); c.style.width = 'min(520px,100%)'; const label = { fast: 'Fast', medium: 'Medium', offspin: 'Off spin', legspin: 'Leg spin' };
      const free = m.bowlerOptions(); for (const k of m.bowlTeam.bowlers) { const P = T.players[k], b = m.i.bowl[k], l = P.style === 'offspin' && P.leftArm ? 'Left-arm spin' : (P.leftArm ? 'Left ' : '') + (P.leftArm ? label[P.style].toLowerCase() : label[P.style]); const can = free.includes(k), row = btn(`<span class="who">${P.name}${can ? '' : `<small>${k === m.i.lastBowler ? 'Bowled the last over' : 'All overs bowled'}</small>`}</span><span>${l}</span><span>${b.wkts}/${b.runs}</span><span>${oversText(b.balls)} ov</span>`, () => { this.layer.replaceChildren(); ok(k); }); row.disabled = !can; p.append(row); } c.append(p); this.veil(c); });
  }
  inningsEnd(g: Game): Promise<void> { return new Promise((ok) => { const m = g.match, i = m.i; this.root.classList.add('card-up'); this.veil(scorecard(g, `${g.bowling.name} need ${i.runs + 1} to win`, [['Start the chase', () => { this.layer.replaceChildren(); ok(); }, '']])); }); }
  onResult: (winner: number) => void = () => {};
  /** the big line across the picture while the players react */
  finish(g: Game, w: number, on: boolean) {
    this.root.querySelector('.finish')?.remove(); this.root.classList.toggle('ended', on); if (!on) return; const u = g.setup.user, T = g.setup.teams[Math.max(0, w)], [who, how] = g.match.result.split(' won '), e = el('div', 'finish', `<small>${w < 0 ? 'Nothing between them' : u < 0 ? 'Full time' : w === u ? 'You win' : 'You lose'}</small><b>${w < 0 ? 'Match tied' : `${who} win`}</b><span>${how ?? ''}</span>${this.touch ? '' : '<u>Space to skip</u>'}`); if (w >= 0) { e.style.setProperty('--c', T.ink); e.style.setProperty('--on', T.on); } if (u >= 0 && w >= 0 && w !== u) e.classList.add('lost'); this.root.append(e);
  }
  result(g: Game, w: number) { this.onResult(w); this.bug.style.visibility = 'hidden'; this.veil(scorecard(g, `${g.setup.user < 0 || w < 0 ? '' : w === g.setup.user ? 'You win. ' : 'You lose. '}${g.match.result}`, [['Main menu', () => this.onQuit(), 'alt'], w < 0 && g.setup.user >= 0 ? ['Super over', () => this.onSuper(), ''] : ['Play again', () => this.onRematch(), '']], g.bestPlayer)); }
  overlay(c: HTMLElement | null) { if (c) this.veil(c); else this.layer.replaceChildren(); }
  get busy() { return this.layer.childElementCount > 0; }
}
