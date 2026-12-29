// Picking the playing eleven: tap two names to swap them, on the field or off it. The order is the batting order.
import { ACTIONS } from '../players/bowling';
import { elevenProblem, keeperOf, PlayerInfo, Team } from '../match/teams';
import { btn, el } from './dom';
const ROLE = { bat: 'Batter', wk: 'Keeper', all: 'All-rounder', bowl: 'Bowler' };
export function elevenPage(t: Team, save: (names: string[] | undefined) => void): HTMLElement[] {
  let pick: PlayerInfo | null = null; const on = el('ol', 'eleven'), off = el('ul', 'eleven bench'), msg = el('p', 'warn'), help = el('p', 'tip');
  const how = (p: PlayerInfo) => (p.bowl >= .45 ? `${p.leftArm ? 'Left-arm' : 'Right-arm'} ${p.style === 'offspin' ? 'finger spin' : p.style === 'legspin' ? 'wrist spin' : p.style}, ${ACTIONS[p.action].name.toLowerCase()}` : `${p.left ? 'Left' : 'Right'}-hand bat`);
  const tap = (p: PlayerInfo) => { if (!pick) { pick = p; draw(); return; } if (pick === p) { pick = null; draw(); return; } const L = [...t.players], a = L.indexOf(pick), b = L.indexOf(p); if (a < 0 && b < 0) { pick = p; draw(); return; } if (a >= 0) L[a] = p; if (b >= 0) L[b] = pick; pick = null; const bad = elevenProblem(L); if (bad) { msg.textContent = bad; msg.hidden = false; draw(true); return; } t.players = L; save(L.map((x) => x.name)); draw(); };
  const line = (p: PlayerInfo, n: number) => { const b = btn(`<i>${n || ''}</i><s>${p.no}</s><span><b>${p.name}${p.name === t.captain ? ' <u title="Captain">C</u>' : ''}${n && t.players[keeperOf(t)] === p ? ' <u title="Wicketkeeper">WK</u>' : ''}</b><small>${ROLE[p.role]}. ${how(p)}</small></span><em>${Math.round(p.bat * 100)}</em><em>${p.bowl >= .3 ? Math.round(p.bowl * 100) : ''}</em>`, () => tap(p)); b.setAttribute('aria-pressed', String(p === pick)); const li = el('li'); li.append(b); return li; };
  const draw = (keep = false) => { if (!keep) msg.hidden = true; help.textContent = pick ? `Now tap who changes places with ${pick.name}.` : 'Tap a player, then tap the one to swap with. The order is the batting order.'; on.replaceChildren(...t.players.map((p, i) => line(p, i + 1))); off.replaceChildren(...t.squad.filter((p) => !t.players.includes(p)).map((p) => line(p, 0))); };
  draw(); const top = el('div', 'elevenhead', `<span>Bat</span><span>Bowl</span>`), reset = btn('Usual eleven', () => { t.players = t.squad.slice(0, 11); pick = null; save(undefined); draw(); }, 'link'); return [help, msg, top, on, el('h3', '', 'On the bench'), off, reset];
}
