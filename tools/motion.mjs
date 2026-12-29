// Retargets Mixamo mocap (run/walk/idle) to "delta from bind pose" world rotations on our skeleton.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseGlb } from './human.mjs';
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const inv = (q) => [-q[0], -q[1], -q[2], q[3]], rot = (q, v) => mul(mul(q, [...v, 0]), inv(q)).slice(0, 3), norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const between = (a, b) => { const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; return norm([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + d]); };
const slerp = (a, b, t) => { let d = a.reduce((s, v, i) => s + v * b[i], 0); const s = d < 0 ? -1 : 1; return norm(a.map((v, i) => v * (1 - t) + s * b[i] * t)); };
const CHILD = { Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head' };
for (const s of ['Left', 'Right']) Object.assign(CHILD, { [s + 'Shoulder']: s + 'Arm', [s + 'Arm']: s + 'ForeArm', [s + 'ForeArm']: s + 'Hand', [s + 'Hand']: s + 'HandMiddle1', [s + 'UpLeg']: s + 'Leg', [s + 'Leg']: s + 'Foot', [s + 'Foot']: s + 'ToeBase' });
export function bakeMotion(dir, out, bones, P, J, T) {
  const res = { fps: 30, bones: Object.keys(CHILD).concat('Head'), clips: {} };
  for (const [file, clips] of [['Xbot', { idle: 'idle', run: 'run', walk: 'walk' }], ['Soldier', { idle2: 'Idle', jog: 'Run', walk2: 'Walk' }]]) {
    const { json, read } = parseGlb(readFileSync(`${dir}/${file}.glb`)), nodes = json.nodes, parent = nodes.map(() => -1); nodes.forEach((n, i) => n.children?.forEach((c) => (parent[c] = i)));
    const id = (n) => nodes.findIndex((x) => x.name === 'mixamorig:' + n), world = (pose) => { const W = []; const f = (i) => { if (W[i]) return W[i]; const n = nodes[i], q = pose?.[i]?.r ?? n.rotation ?? [0, 0, 0, 1], t = pose?.[i]?.t ?? n.translation ?? [0, 0, 0], s = n.scale?.[0] ?? 1; if (parent[i] < 0) return (W[i] = { q, p: t, s }); const p = f(parent[i]); return (W[i] = { q: mul(p.q, q), p: rot(p.q, t.map((v) => v * p.s)).map((v, k) => v + p.p[k]), s: p.s * s }); }; nodes.forEach((_, i) => f(i)); return W; };
    // the bind pose comes from the inverse bind matrices: node transforms may already be posed
    const skin = json.skins[0], ibm = read(skin.inverseBindMatrices), rest = []; skin.joints.forEach((n, k) => { const m = ibm.subarray(k * 16, k * 16 + 16), c = [0, 1, 2].map((i) => norm([m[i * 4], m[i * 4 + 1], m[i * 4 + 2]])); // columns of inverse rotation
      const [a, b, d] = c, tr = a[0] + b[1] + d[2]; let q; if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(b[2] - d[1]) / s, (d[0] - a[2]) / s, (a[1] - b[0]) / s, s / 4]; } else if (a[0] > b[1] && a[0] > d[2]) { const s = Math.sqrt(1 + a[0] - b[1] - d[2]) * 2; q = [s / 4, (b[0] + a[1]) / s, (d[0] + a[2]) / s, (b[2] - d[1]) / s]; } else if (b[1] > d[2]) { const s = Math.sqrt(1 + b[1] - a[0] - d[2]) * 2; q = [(b[0] + a[1]) / s, s / 4, (d[1] + b[2]) / s, (d[0] - a[2]) / s]; } else { const s = Math.sqrt(1 + d[2] - a[0] - b[1]) * 2; q = [(d[0] + a[2]) / s, (d[1] + b[2]) / s, s / 4, (a[1] - b[0]) / s]; }
      const sc = Math.hypot(m[0], m[1], m[2]), t = [m[12], m[13], m[14]], R = inv(q); rest[n] = { q: R, p: rot(R, t).map((v) => -v / sc / sc * sc) , sc }; });
    // convert the bind frame to y-up, facing +z using body landmarks
    const p = (n) => rest[id(n)].p, up = norm(p('Head').map((v, k) => v - p('Hips')[k])), left = norm(p('LeftUpLeg').map((v, k) => v - p('RightUpLeg')[k])); let q1 = between(up, [0, 1, 0]); const l2 = rot(q1, left); q1 = mul(between(norm([l2[0], 0, l2[2]]), [1, 0, 0]), q1); if (Math.abs(rot(q1, left)[0] - 1) > .1) console.warn('bind axis', file, rot(q1, left));
    const wRest = world(null), leftA = null; void wRest; void leftA;
    const hipH = Math.abs(rot(q1, p('Hips').map((v, k) => v - p('LeftToeBase')[k]))[1]);
    for (const [name, an] of Object.entries(clips)) {
      const a = json.animations.find((x) => x.name === an), ch = a.channels.map((c) => ({ n: c.target.node, k: c.target.path, t: read(a.samplers[c.sampler].input), v: read(a.samplers[c.sampler].output) })), dur = Math.max(...ch.map((c) => c.t[c.t.length - 1])), F = Math.round(dur * 30), q = [], hips = [];
      let wq = null, h0 = null;
      for (let f = 0; f < F; f++) {
        const time = f / 30, pose = {}; for (const c of ch) { let i = 0; while (i < c.t.length - 2 && c.t[i + 1] <= time) i++; const u = c.t.length > 1 ? Math.min(1, Math.max(0, (time - c.t[i]) / (c.t[i + 1] - c.t[i]))) : 0, S = c.k === 'rotation' ? 4 : 3, x = [...c.v.subarray(i * S, i * S + S)], y = c.t.length > 1 ? [...c.v.subarray((i + 1) * S, (i + 1) * S + S)] : x; (pose[c.n] ??= {})[c.k === 'rotation' ? 'r' : c.k === 'translation' ? 't' : 's'] = S === 4 ? slerp(x, y, u) : x.map((v, k) => v + (y[k] - v) * u); }
        const W = world(pose);
        // world frame of the animation -> y up, facing +z (from frame-0 landmarks)
        if (!wq) { const hp = W[id('Hips')].p, hd = W[id('Head')].p, lu = W[id('LeftUpLeg')].p, ru = W[id('RightUpLeg')].p, vert = Math.abs(hd[1] - hp[1]) > Math.abs(hd[2] - hp[2]) ? [0, Math.sign(hd[1] - hp[1]), 0] : [0, 0, Math.sign(hd[2] - hp[2])]; wq = between(vert, [0, 1, 0]); const L = rot(wq, lu.map((v, k) => v - ru[k])); const yaw = norm([L[0], 0, L[2]]); void yaw; if (L[0] < 0) wq = mul([0, 1, 0, 0], wq); }
        const hp = rot(wq, W[id('Hips')].p); const row = [];
        for (const b of res.bones) { const i = id(b), dq = mul(mul(wq, W[i].q), inv(mul(q1, rest[i].q))); // rotation from the source T-pose, in our axes
          let al = [0, 0, 0, 1]; if (CHILD[b] && b !== 'Hips') { const sd = norm(rot(q1, p(CHILD[b]).map((v, k) => v - p(b)[k]))), a0 = J(b), a1 = J(CHILD[b]), td = norm(a1.map((v, k) => v - a0[k])); if (!/Spine|Neck/.test(b)) al = between(td, sd); } row.push(...mul(dq, al)); }
        q.push(row); hips.push(hp);
      }
      const foot = hipH; h0 = hips.reduce((s, v) => s + v[1], 0) / F; const sc = J('Hips')[1] / (foot + J('LeftToeBase')[1]);
      // drift of root removed; keep bob/sway relative to the mean
      const mx = hips.reduce((s, v) => s + v[0], 0) / F, dz = 0; void dz; const unit = Math.abs(h0) > 10 ? .01 : 1;
      res.clips[name] = { frames: F, dur: F / 30, q: q.flat().map((v) => Math.round(v * 1e4)), hips: hips.flatMap((v) => [(v[0] - mx) * unit, (v[1] - h0) * unit, 0]).map((v) => +v.toFixed(4)), h: +(h0 * unit).toFixed(4) };
      console.log('clip', name, F, 'hip', (h0 * unit).toFixed(3), 'sc', sc.toFixed(3), 'travel', hips.at(-1).map((v, k) => ((v - hips[0][k]) * unit).toFixed(2)).join(' '));
    }
  }
  writeFileSync(out, JSON.stringify(res));
}
