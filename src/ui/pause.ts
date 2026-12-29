// The menu inside a match: how the game stands, tactics, scorecard, controls and settings, without leaving the ground.
import type { Game } from '../match/game';
import { BAT_MOOD, BOWL_MOOD, type Mood } from '../match/mood';
import { oversText } from '../match/score';
import { cards } from './card';
import { btn, el, FIELD_NAMES } from './dom';
import { keysPage } from './keys';
import { MenuHost, row, seg, settingRows } from './menu';

export type Page = 'match' | 'tactics' | 'card' | 'keys' | 'settings';
const TITLES: [Page, string][] = [['match', 'Match'], ['tactics', 'Tactics'], ['card', 'Scorecard'], ['keys', 'Controls'], ['settings', 'Settings']];
const balls = (n: number) => `${n} ball${n === 1 ? '' : 's'}`;
const bar = (v: number) => `<i class="lvl"><i style="width:${Math.round(v * 100)}%"></i></i>`;

function matchPage(g: Game) {
  const m = g.match, i = m.i, need = m.target - i.runs, rr = i.balls ? i.runs / i.balls * 6 : 0, per = i.perOver, top = Math.max(12, ...per), s = i.bat[i.striker], n = i.bat[i.nonStriker], b = i.bowl[i.bowler], e = el('div', 'standing'); e.style.setProperty('--c', g.batting.ink);
  const line = m.cur ? (need > 0 ? `${need} needed from ${balls(m.ballsLeft)}` : 'Scores passed') : `Projected ${Math.round(i.balls ? i.runs / i.balls * m.overs * 6 : 0)} at this rate`, was = m.cur ? m.inns[0].perOver : null, rrr = m.cur && m.ballsLeft ? need / m.ballsLeft * 6 : null;
  e.innerHTML = `<div class="big"><b>${i.runs}/${i.wkts}</b><span>${g.batting.name}, ${oversText(i.balls)} of ${m.overs} overs</span><em>${line}</em></div><dl><div><dt>Run rate</dt><dd>${rr.toFixed(2)}</dd></div>${rrr === null ? '' : `<div><dt>Needed</dt><dd>${rrr.toFixed(2)}</dd></div>`}<div><dt>Extras</dt><dd>${i.extras}</dd></div></dl>
  <table><tbody><tr><td>${s.name} <small>on strike</small></td><td class="r">${s.runs}</td><td>${balls(s.balls)}</td><td>${bar(g.confidence)}</td><td class="what">Confidence</td></tr><tr><td>${n.name}</td><td class="r">${n.runs}</td><td>${balls(n.balls)}</td><td></td><td></td></tr><tr><td>${b.name} <small>bowling</small></td><td class="r">${b.wkts}/${b.runs}</td><td>${oversText(b.balls)} overs</td><td>${bar(g.energy)}</td><td class="what">Energy</td></tr></tbody></table>
  <div class="overs" role="img" aria-label="Runs in each over">${Array.from({ length: m.overs }, (_, k) => `<div>${was ? `<i class="was" style="height:${(was[k] ?? 0) / top * 100}%"></i>` : ''}<i style="height:${(per[k] ?? 0) / top * 100}%"></i><span>${k + 1}</span></div>`).join('')}</div><p>Runs in each over${was ? `. ${g.bowling.name} in grey` : ''}</p>`; return e;
}
function tacticsPage(g: Game, close: () => void) {
  const e = el('div'), bat = g.userBats, k = bat ? 'bat' : 'bowl', names = bat ? BAT_MOOD : BOWL_MOOD, them = bat ? BOWL_MOOD[g.moods.bowl] : BAT_MOOD[g.moods.bat]; const note = el('p', 'tip'), tell = () => { note.textContent = (bat ? ['More time on the green, softer hits. Good for a new batter.', 'Normal timing and power.', 'Harder hits, but the green gets smaller.'] : ['Accurate and a little slower, with a wider green. Saves energy.', 'Normal pace, movement and accuracy.', 'Quicker with more movement. Harder to land, and tiring.'])[g.moods[k]]; };
  e.append(row(bat ? 'Batting aggression' : 'Bowling aggression', seg<Mood>([[0, names[0]], [1, names[1]], [2, names[2]]], g.moods[k], (v) => { g.mood(0, v); tell(); })), note, el('div', 'gauge', bat ? `<span>${g.striker.name}'s confidence</span>${bar(g.confidence)}<small>Runs and good balls played raise it. Being beaten lowers it.</small>` : `<span>${g.bowler.name}'s energy</span>${bar(g.energy)}<small>Attacking costs more. An over off brings some back.</small>`), el('div', 'gauge', `<span>${bat ? `${g.bowler.name} is bowling` : `${g.striker.name} is batting`}</span><b>${them}</b>`));
  const f = el('div', 'gauge', `<span>Field</span><b>${FIELD_NAMES[g.fieldName]}</b>${bat ? '' : '<small>Press F for the next one or G to move the men yourself, before the run-up.</small>'}`); e.append(f); if (!bat && g.phase === 'ready') e.append(btn('Move the fielders', () => { close(); void g.editField(); }, 'link')); tell(); return e;
}
export function pauseMenu(g: Game, H: MenuHost, start: Page, close: () => void, leave: () => void) {
  const T = g.setup.teams[0], c = el('div', 'card pausecard'), nav = el('nav'), body = el('section', 'body'), tabs = TITLES.map(([p, t]) => btn(t, () => show(p))); c.style.setProperty('--c', T.ink); c.style.setProperty('--on', T.on); c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Match menu'); let cur = start;
  const show = (p: Page) => { cur = p; tabs.forEach((b, k) => b.setAttribute('aria-pressed', String(TITLES[k][0] === p))); body.replaceChildren(...(p === 'match' ? [matchPage(g)] : p === 'tactics' ? [tacticsPage(g, close)] : p === 'card' ? [cards(g)] : p === 'keys' ? [keysPage(g.userBats ? 'bat' : 'bowl')] : settingRows(H))); body.scrollTop = 0; };
  let sure = false; const go = btn('Resume', close, 'go'), out = btn('Leave match', () => { if (!sure) { sure = true; out.textContent = 'Leave? Tap again'; setTimeout(() => { sure = false; out.textContent = 'Leave match'; }, 3000); } else leave(); }, 'out'); nav.append(el('h2', '', 'Paused'), go, ...tabs, out); c.append(nav, body); show(start);
  // arrows walk through the pages, so the menu works without the mouse
  c.onkeydown = (e) => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d) return; e.preventDefault(); const n = TITLES.findIndex(([p]) => p === cur), t = tabs[(n + d + tabs.length) % tabs.length]; t.click(); t.focus(); }; return c;
}
/** aggression on the playing screen: three steps, the two keys, and how the user's man is doing */
export class MoodBar {
  el = el('div', 'mood'); private steps: HTMLButtonElement[] = []; private g: Game | null = null; private key = ''; private lab: HTMLElement; private fill: HTMLElement; private foe: HTMLElement;
  constructor() {
    this.el.innerHTML = '<div class="h"><span></span><em></em></div><div class="s"><kbd>Z</kbd></div><div class="c"><span></span><i class="lvl"><i></i></i></div>'; const s = this.el.querySelector('.s')!; for (let k = 0; k < 3; k++) { const b = btn('', () => this.g?.mood(0, k as Mood)); b.tabIndex = -1; this.steps.push(b); s.append(b); } s.append(el('kbd', '', 'X')); this.lab = this.el.querySelector('.c span')!; this.fill = this.el.querySelector('.lvl i')!; this.foe = this.el.querySelector('.h em')!;
  }
  update(g: Game, keys: boolean) {
    this.g = g; const on = g.setup.user >= 0 && !g.paused && !g.asking && (g.userBats ? /ready|runup|flight/.test(g.phase) : g.phase === 'ready'); if (this.el.hidden === on) this.el.hidden = !on; if (!on) return; const bat = g.userBats, m = bat ? g.moods.bat : g.moods.bowl, v = bat ? g.confidence : g.energy, key = `${bat}|${m}|${bat ? g.moods.bowl : g.moods.bat}|${keys}|${v.toFixed(2)}|${g.match.i.striker}|${g.match.i.bowler}|${g.phase === 'ready'}`; if (key === this.key) return; this.key = key;
    this.el.className = `mood m${m}${bat ? '' : ' bowls'}${keys ? '' : ' plain'}`; this.el.querySelector('.h span')!.textContent = 'Aggression'; this.foe.textContent = bat ? `Bowler: ${BOWL_MOOD[g.moods.bowl]}` : g.phase === 'ready' ? `Batter: ${BAT_MOOD[g.moods.bat]}` : ''; this.steps.forEach((b, k) => { b.textContent = (bat ? BAT_MOOD : BOWL_MOOD)[k]; b.setAttribute('aria-pressed', String(k === m)); }); this.lab.textContent = bat ? 'Confidence' : 'Energy'; this.fill.style.width = `${Math.round(v * 100)}%`; this.fill.classList.toggle('low', v < .35);
  }
}
