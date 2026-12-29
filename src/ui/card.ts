// Scorecard with batting, bowling and a wagon wheel for each innings.
import type { Game } from '../match/game';
import { oversText, Innings } from '../match/score';
import { btn, el } from './dom';

function wheel(g: Game, inn: number, color: string) {
  const S = 172, k = S / 2 / 68, L = g.wagon.filter((w) => w.inn === inn && (w.runs || Math.hypot(w.x, w.z) > 12)), line = (x: number, z: number, r: number) => { const X = x, Z = 8.8 - z, n = Math.min(1, 66 / Math.hypot(X, Z)); return `<line x1="${S / 2}" y1="${S / 2 + 8.8 * k}" x2="${(S / 2 + X * n * k).toFixed(1)}" y2="${(S / 2 + Z * n * k).toFixed(1)}" stroke="${r === 6 ? '#b3202a' : r === 4 ? color : '#9aa5af'}" stroke-width="${r >= 4 ? 2 : 1.1}"/>`; };
  return `<svg class="wagon" viewBox="0 0 ${S} ${S}" role="img" aria-label="Wagon wheel"><circle cx="${S / 2}" cy="${S / 2}" r="${66 * k}" fill="#eef1f3"/><circle cx="${S / 2}" cy="${S / 2}" r="${28 * k}" fill="none" stroke="#cfd5da" stroke-dasharray="3 3"/><rect x="${S / 2 - 2}" y="${S / 2 - 10 * k}" width="4" height="${20 * k}" fill="#cdbb95"/>${L.map((w) => line(w.x, w.z, w.runs)).join('')}</svg>`;
}
function innings(g: Game, i: Innings, n: number) {
  const T = g.setup.teams[i.team], bat = i.bat.filter((b) => b.in || b.out).map((b) => `<tr><td>${b.name}</td><td class="how">${b.out ?? 'not out'}</td><td class="r">${b.runs}</td><td>${b.balls}</td><td>${b.fours}</td><td>${b.sixes}</td></tr>`).join(''), bowl = i.bowl.filter((b) => b.balls || b.runs).map((b) => `<tr><td>${b.name}</td><td>${oversText(b.balls)}</td><td>${b.runs}</td><td class="r">${b.wkts}</td><td>${b.balls ? (b.runs / b.balls * 6).toFixed(1) : '0.0'}</td></tr>`).join('');
  return `<div><table><thead><tr><th>Batting</th><th></th><th>R</th><th>B</th><th>4s</th><th>6s</th></tr></thead><tbody>${bat}<tr><td>Extras</td><td></td><td class="r">${i.extras}</td><td></td><td></td><td></td></tr></tbody></table></div><div><table><thead><tr><th>Bowling</th><th>O</th><th>R</th><th>W</th><th>Econ</th></tr></thead><tbody>${bowl}</tbody></table>${wheel(g, n, T.ink)}</div>`;
}
/** both innings with tabs, for the menu inside a match */
export function cards(g: Game) {
  const m = g.match, e = el('div'), cols = el('div', 'cols'), tabs = el('div', 'tabs'); let cur = m.inns.length - 1; const draw = () => { cols.innerHTML = innings(g, m.inns[cur], cur); [...tabs.children].forEach((t, k) => t.setAttribute('aria-pressed', String(k === cur))); }; m.inns.forEach((i, k) => tabs.append(btn(`${g.setup.teams[i.team].name} ${i.runs}/${i.wkts}`, () => { cur = k; draw(); }))); e.append(tabs, cols); draw(); return e;
}
export function scorecard(g: Game, title: string, actions: [string, () => void, string][], star?: { name: string; team: number; note: string }) {
  const m = g.match, c = el('div', 'card'), head = el('header'), cols = el('div', 'cols'), foot = el('footer'), tabs = el('div', 'tabs'); let cur = m.inns.length - 1;
  const draw = () => { const i = m.inns[cur], T = g.setup.teams[i.team]; c.style.setProperty('--c', T.ink); c.style.setProperty('--on', T.on); head.innerHTML = `<div><h2>${title}</h2><p>${T.name} innings</p></div><div class="big">${i.runs}/${i.wkts} <small style="font-size:.5em">(${oversText(i.balls)})</small></div>`; cols.innerHTML = innings(g, i, cur); [...tabs.children].forEach((t, k) => t.setAttribute('aria-pressed', String(k === cur))); };
  if (m.inns.length > 1) m.inns.forEach((i, k) => tabs.append(btn(g.setup.teams[i.team].short, () => { cur = k; draw(); }))); const acts = el('div', 'doit'); for (const [t, f, k] of actions) acts.append(btn(t, f, `go ${k}`)); foot.append(tabs, acts); c.append(head); if (star?.name) { const p = el('p', 'star', `<span>Player of the match</span><b>${star.name}</b><em>${star.note}</em>`); p.style.setProperty('--c', g.setup.teams[star.team].ink); c.append(p); } c.append(cols, foot); draw(); return c;
}
