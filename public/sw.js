const SHELL_CACHE = 'vlearn-shell-v4';
const RUNTIME_CACHE = 'vlearn-runtime-v1';
const SHELL_ASSETS = [
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/vlearn-logo-icon.svg',
  '/pwa-icon-180.png',
  '/pwa-icon-192.png',
  '/pwa-icon-512.png',
  '/pwa-icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((key) => ![SHELL_CACHE, RUNTIME_CACHE].includes(key))
        .map((key) => caches.delete(key)),
    )),
  );
  self.clients.claim();
});

function isDataOrMediaRequest(url) {
  return (
    url.pathname.startsWith('/__/auth/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/.netlify/functions/') ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('firebasestorage.app') ||
    url.hostname.includes('youtube.com') ||
    url.hostname.includes('youtu.be') ||
    ['video', 'audio'].includes(url.pathname.split('.').pop()?.toLowerCase())
  );
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || isDataOrMediaRequest(url)) return;

  if (event.request.mode === 'navigate') {
    // Always prefer the newest app shell. Cached HTML is only an offline fallback.
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          void caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          return response;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    // Hashed Vite assets are immutable and safe to serve from cache.
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const update = fetch(event.request).then((response) => {
          if (response.ok) {
            void caches.open(RUNTIME_CACHE).then((cache) => cache.put(event.request, response.clone()));
          }
          return response;
        });
        return cached || update;
      }),
    );
  }
});
