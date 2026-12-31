// SetlistManager Service Worker - Offline-First
const APP_VERSION = '2.10.0';
const CACHE_NAME = 'setlistmanager-v' + APP_VERSION;

const ESSENTIAL_ASSETS = [
  './index.html',
  './manifest.json'
];

const OPTIONAL_ASSETS = [
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './ic_app_icon.png',
  './logo_april_crew.png',
  './logo_local_13.png',
  './logo_underground_escape.png',
  './logo_javinet3d.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    for (const url of ESSENTIAL_ASSETS) {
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
    const cache = await caches.open(CACHE_NAME);
    const hasIndex = await cache.match('./index.html', { ignoreSearch: true });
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
  const host = url.hostname.toLowerCase();
  if (
    host.includes('firebaseio.com') ||
    host.includes('firebasedatabase.app') ||
    host.includes('firebaseapp.com') ||
    host.includes('identitytoolkit.googleapis.com') ||
    host.includes('securetoken.googleapis.com') ||
    host.includes('firestore.googleapis.com') ||
    host.includes('script.google.com') ||
    host.includes('accounts.google.com') ||
    host.includes('drive.google.com') ||
    host.includes('googleusercontent.com')
  ) {
    return true;
  }
  if (host.includes('googleapis.com') && !host.includes('fonts.googleapis.com')) {
    return true;
  }
  return false;
}

async function normalizeRedirected(res) {
  if (!res || !res.redirected) return res;
  const blob = await res.blob();
  return new Response(blob, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (isExternalApi(url)) {
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached =
        (await cache.match('./index.html', { ignoreSearch: true })) ||
        (await cache.match('./', { ignoreSearch: true })) ||
        (await cache.match('index.html', { ignoreSearch: true }));

      event.waitUntil((async () => {
        try {
          const fresh = await fetch(new Request('./index.html', { cache: 'no-store' }));
          if (fresh && fresh.status === 200 && !fresh.redirected) {
            await cache.put('./index.html', fresh.clone());
            await cache.put('./', fresh.clone());
          }
        } catch (_) {}
      })());

      if (cached) return await normalizeRedirected(cached);

      try {
        const net = await fetch(req);
        if (net && net.status === 200 && !net.redirected) {
          await cache.put('./index.html', net.clone());
          await cache.put('./', net.clone());
        }
        return await normalizeRedirected(net);
      } catch (_) {
        return new Response('SetlistManager sin conexión. No hay copia local aún.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: true });

    const refreshPromise = fetch(req)
      .then(async (fresh) => {
        if (fresh && fresh.status === 200 && !fresh.redirected) {
          const isSameOrigin = url.origin === self.location.origin;
          const isFontOrGstatic = url.hostname.includes('gstatic.com') || url.hostname.includes('fonts.');
          if (isSameOrigin || isFontOrGstatic) {
            await cache.put(req, fresh.clone());
          }
        }
        return fresh;
      })
      .catch(() => null);

    event.waitUntil(refreshPromise);

    if (cached) return cached;

    const net = await refreshPromise;
    if (net) return net;

    return new Response('Recurso no disponible sin conexión.', {
      status: 504,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  })());
});
