import './turn.mjs';
// node tools/sheet.mjs out.jpg cols "url" "url" ... (tiles are SIZE each)
import puppeteer from 'puppeteer-core'; import sharp from 'sharp';
const [out, cols, ...urls] = process.argv.slice(2), [w, h] = (process.env.SIZE ?? '800x360').split('x').map(Number), C = +cols;
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: w, height: h } });
const tiles = []; let i = 0; await Promise.all(Array.from({ length: 4 }, async () => { const p = await b.newPage(); p.on('pageerror', (e) => console.log(String(e).slice(0, 300))); while (i < urls.length) { const k = i++; await p.goto('http://localhost:5199/' + urls[k]); await p.waitForFunction('window.ready===true', { timeout: 30000 }); tiles[k] = await p.screenshot(); } await p.close(); })); await b.close();
await sharp({ create: { width: C * w, height: Math.ceil(urls.length / C) * h, channels: 3, background: '#000' } }).composite(tiles.map((input, k) => ({ input, left: (k % C) * w, top: Math.floor(k / C) * h }))).jpeg({ quality: 85 }).toFile(out);
