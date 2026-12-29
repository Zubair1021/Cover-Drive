import './turn.mjs';
// node tools/shot.mjs out.png "lab.html?..." [w] [h] | several pairs separated by --
import puppeteer from 'puppeteer-core';
const args = process.argv.slice(2), jobs = []; for (let i = 0; i < args.length; i += 2) jobs.push([args[i], args[i + 1]]);
const [w, h] = (process.env.SIZE ?? '1600x900').split('x').map(Number);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist', '--no-first-run', '--mute-audio'], defaultViewport: { width: w, height: h } });
await Promise.all(jobs.map(async ([out, url]) => { const p = await b.newPage(); p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warn' && !/GPU stall|passive/.test(m.text())) console.log(out.split('/').pop(), m.type(), m.text().slice(0, 600)); }); p.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 500))); await p.goto('http://localhost:5199/' + url); try { await p.waitForFunction('window.ready===true', { timeout: 40000 }); } catch { console.log('timeout', url); } await p.screenshot({ path: out }); await p.close(); }));
await b.close();
