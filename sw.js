// Offline support: serve from cache, refresh the cache in the background.
const CACHE = 'munch-v5';
const FILES = ['./', 'index.html', 'logic.js', 'app.js', 'pet.js', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
// Pet art and fonts are cached the first time they load.
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request);
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
