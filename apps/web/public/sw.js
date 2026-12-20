const CACHE_NAME = '101okey-shell-v2';
const BASE = self.registration.scope;
const SHELL = [BASE, new URL('manifest.webmanifest', BASE).href, new URL('okey-icon.svg', BASE).href];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(BASE, response.clone()));
      return response;
    }).catch(async () => (await caches.match(BASE)) || Response.error()));
    return;
  }
  const url = new URL(request.url);
  if (!/\.(?:js|css|svg|webmanifest|woff2?)$/i.test(url.pathname)) return;
  event.respondWith(caches.match(request).then((cached) => {
    const update = fetch(request).then((response) => {
      if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
      return response;
    });
    return cached || update;
  }));
});
