// The batting controls on screen: aim wheel with the field on it, how hard to hit, four strokes and a way to move across the crease.
// Every button also has a key, and everything works with a mouse, a finger or the keyboard alone.
import type { Game } from '../match/game';
import type { Mode, Order } from '../sim/shot';
const NS = 'http://www.w3.org/2000/svg';
/** a batter drawn as a few thick strokes: [head x, y], limbs, bat */
const man = (head: [number, number], limbs: string, bat: string) => `<svg viewBox="0 0 48 40" aria-hidden="true"><circle cx="${head[0]}" cy="${head[1]}" r="4"/><path class="l" d="${limbs}"/><path class="b" d="${bat}"/></svg>`;
const ART = {
  back: man([22, 7], 'M22 13 21 24M21 24 17 37M21 24 27 36M22 14 30 17 33 11', 'M33 11 43 5'), front: man([24, 9], 'M23 15 19 26M19 26 9 37M19 26 32 28 35 38M23 16 30 21 35 24', 'M35 24 40 37'),
  special: man([20, 13], 'M20 18 21 29M21 29 12 38M21 29 31 30 32 38M20 20 28 23 34 19', 'M34 19 45 15'), leave: man([21, 8], 'M21 14 20 25M20 25 15 38M20 25 27 37M21 15 27 9 30 4', 'M30 4 21 -1'),
};
export interface PadHost { aim(deg: number | null): void; shift(d: number): void; aiming: boolean }
export class BatPad {
  el = document.createElement('div'); host: PadHost = { aim() {}, shift() {}, aiming: false }; private g: Game | null = null; private wheel: HTMLElement; private map: HTMLCanvasElement; private knob: HTMLElement; private modes: HTMLButtonElement[] = []; private key = ''; private n = 0;
  constructor() {
    const e = this.el; e.className = 'batpad'; e.hidden = true;
    e.innerHTML = `<div class="left"><div class="shuffle"><span>Move batter</span></div><div class="wheel" role="slider" aria-label="Shot direction" aria-valuemin="-180" aria-valuemax="180"><svg viewBox="-60 -60 120 120" aria-hidden="true"></svg><canvas width="208" height="208"></canvas><i></i></div></div><div class="right"><div class="modes" role="group" aria-label="How to hit it"></div><div class="strokes"></div><div class="runs"></div></div>`;
    this.wheel = e.querySelector('.wheel')!; this.map = e.querySelector('canvas')!; this.knob = e.querySelector('.wheel i')!; const svg = e.querySelector('.wheel svg')!; const add = (d: string, cls: string, rot = 0) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', cls); if (rot) p.setAttribute('transform', `rotate(${rot})`); svg.append(p); };
    let teeth = ''; for (let i = 0; i < 48; i++) { const a = i / 48 * 6.2832, r = i % 2 ? 59 : 56.5, b = (i + 1) / 48 * 6.2832; teeth += `${i ? 'L' : 'M'}${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}L${(Math.sin(b) * r).toFixed(2)} ${(-Math.cos(b) * r).toFixed(2)}`; } add(teeth + 'Z', 'ring'); for (let i = 0; i < 8; i++) add('M0 -55 3.600 -49.500H-3.600Z', 'tick', i * 45);
    const drag = (ev: PointerEvent) => { const r = this.wheel.getBoundingClientRect(), x = ev.clientX - r.left - r.width / 2, y = ev.clientY - r.top - r.height / 2; this.host.aim(Math.hypot(x, y) < r.width * .10 ? null : Math.atan2(x, -y) * 180 / Math.PI); }; this.wheel.onpointerdown = (ev) => { this.wheel.setPointerCapture(ev.pointerId); drag(ev); }; this.wheel.onpointermove = (ev) => { if (this.wheel.hasPointerCapture(ev.pointerId)) drag(ev); };
    const mk = (into: string, html: string, cls: string, name: string, down: (g: Game) => void, up?: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.innerHTML = html; b.setAttribute('aria-label', name); b.onpointerdown = (ev) => { ev.preventDefault(); if (this.g && !this.g.paused) down(this.g); if (up) b.setPointerCapture(ev.pointerId); }; if (up) b.onpointerup = b.onpointercancel = up; b.onkeydown = (ev) => { if (ev.key === 'Enter' && this.g) { down(this.g); if (up) setTimeout(up, 160); } }; e.querySelector(into)!.append(b); return b; };
    const stop = () => this.host.shift(0); mk('.shuffle', '<svg viewBox="0 0 12 12"><path d="M9 1 2.500 6 9 11z"/></svg><kbd>A</kbd>', '', 'Move left', () => this.host.shift(-1), stop); mk('.shuffle', '<kbd>D</kbd><svg viewBox="0 0 12 12"><path d="M3 1l6.500 5L3 11z"/></svg>', '', 'Move right', () => this.host.shift(1), stop);
    (['push', 'stroke', 'loft'] as Mode[]).forEach((m, i) => this.modes.push(mk('.modes', `${m}<kbd>${i + 1}</kbd>`, m, `${m} mode`, (g) => g.setMode(m)))); const play = (o: Partial<Order>) => (g: Game) => g.strokeKey(o);
    mk('.strokes', `<span>Back<br>foot</span>${ART.back}<kbd>S</kbd>`, 's-back', 'Back foot', play({ foot: 'back' })); mk('.strokes', `<span>Special</span>${ART.special}<kbd>Q</kbd>`, 's-special', 'Special shot', play({ special: true })); mk('.strokes', '<span>Play</span><kbd>Space</kbd>', 's-play', 'Play the natural stroke', play({})); mk('.strokes', `${ART.leave}<span>Leave</span><kbd>E</kbd>`, 's-leave', 'Leave the ball', (g) => g.leaveKey()); mk('.strokes', `<span>Front<br>foot</span>${ART.front}<kbd>W</kbd>`, 's-front', 'Front foot', play({ foot: 'front' }));
    mk('.runs', '<b>Run</b><kbd>Space</kbd>', 'run', 'Run', (g) => g.runKey()); mk('.runs', '<b>Go back</b><kbd>Backspace</kbd>', 'no', 'Go back', (g) => g.backKey());
  }
  update(g: Game, keys: boolean) {
    this.g = g; const on = g.userBats && g.setup.user >= 0 && !g.paused && !g.asking && /^(ready|runup|flight|play)$/.test(g.phase), play = g.phase === 'play'; if (this.el.hidden === on) this.el.hidden = !on; if (!on) return;
    const key = `${g.mode}|${play}|${keys}|${g.phase === 'flight'}|${g.aimDeg === null}`; if (key !== this.key) { this.key = key; this.modes.forEach((b, i) => b.setAttribute('aria-pressed', String(['push', 'stroke', 'loft'][i] === g.mode))); this.el.className = `batpad ${g.mode}${play ? ' between' : ''}${keys ? '' : ' plain'}${g.phase === 'flight' ? ' live' : ''}${g.aimDeg === null ? ' free' : ''}`; }
    const d = (g.aimDeg ?? 0) * Math.PI / 180, r = g.aimDeg === null ? 0 : (this.wheel.clientWidth || 188) * .405; this.knob.style.transform = `translate(${(Math.sin(d) * r).toFixed(1)}px, ${(-Math.cos(d) * r).toFixed(1)}px)`; if (this.n++ % 5 === 0) this.draw(g);
  }
  /** the ground from above, straight ahead at the top: fielders to miss, gaps to find */
  private draw(g: Game) {
    const x = this.map.getContext('2d')!, C = 104, k = 100 / 68, put = (p: ArrayLike<number>, r: number, c: string) => { x.fillStyle = c; x.beginPath(); x.arc(C + p[0] * k, C + p[2] * k, r, 0, 7); x.fill(); }; x.clearRect(0, 0, 208, 208); x.fillStyle = 'rgba(38,84,36,.80)'; x.beginPath(); x.arc(C, C, 101, 0, 7); x.fill();
    const A = g.pair[0]; if (g.aimDeg !== null && A && g.phase !== 'play') { const a = (g.aimDeg - 90) * Math.PI / 180, X = C + A.pos[0] * k, Y = C + A.pos[2] * k; x.save(); x.beginPath(); x.arc(C, C, 97, 0, 7); x.clip(); x.fillStyle = g.mode === 'loft' ? 'rgba(255,138,60,.62)' : g.mode === 'push' ? 'rgba(223,232,238,.5)' : 'rgba(255,210,60,.62)'; x.beginPath(); x.moveTo(X, Y); x.arc(X, Y, 260, a - .17, a + .17); x.fill(); x.restore(); }
    x.strokeStyle = '#fff'; x.lineWidth = 2.5; x.beginPath(); x.arc(C, C, 66 * k, 0, 7); x.stroke(); x.strokeStyle = 'rgba(255,255,255,.4)'; x.lineWidth = 1.5; x.beginPath(); x.ellipse(C, C, 27.4 * k, 37.5 * k, 0, 0, 7); x.stroke(); x.fillStyle = '#d8c39a'; x.fillRect(C - 3, C - 10 * k, 6, 20 * k); for (const a of g.field) put(a.pos, 6, '#fff'); for (const a of g.pair) if (a) put(a.pos, 5, '#ffb52e'); put(g.ballMesh.position.toArray(), 5, '#ff4b3e');
  }
}
