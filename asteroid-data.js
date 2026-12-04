import metadata from './.build/asteroids/index.json';

const urls = Object.fromEntries(Object.entries(import.meta.glob('./.build/asteroids/*.se1', {
  eager: true, query: '?url', import: 'default',
})).map(([path, url]) => [path.split('/').at(-1), url]));
const standardIds = new Map([[1, 17], [2, 18], [3, 19], [4, 20], [2060, 15], [5145, 16]]);

export function asteroidFiles(number) {
  if (standardIds.has(number)) return Object.keys(metadata).filter(file => file.startsWith('seas_'));
  const numberString = String(number).padStart(5, '0');
  const stem = `${number < 100000 ? 'se' : 's'}${numberString}`;
  return [`${stem}s.se1`, `${stem}.se1`].filter(file => metadata[file]);
}

export function matchingAsteroidFiles(number, jd) {
  return asteroidFiles(number).filter(file => jd >= metadata[file].start && jd <= metadata[file].end);
}

export function asteroidFile(number, jd, has = () => false) {
  const matching = matchingAsteroidFiles(number, jd);
  if (standardIds.has(number)) return matching.at(-1);
  return matching.find(has) ?? matching[0];
}

export function asteroidCode(number) {
  return standardIds.get(number) ?? 10000 + number;
}

export function asteroidPeriod(file) {
  const { start, end } = metadata[file];
  const date = jd => {
    const value = new Date((jd - 2440587.5) * 86400000);
    const year = value.getUTCFullYear();
    return `${year < 1 ? `紀元前${1 - year}` : year}/${value.getUTCMonth() + 1}/${value.getUTCDate()}`;
  };
  return `${date(start)}–${date(end)}`;
}

export function formatBytes(bytes) {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`;
  return `${(bytes / 1_000_000).toFixed(2)} MB`;
}

export function asteroidSize(file) {
  return metadata[file]?.bytes ?? 0;
}

export function createAsteroidStore(readFile) {
  const cached = new Set();
  const mounted = new Set();
  const attempted = new Map();

  return {
    async refresh() {
      if (!globalThis.caches) return;
      try {
        const cache = await caches.open('tamascope-data-v1');
        const entries = new Set((await cache.keys()).map(request => request.url));
        cached.clear();
        for (const [file, url] of Object.entries(urls)) {
          if (entries.has(new URL(url, location.href).href)) cached.add(file);
        }
      } catch {
        // The current page can still use files mounted in WASM memory.
      }
    },
    has(file) { return cached.has(file) || mounted.has(file); },
    savedFiles() { return [...cached]; },
    async remove(swe, files) {
      const cache = await globalThis.caches.open('tamascope-data-v1');
      for (const file of files) {
        const url = new URL(urls[file], location.href).href;
        await cache.delete(url, { ignoreVary: true });
        cached.delete(file);
        if (mounted.has(file)) {
          swe.unmount(file);
          mounted.delete(file);
        }
      }
    },
    beginDraw() { attempted.clear(); },
    async mount(swe, file) {
      if (mounted.has(file)) return;
      if (!urls[file]) throw new Error('配布データがありません。');
      if (!attempted.has(file)) attempted.set(file, (async () => {
        swe.mount(file, await readFile(urls[file], '小惑星の天体暦'));
        mounted.add(file);
      })());
      await attempted.get(file);
    },
  };
}
