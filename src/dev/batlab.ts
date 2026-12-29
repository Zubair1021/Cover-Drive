// Development page: the bat on its own, from four sides. Not part of the production build.
import * as THREE from 'three'; import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'; import { batGeometry, batMaterial } from '../players/props';
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(innerWidth, innerHeight); document.body.append(R.domElement); R.toneMapping = THREE.ACESFilmicToneMapping;
const s = new THREE.Scene(); s.background = new THREE.Color('#26332e'); s.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = .55; const sun = new THREE.DirectionalLight('#fff3e0', 2.6); sun.position.set(3, 4, 5); s.add(sun);
await document.fonts.ready; const g = batGeometry(), m = batMaterial('KESTREL'); [0, .8, 1.5708, 2.3, 3.1416].forEach((y, i) => { const b = new THREE.Mesh(g, m); b.position.set((i - 2) * .27, .42, 0); b.rotation.y = y; s.add(b); });
const c = new THREE.PerspectiveCamera(16, innerWidth / innerHeight, .1, 50); c.position.set(0, 0, 3.9); s.add(c); R.render(s, c); (window as never as { ready: boolean }).ready = true;
