import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fetchEphemeris, fileMetadata, processJobs, source } from './ephemeris-files.mjs';

const catalog = JSON.parse(await readFile('data/asteroids.json', 'utf8'));
const bundled = JSON.parse(await readFile('node_modules/@kuntay/swisseph-asteroids/manifest.json', 'utf8'));
const directory = '.build/asteroids';
const mirror = 'https://ephe.scryr.io/ephe';
await mkdir(directory, { recursive: true });

const sharedNumbers = new Set([1, 2, 3, 4, 2060, 5145]);
const commonEpochs = Array.from({ length: 16 }, (_, i) => String(i * 6).padStart(2, '0'));
const jobs = commonEpochs.map(epoch => ({ file: `seas_${epoch}.se1`, url: `${source}/seas_${epoch}.se1`, optional: epoch === '90' }));
for (const { number } of catalog) {
  if (sharedNumbers.has(number)) continue;
  const stem = number < 100000 ? `se${String(number).padStart(5, '0')}` : `s${number}`;
  const base = `${mirror}/ast${Math.floor(number / 1000)}`;
  jobs.push(
    { file: `${stem}s.se1`, url: `${base}/${stem}s.se1`, numbered: true,
      bundled: bundled.asteroids.some(item => item.number === number) },
    { file: `${stem}.se1`, url: `${base}/${stem}.se1`, numbered: true, optional: true },
  );
}

const metadata = {};
await processJobs(jobs, async job => {
  const destination = `${directory}/${job.file}`;
  if (job.bundled && !(await stat(destination).catch(() => null))?.size) {
    await copyFile(`node_modules/@kuntay/swisseph-asteroids/ephe/${job.file}`, destination);
  } else if (!await fetchEphemeris(directory, job.file, job.url, job.optional)) return;
  metadata[job.file] = await fileMetadata(destination, job.numbered);
});
const files = Object.keys(metadata).sort();
await writeFile(`${directory}/index.json`, JSON.stringify(Object.fromEntries(files.map(file => [file, metadata[file]]))));
console.log(`Prepared ${files.length} optional asteroid ephemeris files.`);
