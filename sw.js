// Offline support: precache the app shell, cache app files as they are fetched.
const VERSION = 'kadenz-v23';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css?v=23',
  './js/app.js?v=23', './js/ftms.js?v=23', './js/programs.js?v=23',
  './js/icons.js?v=23', './js/fit.js?v=23', './js/video.js?v=23', './js/store.js?v=23',
  './fonts/inter-tight-latin.woff2', './fonts/inter-tight-latin-ext.woff2', './fonts/geist-mono-latin-500.woff2',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;

  // The release check must always reach the network.
  if (url.pathname.endsWith('/version.json')) return;

  // App files: network first so updates arrive, cache as fallback offline.
  if (url.origin === location.origin) {
    e.respondWith(
      // no-cache: revalidate with the server so a new release is not hidden by the HTTP cache.
      fetch(e.request, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
          return res;
        })
        .catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html'))),
    );
  }
});
