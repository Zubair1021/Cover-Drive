import './turn.mjs';
// Photographs the real ball and ground for the loading screen. Needs the dev server on port 5199.
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';
const OUT = 'public/assets/boot/', b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist'], defaultViewport: { width: 1600, height: 900 } }), p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', String(e.stack ?? e).slice(0, 300)));
try {
  await p.goto('http://localhost:5199/?still&q=high', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.ready, { timeout: 60000 });
  await p.evaluate(() => { const a = window.app, E = a.E; document.querySelector('#boot').style.display = document.querySelector('#ui').style.display = 'none'; for (const m of a.game.actors) { m.ch.mesh.visible = false; if (m.bat) m.bat.visible = false; } a.game.ballMesh.visible = false; const c = E.cam; c.clearViewOffset(); c.fov = 40; c.position.set(-.75, .30, 12.9); c.lookAt(.35, 1.5, 0); c.updateProjectionMatrix(); c.updateMatrixWorld(); E.focus.dist = 3; E.focus.amount = .7; E.aimShadows(0, 9, 6); a.grass?.update(c, 1); for (let i = 0; i < 4; i++) E.render(1 + i / 60); });
  await sharp(await p.screenshot({ type: 'png' })).webp({ quality: 66, effort: 6 }).toFile(OUT + 'scene.webp');
  const frames = await p.evaluate(async () => {
    const { ballMesh } = await import('/src/players/props.ts'), E = window.app.E, R = E.R, Scene = E.scene.constructor, Cam = E.cam.constructor, s = new Scene(), m = ballMesh(); s.add(m); s.environment = E.scene.environment; s.environmentIntensity = 1.1; let L = null; E.scene.traverse((o) => { if (o.isDirectionalLight && !L) L = o; }); const d = new L.constructor(0xffffff, 3.4); d.position.set(-2, 3, 2.5); s.add(d); const e = new L.constructor(0xbcd4ff, 1.1); e.position.set(3, .5, -1); s.add(e);
    const c = new Cam(20, 1, .01, 10); c.position.set(0, 0, .214); c.updateMatrixWorld(); R.setRenderTarget(null); R.setPixelRatio(1); R.setSize(512, 512, false); R.outputColorSpace = 'srgb'; R.toneMapping = 4; const Q = m.quaternion.constructor, V = m.position.constructor, base = new Q().setFromAxisAngle(new V(0, 0, 1), .35), out = [];
    for (let k = 0; k < 24; k++) { m.quaternion.copy(base).multiply(new Q().setFromAxisAngle(new V(0, 1, 0), .5)).multiply(new Q().setFromAxisAngle(new V(1, 0, 0), k / 24 * Math.PI * 2)); m.updateMatrixWorld(); R.setClearColor(0x000000, 1); R.clear(); R.render(s, c); out.push(R.domElement.toDataURL('image/png')); } return out;
  });
  const N = 256, r = Math.asin(.036 / .214), rad = Math.tan(r) / Math.tan(10 * Math.PI / 180) * N / 2 - 1.2, mask = Buffer.from(`<svg width="${N}" height="${N}"><circle cx="${N / 2}" cy="${N / 2}" r="${rad}" fill="#fff"/></svg>`);
  const cells = await Promise.all(frames.map(async (f, k) => ({ input: await sharp(Buffer.from(f.split(',')[1], 'base64')).resize(N, N).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer(), left: (k % 6) * N, top: Math.floor(k / 6) * N })));
  await sharp({ create: { width: N * 6, height: N * 4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(cells).webp({ quality: 74, alphaQuality: 90, effort: 6 }).toFile(OUT + 'ball.webp');
} finally { await b.close(); }
