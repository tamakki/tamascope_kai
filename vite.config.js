import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const asteroidAsset = /(?:^|\/)(?:(?:se|s)\d+s?|seas_\d+)-[^/]+\.se1$/;
const optionalMajor = /(?:^|\/)se(?:pl|mo)_(?!(?:12|18|24)-)\d+-[^/]+\.se1$/;

export default defineConfig({
  base: './',
  build: { assetsInlineLimit: 0 },
  plugins: [{
    name: 'prototype-offline-cache',
    generateBundle(_options, bundle) {
      const shell = Object.keys(bundle).filter(name => !asteroidAsset.test(name) && !optionalMajor.test(name));
      shell.push('index.html', 'app.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'swiss-ephemeris-notice.txt', 'license.txt');
      const build = createHash('sha256').update(shell.join('\n')).digest('hex').slice(0, 16);
      this.emitFile({
        type: 'asset',
        fileName: 'license.txt',
        source: readFileSync(new URL('./LICENSE', import.meta.url)),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `
const shellName = 'tamascope-shell-${build}';
const dataName = 'tamascope-data-v1';
const majorName = 'tamascope-major-v1';
const scope = self.registration.scope;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(shellName).then(cache =>
    cache.addAll(${JSON.stringify(shell)}.map(path => new Request(new URL(path, scope), { cache: 'reload' })))
  ).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  event.respondWith((async () => {
    const path = new URL(request.url).pathname;
    const isAsteroid = ${asteroidAsset}.test(path);
    const isOptionalMajor = ${optionalMajor}.test(path);
    const cache = await caches.open(isAsteroid ? dataName : isOptionalMajor ? majorName : shellName);
    if (request.mode === 'navigate') {
      try {
        const fresh = await fetch(request, { cache: 'no-cache' });
        if (fresh.ok) return fresh;
      } catch {}
      return (await cache.match(new URL('index.html', scope).href, { ignoreVary: true })) ?? Response.error();
    }
    const saved = await cache.match(request, { ignoreVary: true });
    if (saved) return saved;
    const response = await fetch(request);
    if ((isAsteroid || isOptionalMajor) && response.ok) await cache.put(request, response.clone());
    return response;
  })());
});`,
      });
    },
  }],
});
