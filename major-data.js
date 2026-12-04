import metadata from './.build/major/index.json';

const urls = Object.fromEntries(Object.entries(import.meta.glob('./.build/major/*.se1', {
  eager: true, query: '?url', import: 'default',
})).map(([path, url]) => [path.split('/').at(-1), url]));

export function createMajorStore(readFile) {
  const mounted = new Set();
  const epochs = Object.entries(metadata).filter(([file]) => file.startsWith('semo')).map(([file, moon]) => {
    const planetFile = file.replace('semo_', 'sepl_');
    const planet = metadata[planetFile];
    return { files: [file, planetFile], start: Math.max(moon.start, planet.start), end: Math.min(moon.end, planet.end) };
  });
  async function read(file) {
    const bytes = await readFile(urls[file], '惑星・月の天体暦');
    mounted.add(file);
    return [file, bytes];
  }

  return {
    async initial() {
      const standard = Object.keys(metadata).filter(file => /_(?:12|18|24)\.se1$/.test(file));
      return Object.fromEntries(await Promise.all(standard.map(read)));
    },
    async ensure(jd, swe) {
      const primary = epochs.filter(range => jd >= range.start && jd <= range.end);
      if (!primary.length) throw new Error('入力日時は、配布している惑星・月の天体暦の対応期間外です。');
      const nearby = epochs.filter(range => jd >= range.start - 20 && jd <= range.end + 20);
      const needed = nearby.flatMap(epoch => epoch.files).filter(file => !mounted.has(file));
      if (!needed.length) return;
      // Cache Storage reuses previously loaded epochs offline; the fetch fails clearly for missing dates.
      const files = await Promise.allSettled(needed.map(async file => {
        const [name, bytes] = await read(file);
        swe.mount(name, bytes);
      }));
      if (primary.every(epoch => !epoch.files.every(file => mounted.has(file)))) {
        const failure = files.find(result => result.status === 'rejected');
        throw failure?.reason ?? new Error('対応する惑星・月の天体暦を読み込めません。');
      }
    },
  };
}
