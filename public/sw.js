// Opt-in production-only offline shell. Never cache API requests, tokens or user data.
const CACHE = 'hyperdrive-shell-v1';
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/hyperdrive-icon.svg'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys
      .filter(key => key.startsWith('hyperdrive-shell-') && key !== CACHE)
      .map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/v1/')) return;
  const shellNavigation = request.mode === 'navigate' &&
    (url.pathname === '/' || url.pathname === '/index.html');
  if (shellNavigation) {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) {
        const cloned = response.clone();
        event.waitUntil(caches.open(CACHE).then(cache => cache.put('/index.html', cloned)));
      }
      return response;
    }).catch(() => caches.match('/index.html')));
    return;
  }
  if (url.pathname.startsWith('/assets/') &&
      (request.destination === 'script' || request.destination === 'style')) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok) {
        const cloned = response.clone();
        event.waitUntil(caches.open(CACHE).then(cache => cache.put(request, cloned)));
      }
      return response;
    })));
  }
});
