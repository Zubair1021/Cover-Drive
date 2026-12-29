// Solid players. Everyone is an upright cylinder: they look ahead and curve round each other, and never overlap.
// Nothing here allocates; it runs over at most fifteen players every step.
import type { Actor } from './actor';
import { STUMP_Z } from '../world/field';

/** shoulder radius; two players keep twice this between their centres */
export const BODY_R = .36;
const GAP = BODY_R * 2, SEE = 3.2, WIDE = GAP + .22, STUMPS = .46;
/** who gives way: a higher number holds its line. Bowling and batting strokes never move, runners have right of way over fielders */
export function claim(a: Actor, running: boolean): number { const k = a.play?.kind; if (k && /^(bowl|shot|lift|settle)$/.test(k)) return 4; if (running) return 3; if (k && /dive|catch|pickup/.test(k)) return 2.5; if (a.speed > 3) return 1.5; return 1; }

const held = new Float32Array(24);
function steer(a: Actor, b: Actor, dt: number) {
  const s = Math.hypot(a.vel[0], a.vel[2]); if (a.speed < .8 || s < .1) return; const ux = a.vel[0] / s, uz = a.vel[2] / s, rx = b.pos[0] - a.pos[0], rz = b.pos[2] - a.pos[2], ahead = rx * ux + rz * uz; if (ahead < 0 || ahead > SEE) return; const side = rx * -uz + rz * ux; if (Math.abs(side) > WIDE) return;
  if (b.speed > .8 && (b.vel[0] * ux + b.vel[2] * uz) > a.speed - .4) return; const way = side > 0 ? -1 : 1, v = (1 - Math.abs(side) / WIDE) * (1 - ahead / SEE) * Math.min(4.2, .9 + a.speed * .7) * dt; a.pos[0] += -uz * way * v; a.pos[2] += ux * way * v;
}
/** a player lying on the ground is as long as they are tall: `at` receives the point of the body nearest to (x, z) */
const spot = [0, 0]; function nearest(a: Actor, x: number, z: number) {
  spot[0] = a.pos[0]; spot[1] = a.pos[2]; const g = a.play?.ground; if (!g || a.play!.t < g.down[0] - .1 || a.play!.t > g.down[1]) return;
  const P = a.ch.pose.p, h = P[5], f = P[6 + 16], c = Math.cos(a.yaw), s = Math.sin(a.yaw), hx = a.pos[0] + c * h[0] + s * h[2], hz = a.pos[2] - s * h[0] + c * h[2], fx = a.pos[0] + c * f[0] + s * f[2] - hx, fz = a.pos[2] - s * f[0] + c * f[2] - hz, l = fx * fx + fz * fz || 1, u = Math.max(0, Math.min(1, ((x - hx) * fx + (z - hz) * fz) / l));
  spot[0] = hx + fx * u; spot[1] = hz + fz * u;
}
export function solidBodies(list: Actor[], runA: Actor | null, runB: Actor | null, dt: number) {
  const n = list.length; for (let i = 0; i < n; i++) held[i] = claim(list[i], list[i] === runA || list[i] === runB);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = list[i], b = list[j]; nearest(a, b.pos[0], b.pos[2]); const ax = spot[0], az = spot[1]; nearest(b, ax, az); const dx = spot[0] - ax, dz = spot[1] - az, d2 = dx * dx + dz * dz; if (d2 > SEE * SEE) continue; const pa = held[i], pb = held[j]; if (pa <= pb) steer(a, b, dt); if (pb <= pa) steer(b, a, dt);
    if (d2 >= GAP * GAP) continue; const d = Math.sqrt(d2), nx = d > .01 ? dx / d : 1, nz = d > .01 ? dz / d : 0, wa = pa === pb ? .5 : pa > pb ? 0 : 1, over = (GAP - d) * Math.min(1, dt * 22); a.pos[0] -= nx * over * wa; a.pos[2] -= nz * over * wa; b.pos[0] += nx * over * (1 - wa); b.pos[2] += nz * over * (1 - wa);
  }
  // nobody walks through the stumps
  for (let i = 0; i < n; i++) { const a = list[i]; if (held[i] >= 4) continue; for (let e = -1; e < 2; e += 2) { const dx = a.pos[0], dz = a.pos[2] - e * STUMP_Z, d = Math.hypot(dx, dz); if (d >= STUMPS) continue; const k = (STUMPS - d) * Math.min(1, dt * 22), nx = d > .01 ? dx / d : 1; a.pos[0] += nx * k; a.pos[2] += (d > .01 ? dz / d : 0) * k; } }
}
/** the ball against a body: returns true and deflects the ball when it hits */
export function ballOnBody(p: number[], v: number[], a: Actor, radius = .23): boolean {
  if (p[1] > 1.84 * a.ch.body.s) return false; const dx = p[0] - a.pos[0], dz = p[2] - a.pos[2], d2 = dx * dx + dz * dz; if (d2 > radius * radius) return false; const d = Math.sqrt(d2) || 1, nx = dx / d, nz = dz / d, vn = v[0] * nx + v[2] * nz; if (vn >= 0) return false;
  v[0] -= 1.25 * vn * nx; v[2] -= 1.25 * vn * nz; v[0] *= .45; v[1] = v[1] * .4 + .5; v[2] *= .45; p[0] = a.pos[0] + nx * radius; p[2] = a.pos[2] + nz * radius; return true;
}
