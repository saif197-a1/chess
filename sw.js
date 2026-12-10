/* build 5d2db558218d560df045686fcca699f1 */
const CACHE = 'legend-chess-5d2db558218d560df045686fcca699f1';
/* theme.ogg is the background music, ~531 KB: precached so it plays offline too */
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'apple-touch-icon.png', 'og.png', 'theme.ogg', 'intro-poster.jpg',
  'home-header.webp', 'home-logo.webp', 'home-hero.webp', 'home-trophy.webp',
  'avatar-1.webp', 'avatar-2.webp', 'avatar-3.webp',
  'end-bg.webp',
  'end-crown.webp','end-crown-ref.webp','end-win.webp','end-draw.webp','end-lose.webp',
  'end-broken.webp',
  'end-scale.webp',
  'end-wreath-gold.webp',
  'end-wreath-silver.webp',
  'end-wreath-copper.webp',
  'end-house.png',
  'end-play.png',
  'end-replay.png',
  'end-share.png'];

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(SHELL.map(function (u) {
      return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
    }));
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  /* the intro video streams with range requests: leave it to the browser */
  if (/\.mp4$/i.test(url.pathname)) return;
  const isDoc = req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') >= 0;
  if (isDoc) {
    /* network first: a fresh upload is picked up at once; the cache is the offline fallback */
    e.respondWith(fetch(req).then(function (res) {
      const copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) { return hit || caches.match('index.html'); });
    }));
    return;
  }
  e.respondWith(caches.match(req).then(function (hit) {
    return hit || fetch(req).then(function (res) {
      const copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      return res;
    }).catch(function () { return hit; });
  }));
});
