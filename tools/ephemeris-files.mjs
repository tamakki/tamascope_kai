import { spawn } from 'node:child_process';
import { readFile, rename, stat } from 'node:fs/promises';

export const source = 'https://raw.githubusercontent.com/aloistr/swisseph/v2.10.04/ephe';
const command = process.platform === 'win32' ? 'curl.exe' : 'curl';

export async function fetchEphemeris(directory, file, url, optional = false) {
  const destination = `${directory}/${file}`;
  if ((await stat(destination).catch(() => null))?.size > 0) return true;
  const partial = `${destination}.partial`;
  const status = await new Promise((resolve, reject) => {
    const child = spawn(command, ['-fLsS', '--retry', '2', '--max-time', '75', '-w', '%{http_code}', url, '-o', partial]);
    let code = '';
    let error = '';
    child.stdout.on('data', chunk => { code += chunk; });
    child.stderr.on('data', chunk => { error += chunk; });
    child.on('error', reject);
    child.on('close', exit => {
      if (exit === 0 || (optional && code === '404')) resolve(code);
      else reject(new Error(`${url}: ${error.trim() || code}`));
    });
  });
  if (status === '404') return false;
  await rename(partial, destination);
  return true;
}

export async function processJobs(jobs, callback) {
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let job; (job = jobs.shift());) await callback(job);
  }));
}

export async function fileMetadata(path, isNumberedAsteroid = false) {
  const data = await readFile(path);
  let header = 0;
  for (let i = 0; i < (isNumberedAsteroid ? 4 : 3); i++) {
    const next = data.indexOf('\r\n', header);
    if (next < 0 || next > 2048) throw new Error(`Invalid ephemeris header: ${path}`);
    header = next + 2;
  }
  // Swiss Ephemeris read_const(): endian marker, file length, DE number, two Julian dates.
  const little = data.readUInt32LE(header) === 0x616263;
  if (!little && data.readUInt32BE(header) !== 0x616263) throw new Error(`Invalid ephemeris byte order: ${path}`);
  const length = little ? data.readUInt32LE(header + 4) : data.readUInt32BE(header + 4);
  const readDouble = little ? data.readDoubleLE.bind(data) : data.readDoubleBE.bind(data);
  const start = readDouble(header + 12);
  const end = readDouble(header + 20);
  if (length !== data.byteLength || !(Number.isFinite(start) && end > start && end < 10_000_000)) {
    throw new Error(`Invalid ephemeris file range: ${path}`);
  }
  return { bytes: data.byteLength, start, end };
}
