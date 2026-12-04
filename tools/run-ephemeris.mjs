import { spawnSync } from 'node:child_process';
import { access } from 'node:fs/promises';

const image = 'emscripten/emsdk:4.0.20';
const docker = process.platform === 'win32' ? 'docker.exe' : 'docker';
const run = (command, args) => {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};
try {
  await Promise.all([
    access('.build/source/sweph.c'),
    access('.build/ephe/semo_24.se1'),
    access('.build/ephe/se00433s.se1'),
  ]);
} catch {
  run(process.execPath, ['tools/fetch-ephemeris.mjs']);
}
const browser = process.argv[2] === 'browser';
run(docker, ['run', '--rm', '--network', 'none',
  '--mount', `type=bind,source=${process.cwd()},target=/work`,
  '--workdir', '/work', image, 'bash', 'tools/build-ephemeris.sh', ...(browser ? ['browser'] : [])]);
if (!browser) run(process.execPath, ['tools/compare-ephemeris.mjs']);
