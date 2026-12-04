import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { fetchEphemeris, fileMetadata, processJobs, source } from './ephemeris-files.mjs';

const directory = '.build/major';
await mkdir(directory, { recursive: true });
const epochs = Array.from({ length: 29 }, (_, i) => String(i * 6).padStart(2, '0'));
const files = epochs.flatMap(epoch => ['sepl', 'semo'].map(kind => `${kind}_${epoch}.se1`));
const metadata = {};
await processJobs([...files], async file => {
  if (/_(12|18|24)\.se1$/.test(file)) await copyFile(`.build/ephe/${file}`, `${directory}/${file}`);
  else await fetchEphemeris(directory, file, `${source}/${file}`);
  metadata[file] = await fileMetadata(`${directory}/${file}`);
});
await writeFile(`${directory}/index.json`, JSON.stringify(Object.fromEntries(files.map(file => [file, metadata[file]]))));
console.log(`Prepared ${files.length} planetary and lunar ephemerides.`);
