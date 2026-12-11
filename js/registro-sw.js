// Registra el service worker (uso sin internet) solo cuando la página va por http(s).
// Desde la copia USB (file://) no se registra y la app funciona igual.
(function () {
  'use strict';
  const web = typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
  if (!web || !('serviceWorker' in navigator)) return;
  // El manifiesto solo se enlaza por http(s): en file:// el navegador no puede leerlo y daría un error en consola.
  const enlace = document.createElement('link');
  enlace.rel = 'manifest';
  enlace.href = 'manifest.webmanifest';
  document.head.appendChild(enlace);
  window.addEventListener('load', () => {
    // Solo se avisa si ya había un service worker mandando (no en la primera instalación).
    const habiaControl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (habiaControl) window.dispatchEvent(new Event('cnp-version-nueva'));
    });
    navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' }).catch(() => { /* sin SW sigue funcionando */ });
  });
})();

// Botón «Instalar en este ordenador»: el navegador avisa con «beforeinstallprompt» solo cuando se puede.
(function () {
  'use strict';
  let evento = null;
  const oyentes = [];
  const avisar = () => oyentes.forEach((fn) => { try { fn(); } catch (e) { /* nada */ } });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); evento = e; avisar(); });
  window.addEventListener('appinstalled', () => { evento = null; avisar(); });
  window.CNP_INSTALAR = {
    disponible: () => !!evento,
    alCambiar: (fn) => { oyentes.push(fn); },
    async instalar() {
      if (!evento) return null;
      const e = evento;
      evento = null;
      avisar();
      try { await e.prompt(); const r = await e.userChoice; return r && r.outcome; } catch (err) { return null; }
    },
  };
})();
