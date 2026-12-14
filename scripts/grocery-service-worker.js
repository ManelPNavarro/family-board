// The build supplies the version and the static files needed to open Compra.
const version = '__OFFLINE_VERSION__';
const assets = __OFFLINE_ASSETS__;
const prefix = 'family-board-compra-';
const cacheName = prefix + version;
const cachedAssets = new Set(assets);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(assets.map((path) => new Request(new URL(path, self.location), {
      cache: 'reload', redirect: 'manual',
    })));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && ['/', '/compra', '/compra/', '/compra/index.html'].includes(url.pathname)) {
    event.respondWith((async () => {
      try {
        return await fetch(request, { signal: AbortSignal.timeout(4_000) });
      } catch {
        const cache = await caches.open(cacheName);
        const shell = await cache.match('/');
        if (!shell) return Response.error();
        const headers = new Headers(shell.headers);
        for (const name of ['Content-Encoding', 'Content-Length', 'ETag']) headers.delete(name);
        return new Response((await shell.text()).replace('<html lang="ca">', '<html lang="ca" data-offline>'), {
          headers,
        });
      }
    })());
  } else if (url.pathname !== '/' && cachedAssets.has(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      return await cache.match(url.pathname) ?? await fetch(request);
    })());
  }
});
