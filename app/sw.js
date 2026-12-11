// Makes the app open without a connection.
// Publishing replaces the version below, which makes phones fetch the new files together.
const VERSION = '__BUILD__';
const LIVE = !VERSION.startsWith('__'); // false in local preview, where files must never be stale
const SHELL = `emile-${VERSION}`, DATA = 'emile-data';
const FILES = ['./', 'css/app.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png',
  ...['main', 'lib', 'store', 'charts', 'sports', 'goals', 'importers', 'study', 'plan', 'pack', 'quizformat', 'news'].map((n) => `js/${n}.js`)];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    // Today's news too, so it is there offline after the very first visit. A failure here must not block the app.
    .then(() => caches.open(DATA)).then((c) => c.add(new Request('data/news.json', { cache: 'reload' })).catch(() => {}))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('emile-') && k !== SHELL && k !== DATA).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function newestFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const key = request.url.split('?')[0];
  const network = fetch(request).then((r) => { if (r.ok) cache.put(key, r.clone()); return r; });
  // On a weak train connection, fall back to the saved copy after four seconds.
  const slow = new Promise((ok) => setTimeout(ok, 4000)).then(() => cache.match(key));
  try { return (await Promise.race([network, slow])) ?? (await network); }
  catch { return (await cache.match(key)) ?? Response.error(); }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('/data/news.json')) e.respondWith(newestFirst(e.request, DATA));
  else if (!LIVE) e.respondWith(newestFirst(e.request, SHELL));
  else e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? fetch(e.request)));
});
