// @ts-expect-error node types are not installed for the browser code
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { strokeStart } from '../src/match/actor';
import { ALLOWED, Meter } from '../src/dev/anatomy';
import { all as clips } from '../src/dev/clips';
import { FIELD, KEEP, SHOTS, STANCE, UMPIRE } from '../src/players/actions';
import { ACTIONS } from '../src/players/bowling';
import { Clip, ctlBuf, holdBat, limitBat, limitPose, limitSpeed, mirror, Pose, solve } from '../src/players/rig';
import { Rng, V3, wrapPi } from '../src/core/math';
import { bodies, man, ok, strokes, DT, useBaked } from './man';
useBaked();
describe('every clip stays inside human limits', () => {
  for (const [name, clip] of Object.entries(clips)) for (const mir of [false, true]) it(name + (mir ? ' mirrored' : ''), () => {
    const m = new Meter(), buf = ctlBuf(), P = new Pose(), was = new Pose(), B = bodies[name.length % bodies.length]; for (let t = clip.start; t <= clip.end + 1e-6; t += DT) { clip.sample(t, buf); if (mir) mirror(buf); solve(B, buf, P, { mirrored: mir }); if (t > clip.start) { limitSpeed(B, P, was, DT); limitBat(P, was, DT); } holdBat(B, P, t > clip.start ? was : null, DT); limitPose(B, P); was.copy(P); m.add(B, P, DT, ' ' + t.toFixed(2)); } ok(m);
  });
});
describe('and so does everything played in between', () => {
  for (const mir of [false, true]) for (const lead of [.4, .235, .16, .08]) it(`lift, stroke ${lead * 1000} ms before the ball, run, turn back, stance` + (mir ? ' (left-hander)' : ''), () => {
    const { a, m, run } = man(true); for (const s of strokes) {
      a.place(-.2, 8.8, Math.PI); m.cut(); a.rest = new Clip([[0, STANCE]]); a.restMir = mir; const ball: V3 = [.5, 1.8, -9]; a.look = ball; a.lookW = 1; run(.6, s + ' stance'); a.act('lift', SHOTS.straight.clip, { t: -.62, end: -.36, mir, hold: true }, .3); run(.45, s + ' lift', (t) => { ball[2] = -9 + t * 30; ball[1] = 1.9 - t * 2; });
      a.act('shot', SHOTS[s].clip, { ...strokeStart(lead, s === 'defend' || s === 'reverse'), mir }, .12); run(lead + .28, s + ' shot', (t) => { if (t < lead) ball[2] = 4.5 + t / lead * 4; else { const u = t - lead; ball[0] = Math.sin(strokes.indexOf(s)) * u * 30; ball[2] = 8.5 - Math.cos(strokes.indexOf(s)) * u * 30; ball[1] = 1 + u * 6; } });
      if (lead > .2) { a.play!.end = Math.min(a.play!.end, .3); a.rest = null; a.accel = 9; a.goto(1.9, -9.35, 7.3, .25); a.turn = 12; a.lookW = .5; run(1.4, s + ' run', () => { ball[0] += .4; }); a.goto(1.9, 9, 7.3, .25); run(1.2, s + ' turn back'); a.target = null; run(.5, s + ' stop'); } else run(2.6, s + ' finish'); }
    ok(m);
  });
  it('bowler: walk, run in, bowl, follow the ball', () => { for (const { clip, rate, pace } of Object.values(ACTIONS)) for (const mir of [false, true]) { const { a, m, run } = man(false, bodies[2]); a.place(0, -25, 0); a.hasBall = true; a.look = [0, 1, 9]; a.lookW = 1; run(.4, 'mark'); a.goto(0, 0, pace); run(1.6, 'run-up'); a.target = null; a.act('bowl', clip, { mir, rate, root: [0, 0, clip.v[clip.v.length - 1][2]] }); const b: V3 = [0, 2, -8]; run(2.6, 'bowl', (t) => { a.look = b; if (t > 1) { b[2] -= .5; b[0] += .3; } }); ok(m); } });
  it('fielder: chase, dive, throw with the ball flying all round him', () => {
    const r = new Rng(4), { a, m, run } = man(false, bodies[4]), names = Object.keys(FIELD) as (keyof typeof FIELD)[]; a.place(5, 5, 0); const b: V3 = [0, 1, 0]; a.look = b; a.lookW = 1;
    for (let i = 0; i < 90; i++) { const c = FIELD[names[i % names.length]] as Clip; if (!(c instanceof Clip)) continue; const w = r.next() * 9, sp = 2 + r.next() * 14; const fly = () => { b[0] = a.pos[0] + Math.sin(w + a.pos[2]) * 3; b[2] = a.pos[2] + Math.cos(w * sp) * 3; b[1] = r.next() < .02 ? 6 : b[1] * .98; };
      a.ready = i % 3 === 0 ? 1 : 0; a.goto(a.pos[0] + (r.next() - .5) * 14, a.pos[2] + (r.next() - .5) * 14, i % 2 ? 6.6 : 3); run(.3 + r.next(), 'move ' + i, fly); if (i % 4 === 1) { a.face(b[0], b[2]); a.yaw = wrapPi(a.yawT); } a.target = null; a.act('dive', c, { mir: i % 2 === 0, root: [i % 5 ? 0 : 1.6, 0, 0] }, .15); a.reach = [...b]; a.reachW = .9; run(.2 + r.next() * .6, names[i % names.length] + ' ' + i, fly); a.reach = null; a.reachW = 0; if (i % 3) a.stopAct(.2); run(.5, 'after ' + i, fly); }
    ok(m);
  });
  it('keeper and umpires', () => { const { a, m, run } = man(false, bodies[1]); a.place(0, 0, 0); a.rest = new Clip([[0, KEEP]]); a.look = [0, 1, 20]; a.lookW = 1; run(.5, 'crouch'); for (const [k, c] of Object.entries(UMPIRE)) { a.act('sig', c as Clip); run(1.2, k); a.look = [Math.sin(k.length) * 5, 1, -3]; a.stopAct(.3); run(.5, 'after ' + k); } ok(m); });
  it('shows how close to the limits it gets', () => { expect(Object.keys(ALLOWED).length).toBeGreaterThan(10); });
});
