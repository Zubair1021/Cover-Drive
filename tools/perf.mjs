import './turn.mjs';
// Memory, leak, allocation and hitch checks against a running dev server (BASE, default http://localhost:5199).
//   node tools/perf.mjs memory [low,medium,high]     JS heap, array buffers, exact WebGL bytes, draw calls, triangles
//   node tools/perf.mjs leak [cycles] [quality]      plays whole matches with different teams and compares what survives
//   node tools/perf.mjs alloc [seconds] [quality]    where the frame loop allocates
//   node tools/perf.mjs hitch [seconds] [quality]    main-thread time of slow frames and of the one-off work inside them
// GPU bytes come from counting every WebGL allocation call, so render buffers, mipmaps and MSAA samples are included.
// JSON=file keeps the raw numbers, VERBOSE=1 lists the largest objects, SIZE=1280x720, SAME=1 repeats one fixture, DAY=1 alternates day and night, BOWL=1 lets the user bowl in hitch mode.
import puppeteer from 'puppeteer-core'; import { readFileSync, writeFileSync } from 'node:fs';
const [mode = 'memory', a1, a2] = process.argv.slice(2), BASE = process.env.BASE ?? 'http://localhost:5199', [w, h] = (process.env.SIZE ?? '1280x720').split('x').map(Number), verbose = !!process.env.VERBOSE, out = {};
const MB = (n) => (n / 1048576).toFixed(2), pad = (s, n) => String(s).padEnd(n), num = (s, n) => String(s).padStart(n);

/** runs in the page before anything else: exact ledger of live GL objects */
function ledger() {
  const live = new Map(), P = WebGL2RenderingContext.prototype, bound = new WeakMap(), G = (window.__gl = { live, made: { program: 0, texture: 0, buffer: 0 }, up: 0 });
  const st = (g) => { let s = bound.get(g); if (!s) bound.set(g, (s = { unit: 0, tex: new Map(), buf: new Map(), rb: null })); return s; };
  const wrap = (n, f) => { const o = P[n]; if (o) P[n] = function (...a) { const r = o.apply(this, a); f(this, a, r); return r; }; };
  const site = () => { Error.stackTraceLimit = 40; return (new Error().stack ?? '').split('\n').slice(4).map((l) => l.trim().replace(/^at /, '').replace(/https?:\/\/[^/]+\//, '').replace(/\?[^:]*/, '')).filter((l) => !/three|deps/.test(l)).slice(0, 4).join(' < '); };
  for (const [mk, rm, kind] of [['createTexture', 'deleteTexture', 'texture'], ['createBuffer', 'deleteBuffer', 'buffer'], ['createRenderbuffer', 'deleteRenderbuffer', 'renderbuffer'], ['createFramebuffer', 'deleteFramebuffer', 'framebuffer'], ['createVertexArray', 'deleteVertexArray', 'vao'], ['createProgram', 'deleteProgram', 'program']]) {
    wrap(mk, (_g, _a, r) => { if (r) live.set(r, { kind, bytes: 0, what: '', site: site() }); if (kind in G.made) G.made[kind]++; }); wrap(rm, (_g, a) => { if (a[0]) live.delete(a[0]); });
  }
  const BPP = { 0x8229: 1, 0x822B: 2, 0x8051: 3, 0x8058: 4, 0x8C41: 3, 0x8C43: 4, 0x8D62: 2, 0x8056: 2, 0x8057: 2, 0x822D: 2, 0x822F: 4, 0x881A: 8, 0x8814: 16, 0x822E: 4, 0x8230: 8, 0x8C3A: 4, 0x8C3D: 4, 0x8059: 4, 0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8CAD: 8, 0x8D7C: 4, 0x8D70: 16, 0x8D76: 8, 0x1908: 4, 0x1907: 3, 0x1903: 1, 0x8227: 2 };
  const NAME = { 0x8229: 'R8', 0x822B: 'RG8', 0x8058: 'RGBA8', 0x8C43: 'SRGB8_A8', 0x881A: 'RGBA16F', 0x8814: 'RGBA32F', 0x8C3A: 'R11G11B10F', 0x81A5: 'D16', 0x81A6: 'D24', 0x8CAC: 'D32F', 0x88F0: 'D24S8' }, nm = (f) => NAME[f] ?? '0x' + f.toString(16);
  const T = (g, t) => { const s = st(g); return s.tex.get(s.unit + ':' + (t >= 0x8515 && t <= 0x851A ? 0x8513 : t)); };
  wrap('activeTexture', (g, a) => { st(g).unit = a[0]; }); wrap('bindTexture', (g, a) => { const s = st(g); s.tex.set(s.unit + ':' + a[0], a[1]); });
  // the element array binding belongs to the vertex array object
  const EL = 0x8893; wrap('bindVertexArray', (g, a) => { st(g).vao = a[0]; }); wrap('bindBuffer', (g, a) => { const s = st(g); if (a[0] === EL) { (s.el ??= new Map()).set(s.vao ?? null, a[1]); } else s.buf.set(a[0], a[1]); }); wrap('bindRenderbuffer', (g, a) => { st(g).rb = a[1]; });
  const chain = (W, H, n) => { let t = 0; for (let i = 0; i < Math.floor(n); i++) t += Math.max(1, W >> i) * Math.max(1, H >> i); return t; };
  wrap('texStorage2D', (g, a) => { const o = live.get(T(g, a[0])); if (!o) return; const [t, n, f, W, H] = a; o.bytes = chain(W, H, n) * (BPP[f] ?? 4) * (t === 0x8513 ? 6 : 1); o.what = `${W}x${H} ${nm(f)} mips ${Math.floor(n)}${t === 0x8513 ? ' cube' : ''}`; G.up += o.bytes; });
  wrap('texImage2D', (g, a) => { const o = live.get(T(g, a[0])); if (!o) return; const f = a[2], src = a.length > 6 ? null : a[5], W = src ? src.width : a[3], H = src ? src.height : a[4]; if (!o.lv) o.lv = {}; o.lv[a[0] + ':' + a[1]] = W * H * (BPP[f] ?? 4); o.bytes = Object.values(o.lv).reduce((x, y) => x + y, 0); if (a[1] === 0) { o.what = `${W}x${H} ${nm(f)}`; o.d = [W, H, BPP[f] ?? 4]; } });
  wrap('generateMipmap', (g, a) => { const o = live.get(T(g, a[0])); if (o?.d) { o.bytes = chain(o.d[0], o.d[1], 1 + Math.floor(Math.log2(Math.max(o.d[0], o.d[1])))) * o.d[2]; if (!/mips/.test(o.what)) o.what += ' mips'; } });
  wrap('renderbufferStorage', (g, a) => { const o = live.get(st(g).rb); if (o) { o.bytes = a[2] * a[3] * (BPP[a[1]] ?? 4); o.what = `${a[2]}x${a[3]} ${nm(a[1])}`; } });
  wrap('renderbufferStorageMultisample', (g, a) => { const o = live.get(st(g).rb); if (o) { o.bytes = a[3] * a[4] * (BPP[a[2]] ?? 4) * Math.max(1, a[1]); o.what = `${a[3]}x${a[4]} ${nm(a[2])} x${a[1]}`; } });
  wrap('bufferData', (g, a) => { const s = st(g), o = live.get(a[0] === EL ? s.el?.get(s.vao ?? null) : s.buf.get(a[0])); if (!o) return; const d = a[1]; o.bytes = typeof d === 'number' ? d : a[4] ? a[4] * d.BYTES_PER_ELEMENT : d?.byteLength ?? 0; o.what = a[0] === EL ? 'index' : a[0] === 0x8A11 ? 'uniform' : 'vertex'; G.up += o.bytes; });
  G.sum = () => { const r = {}; for (const o of live.values()) { const k = (r[o.kind] ??= { n: 0, bytes: 0 }); k.n++; k.bytes += o.bytes; } return r; };
  G.list = (n) => { const r = {}; for (const o of live.values()) { const id = `${o.kind}|${o.what}|${o.site}`, e = (r[id] ??= { n: 0, bytes: 0, kind: o.kind, what: o.what, site: o.site }); e.n++; e.bytes += o.bytes; } return Object.values(r).sort((a, b) => b.bytes - a.bytes).slice(0, n); };
  let mark = new Set(); G.mark = () => { mark = new Set(live.keys()); }; G.fresh = () => { const r = {}; for (const [k, o] of live) if (!mark.has(k)) { const id = `${o.kind} ${o.what} | ${o.site}`; const e = (r[id] ??= { n: 0, bytes: 0 }); e.n++; e.bytes += o.bytes; } return Object.entries(r).sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 40); };
}

const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, protocolTimeout: 1800000, args: ['--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'], defaultViewport: { width: w, height: h } });
const sys = await b.target().createCDPSession();
async function open(opts, query) {
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('pageerror', String(e.stack ?? e).slice(0, 700))); p.on('console', (m) => { if (m.type() === 'error') console.log('console error', m.text().slice(0, 400)); });
  await p.evaluateOnNewDocument(ledger); await p.evaluateOnNewDocument((o) => localStorage.setItem('cover-drive.options', JSON.stringify(o)), opts);
  await p.goto(`${BASE}/?still&debug${query ?? ''}`); await p.waitForFunction('window.ready===true', { timeout: 120000 }); const c = await p.createCDPSession(); await c.send('Performance.enable'); await c.send('HeapProfiler.enable'); return { p, c };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function measure({ p, c }) {
  for (let i = 0; i < 4; i++) { await c.send('HeapProfiler.collectGarbage'); await wait(120); }
  const u = await c.send('Runtime.getHeapUsage'), m = Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])), g = await p.evaluate(() => { const i = app.E.R.info; return { gl: __gl.sum(), geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs.length, scene: app.E.scene.children.length }; });
  let rss = 0, gpu = 0; try { for (const q of (await sys.send('SystemInfo.getProcessInfo')).processInfo) { if (q.type !== 'renderer' && q.type !== 'GPU') continue; const k = +(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${q.id}/smaps_rollup`, 'utf8'))?.[1] ?? 0) * 1024; if (q.type === 'GPU') gpu += k; else rss = Math.max(rss, k); } } catch { /* not Linux */ }
  const s = g.gl, by = (k) => s[k]?.bytes ?? 0; return { heap: u.usedSize, buffers: u.backingStorageSize ?? 0, glTotal: by('texture') + by('renderbuffer') + by('buffer'), glTex: by('texture'), glRb: by('renderbuffer'), glBuf: by('buffer'), nTex: s.texture?.n ?? 0, nBuf: s.buffer?.n ?? 0, nRb: s.renderbuffer?.n ?? 0, nVao: s.vao?.n ?? 0, nFb: s.framebuffer?.n ?? 0, nProg: s.program?.n ?? 0, geometries: g.geometries, textures: g.textures, programs: g.programs, scene: g.scene, audio: m.AudioHandlers, nodes: m.Nodes, listeners: m.JSEventListeners, rss, gpu };
}
/** advance the match; draws every `draw`th frame so GPU objects are really created */
const run = (p, secs, draw = 1) => p.evaluate(async (n, d) => { for (let k = 0; k < n; k++) { if (k % d === 0) app.tick(1 / 60); else app.game.update(1 / 60); if (k % 6 === 0) await new Promise((r) => setTimeout(r)); } return `${app.game.phase} ${app.game.rig.shot}`; }, Math.round(secs * 60), draw);
const OPT = (q, x = {}) => ({ me: 'IND', them: 'AUS', overs: 2, difficulty: 'normal', night: true, quality: q, volume: .8, autoRun: false, replays: true, ...x });

if (mode === 'memory') {
  const rows = []; for (const q of (a1 ?? 'low,medium,high').split(',')) {
    const pg = await open(OPT(q), '&demo'), { p } = pg; const cam = async (shot) => { for (let k = 0; k < 2400; k++) { const s = await run(p, .1); if (s.endsWith(' ' + shot)) { if (shot === 'follow') await run(p, .5); break; } } return p.evaluate(() => { app.E.render(app.time); const i = app.E.R.info.render, lod = [0, 0, 0]; let tri = 0; for (const a of app.game.actors) { const m = a.ch.mesh; lod[a.ch.lod]++; tri += m.geometry.index.count / 3; } return { calls: i.calls, tris: i.triangles, lod: lod.join('/'), playerTris: tri, shot: app.game.rig.shot, res: app.E.resolution.join('x') }; }); };
    const bat = await cam('batting'), fol = await cam('follow'); await run(p, 40, 3); const m = await measure(pg); rows.push({ q, ...m, bat, fol }); out[q] = rows.at(-1); if (verbose) { console.log(`\n${q}: largest GL objects`); for (const o of await p.evaluate(() => __gl.list(45))) console.log(num(MB(o.bytes), 8), num(o.n, 4), pad(o.kind, 13), pad(o.what, 34), o.site.slice(0, 120)); } await p.close();
  }
  const line = (t, f) => console.log(pad(t, 34) + rows.map((r) => num(f(r), 22)).join('')); console.log(); line('quality', (r) => r.q); line('drawing size', (r) => r.bat.res); line('JS heap after GC, MB', (r) => MB(r.heap)); line('array buffers, MB', (r) => MB(r.buffers)); line('GL textures, MB', (r) => MB(r.glTex)); line('GL renderbuffers (MSAA, depth), MB', (r) => MB(r.glRb)); line('GL buffers, MB', (r) => MB(r.glBuf)); line('GL total, MB', (r) => MB(r.glTotal)); line('renderer / GPU process PSS, MB', (r) => `${MB(r.rss)} / ${MB(r.gpu)}`); line('geometries / textures / programs', (r) => `${r.geometries} / ${r.textures} / ${r.programs}`); for (const [k, t] of [['bat', 'batting'], ['fol', 'follow']]) { line(`${t}: draw calls (all passes)`, (r) => r[k].calls); line(`${t}: triangles (all passes)`, (r) => r[k].tris); line(`${t}: players at LOD 0/1/2`, (r) => r[k].lod); line(`${t}: player triangles, one pass`, (r) => r[k].playerTris); }
}

if (mode === 'leak') {
  const cycles = +(a1 ?? 4), pg = await open(OPT(a2 ?? 'medium')), { p } = pg, ids = await p.evaluate(async () => (await import('/src/match/teams.ts')).TEAMS.map((t) => t.id)); await p.evaluate(() => { try { app.snd.unlock(); } catch (e) { console.error('audio: ' + e.message); } }); for (let i = 0; i < 60; i++) await p.evaluate(() => app.tick(1 / 60));
  const cols = ['heap', 'buffers', 'glTotal', 'glTex', 'glRb', 'glBuf', 'nTex', 'nBuf', 'nVao', 'nFb', 'nProg', 'geometries', 'textures', 'programs', 'scene', 'audio', 'nodes', 'listeners'], show = (t, m) => console.log(pad(t, 26) + cols.map((k) => num(m[k] > 1e5 ? MB(m[k]) : m[k], Math.max(8, k.length + 1))).join('')); console.log(pad('', 26) + cols.map((k) => num(k, Math.max(8, k.length + 1))).join('')); const first = await measure(pg); show('menu at load', first); out.load = first; out.cycles = [];
  for (let c = 0; c < cycles; c++) {
    const n = process.env.SAME ? 0 : c, me = ids[(n * 2) % ids.length], them = ids[(n * 2 + 1) % ids.length];
    const info = await p.evaluate(async (me, them, night) => { app.opts.me = me; app.opts.them = them; app.opts.night = night; await app.begin(0, true); const g = app.game; let k = 0, wk = 0, rp = 0, last = ''; for (; k < 60 * 60 * 40; k++) { if (g.phase !== last) { if (g.phase === 'replay') rp++; last = g.phase; } if (k % 10 === 0) app.tick(1 / 60); else g.update(1 / 60); if (k % 12 === 0) { const b = document.querySelector('.hud .go'); if (b && g.phase !== 'done') b.click(); } if (g.phase === 'done') break; if (k % 60 === 0) await new Promise((r) => setTimeout(r)); } for (const i of g.match.inns) wk += i.wkts; for (let i = 0; i < 30; i++) app.tick(1 / 60); return { secs: Math.round(k / 60), wk, rp, done: g.phase, res: g.match.result }; }, me, them, process.env.DAY ? c % 2 === 0 : true);
    if (verbose) show(` in match ${c + 1}`, await measure(pg)); await p.evaluate(async () => { app.opts.me = 'IND'; await app.toMenu(); for (let i = 0; i < 30; i++) app.tick(1 / 60); }); await wait(3200); const m = await measure(pg); show(`${c + 1} ${me}-${them} ${info.wk}w ${info.rp}rep ${info.done}`, m); out.cycles.push({ me, them, ...info, ...m });
    if (c) { const fr = await p.evaluate(() => __gl.fresh()); if (verbose || c === cycles - 1) for (const [k, v] of fr.slice(0, 25)) console.log(`   made since last cycle: ${num(v.n, 4)} ${num(MB(v.bytes), 7)} MB  ${k.slice(0, 210)}`); } await p.evaluate(() => __gl.mark());
  }
}

if (mode === 'alloc') {
  const secs = +(a1 ?? 20), pg = await open(OPT(a2 ?? 'medium'), '&demo'), { p, c } = pg; await p.evaluate(() => { try { app.snd.unlock(); } catch (e) { console.error('audio: ' + e.message); } }); await run(p, 25); await c.send('HeapProfiler.collectGarbage'); await c.send('HeapProfiler.startSampling', { samplingInterval: 2048, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const t = await p.evaluate(async (n) => { const s = {}; for (let k = 0; k < n; k++) { app.tick(1 / 60); s[app.game.phase] = (s[app.game.phase] ?? 0) + 1; if (k % 10 === 0) await new Promise((r) => setTimeout(r)); } return s; }, secs * 60); const { profile } = await c.send('HeapProfiler.stopSampling');
  // this tool's own GL wrappers allocate argument arrays; they are the frames without a url
  const site = new Map(); let total = 0; const walk = (n) => { const f = n.callFrame, u = f.url.replace(/^https?:\/\/[^/]+\//, '').replace(/\?.*/, '').replace(/.*(node_modules|cache-\w+)\/(\.vite\/)?/, ''); if (n.selfSize && f.url) { const k = `${f.functionName || '(anonymous)'} ${u}:${f.lineNumber + 1}:${f.columnNumber + 1}`; site.set(k, (site.get(k) ?? 0) + n.selfSize); total += n.selfSize; } n.children.forEach(walk); }; walk(profile.head);
  const n = secs * 60; console.log(`frames ${n}, phases ${JSON.stringify(t)}\nallocated ${(total / n / 1024).toFixed(2)} KB per frame, ${(total / secs / 1048576).toFixed(2)} MB per second of play`); for (const [k, v] of [...site].sort((x, y) => y[1] - x[1]).slice(0, +(process.env.TOP ?? 40))) console.log(num((v / n).toFixed(0), 8), 'B/frame ', k); out.perFrame = total / n; out.sites = [...site].sort((x, y) => y[1] - x[1]).slice(0, 80);
}

if (mode === 'hitch') {
  const secs = +(a1 ?? 120), bowl = !!process.env.BOWL, pg = await open(OPT(a2 ?? 'medium', { overs: 5 })), { p, c } = pg; await p.evaluate(() => { try { app.snd.unlock(); } catch (e) { console.error('audio: ' + e.message); } for (let i = 0; i < 20; i++) app.tick(1 / 60); });
  const r = await p.evaluate(async (secs, bowl) => {
    // time spent in each interesting method, own time only, so nested work is not counted twice
    const S = {}, stack = [], note = (n, own, tot) => { const e = (S[n] ??= { n: 0, own: [], tot: [] }); e.n++; e.own.push(own); e.tot.push(tot); };
    let cur = []; const time = (o, k, n = k) => { const f = o[k]; if (typeof f !== 'function') return; o[k] = function (...a) { const t = performance.now(); stack.push(0); try { return f.apply(this, a); } finally { const d = performance.now() - t, kid = stack.pop(); if (stack.length) stack[stack.length - 1] += d; note(n, d - kid, d); if (d > .5) cur.push([n, d]); } }; };
    time(app.A, 'geometry', 'PlayerAssets.geometry'); const E = app.E, R = E.R; time(E, 'render', 'Engine.render'); time(E, 'resize', 'Engine.resize');
    await app.begin(bowl ? 1 : 0, !bowl); const g = app.game, G = Object.getPrototypeOf(g); for (const k of ['cast', 'spawn', 'kill', 'nextBall', 'beginRun', 'deliver', 'release', 'planBat', 'playShot', 'strikeBall', 'beginPlay', 'approach', 'take', 'decideThrow', 'throwTo', 'wicket', 'celebrate', 'boundary', 'endPlay', 'settle', 'startReplay', 'stepReplay', 'stadiumScreen', 'present', 'stepBall', 'afterBat', 'checkPads']) time(G, k, 'Game.' + k); for (const k of ['score', 'banner', 'caption', 'speed', 'timing', 'bowling', 'prompt', 'meter', 'overEnd', 'replay']) time(Object.getPrototypeOf(g.hud), k, 'Hud.' + k); time(Object.getPrototypeOf(g.rec), 'capture', 'Recorder.capture'); time(Object.getPrototypeOf(g.actors[0]), 'update', 'Actor.update'); time(app.crowd, 'setTeams', 'Crowd.setTeams');
    const slow = [], up = [], rd = []; let steps = 0; const M = () => ({ ...__gl.made, up: __gl.up });
    for (let k = 0; k < secs * 60; k++) {
      cur = []; const m0 = M(), ph = g.phase, t0 = performance.now(); g.update(1 / 60); const t1 = performance.now(); app.grass?.update(E.cam, app.time); E.render((app.time += 1 / 60)); const t2 = performance.now(), m1 = M(); up.push(t1 - t0); rd.push(t2 - t1); steps++;
      if (t2 - t0 > 8 || m1.program > m0.program) slow.push({ k, from: ph, to: g.phase, shot: g.rig.shot, update: t1 - t0, render: t2 - t1, programs: m1.program - m0.program, textures: m1.texture - m0.texture, buffers: m1.buffer - m0.buffer, kb: Math.round((m1.up - m0.up) / 1024), top: cur.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, d]) => `${n} ${d.toFixed(1)}`) });
      if (bowl) { if (g.phase === 'ready' && g.t > .5) g.bowlKey(); else if (g.phase === 'runup' && !g.locked && g.meter > .84) g.bowlKey(); } if (k % 10 === 0) { document.querySelector('.hud .picks button, .hud .go')?.click(); }
      await new Promise((r) => (k % 2 ? requestAnimationFrame(() => r()) : setTimeout(r)));
    }
    const q = (a, f) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * f))] ?? 0; }; return { steps, up: [q(up, .5), q(up, .95), q(up, .99), q(up, 1)], rd: [q(rd, .5), q(rd, .95), q(rd, .99), q(rd, 1)], slow, S: Object.entries(S).map(([n, e]) => ({ n, calls: e.n, medTot: q(e.tot, .5), maxTot: q(e.tot, 1), maxOwn: q(e.own, 1) })) };
  }, secs, bowl);
  const f = (x) => x.toFixed(2); console.log(`${r.steps} frames. update ms p50/95/99/max ${r.up.map(f).join(' / ')}   render (CPU) ms ${r.rd.map(f).join(' / ')}`); console.log(`\n${r.slow.length} frames over 8 ms or compiling a program`); for (const s of r.slow.slice(0, 60)) console.log(`#${s.k} ${s.from}>${s.to} ${s.shot} update ${f(s.update)} render ${f(s.render)} programs+${s.programs} textures+${s.textures} buffers+${s.buffers} ${s.kb}KB | ${s.top.join(', ')}`); console.log(`\n${pad('method', 28)}${num('calls', 8)}${num('median ms', 11)}${num('max ms', 9)}${num('max own', 9)}`); for (const s of r.S.sort((x, y) => y.maxTot - x.maxTot)) console.log(pad(s.n, 28) + num(s.calls, 8) + num(f(s.medTot), 11) + num(f(s.maxTot), 9) + num(f(s.maxOwn), 9)); Object.assign(out, r); void c;
}
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify(out, null, 1)); await b.close();
