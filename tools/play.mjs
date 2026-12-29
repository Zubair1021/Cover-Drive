import './turn.mjs';
// Drives the real page headlessly. node tools/play.mjs <outdir> [seconds] [query]
// Steps the game with a fixed clock, logs scoring and takes a picture at each interesting phase.
import puppeteer from 'puppeteer-core'; import { mkdirSync } from 'node:fs';
const [out, secs = '30', query = 'demo&still&debug', every = '0'] = process.argv.slice(2), [w, h] = (process.env.SIZE ?? '960x540').split('x').map(Number); mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist', '--mute-audio', '--enable-precise-memory-info'], defaultViewport: { width: w, height: h } });
const p = await b.newPage(); p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warn' && !/GPU stall/.test(m.text()))) console.log(m.type(), m.text().slice(0, 500)); }); p.on('pageerror', (e) => console.log('pageerror', String(e.stack ?? e).slice(0, 900)));
await p.goto('http://localhost:5199/?' + query); await p.waitForFunction('window.ready===true', { timeout: 60000 }); if (process.env.EVAL) console.log(await p.evaluate(process.env.EVAL));
let n = 0; const step = +every || .5; for (let t = 0; t < +secs; t += step) { const s = await p.evaluate(async (d) => { const a = window.app; for (let k = 0; k < Math.round(d * 60); k++) { a.game.update(1 / 60); if (k % 12 === 0) await Promise.resolve(); } a.tick(0.0001); const g = a.game, i = g.match.i; return `${g.phase} ${g.rig.shot} ${i.runs}/${i.wkts} ${i.balls} t=${g.t.toFixed(2)} pick=${g.pick?.name ?? '-'} ball=${g.ball.p.map((x) => x.toFixed(1))} runs=${g.runs.n}${g.runs.going ? '>' : ''}`; }, step); if (every !== '0') await p.screenshot({ path: `${out}/${String(n).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 80 }); console.log(n++, s); }
await b.close();
