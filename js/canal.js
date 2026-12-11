// Canal entre la pantalla de control y la del público (proyector).
// Usa postMessage sobre la referencia de window.open / window.opener: funciona también en file://.
(function () {
  'use strict';

  const APP = 'cnp-bingo';
  const NOMBRE_VENTANA = 'cnp-bingo-publico';
  let publico = null; // ventana del proyector (si la conocemos)

  function abrirPublico() {
    if (publico && !publico.closed) {
      try { publico.focus(); } catch (e) { /* nada */ }
      return publico;
    }
    publico = window.open('publico.html', NOMBRE_VENTANA,
      'popup,width=1280,height=800,left=40,top=40,menubar=no,toolbar=no,location=no,status=no');
    return publico;
  }

  function hayPublico() {
    return !!(publico && !publico.closed);
  }

  // Envía el estado completo (y el anuncio en curso, o null) a la ventana del público.
  function enviarEstado(sesion, anuncio) {
    if (!hayPublico()) return false;
    try {
      publico.postMessage({ app: APP, tipo: 'estado', sesion: sesion || null, anuncio: anuncio || null }, '*');
      return true;
    } catch (e) {
      return false;
    }
  }

  // Para la ventana del público: pide el estado a la de control.
  function pedirEstado() {
    const destino = window.opener;
    if (!destino) return false;
    try { destino.postMessage({ app: APP, tipo: 'pedir-estado' }, '*'); return true; } catch (e) { return false; }
  }

  // fn(mensaje, evento) para cada mensaje de esta app. Si alguien pide el estado, recordamos su
  // ventana: así, si se recarga la de control, el proyector vuelve a quedar conectado.
  function alRecibir(fn) {
    window.addEventListener('message', (ev) => {
      const m = ev.data;
      if (!m || typeof m !== 'object' || m.app !== APP) return;
      if (m.tipo === 'pedir-estado' && ev.source && ev.source !== window) publico = ev.source;
      fn(m, ev);
    });
  }

  const api = { abrirPublico, enviarEstado, alRecibir, pedirEstado, hayPublico };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.Bingo = Object.assign(window.Bingo || {}, api);
})();
