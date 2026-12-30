// Keyboard, mouse and touch, all mapped onto the same handful of match actions.
import type { Game } from '../match/game';
import { PLANS } from '../match/game';
import { MENU, type Mode } from '../sim/shot';
import * as THREE from 'three';

const DIR: Record<string, [number, number]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const WASD: typeof DIR = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] };
export class Input {
  game: Game | null = null; enabled = true; onPause = () => {}; onGuide = () => {}; onCard = () => {}; private held = new Set<string>(); private stick: [number, number] = [0, 0]; private drag = false; private ray = new THREE.Raycaster(); private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); private off: (() => void)[] = []; pad: HTMLElement | null = null;
  constructor(canvas: HTMLCanvasElement) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void) => { t.addEventListener(k, f as EventListener, { passive: false }); this.off.push(() => t.removeEventListener(k, f as EventListener)); };
    on(window, 'keydown', (e) => this.key(e)); on(window, 'keyup', (e) => { this.held.delete(e.code); this.push(); }); on(window, 'blur', () => { this.held.clear(); this.push(); });
    on(canvas, 'pointerdown', (e) => this.down(e)); on(window, 'pointermove', (e) => { if (this.drag) this.place(e); else if (e.target === canvas && e.pointerType === 'mouse' && this.game?.userBats && this.enabled && /ready|runup|flight/.test(this.game.phase)) this.point(e); }); on(canvas, 'wheel', (e) => { e.preventDefault(); if (this.enabled) this.turn(e.deltaY < 0 ? 1 : -1); }); on(window, 'pointerup', () => { this.drag = false; }); on(canvas, 'contextmenu', (e) => e.preventDefault());
  }
  private key(e: KeyboardEvent) {
    const g = this.game, c = e.code; if (!g) return; if (c === 'Escape' || c === 'KeyP') { if (!e.repeat) this.onPause(); return; } if (c === 'Tab' && !g.editing && this.enabled) { e.preventDefault(); if (!e.repeat) this.onCard(); return; } if (!this.enabled || g.editing) return; if (DIR[c] || c === 'Space') e.preventDefault();
    if (DIR[c]) { if (!e.repeat && g.phase === 'play' && g.userBats) { if (c === 'ArrowUp') g.runKey(); else if (c === 'ArrowDown') g.backKey(); } this.held.add(c); this.push(); return; } if (e.repeat) return;
    if (c === 'KeyZ' || c === 'KeyX') { g.mood(c === 'KeyX' ? 1 : -1); return; }
    if (g.userBowls && !g.asking && WASD[c]) { this.held.add(c); this.push(); return; } if (g.userBowls && !g.asking && (c === 'KeyQ' || c === 'KeyE')) { const n = g.types.length; g.setType((g.typeIndex + (c === 'KeyE' ? 1 : n - 1)) % n); return; }
    if (g.userBats && !g.asking) switch (c) {
      case 'KeyA': case 'KeyD': this.held.add(c); this.push(); return; case 'KeyW': g.strokeKey({ foot: 'front' }); return; case 'KeyS': g.strokeKey({ foot: 'back' }); return; case 'KeyQ': g.strokeKey({ special: true }); return; case 'KeyE': g.leaveKey(); return; case 'KeyF': g.strokeKey({ defend: true }); return; case 'KeyT': g.stepOut(); return;
      case 'Digit1': case 'Numpad1': g.setMode('push'); return; case 'Digit2': case 'Numpad2': g.setMode('stroke'); return; case 'Digit3': case 'Numpad3': g.setMode('loft'); return;
      default: { const n = /^(?:Digit|Numpad)([4-9]|0)$/.exec(c); if (n) { g.specialKey(MENU[(+n[1] + 6) % 10]); return; } }
    }
    switch (c) {
      case 'Space': if (g.userBowls) g.bowlKey(); else if (g.phase === 'dead' || g.phase === 'replay' || g.phase === 'review' || g.phase === 'done') g.skip(); else g.strokeKey(); break;
      case 'KeyR': case 'Enter': if (g.asking) g.reviewKey(); else g.runKey(); break; case 'Backspace': g.backKey(); break; case 'KeyC': g.toggleCam(); break; case 'KeyF': g.cycleField(); break; case 'KeyG': void g.editField(); break; case 'KeyV': g.setSide(); break; case 'KeyB': g.planTo((g.planN + 1) % PLANS.length); break; case 'KeyH': this.onGuide(); break;
      default: if (/^(Digit|Numpad)[1-6]$/.test(c)) g.setType(+c.slice(-1) - 1);
    }
  }
  /** push, stroke, loft, and round again */
  turn(d: number) { const g = this.game; if (!g?.userBats) return; const M: Mode[] = ['push', 'stroke', 'loft'], i = M.indexOf(g.mode) + d; g.setMode(M[d > 0 && i > 2 ? 0 : Math.max(0, Math.min(2, i))]); }
  /** the place on the ground under the pointer, as a direction from the batter */
  private point(e: PointerEvent) {
    const g = this.game!, A = g.pair[0]; if (!A) return; this.ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), g.E.cam); const d = this.ray.ray.direction, o = this.ray.ray.origin; let x = d.x * 60, z = d.z * 60; if (d.y < -.02) { const k = -o.y / d.y; x = o.x + d.x * k - A.pos[0]; z = o.z + d.z * k - A.pos[2]; }
    this.mouse = Math.hypot(x, z) < .8 ? null : Math.atan2(x, -z) * 180 / Math.PI; this.push();
  }
  /** set from the wheel on screen */
  wheelAim(deg: number | null) { this.mouse = deg; this.push(); }
  private mouse: number | null = null; shift = 0;
  /** combine keys and stick into the aim / marker vector */
  push() {
    const g = this.game; if (!g) return; let x = this.stick[0], y = this.stick[1]; for (const k of this.held) { const d = DIR[k] ?? (g.userBowls ? WASD[k] : undefined); if (d) { x += d[0]; y += d[1]; } } g.aimDeg = Math.hypot(x, y) > .35 ? Math.atan2(x, y) * 180 / Math.PI : this.mouse; g.moveBat = (this.held.has('KeyD') ? 1 : 0) - (this.held.has('KeyA') ? 1 : 0) + this.shift;
    /* bowling view looks down the pitch towards the batter: right on screen is -x */ g.move = [-Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))];
  }
  private down(e: PointerEvent) {
    const g = this.game; if (!g || !this.enabled || g.editing) return; e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); if (g.userBowls && g.phase === 'ready') { this.drag = true; this.place(e); return; } if (g.phase === 'dead' || g.phase === 'replay' || g.phase === 'review' || g.phase === 'done') { g.skip(); return; } if (e.pointerType !== 'mouse') { if (g.userBats && g.phase !== 'play') this.point(e); return; }
    if (g.userBowls) g.bowlKey(); else { if (g.phase === 'flight') this.point(e); g.strokeKey(e.button === 2 ? { mode: 'loft' } : {}); }
  }
  private place(e: PointerEvent) { const g = this.game!; this.ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), g.E.cam); const p = this.ray.ray.intersectPlane(this.ground, new THREE.Vector3()); if (p && g.phase === 'ready' && Math.abs(p.z) < 11) { g.marker.x = Math.max(-1.15, Math.min(1.15, p.x)); g.marker.z = Math.max(-2.5, Math.min(8.5, p.z)); } }

  /** on-screen stick and buttons, shown the first time a finger is used */
  touchUi(host: HTMLElement) {
    const w = document.createElement('div'); w.className = 'touch'; w.innerHTML = '<div class="pad" aria-label="Direction"><i></i></div><div class="acts"></div>'; const pad = w.querySelector('.pad') as HTMLElement, nub = pad.querySelector('i')!, acts = w.querySelector('.acts')!; this.pad = w;
    const mv = (e: PointerEvent) => { const r = pad.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; this.stick = [x, -y]; nub.style.transform = `translate(${x * 40}px,${y * 40}px)`; this.push(); }; const up = () => { this.stick = [0, 0]; nub.style.transform = ''; this.push(); };
    pad.onpointerdown = (e) => { pad.setPointerCapture(e.pointerId); mv(e); }; pad.onpointermove = (e) => { if (pad.hasPointerCapture(e.pointerId)) mv(e); }; pad.onpointerup = pad.onpointercancel = up;
    const add = (t: string, cls: string, f: (g: Game) => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.className = cls; b.onpointerdown = (e) => { e.preventDefault(); if (this.game && this.enabled) f(this.game); }; acts.append(b); }; add('Bowl', 'bw', (g) => g.bowlKey()); host.append(w);
  }
  frame() { if (this.pad && this.game) this.pad.classList.toggle('bowl', this.game.userBowls); }
  dispose() { this.off.forEach((f) => f()); }
}
