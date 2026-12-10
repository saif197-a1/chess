/* build edbeaa81f2eca24d5ab0aa3e4ed26b70 */
const CACHE = 'legend-chess-edbeaa81f2eca24d5ab0aa3e4ed26b70';
/* theme.ogg is the background music, ~531 KB: precached so it plays offline too */
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'og.png', 'theme.ogg', 'intro-poster.jpg',
  'a/home-header.webp', 'a/home-logo.webp', 'a/home-hero.webp', 'a/home-trophy.webp',
  'a/avatar-1.webp', 'a/avatar-2.webp', 'a/avatar-3.webp',
  'a/end-bg.webp',
  'a/end-crown.webp','a/end-crown-ref.webp','a/end-win.webp','a/end-draw.webp','a/end-lose.webp',
  'a/end-broken.webp',
  'a/end-scale.webp',
  'a/end-wreath-gold.webp',
  'a/end-wreath-silver.webp',
  'a/end-wreath-copper.webp',
  'a/end-house.png',
  'a/end-play.png',
  'a/end-replay.png',
  'a/end-share.png'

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
