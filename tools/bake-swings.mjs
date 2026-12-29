// Works out elbow and wrist paths of every stroke and stores them with the player files. Run again (npm run swings) after changing a stroke, the grip or the arms.
import { execFileSync } from 'node:child_process'; import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'swings-')), out = join(dir, 'bake.mjs'), files = join(root, 'public/assets/players/');
try {
  execFileSync(join(root, 'node_modules/.bin/rolldown'), [join(root, 'src/dev/bake.ts'), '-o', out, '--log-level', 'silent']); const L = await import(pathToFileURL(out).href), meta = JSON.parse(readFileSync(files + 'players.json', 'utf8')), d = L.packTracks(new L.Body(meta, meta.looks[0]), Object.values(L.SHOTS).map((s) => s.clip));
  writeFileSync(files + 'swings.bin', Buffer.from(d.buffer)); console.log('swings.bin', (d.byteLength / 1024).toFixed(0) + ' kB');
} finally { rmSync(dir, { recursive: true, force: true }); }
