// Development page: inspect players, poses and gear in isolation. Not part of the production build.
import { TEAMS } from '../match/teams'; import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PlayerAssets, Outfit } from '../players/assets';
import { Character } from '../players/character';
import { skinMaterial } from '../players/materials';
import { ctlBuf, ctlFrom, Clip, solve } from '../players/rig';
import { batGeometry, batMaterial } from '../players/props';
const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d);
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(innerWidth, innerHeight); document.body.append(R.domElement); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = .9;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#5d7080'); scene.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .5;
const sun = new THREE.DirectionalLight('#fff3e0', 3); sun.position.set(num('sx', 4), 7, num('sz', 5)); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); sun.shadow.bias = -.0005; sun.shadow.normalBias = .02; scene.add(sun);
const fl = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#4c6b34', roughness: 1 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl);
const cam = new THREE.PerspectiveCamera(num('fov', 28), innerWidth / innerHeight, .05, 200);
const kits = TEAMS.map((t) => t.kit);
const A = new PlayerAssets(); await A.loadShared(); const ids = (q.get('looks') ?? 'abcdefgh').split(''); await Promise.all(ids.map((i) => A.loadLook(i)));
const print = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, 512, 256); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '700 38px Arial'; x.fillText('RAHMAN', 128, 46); x.font = '800 170px Arial'; x.fillText('18', 128, 200); x.font = '800 70px Arial'; x.fillText('INDIA', 384, 90); const t = new THREE.CanvasTexture(c); t.flipY = false; return t; })();
const outs: Outfit[] = [{ gear: 'cap' }, { gear: 'none' }, { gear: 'helmet', pads: true, gloves: 'bat' }, { gear: 'none' }, { gear: 'cap' }, { gear: 'hat' }, { gear: 'helmet', pads: true, gloves: 'keep' }, { gear: 'none' }];
const mode = q.get('m') ?? 'lineup', buf = ctlBuf(); const batG = batGeometry(), batM = batMaterial('KESTREL');
const mk = (id: string, i: number, o: Outfit) => { const c = new Character(A, { look: id, outfit: o, kit: kits[(num('kit', -1) >= 0 ? num('kit', 0) : i) % 8], print, cell: [0, 0, .5, 1], front: [.5, 0, .5, .5], skin: skinMaterial }); if (q.has('lod')) c.setLod(num('lod', 0)); scene.add(c.mesh); return c; };
if (mode === 'lineup') {
  ids.forEach((id, i) => { const c = mk(id, i, q.has('gear') ? { gear: q.get('gear') as never } : outs[i % 8]); c.pos = [(i - (ids.length - 1) / 2) * -num('gap', .95), 0, 0]; c.yaw = num('yaw', 0); if (q.get('clip')) A.motion.sample(q.get('clip') as never, num('t', 0) + i * num('dt', 0), c.body, c.pose); else if (q.get('rest')) c.pose.hips = [...c.body.J[0]], c.pose.fk(c.body); else solve(c.body, new Clip([[0, ctlFrom({})]]).sample(0, buf), c.pose); c.write(); });
} else {
  // seq: one clip at several times. yaws=0,1.57 draws one row per viewing angle; clip may be a comma list with one time list per clip separated by ';'
  const mod = await import('./clips'), names = q.get('clip')!.split(','), tss = (q.get('ts') ?? '0').split(';').map((x) => x.split(',').map(Number)), yaws = (q.get('yaws') ?? q.get('yaw') ?? '0').split(',').map(Number), cells = names.length * yaws.length, cols = num('cols', 1), W = innerWidth / cols, H = innerHeight / Math.ceil(cells / cols), all: { c: Character; b: THREE.Mesh | null }[][] = [];
  names.forEach((name, k) => { const ts = tss[Math.min(k, tss.length - 1)], clip = mod.clip(name); all.push(ts.map((t, i) => { const c = mk(ids[k % ids.length], num('kit', 0), mod.outfit(name)); clip(t, c, buf, q.has('look') ? q.get('look')!.split(' ').map(Number) as never : null); let b: THREE.Mesh | null = null; if (mod.outfit(name).gloves === 'bat') { b = new THREE.Mesh(batG, batM); b.castShadow = true; scene.add(b); } c.pos = [(i - (ts.length - 1) / 2) * num('gap', 1.5), 0, 0]; return { c, b }; })); });
  cam.aspect = W / H; cam.position.set(num('x', 0), num('y', 1.2), num('z', 11)); cam.lookAt(num('tx', 0), num('ty', .95), num('tz', 0)); cam.updateProjectionMatrix(); R.setScissorTest(true);
  names.forEach((_, k) => yaws.forEach((y, j) => { all.forEach((r, n) => r.forEach(({ c, b }) => { c.mesh.visible = n === k; if (b) b.visible = n === k; if (n === k) { if (q.has('natural')) c.pos = [0, 0, 0]; c.yaw = y; if (q.has('focus')) { const g = c.pose.bat.p, sl = (r.findIndex((x) => x.c === c) - (r.length - 1) / 2) * num('gap', 1.5); c.pos = [sl - Math.cos(y) * g[0] - Math.sin(y) * g[2], num('ty', .95) - g[1] + .1, Math.sin(y) * g[0] - Math.cos(y) * g[2]]; } c.write(); if (b) c.placeBat(b, 1); } })); const n = k * yaws.length + j, l = (n % cols) * W, t = innerHeight - (Math.floor(n / cols) + 1) * H; R.setViewport(l, t, W, H); R.setScissor(l, t, W, H); R.render(scene, cam); }));
}
if (mode === 'lineup') { cam.position.set(num('x', 0), num('y', 1.2), num('z', 11)); cam.lookAt(num('tx', 0), num('ty', .95), num('tz', 0)); R.render(scene, cam); }
(window as never as { ready: boolean }).ready = true;
