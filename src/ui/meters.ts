// The two timing gauges: a curved strip beside the pitch for the batter, an arc under the radar for the bowler.
import type { Game } from '../match/game';
import { METER } from '../match/game';
const NS = 'http://www.w3.org/2000/svg', D = Math.PI / 180;
const make = (cls: string, html: string) => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; return e; };
const COLOR = { cold: '#262b30', poor: '#ee7f2d', good: '#f6c62f', best: '#3cb44b' };

/** the marker runs down the strip as the ball comes; play the stroke while it is on the green */
export class BatMeter {
  el = make('batmeter', `<svg viewBox="0 0 62 226" aria-hidden="true"><g></g><g class="m"><circle r="6.500"/><path d="M0 0H27" /></g></svg><b role="status"></b>`);
  private segs: SVGPathElement[] = []; private mark = this.el.querySelector('.m') as SVGGElement; private tag = this.el.querySelector('b')!; private key = ''; private until = 0; private shown = false; private frozen = false;
  private static R = 250; private static CX = 268; private static CY = 113; private static SPAN = 23.5; private static N = 19; private static HOT = .72;
  constructor() { const g = this.el.querySelector('g')!, { N } = BatMeter, frame = document.createElementNS(NS, 'path'); frame.setAttribute('d', this.band(-.012, 1.012, 13)); frame.setAttribute('class', 'f'); g.append(frame); for (let i = 0; i < N; i++) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', this.band(i / N + .005, (i + 1) / N - .005, 9.5)); this.segs.push(p); g.append(p); } }
  private band(u0: number, u1: number, w: number) { const { R, CX, CY, SPAN } = BatMeter, at = (u: number, r: number) => { const a = (u * 2 - 1) * SPAN * D; return `${(CX - Math.cos(a) * r).toFixed(2)} ${(CY + Math.sin(a) * r).toFixed(2)}`; }; return `M${at(u0, R + w)}A${R + w} ${R + w} 0 0 0 ${at(u1, R + w)}L${at(u1, R - w)}A${R - w} ${R - w} 0 0 1 ${at(u0, R - w)}Z`; }
  /** seconds left -> place on the strip. The last moments get most of the room, so the green can be read */
  private place(left: number, total: number, poor: number) { const H = BatMeter.HOT, W = 1 - H, k = left / poor; return k <= 1 ? Math.min(1, H - W * k) : Math.max(0, (H - W) * (1 - (left - poor) / Math.max(.01, total - poor))); }
  update(g: Game) {
    const cue = g.strokeCue(), w = g.win, now = performance.now(); if (cue) {
      this.frozen = false; const key = `${cue.total.toFixed(2)}|${w.perfect}`; if (key !== this.key) { this.key = key; const { N, HOT } = BatMeter; this.segs.forEach((s, i) => { const u = (i + .5) / N, left = Math.abs(u - HOT) / (1 - HOT) * w.poor; s.style.fill = left <= w.perfect ? COLOR.best : left <= w.good ? COLOR.good : left <= w.poor ? COLOR.poor : COLOR.cold; }); this.tag.textContent = ''; }
      this.to(this.place(cue.left, cue.total, w.poor)); this.until = now + 1300;
    } else if (g.playedErr !== null && !this.frozen && this.shown) { this.frozen = true; this.to(this.place(-g.playedErr, g.cueTotal, w.poor)); this.until = now + 1500; }
    const on = g.userBats && g.phase !== 'replay' && g.phase !== 'review' && !g.paused && (!!cue || now < this.until && this.shown); if (on !== this.shown) { this.shown = on; this.el.classList.toggle('on', on); if (!on) { this.key = ''; this.tag.textContent = ''; } }
  }
  private to(u: number) { const { R, CX, CY, SPAN } = BatMeter; this.mark.setAttribute('transform', `rotate(${(-(u * 2 - 1) * SPAN).toFixed(2)} ${CX} ${CY}) translate(${CX - R} ${CY})`); }
  result(t: string, q: number) { this.tag.textContent = t; this.tag.style.background = t === 'Perfect' ? '#1c7c4a' : q > .5 ? '#a86a00' : '#b3202a'; }
}

/** fills as the bowler runs in: let go in the green, and not in the red, which is a no-ball */
export class BowlArc {
  el = make('bowlarc', `<svg viewBox="0 0 172 104" aria-hidden="true"><path class="b" d="M18 92A68 68 0 0 1 154 92" pathLength="100"/><path class="z" d="M18 92A68 68 0 0 1 154 92" pathLength="100"/><path class="y" d="M18 92A68 68 0 0 1 154 92" pathLength="100"/><g class="n"><path d="M12 0H31"/></g><g class="nb" transform="translate(154 92)"><rect x="-14" y="-11" width="28" height="17" rx="3"/><text y="2">NB</text></g><g class="fan"></g></svg><b role="status"></b>`);
  private fill = this.el.querySelector('.y') as SVGPathElement; private needle = this.el.querySelector('.n') as SVGGElement; private fan: SVGPathElement[] = []; private tag = this.el.querySelector('b')!; private shown = false; private dir = -1;
  constructor() {
    this.green(METER); const f = this.el.querySelector('.fan')!; for (let i = 0; i < 5; i++) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M0 -8V-41M-5.500 -34.500 0 -42 5.500 -34.500'); p.setAttribute('transform', `translate(86 92) rotate(${(i - 2) * 27})`); this.fan.push(p); f.append(p); } this.set(0);
  }
  private lo = 0; private hi = 0;
  private green(z: { lo: number; hi: number }) { if (Math.abs(z.lo - this.lo) + Math.abs(z.hi - this.hi) < 1e-4) return; this.lo = z.lo; this.hi = z.hi; this.el.querySelector('.z')!.setAttribute('stroke-dasharray', `0 ${(z.lo * 100).toFixed(1)} ${((z.hi - z.lo) * 100).toFixed(1)} 200`); }
  /** v: 0 at the start of the run-up, 1 at the end of the arc */
  set(v: number) { this.fill.setAttribute('stroke-dasharray', `${Math.max(.01, v * 100).toFixed(1)} 200`); this.needle.setAttribute('transform', `translate(86 92) rotate(${(180 + v * 180).toFixed(1)}) translate(45 0)`); }
  update(g: Game) {
    const on = g.userBowls && (g.phase === 'ready' || g.phase === 'runup' || g.phase === 'flight') && !g.paused; if (on !== this.shown) { this.shown = on; this.el.classList.toggle('on', on); } if (!on) return; this.green(g.zone); if (g.phase === 'ready') { this.set(0); this.tag.textContent = ''; }
    const T = g.type, side = -(T.swing + T.side / 170) * g.armSide, d = Math.max(0, Math.min(4, 2 + Math.round(side * 1.4))); if (d !== this.dir) { this.dir = d; this.fan.forEach((p, i) => p.classList.toggle('on', i === d)); }
  }
  result(t: string, q: number) { this.tag.textContent = t; this.tag.style.background = q > .85 ? '#1c7c4a' : q > .5 ? '#a86a00' : '#b3202a'; }
}
