import { expect, it } from 'vitest';
import { ballOnBody, BODY_R, solidBodies } from '../src/match/bodies';
import type { Actor } from '../src/match/actor';
const man = (x: number, z: number, vx = 0, vz = 0) => ({ pos: [x, 0, z], vel: [vx, 0, vz], speed: Math.hypot(vx, vz), play: null, ch: { body: { s: 1 } } }) as unknown as Actor;
const run = (list: Actor[], T: number, a: Actor | null = null) => { let near = 9; for (let t = 0; t < T; t += 1 / 60) { for (const m of list) { m.pos[0] += m.vel[0] / 60; m.pos[2] += m.vel[2] / 60; } solidBodies(list, a, null, 1 / 60); near = Math.min(near, Math.hypot(list[0].pos[0] - list[1].pos[0], list[0].pos[2] - list[1].pos[2])); } return near; };
it('two players running at each other go round, not through', () => { const a = man(0, 0, 0, 6), b = man(.05, 8, 0, -6); expect(run([a, b], 2)).toBeGreaterThan(BODY_R * 1.6); expect(a.pos[2]).toBeGreaterThan(8); });
it('a runner keeps the line and the fielder gives way', () => { const a = man(0, -8, 0, 7), b = man(.1, -3); run([a, b], 2, a); expect(Math.abs(a.pos[0])).toBeLessThan(.02); expect(Math.abs(b.pos[0])).toBeGreaterThan(.3); });
it('nobody stands inside the stumps', () => { const a = man(.05, 10.06), b = man(20, 0); run([a, b], 1); expect(Math.hypot(a.pos[0], a.pos[2] - 10.06)).toBeGreaterThan(.4); });
it('the ball rebounds off a body', () => { const p = [.05, 1, -9.2], v = [0, 0, -30]; expect(ballOnBody(p, v, man(0, -9.35))).toBe(true); expect(v[2]).toBeGreaterThan(0); });
