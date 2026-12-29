import { describe, expect, it } from 'vitest'; import { strokeStart } from '../src/match/actor'; import { SHOTS } from '../src/players/actions'; import { ctlBuf, mirror, Pose, solve } from '../src/players/rig'; import { bodies, DT, man, strokes, useBaked } from './man'; import { fresh } from './fresh';
describe('stored swing paths', () => {
  // worked out again in two test files at once: right-handers here, left-handers in swings-left
  fresh(false);
  it('bring the bat to the ball on time, early or late', () => {
    expect(useBaked()).toBe(true);    const buf = ctlBuf(), P = new Pose(), far: string[] = []; for (const mir of [false, true]) for (const s of strokes) for (const n of [11, 14, 24]) {
      const { a, run } = man(true), o = a.ch.pose.bat; a.place(-.2, 8.8, Math.PI); a.act('lift', SHOTS.straight.clip, { t: -.62, end: -.36, mir, hold: true }, .3); run(.45, 'lift'); a.act('shot', SHOTS[s].clip, { ...strokeStart(n / 60, s === 'defend'), mir }, .09); for (let i = 0; i < n; i++) a.update(DT);
      SHOTS[s].clip.sample(0, buf); if (mir) mirror(buf); solve(bodies[0], buf, P, { mirrored: mir }); const d = Math.hypot(...[0, 1, 2].map((k) => o.p[k] + o.d[k] * .69 - P.bat.p[k] - P.bat.d[k] * .69)); if (d > .06) far.push(`${s} ${n} ${mir ? 'left ' : ''}${(d * 100).toFixed(0)} cm`);
    } expect(far.join(' | ')).toBe('');
  });
});
