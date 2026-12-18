const CACHE_NAME = 'setlistmanager-v2.1.1';
const REQUIRED_ASSETS = [
  './index.html',
  './manifest.json'
];
const OPTIONAL_ASSETS = [
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './logo_april_crew.png',
  './logo_local_13.png',
  './logo_underground_escape.png'
];

async function cleanRedirectedResponse(res) {
  if (!res || !res.redirected) return res;
  const blob = await res.blob();
  return new Response(blob, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers
  });
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    for (const url of REQUIRED_ASSETS) {
      await cache.add(new Request(url, { cache: 'reload' }));
    }
    const indexRes = await cache.match('./index.html');
    if (indexRes) {
      await cache.put('./', indexRes.clone());
    }
    for (const url of OPTIONAL_ASSETS) {
      await cache.add(new Request(url, { cache: 'reload' })).catch(() => {});
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const newCache = await caches.open(CACHE_NAME);
    const hasIndex = await newCache.match('./index.html');
    if (hasIndex) {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
    }
    await self.clients.claim();
  })());
});

function isExternalApi(url) {
  const host = url.hostname;
  if (host.includes('firebasedatabase.app')) return true;
  if (host.includes('firebaseio.com')) return true;
  if (host.includes('firebaseapp.com')) return true;
  if (host.includes('identitytoolkit.googleapis.com')) return true;
  if (host.includes('securetoken.googleapis.com')) return true;
  if (host.includes('googleapis.com') && !host.includes('fonts.googleapis.com')) return true;
  if (host.includes('script.google.com') || host.includes('script.googleusercontent.com')) return true;
  if (host.includes('accounts.google.com')) return true;
  return false;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (isExternalApi(url)) return;

  // Navegación: offline-first estricto
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached =
        (await cache.match('./index.html', { ignoreSearch: true })) ||
        (await cache.match('./', { ignoreSearch: true })) ||
        (await cache.match('index.html', { ignoreSearch: true }));

      const refreshPromise = fetch(new Request('./index.html', { cache: 'no-cache' }))
        .then(async (netRes) => {
          if (netRes && netRes.status === 200 && !netRes.redirected && url.origin === self.location.origin) {
            await cache.put('./index.html', netRes.clone());
            await cache.put('./', netRes.clone());
          }
          return netRes;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(refreshPromise);
        return cleanRedirectedResponse(cached);
      }

      const netRes = await refreshPromise;
      if (netRes) {
        return cleanRedirectedResponse(netRes);
      }
      return new Response('Sin conexión y sin copia en caché.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    })());
    return;
  }

  // Recursos estáticos del mismo origen: cache-first + refresco en segundo plano
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req, { ignoreSearch: true });

      const refreshPromise = fetch(req)
        .then(async (netRes) => {
          if (netRes && netRes.status === 200 && !netRes.redirected) {
            await cache.put(req, netRes.clone());
          }
          return netRes;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(refreshPromise);
        return cached;
      }

      const netRes = await refreshPromise;
      if (netRes) return netRes;
      return new Response('', { status: 504 });
    })());
  }
});
