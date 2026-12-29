import { FieldSet, FIELDS, inks, Team, TEAMS, teamById, VENUES } from '../match/teams';
import type { Difficulty } from '../match/game';
import type { Quality } from '../core/engine';
import type { Sound } from '../core/audio';
import { btn, el, ICON } from './dom';
import { ground, shirt, teamFacts } from './kit';
import { elevenPage } from './eleven';
import { fieldEditor } from './field';
import { keysPage } from './keys';

export interface Options { me: string; them: string; /** the player has chosen the sides */ picked: boolean; overs: number; difficulty: Difficulty; night: boolean; venue: string; quality: Quality; volume: number; music: boolean; /** separate switches for the match sounds */ ball: boolean; steps: boolean; crowd: boolean; calls: boolean; autoRun: boolean; replays: boolean; guide: boolean; /** chosen sides, by team */ elevens?: Record<string, string[]>; /** the user's own field */ field?: FieldSet }
export interface CareerRecord { played: number; won: number; best: string; bestRuns: number }
export interface MenuHost { opts: Options; record: CareerRecord; snd: Sound; save(): void; showTeams(): void; inset(px: number): void; light(): void; quality(q: Quality): void; volume(v: number): void; sounds(): void; play(batFirst: number): void }

export const seg = <T,>(items: [T, string][], cur: T, f: (v: T) => void) => { const s = el('div', 'seg'); items.forEach(([v, t]) => { const b = btn(t, () => { [...s.children].forEach((c) => c.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); f(v); }); b.setAttribute('aria-pressed', String(v === cur)); s.append(b); }); return s; };
export const row = (t: string, c: HTMLElement) => { const r = el('div', 'row', `<span>${t}</span>`); r.append(c); return r; };

export class Menu {
  root = el('div', 'menu'); private sheet = el('section', 'sheet'); private front = el('section', 'front'); private ro: ResizeObserver;
  constructor(host: HTMLElement, private H: MenuHost) { this.root.append(this.sheet, this.front); host.append(this.root); this.ro = new ResizeObserver(() => { const w = this.sheet.hidden ? 0 : this.sheet.offsetWidth; this.H.inset(w > innerWidth * .8 ? 0 : w); }); this.ro.observe(this.sheet); this.home(); }
  dispose() { this.ro.disconnect(); this.root.remove(); }
  private page(cls: string, ...n: (HTMLElement | string)[]) { this.sheet.hidden = false; this.front.hidden = true; this.sheet.className = `sheet ${cls}`; this.sheet.replaceChildren(...n); this.sheet.scrollTop = 0; }
  private back(f: () => void) { return btn(`${ICON.prev}Back`, f, 'back'); }
  private get me() { return teamById(this.H.opts.me); } private get them() { return teamById(this.H.opts.them); }
  private accent() { const s = document.documentElement.style; s.setProperty('--bat', this.me.ink); s.setProperty('--bat-on', this.me.on); }

  home() {
    this.accent(); const o = this.H.opts, r = this.H.record, v = VENUES.find((x) => x.id === o.venue)!, col = inks(this.me, this.them), side = (t: Team, c: string) => `<span class="t" style="--c:${c};--on:${c === t.ink ? t.on : '#fff'}">${shirt(t)}<b>${t.name}</b></span>`;
    const strip = btn(`${side(this.me, col[0])}${side(this.them, col[1])}<span class="w"><span><b>${v.name}</b><small>${o.overs} overs, ${o.night ? 'under lights' : 'afternoon start'}</small></span></span><span class="play">Play</span>`, () => this.match(), 'strip next');
    const nav = el('nav'); nav.append(btn('Controls', () => this.controls()), btn('Settings', () => this.settings())); const head = el('div', 'head', `<h1>Cover<br>Drive</h1>${r.played ? `<dl class="record"><div><dt>Played</dt><dd>${r.played}</dd></div><div><dt>Won</dt><dd>${r.won}</dd></div><div><dt>Best score</dt><dd>${r.best}</dd></div></dl>` : ''}`);
    this.sheet.hidden = true; this.front.hidden = false; this.front.replaceChildren(nav, head, strip); this.H.inset(0);
  }
  match() {
    const o = this.H.opts, vs = el('div', 'versus'), grounds = el('div', 'grounds'); const set = <K extends keyof Options>(k: K) => (v: Options[K]) => { o[k] = v; this.H.save(); };
    const draw = () => { vs.replaceChildren(); const col = inks(this.me, this.them); (['me', 'them'] as const).forEach((k, n) => { const t: Team = k === 'me' ? this.me : this.them, s = el('div', 'side', `<header><span>${k === 'me' ? 'You' : 'Opponent'}</span></header>${shirt(t)}<b>${t.name}</b><div class="facts">${teamFacts(t)}</div>`); s.style.setProperty('--c', col[n]); s.style.setProperty('--on', col[n] === t.ink ? t.on : '#fff'); const step = (d: number) => { let i = TEAMS.indexOf(t); const other = o[k === 'me' ? 'them' : 'me']; do i = (i + d + TEAMS.length) % TEAMS.length; while (TEAMS[i].id === other); o[k] = TEAMS[i].id; o.picked = true; this.H.save(); draw(); this.accent(); this.H.showTeams(); }; const p = btn(ICON.prev, () => step(-1)), q = btn(ICON.next, () => step(1)); p.setAttribute('aria-label', 'Previous team'); q.setAttribute('aria-label', 'Next team'); s.querySelector('header')!.append(p, q); s.append(btn('Playing eleven', () => this.eleven(t), 'pick')); vs.append(s); }); };
    const drawG = () => { grounds.replaceChildren(...VENUES.map((v) => { const b = btn(`${ground(v)}<b>${v.name}</b><span>${v.note}</span>`, () => { set('venue')(v.id); drawG(); this.H.light(); }); b.setAttribute('aria-pressed', String(v.id === o.venue)); return b; })); }; draw(); drawG();
    this.page('wide', this.back(() => this.home()), el('h2', '', 'Match setup'), vs, grounds, row('Overs', seg<number>([[2, '2'], [5, '5'], [10, '10'], [20, '20']], o.overs, set('overs'))), row('Difficulty', seg<Difficulty>([['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], o.difficulty, set('difficulty'))), row('Running between wickets', seg<boolean>([[false, 'You call'], [true, 'Automatic']], o.autoRun, set('autoRun'))), row('Start', seg<boolean>([[false, 'Afternoon'], [true, 'Floodlit']], o.night, (v) => { set('night')(v); this.H.light(); })), row('Your own field', btn(o.field ? 'Change it' : 'Set it', () => this.field(), 'link')), btn('Go to the toss', () => this.toss(), 'go stick'));
  }
  private eleven(t: Team) { this.page('wide', this.back(() => this.match()), el('h2', '', `${t.name} eleven`), ...elevenPage(t, (names) => { const e = (this.H.opts.elevens ??= {}); if (names) e[t.id] = names; else delete e[t.id]; this.H.save(); }), btn('Done', () => this.match(), 'go stick')); }
  private field() { const o = this.H.opts, v = el('div', 'veil'), t = this.me; v.append(fieldEditor({ set: o.field ?? FIELDS.balanced, hand: 1, pp: false, kit: t.ink, ink: t.on, done: (f) => { v.remove(); if (f) { o.field = f; this.H.save(); this.match(); } } })); this.root.append(v); }
  private toss() {
    const coin = el('div', 'coin', '<i>H</i><i>T</i>'), msg = el('p', 'call', 'Call it in the air.'), acts = el('div', 'stack'); let done = false;
    const call = (c: string) => { if (done) return; done = true; acts.replaceChildren(); const r = Math.random() < .5 ? 'Heads' : 'Tails'; coin.classList.add(r === 'Heads' ? 'h' : 't'); this.H.snd.coin(); msg.textContent = 'Up it goes'; setTimeout(() => { if (!acts.isConnected) return; if (r === c) { msg.textContent = `${r}. You won the toss.`; acts.append(btn('Bat first', () => this.H.play(0), 'go'), btn('Bowl first', () => this.H.play(1), 'go alt')); } else { const bat = Math.random() < .5 ? 1 : 0; msg.textContent = `${r}. ${this.them.name} won it and will ${bat ? 'bat' : 'bowl'}.`; acts.append(btn('Take the field', () => this.H.play(bat), 'go')); } }, 1250); };
    acts.append(btn('Heads', () => call('Heads'), 'go'), btn('Tails', () => call('Tails'), 'go alt')); const w = el('div', 'mid'); w.append(coin, msg, acts); this.page('', this.back(() => this.match()), el('h2', '', 'The toss'), w);
  }
  private controls() { this.page('wide', this.back(() => this.home()), el('h2', '', 'Controls'), keysPage(), el('p', 'credit', 'On a phone, turn the wheel to aim and tap the buttons on the right.')); }
  settings() { this.page('', this.back(() => this.home()), el('h2', '', 'Settings'), ...settingRows(this.H), el('p', 'credit', 'An unofficial fan game. Squads follow the news of December 2026; ratings are our own, and shirts and bats carry no real logos. Asset credits are in CREDITS.md.')); }
}
/** every kind of sound has its own switch */
const SOUNDS = [['music', 'Music'], ['ball', 'Bat and ball'], ['steps', "Bowler's running"], ['crowd', 'Crowd'], ['calls', 'Player calls']] as const;
export function settingRows(H: MenuHost) {
  const o = H.opts, yn: [boolean, string][] = [[true, 'On'], [false, 'Off']];
  return [row('Graphics', seg<Quality>([['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], o.quality, (q) => { o.quality = q; H.save(); H.quality(q); })), row('All sound', seg<number>([[0, 'Off'], [.45, 'Quiet'], [.8, 'Full']], o.volume, (v) => { o.volume = v; H.save(); H.volume(v); })), ...SOUNDS.map(([k, name]) => row(name, seg(yn, o[k], (v) => { o[k] = v; H.save(); H.sounds(); if (v && k === 'ball') H.snd.bat(1, 26); if (v && k === 'steps') H.snd.footstep(1); if (v && k === 'calls') H.snd.call(true); if (v && k === 'crowd') H.snd.crowdOoh(.6); }))), row('On-screen help', seg(yn, o.guide, (v) => { o.guide = v; H.save(); })), row('Automatic running', seg(yn, o.autoRun, (v) => { o.autoRun = v; H.save(); })), row('Replays', seg(yn, o.replays, (v) => { o.replays = v; H.save(); }))];
}
