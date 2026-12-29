// Imported first by every heavy tool: only one of them runs at a time on this machine, at low priority, so the desktop stays responsive.
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
if (!process.env.TOOL_TURN && process.platform === 'linux') {
  const r = spawnSync('flock', [`${tmpdir()}/cover-drive.lock`, 'nice', '-n', '15', process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, TOOL_TURN: '1' } });
  if (!r.error) process.exit(r.status ?? 1);
}
