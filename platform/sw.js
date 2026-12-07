/* The packaging script substitutes a content hash of the complete offline kit. */
const prefix = 'vzlet-web-' + encodeURIComponent(self.registration.scope) + '-';
const cacheName = prefix + '__RELEASE_HASH__';
const assets = __OFFLINE_ASSETS__;
const optionalAssets = __ON_DEMAND_ASSETS__;
__MEDIA_RANGE_HELPER__
const paths = new Set(assets.map(file => new URL(file, self.registration.scope).href));
const optionalPaths = new Set(optionalAssets.map(file => new URL(file, self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith(prefix) && n !== cacheName).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  url.hash = '';
  const home = new URL('./', self.registration.scope).href;
  const asset = req.mode === 'navigate' && url.href === home ? new URL('index.html', home).href : url.href;
  if (optionalPaths.has(asset)) {
    event.respondWith(caches.open(cacheName).then(async cache => {
      const cached = await cache.match(asset);
      if (cached) return cached;
      const response = await fetch(req);
      if (response.ok) {
        try { await cache.put(asset, response.clone()); }
        catch (error) { if (error.name !== 'QuotaExceededError') throw error; }
      }
      return response;
    }));
    return;
  }
  if (!paths.has(asset)) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    const cached = await cache.match(asset);
    if (!cached) return fetch(req);
    if (!req.headers.has('Range') || !/\.(mp4|webm)$/i.test(url.pathname)) return cached;
    const blob = await cached.blob();
    const range = mediaRange(req.headers.get('Range'), blob.size);
    if (!range) return new Response(null, {status:416, headers:{'Content-Range':'bytes */' + blob.size}});
    const {start, end} = range;
    return new Response(blob.slice(start, end + 1), {
      status:206,
      headers:{'Content-Type':blob.type, 'Accept-Ranges':'bytes', 'Content-Length':String(end - start + 1),
        'Content-Range':'bytes ' + start + '-' + end + '/' + blob.size}
    });
  }));
});
