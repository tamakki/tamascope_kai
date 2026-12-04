import { spawn } from 'node:child_process';
import { mkdir, readFile, rename } from 'node:fs/promises';
import path from 'node:path';

const tag = 'v2.10.04';
const origin = `https://raw.githubusercontent.com/aloistr/swisseph/${tag}`;
const sourceDir = '.build/source';
const epheDir = '.build/ephe';
const sources = [
  'swedate.c', 'swehouse.c', 'swejpl.c', 'swemmoon.c', 'swemplan.c',
  'sweph.c', 'swephlib.c', 'swecl.c', 'swehel.c', 'swephexp.h', 'LICENSE',
];

async function download(url, destination) {
  const temporary = `${destination}.partial`;
  await new Promise((resolve, reject) => {
    const command = process.platform === 'win32' ? 'curl.exe' : 'curl';
    const processHandle = spawn(command, [
      '--fail', '--location', '--silent', '--show-error', '--max-time', '60',
      '--retry', '2', url, '-o', temporary,
    ], { stdio: 'inherit' });
    processHandle.on('error', reject);
    processHandle.on('exit', code => code === 0 ? resolve() : reject(new Error(`Download failed: ${url}`)));
  });
  await rename(temporary, destination);
}

await Promise.all([mkdir(sourceDir, { recursive: true }), mkdir(epheDir, { recursive: true })]);
const requested = new Set();
async function fetchSource(name) {
  if (requested.has(name)) return;
  requested.add(name);
  const destination = path.join(sourceDir, name);
  await download(`${origin}/${name}`, destination);
  if (name === 'LICENSE') return;
  const text = await readFile(destination, 'utf8');
  const headers = [...text.matchAll(/^\s*#\s*include\s+"([\w.]+\.h)"/gm)].map(match => match[1]);
  await Promise.all(headers.map(fetchSource));
}

await Promise.all([
  ...sources.map(fetchSource),
  ...['12', '18', '24'].flatMap(epoch => ['sepl', 'semo'].map(type => {
    const file = `${type}_${epoch}.se1`;
    return download(`${origin}/ephe/${file}`, path.join(epheDir, file));
  })),
]);
const { copyFile } = await import('node:fs/promises');
await copyFile('node_modules/@kuntay/swisseph-asteroids/ephe/se00433s.se1', path.join(epheDir, 'se00433s.se1'));
console.log(`Prepared Swiss Ephemeris ${tag} source and test ephemerides.`);
