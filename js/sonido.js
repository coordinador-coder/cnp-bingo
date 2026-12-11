// Efecto corto («ding») al salir una bola, generado con WebAudio: no hace falta ningún archivo.
(function () {
  'use strict';

  const CLAVE = 'cnp-bingo-sonido';
  let ctx = null;
  let activo = true;
  try { activo = window.localStorage.getItem(CLAVE) !== 'no'; } catch (e) { /* sin almacenamiento */ }

  function contexto() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { ctx = null; }
    return ctx;
  }

  function ding() {
    if (!activo) return;
    const c = contexto();
    if (!c) return;
    try {
      if (c.state === 'suspended') c.resume();
      const t0 = c.currentTime + 0.01;
      const salida = c.createGain();
      salida.gain.value = 0.35;
      salida.connect(c.destination);
      // Dos parciales tipo campanilla: fundamental y quinta alta, con caída rápida.
      [[880, 1], [1320, 0.5], [1760, 0.25]].forEach(([f, vol], i) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9 - i * 0.2);
        o.connect(g);
        g.connect(salida);
        o.start(t0);
        o.stop(t0 + 1);
      });
    } catch (e) { /* el sonido nunca debe romper nada */ }
  }

  function alternar() {
    activo = !activo;
    try { window.localStorage.setItem(CLAVE, activo ? 'si' : 'no'); } catch (e) { /* nada */ }
    if (activo) ding();
    return activo;
  }

  const sonido = { ding, alternar, activo: () => activo };
  window.Bingo = Object.assign(window.Bingo || {}, { sonido });
})();
