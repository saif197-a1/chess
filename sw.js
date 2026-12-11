/* build daa4d37407a4a3fdf2df8c1b1aa6e0b8 */
const CACHE = 'legend-chess-daa4d37407a4a3fdf2df8c1b1aa6e0b8';
/* the install precache is the shell only. og.png (378 KB) is never used by the app
   and theme.ogg (543 KB) is only needed once the music starts, so both stay out:
   they are cached by the fetch handler on first real use instead. */
const SHELL = ['./', 'index.html', 'app.js', 'cairo-arabic.woff2', 'cairo-latin.woff2',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'apple-touch-icon.png',
  'home-header.webp', 'home-logo.webp', 'home-hero.webp', 'home-trophy.webp',
  'avatar-1.webp', 'avatar-2.webp', 'avatar-3.webp',
  'end-bg.webp',
  'end-win.webp','end-draw.webp','end-lose.webp',
  'end-wreath-gold.webp',
  'end-wreath-silver.webp',
  'end-wreath-copper.webp',
  'end-house.png',
  'end-play.png',
  'end-replay.png'];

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

/* a document served from the cache must bring its own script with it: a cached page
   paired with a fresh app.js is exactly the mismatch that aborted boot */
let docFromCache = false;

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  /* the intro video streams with range requests: leave it to the browser */
  if (/\.mp4$/i.test(url.pathname)) return;
  /* og.png is for link previews only: it is never fetched by the app, so it is
     never cached either, and it never rides along with an install */
  if (/\/og\.png$/i.test(url.pathname)) return;
  /* the build id must always come from the network, never from the cache: the page
     compares it with its own to notice a newer upload */
  if (/\/build\.txt$/i.test(url.pathname)) return;
  /* app.js follows index.html: a fresh index.html with a stale script is a mismatch */
  const isApp = /\/app\.js$/.test(url.pathname);
  /* the page we are serving came out of the cache, so its script must too */
  if (isApp && docFromCache) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || fetch(req);
    }).catch(function () { return fetch(req); }));
    return;
  }
  const isDoc = req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') >= 0 || isApp;
  if (isDoc) {
    /* network first: a fresh upload is picked up at once; the cache is the offline fallback */
    e.respondWith(fetch(req).then(function (res) {
      docFromCache = false;
      const copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      return res;
    }).catch(function () {
      docFromCache = true;
      return caches.match(req).then(function (hit) { return hit || caches.match('index.html'); });
    }));
    return;
  }
  /* the music file is cached the first time it is actually played */
  e.respondWith(caches.match(req).then(function (hit) {
    return hit || fetch(req).then(function (res) {
      const copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      return res;
    }).catch(function () { return hit; });
  }));
});
