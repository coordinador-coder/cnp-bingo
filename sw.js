// Service worker del Bingo CNP: guarda toda la app y la sirve sin internet (cache-first).
// La lista de archivos y la versión están en precache.js (un solo sitio).
importScripts('precache.js');
const { CACHE, ARCHIVOS } = self.CNP_PRECACHE;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k.startsWith('cnp-bingo-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Otros orígenes (Supabase, etc.): siempre red, sin tocar.
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const guardado = await c.match(req, { ignoreSearch: true });
      if (guardado) return guardado;
      try {
        return await fetch(req);
      } catch (err) {
        if (req.mode === 'navigate') {
          const inicio = await c.match('index.html');
          if (inicio) return inicio;
        }
        throw err;
      }
    })
  );
});
