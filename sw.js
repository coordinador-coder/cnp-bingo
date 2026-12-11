// Service worker del Bingo CNP: guarda toda la app y la sirve sin internet (cache-first).
// La lista de archivos y la versión están en precache.js (un solo sitio).
importScripts('precache.js');
const { CACHE, ARCHIVOS } = self.CNP_PRECACHE;
const NO_FATALES = ['assets/audio/', 'vendor/tesseract/'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then(async (c) => {
        const pet = (a) => new Request(a, { cache: 'reload' });
        // Lo esencial es atómico: si falta algo, la instalación falla y se sigue con la versión anterior.
        await c.addAll(ARCHIVOS.filter((a) => !NO_FATALES.some((p) => a.startsWith(p))).map(pet));
        // Los audios y el lector de la cámara (experimental, ~7 MB) no son fatales: uno que falle no debe
        // impedir el uso sin internet.
        await Promise.allSettled(ARCHIVOS.filter((a) => NO_FATALES.some((p) => a.startsWith(p))).map((a) => c.add(pet(a))));
      })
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
