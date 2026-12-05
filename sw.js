const CACHE_NAME = 'setlist-manager-pwa-v3';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];
const CDN_ASSETS = [
  'https://cdn.tailwindcss.com'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        CORE_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
        )
      );
      await Promise.allSettled(
        CDN_ASSETS.map(async (url) => {
          try {
            const resp = await fetch(new Request(url, { mode: 'no-cors', cache: 'reload' }));
            if (resp) await cache.put(url, resp);
          } catch (e) {
            // Ignorar si se instala sin red
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Excluir peticiones de API/base de datos en la nube (Firebase Realtime Database y setlists.json)
  if (
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('firebasedatabase.app') ||
    url.pathname.endsWith('setlists.json')
  ) {
    event.respondWith(
      fetch(req).catch(() =>
        new Response(JSON.stringify({ offline: true }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        })
      )
    );
    return;
  }

  // Navegación HTML: red con actualización o respaldo garantizado desde caché
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put('./index.html', clone.clone());
              cache.put('./', clone);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          return (await caches.match('./index.html', { ignoreSearch: true })) ||
                 (await caches.match('./', { ignoreSearch: true }));
        })
    );
    return;
  }

  // Cache-First con ignoreSearch: true y stale-while-revalidate para recursos estáticos y CDN
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cachedResponse) => {
      const networkFetch = fetch(req)
        .then((networkResponse) => {
          if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || networkFetch;
    })
  );
});
