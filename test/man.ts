// A player without a picture, for tests that only look at the pose.
// @ts-expect-error node types are not installed for the browser code
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { Actor } from '../src/match/actor';
import { Meter } from '../src/dev/anatomy';
import { SHOTS, ShotName } from '../src/players/actions';
import { Body, Pose, unpackTracks } from '../src/players/rig';
import { Motion } from '../src/players/motion';
import { V3, v3 } from '../src/core/math';
export const read = (f: string) => JSON.parse(readFileSync(new URL('../public/assets/players/' + f, import.meta.url), 'utf8')), meta = read('players.json'), motion = new Motion(read('motion.json'), meta.bones.map((b: string[]) => b[0])), DT = 1 / 60;
export const bodies = meta.looks.map((l: never) => new Body(meta, l)) as Body[];
let phase = .1;
export const man = (bat: boolean, B = bodies[0]) => {
  const ch = { body: B, pose: new Pose(), pos: v3(), yaw: 0, write() {}, placeBat() {}, toLocal(o: V3, w: V3) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), x = w[0] - this.pos[0], z = w[2] - this.pos[2]; o[0] = c * x - s * z; o[1] = w[1] - this.pos[1]; o[2] = s * x + c * z; return o; } };
  const a = new Actor(ch as never, motion); a.phase = phase = (phase + .37) % 1; a.idle = 'idle'; if (bat) a.bat = {} as never; const m = new Meter(); return { a, m, run(T: number, label: string, f?: (t: number) => void) { for (let t = 0; t < T; t += DT) { f?.(t); a.update(DT); m.add(B, ch.pose, DT, ` ${label} ${t.toFixed(2)}`); } } };
};
export const ok = (m: Meter) => expect(m.bad().join(' | ')).toBe('');
export const strokes = Object.keys(SHOTS) as ShotName[];
/** the stored swing paths, as the game loads them */
export const baked = new Int16Array(new Uint8Array(readFileSync(new URL('../public/assets/players/swings.bin', import.meta.url))).buffer);
export const useBaked = () => unpackTracks(baked, strokes.map((s) => SHOTS[s].clip));
