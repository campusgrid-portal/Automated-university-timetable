const CACHE_NAME = 'campusgrid-offline-v3';
const CORE_ASSETS = ['./', './index.html', './manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(CORE_ASSETS).catch(() => undefined);
      try {
        const res = await fetch('./index.html', { cache: 'no-store' });
        if (res.ok) {
          const html = await res.text();
          const assetUrls = new Set();
          const regex = /(?:src|href)=["']([^"']+\.(?:js|css|png|svg|ico|webp|woff2?))["']/gi;
          let match;
          while ((match = regex.exec(html)) !== null) {
            const rawUrl = match[1];
            if (
              !rawUrl ||
              rawUrl.startsWith('http://') ||
              rawUrl.startsWith('https://') ||
              rawUrl.startsWith('blob:') ||
              rawUrl.startsWith('data:')
            ) {
              continue;
            }
            if (
              rawUrl.includes('@vite') ||
              rawUrl.includes('@react-refresh') ||
              rawUrl.includes('/src/')
            ) {
              continue;
            }
            assetUrls.add(new URL(rawUrl, self.location.href).href);
          }
          if (assetUrls.size > 0) {
            await Promise.all(
              Array.from(assetUrls).map((url) =>
                cache.add(url).catch(() => undefined)
              )
            );
          }
        }
      } catch {
        // Offline or dev asset discovery skipped cleanly
      }
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;
  if (
    url.pathname.includes('/@vite') ||
    url.pathname.includes('/@react-refresh') ||
    url.pathname.includes('/@fs/') ||
    url.pathname.includes('/@id/') ||
    url.pathname.includes('/node_modules/') ||
    url.pathname.includes('/src/')
  ) {
    return;
  }

  const isHtmlOrManifest =
    request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/manifest.json') ||
    url.pathname.endsWith('/sw.js');

  if (isHtmlOrManifest) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            (networkResponse.type === 'basic' || networkResponse.type === 'default')
          ) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseClone).catch(() => undefined);
            });
          }
          return networkResponse;
        })
        .catch(() =>
          caches.match(request).then(
            (cached) =>
              cached ||
              (request.mode === 'navigate'
                ? caches.match('./index.html').then((f) => f || caches.match('./'))
                : new Response('', { status: 504, statusText: 'Offline' }))
          )
        )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            (networkResponse.type === 'basic' || networkResponse.type === 'default')
          ) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseClone).catch(() => undefined);
            });
          }
          return networkResponse;
        })
        .catch(() => new Response('', { status: 504, statusText: 'Offline' }));
    })
  );
});
