import type { KitColors } from '../players/materials';
import type { BowlStyle } from '../sim/delivery';
import { ActionName, usualAction } from '../players/bowling';
import type { Surface } from '../sim/ball';
export type Role = 'bat' | 'wk' | 'all' | 'bowl';
export interface PlayerInfo { name: string; no: number; role: Role; /** batting and bowling 0..1 */ bat: number; bowl: number; left: boolean; style: BowlStyle; leftArm: boolean; look: string; /** how they bowl */ action: ActionName }
export interface Team { id: string; name: string; short: string; kit: KitColors; /** graphics colour and the text colour that reads on it */ ink: string; on: string; looks: string; captain: string; /** everybody available */ squad: PlayerInfo[]; /** the eleven who play, in batting order */ players: PlayerInfo[] }
const S: Record<string, BowlStyle> = { f: 'fast', m: 'medium', o: 'offspin', l: 'legspin' };
/** "Name|no|role|bat|bowl|flags|action": flags L = bats left, A = bowls left-arm, then style letter. The first eleven are the usual side in batting order, the rest sit out.
 * Squads as named for the last matches of 2026. Shirt numbers and ratings are the game's own estimates; nobody's face or likeness is used. */
const squad = (looks: string, rows: string[]): PlayerInfo[] => rows.map((r, i) => { const [name, no, role, bat, bowl, fl, act] = r.split('|'), style = S[fl.slice(-1)]; return { name, no: +no, role: role as Role, bat: +bat / 100, bowl: +bowl / 100, left: fl.includes('L'), leftArm: fl.includes('A'), style, look: looks[(i * 5 + 2) % looks.length], action: (act as ActionName) || usualAction(style, +no) }; });
const team = (id: string, name: string, captain: string, looks: string, kit: KitColors, ink: string, rows: string[]): Team => { const all = squad(looks, rows); return { id, name, short: id, kit, ink, on: /^#(f|e)/.test(ink) ? '#10241a' : '#ffffff', looks, captain, squad: all, players: all.slice(0, 11) }; };
const kit = (primary: string, secondary: string, accent: string, trouser: string, pattern: number): KitColors => ({ primary, secondary, accent, trouser, pads: trouser, pattern });
export const TEAMS: Team[] = [
  team('IND', 'India', 'S. Iyer', 'abch', kit('#1c3faa', '#2f6fe0', '#ff6b1a', '#1c3faa', 4), '#1c3faa', ['V. Sooryavanshi|3|bat|88|10|LAo', 'A. Sharma|4|bat|92|48|LAo', 'I. Kishan|32|wk|86|0|Lo', 'S. Iyer|96|bat|88|8|l', 'T. Varma|72|bat|87|25|Lo', 'S. Dube|25|all|80|52|Lm|bustle', 'A. Patel|20|all|72|82|LAo|dart', 'N. Dhir|46|all|74|50|o|pivot', 'A. Singh|2|bowl|18|88|LAm|rhythm', 'M. Siraj|73|bowl|12|83|f|skid', 'V. Chakravarthy|29|bowl|8|91|l|flick', 'P. Singh|84|wk|80|0|o', 'S. Ahmed|47|all|58|66|LAo|pivot', 'G. Brar|15|bowl|20|74|Lf|tower', 'P. Yadav|16|bowl|10|74|f|classic']),
  team('AUS', 'Australia', 'M. Marsh', 'fgh', kit('#0b4f3a', '#ffcd00', '#ffcd00', '#0b4f3a', 0), '#0b5a40', ['M. Marsh|8|bat|90|30|m', 'M. Owen|61|all|80|50|m|bustle', 'S. Harper|76|wk|74|0|o', 'T. David|85|bat|87|10|o', 'L. Shaw|63|bat|72|0|o', 'N. Chaudhary|44|all|70|52|l|loop', 'J. Edwards|39|all|68|64|m|rhythm', 'J. Davies|51|all|55|68|LAo|pivot', 'N. Ellis|12|bowl|22|84|f|bustle', 'S. Johnson|54|bowl|12|80|LAf|tower', 'A. Zampa|88|bowl|14|89|l|scurry', 'T. Head|62|bat|92|35|Lo', 'J. Inglis|48|wk|86|0|o', 'C. Green|42|all|84|62|f|tower', 'J. Fraser-McGurk|23|bat|76|0|o', 'X. Bartlett|15|bowl|30|78|f|classic', 'M. Beardman|40|bowl|10|74|f|express', 'R. Meredith|24|bowl|10|76|f|gallop']),
  team('ENG', 'England', 'H. Brook', 'fghd', kit('#d4202a', '#1d3f94', '#14213d', '#14213d', 5), '#c01c28', ['P. Salt|61|wk|90|0|o', 'A. Donald|36|bat|76|5|o', 'T. Banton|98|bat|83|5|o', 'H. Brook|88|bat|91|10|m', 'J. Cox|93|bat|78|0|o', 'J. Coles|84|all|70|55|Ao|pivot', 'S. Curran|58|all|74|76|LAm|bustle', 'J. Overton|75|all|62|76|f|bustle', 'L. Dawson|83|all|52|78|Ao|dart', 'A. Rashid|95|bowl|22|90|l|loop', 'L. Wood|57|bowl|20|77|LAf|skid', 'W. Jacks|85|all|84|58|o|pivot', 'J. Bethell|82|all|84|50|LAo|dart', 'B. Duckett|17|bat|86|0|Lo', 'J. Root|66|bat|90|35|o', 'J. Archer|22|bowl|25|91|f|classic', 'T. Rew|31|wk|70|0|o', 'H. Crocombe|54|bowl|10|72|f|classic']),
  team('PAK', 'Pakistan', 'S. Farhan', 'achb', kit('#1f8a4c', '#0b4d2c', '#ffffff', '#0b4d2c', 6), '#0f6b3a', ['S. Farhan|51|bat|84|0|o', 'F. Zaman|39|bat|85|10|LAo', 'S. Ayub|63|all|82|60|Lo|flick', 'H. Nawaz|77|bat|80|0|o', 'M. Sadaqat|16|all|82|50|LAo|pivot', 'K. Nafay|36|wk|72|0|o', 'S. Khan|7|all|68|78|l|loop', 'I. Randhawa|33|all|58|66|m|rhythm', 'Razaullah|6|bowl|40|80|f|sling', 'N. Shah|71|bowl|25|84|f|classic', 'A. Ahmed|40|bowl|10|89|l|flick', 'B. Azam|56|bat|89|0|o', 'S. Afridi|10|bowl|35|89|LAf|gallop', 'H. Rauf|97|bowl|12|84|f|express', 'S. Moqim|13|bowl|10|82|LAl|steep', 'S. Mirza|92|bowl|10|78|Am|rhythm', 'A. Minhas|90|all|55|68|LAo|pivot', 'A. Samad|32|bat|74|10|l']),
  team('SA', 'South Africa', 'T. Bavuma', 'dgfh', kit('#ffc72c', '#e0a800', '#00693e', '#00693e', 7), '#00693e', ['Q. de Kock|12|wk|91|0|Lo', 'R. Rickelton|44|bat|85|0|Lo', 'T. Bavuma|11|bat|82|0|m', 'M. Breetzke|35|bat|83|5|m', 'A. Markram|4|bat|88|50|o|pivot', 'D. Miller|10|bat|88|0|Lo', 'M. Jansen|70|all|68|85|Af|tower', 'C. Bosch|37|all|60|74|f|bustle', 'K. Maharaj|16|bowl|35|85|Ao|pivot', 'K. Rabada|25|bowl|28|90|Lf|classic', 'A. Nortje|20|bowl|10|84|f|express', 'T. Stubbs|30|bat|85|20|o', 'T. de Zorzi|33|bat|78|5|Lo', 'B. Fortuin|45|bowl|35|74|Ao|dart', 'L. Ngidi|22|bowl|10|84|f|rhythm']),
  team('NZ', 'New Zealand', 'M. Santner', 'gfhe', kit('#0b0b0d', '#1e5fa8', '#c0c5ca', '#0b0b0d', 8), '#17191d', ['F. Allen|16|bat|87|0|o', 'T. Seifert|43|wk|86|0|o', 'D. Conway|88|bat|84|0|Lm', 'G. Phillips|23|all|90|55|o|pivot', 'D. Mitchell|75|all|85|50|m|rhythm', 'M. Bracewell|4|all|74|64|Lo|pivot', 'M. Santner|74|all|62|86|LAo|dart', 'M. Henry|21|bowl|30|86|f|classic', 'A. Milne|20|bowl|15|83|f|express', 'L. Ferguson|69|bowl|12|85|f|skid', 'J. Duffy|27|bowl|10|86|f|classic', 'N. Smith|10|all|42|74|m|bustle', 'K. Jamieson|12|bowl|35|80|f|tower', 'B. Jacobs|70|bat|75|0|o', 'B. Tickner|13|bowl|10|74|m|bustle']),
  team('WI', 'West Indies', 'S. Hope', 'deb', kit('#7b1230', '#f2b632', '#6ec1e4', '#7b1230', 9), '#7b1230', ['S. Hope|4|wk|88|0|m', 'K. Pooran|21|bat|78|5|m', 'S. Hetmyer|2|bat|85|0|Lo', 'R. Powell|52|bat|83|25|m', 'S. Rutherford|68|bat|84|25|Lm', 'R. Chase|10|all|68|66|o|pivot', 'R. Shepherd|16|all|74|70|f|bustle', 'S. Springer|54|all|50|70|f|bustle', 'A. Hosein|7|bowl|32|85|LAo|dart', 'G. Motie|64|bowl|25|82|LAo|pivot', 'S. Joseph|70|bowl|15|82|Lf|express', 'M. Forde|5|all|42|74|m|rhythm', 'J. Andrew|15|bat|70|0|o', 'Q. Sampson|43|all|72|40|m', 'K. Paul|60|all|45|70|f|skid']),
  team('SL', 'Sri Lanka', 'Kusal Mendis', 'bcae', kit('#1746a2', '#0a1f4d', '#ffc20e', '#0a1f4d', 10), '#143886', ['P. Nissanka|18|bat|88|0|o', 'Kusal Mendis|13|wk|86|0|l', 'S. Jayawardena|26|bat|74|10|Lo', 'Kamindu Mendis|21|all|82|50|Lo|dart', 'D. Shanaka|7|all|82|55|m|rhythm', 'J. Liyanage|95|all|74|35|m', 'C. Wickramasinghe|22|all|60|58|Lm|bustle', 'M. Theekshana|61|bowl|18|86|o|flick', 'D. Chameera|5|bowl|18|82|f|express', 'E. Malinga|97|bowl|10|80|Lf|classic', 'N. Thushara|53|bowl|8|82|m|sling', 'L. Udara|32|bat|72|0|o', 'V. Viyaskanth|59|bowl|22|76|l|loop', 'T. Rathnayake|94|all|35|72|Lo|pivot', 'B. Fernando|71|bowl|10|76|Am|rhythm']),
];
/** the wicketkeeper of the eleven: the first specialist in the order */
export const keeperOf = (t: Team) => Math.max(0, t.players.findIndex((p) => p.role === 'wk'));
/** what is wrong with an eleven, or null when it can play */
export const elevenProblem = (p: PlayerInfo[]) => (p.length !== 11 ? 'Pick eleven players' : !p.some((x) => x.role === 'wk') ? 'You need a wicketkeeper' : p.filter((x) => x.bowl >= .5).length < 5 ? 'You need at least five players who can bowl' : null);
/** put a saved eleven (shirt names in batting order) on the field; anything that does not fit leaves the usual side */
export function setEleven(t: Team, names?: string[]) { const p = (names ?? []).map((n) => t.squad.find((x) => x.name === n)).filter((x, i, l): x is PlayerInfo => !!x && l.indexOf(x) === i); t.players = elevenProblem(p) ? t.squad.slice(0, 11) : p; }
export const teamById = (id: string) => TEAMS.find((t) => t.id === id)!;
/** who can bowl, best first, except that somebody quick takes the new ball */
export function bowlersOf(t: Team) { const l = t.players.map((_, i) => i).filter((i) => t.players[i].bowl >= .5).sort((a, b) => t.players[b].bowl - t.players[a].bowl).slice(0, 6), q = l.findIndex((i) => t.players[i].style === 'fast'); if (q > 0) l.unshift(...l.splice(q, 1)); return l; }
export interface VenueInfo { id: string; name: string; seats: [string, string]; pitch: string; note: string; /** mowing pattern and tint of the grass */ mow: [number, number, number, number]; surface: Surface }
/** what the groundsman can prepare instead of the usual strip */ export type PitchKind = 'True' | 'Dry' | 'Green';
export const VENUES: VenueInfo[] = [
  { id: 'harbour', name: 'Harbour Oval', seats: ['#1f4fae', '#e9edf2'], pitch: 'True', note: 'Even bounce, good for strokeplay', mow: [0, 1, 1, 1], surface: { bounce: .60, grip: .38, seam: 0 } },
  { id: 'crescent', name: 'Crescent Park', seats: ['#0f6a43', '#dfe5dc'], pitch: 'Dry', note: 'Grips and turns for the spinners', mow: [2, 1.16, 1.02, .90], surface: { bounce: .55, grip: .48, seam: 0 } },
  { id: 'foundry', name: 'The Foundry', seats: ['#9b1c2c', '#3b4048'], pitch: 'Green', note: 'Quick, with extra bounce for seamers', mow: [1, .88, 1.05, .92], surface: { bounce: .67, grip: .34, seam: .5 } },
];
/** colour of the soil, and how much live grass is left in it */
export const SOIL: Record<string, [number, number, number, number]> = { True: [1, 1, 1, 1], Dry: [1.10, .95, .78, .15], Green: [.88, .92, .77, 1.8] };
/** a ground, with its own pitch or the one that was asked for */
export function venueOf(id: string, pitch?: string): VenueInfo { const v = VENUES.find((x) => x.id === id) ?? VENUES[0], p = VENUES.find((x) => x.pitch === pitch); return p && p !== v ? { ...v, pitch: p.pitch, note: p.note, surface: p.surface } : v; }
/** field settings: [bearing from the batter in degrees (0 = back past the bowler, + = off side), distance] for a right-hander. keeper and bowler are separate */
export type FieldSet = [number, number, string][];
export const FIELDS: Record<'attack' | 'balanced' | 'defend' | 'spin', FieldSet> = {
  attack: [[158, 17, 'first slip'], [151, 17.5, 'second slip'], [100, 26, 'point'], [60, 27, 'cover'], [22, 28, 'mid-off'], [-22, 28, 'mid-on'], [-68, 26, 'midwicket'], [-140, 60, 'fine leg'], [128, 58, 'third man']],
  balanced: [[158, 17, 'slip'], [98, 27, 'point'], [58, 28, 'cover'], [18, 28, 'mid-off'], [-20, 28, 'mid-on'], [-62, 28, 'midwicket'], [-104, 60, 'deep square leg'], [-144, 59, 'fine leg'], [70, 61, 'deep cover']],
  defend: [[104, 28, 'point'], [46, 28, 'extra cover'], [-38, 28, 'midwicket'], [72, 61, 'deep cover'], [14, 62, 'long-off'], [-16, 62, 'long-on'], [-64, 61, 'deep midwicket'], [-108, 60, 'deep square leg'], [134, 58, 'third man']],
  spin: [[160, 5.5, 'slip'], [96, 26, 'point'], [54, 27, 'cover'], [18, 28, 'mid-off'], [-30, 28, 'midwicket'], [14, 62, 'long-off'], [-18, 62, 'long-on'], [-72, 61, 'deep midwicket'], [-112, 58, 'deep square leg']],
};

/** balls of the innings with only two fielders allowed out: the first three overs in ten */
export const powerplay = (overs: number) => Math.max(1, Math.round(overs * .3)) * 6;
/** distance a fielder may stand and still count as inside the ring */
export const RING = 28.5;
const NAMED: [number, number, number, string][] = [[158, 12, 24, 'slip'], [140, 8, 24, 'gully'], [98, 14, 45, 'point'], [120, 14, 45, 'backward point'], [62, 14, 45, 'cover'], [38, 14, 45, 'extra cover'], [14, 14, 48, 'mid-off'], [-14, 14, 48, 'mid-on'], [-46, 14, 45, 'midwicket'], [-92, 14, 45, 'square leg'], [-140, 14, 45, 'short fine leg'], [142, 24, 45, 'short third'], [60, 0, 14, 'silly mid-off'], [-60, 0, 14, 'short leg'], [160, 0, 12, 'slip'], [-160, 0, 24, 'leg slip'],
  [134, 45, 70, 'third man'], [98, 45, 70, 'deep point'], [66, 45, 70, 'deep cover'], [36, 45, 70, 'deep extra cover'], [12, 48, 70, 'long-off'], [-12, 48, 70, 'long-on'], [-40, 45, 70, 'cow corner'], [-66, 45, 70, 'deep midwicket'], [-102, 45, 70, 'deep square leg'], [-142, 45, 70, 'fine leg']];
const gap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
export const positionName = (deg: number, d: number) => { let n = '', b = 1e9; for (const [a, lo, hi, name] of NAMED) { const e = gap(a, deg) + (d < lo ? lo - d : d > hi ? d - hi : 0) * 4; if (e < b) { b = e; n = name; } } return n; };
/** why the umpires would not allow this field, or null */
export function fieldProblem(f: FieldSet, pp: boolean): string | null {
  const out = f.filter(([, d]) => d > RING).length, most = pp ? 2 : 5; if (out > most) return pp ? `Powerplay: only 2 outside the ring, you have ${out}` : `Only 5 outside the ring, you have ${out}`;
  const behind = f.filter(([a]) => ((a % 360) + 360) % 360 > 182 && ((a % 360) + 360) % 360 < 268).length; return behind > 2 ? 'Only 2 behind square on the leg side' : null;
}

/** two graphics colours that can always be told apart */
export function inks(a: Team, b: Team): [string, string] { const c = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)), x = c(a.ink), y = c(b.ink); return [a.ink, Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 60 ? b.kit.secondary : b.ink]; }
export function ratings(t: Team) { const avg = (v: number[]) => Math.round(v.reduce((p, q) => p + q, 0) / v.length * 100); return { bat: avg(t.players.slice(0, 7).map((p) => p.bat)), bowl: avg(bowlersOf(t).slice(0, 5).map((i) => t.players[i].bowl)) }; }
export const stars = (t: Team) => [[...t.players].sort((a, b) => b.bat - a.bat)[0], t.players[bowlersOf(t)[0]]];
