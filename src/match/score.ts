// Limited-overs scoring. Pure state, no rendering.
export type Dismissal = 'bowled' | 'caught' | 'lbw' | 'run out' | 'stumped';
export interface BatLine { name: string; runs: number; balls: number; fours: number; sixes: number; out: string | null; in: boolean }
export interface BowlLine { name: string; balls: number; runs: number; wkts: number }
export interface BallEvent { runs: number; bat: boolean; extra?: 'wide' | 'noball' | 'bye' | 'legbye'; boundary?: 4 | 6; wicket?: { how: Dismissal; fielder?: string; striker: boolean } }
export interface Innings { team: number; bat: BatLine[]; bowl: BowlLine[]; runs: number; wkts: number; balls: number; extras: number; striker: number; nonStriker: number; next: number; bowler: number; lastBowler: number; over: string[]; freeHit: boolean; fow: string[]; perOver: number[] }
export const oversText = (b: number) => `${Math.floor(b / 6)}.${b % 6}`;
export class Match {
  inns: Innings[] = []; cur = 0; done = false; result = '';
  constructor(public teams: { name: string; short: string; players: string[]; bowlers: number[] }[], public overs: number, public first: number, public wickets = 10) { this.inns.push(this.make(first)); }
  private make(team: number): Innings { const T = this.teams[team], O = this.teams[1 - team]; const bat = T.players.map((name, i) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null, in: i < 2 })); return { team, bat, bowl: O.players.map((name) => ({ name, balls: 0, runs: 0, wkts: 0 })), runs: 0, wkts: 0, balls: 0, extras: 0, striker: 0, nonStriker: 1, next: 2, bowler: O.bowlers[0], lastBowler: -1, over: [], freeHit: false, fow: [], perOver: [0] }; }
  get i() { return this.inns[this.cur]; } get target() { return this.cur === 1 ? this.inns[0].runs + 1 : 0; } get batTeam() { return this.teams[this.i.team]; } get bowlTeam() { return this.teams[1 - this.i.team]; }
  get ballsLeft() { return this.overs * 6 - this.i.balls; }
  get inningsOver() { const i = this.i; return i.wkts >= this.wickets || i.balls >= this.overs * 6 || (this.cur === 1 && i.runs >= this.target); }
  /** apply one ball. Returns what the caller must do next. */
  ball(e: BallEvent): { overEnd: boolean; inningsEnd: boolean; newBatter: boolean } {
    const i = this.i, s = i.bat[i.striker], b = i.bowl[i.bowler], legal = e.extra !== 'wide' && e.extra !== 'noball', pen = legal ? 0 : 1; const total = e.runs + pen; i.runs += total; i.perOver[i.perOver.length - 1] += total;
    if (e.extra !== 'wide') s.balls++; if (e.bat) { s.runs += e.runs; if (e.boundary === 4) s.fours++; if (e.boundary === 6) s.sixes++; } else i.extras += e.runs; i.extras += pen;
    if (e.extra !== 'bye' && e.extra !== 'legbye') b.runs += total; if (legal) { i.balls++; b.balls++; }
    let tag = e.wicket ? 'W' : e.extra === 'wide' ? (e.runs ? `${e.runs + 1}wd` : 'wd') : e.extra === 'noball' ? (e.runs ? `${e.runs + 1}nb` : 'nb') : e.runs === 0 ? '0' : String(e.runs); if (e.extra === 'bye' || e.extra === 'legbye') tag = `${e.runs}${e.extra === 'bye' ? 'b' : 'lb'}`; i.over.push(tag);
    if (e.runs % 2 === 1) this.swap(); let newBatter = false;
    if (e.wicket) { const crossed = e.runs % 2 === 1, idx = e.wicket.striker !== crossed ? i.striker : i.nonStriker, o = i.bat[idx]; i.wkts++; const bn = b.name; o.out = e.wicket.how === 'bowled' ? `b ${bn}` : e.wicket.how === 'caught' ? (e.wicket.fielder === bn ? `c & b ${bn}` : `c ${e.wicket.fielder} b ${bn}`) : e.wicket.how === 'lbw' ? `lbw b ${bn}` : e.wicket.how === 'stumped' ? `st ${e.wicket.fielder} b ${bn}` : `run out (${e.wicket.fielder})`; o.in = false; if (e.wicket.how !== 'run out') b.wkts++; i.fow.push(`${i.runs}/${i.wkts} (${o.name}, ${oversText(i.balls)})`);
      if (i.wkts < this.wickets && i.next < i.bat.length) { i.bat[i.next].in = true; if (idx === i.striker) i.striker = i.next; else i.nonStriker = i.next; i.next++; newBatter = true; } }
    if (e.extra === 'noball') i.freeHit = true; else if (legal) i.freeHit = false;
    const inningsEnd = this.inningsOver, overEnd = legal && i.balls % 6 === 0 && !inningsEnd; return { overEnd, inningsEnd, newBatter };
  }
  swap() { const i = this.i, t = i.striker; i.striker = i.nonStriker; i.nonStriker = t; }
  endOver() { const i = this.i; this.swap(); i.lastBowler = i.bowler; i.over = []; i.perOver.push(0); }
  maxOvers() { return Math.max(1, Math.ceil(this.overs / 5)); }
  bowlerOptions() { const i = this.i; let o = this.bowlTeam.bowlers.filter((b) => b !== i.lastBowler && i.bowl[b].balls < this.maxOvers() * 6); if (!o.length) o = this.bowlTeam.bowlers.filter((b) => b !== i.lastBowler); return o; }
  setBowler(n: number) { this.i.bowler = n; }
  nextInnings() { if (this.cur === 0) { this.inns.push(this.make(1 - this.first)); this.cur = 1; return true; } this.finish(); return false; }
  /** the batting side's chance of winning, 0..1, from runs, balls and wickets left */
  get chance() {
    const i = this.i, left = this.ballsLeft, w = this.wickets - i.wkts, all = this.overs * 6; if (this.cur === 1) { if (i.runs >= this.target) return 1; if (!left || !w) return 0; }
    const rate = 1.32 + .5 / Math.sqrt(this.overs), more = w ? left * rate * (.40 + .60 * Math.min(1, w * 12 / Math.max(1, left))) : 0, gap = i.runs + more - (this.cur ? this.target - .5 : all * rate), sd = this.cur ? Math.max(1.4, Math.sqrt(left) * 1.9) : 4 + Math.sqrt(all) * 2.1;
    return Math.min(.99, Math.max(.01, 1 / (1 + Math.exp(-1.7 * gap / sd))));
  }
  get runsWinner() { const [a, b] = this.inns; return !b || a.runs === b.runs ? -1 : b.runs > a.runs ? b.team : a.team; }
  finish() { this.done = true; const [a, b] = this.inns, A = this.teams[a.team], B = this.teams[b.team]; if (b.runs > a.runs) { const w = this.wickets - b.wkts; this.result = `${B.name} won by ${w} wicket${w === 1 ? '' : 's'}`; } else if (b.runs === a.runs) this.result = 'Match tied'; else { const r = a.runs - b.runs; this.result = `${A.name} won by ${r} run${r === 1 ? '' : 's'}`; } return b.runs > a.runs ? b.team : b.runs === a.runs ? -1 : a.team; }
}
