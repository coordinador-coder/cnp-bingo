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
    const opciones = 'popup,width=1280,height=800,left=40,top=40,menubar=no,toolbar=no,location=no,status=no';
    // Tras recargar control se pierde la referencia: se intenta recuperar la ventana ya abierta
    // (mismo nombre) sin recargarla, para no perder la pantalla completa (F11).
    let w = null;
    try { w = window.open('', NOMBRE_VENTANA, opciones); } catch (e) { w = null; }
    if (w) {
      let cargada = true; // si no se puede mirar (file://, otro origen) se supone cargada
      try { cargada = w.location.href !== 'about:blank'; } catch (e) { cargada = true; }
      if (cargada) {
        publico = w;
        try { w.focus(); } catch (e) { /* nada */ }
        return publico;
      }
      w.location.href = 'publico.html';
      publico = w;
      return publico;
    }
    publico = window.open('publico.html', NOMBRE_VENTANA, opciones);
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

  // ¿Es la ventana del proyector que abrimos nosotros? También vale si la abrió esta misma pestaña
  // antes de recargarse (su `opener` sigue siendo esta ventana). `opener` se puede leer entre orígenes.
  function esNuestroPublico(w) {
    if (!w || w === window) return false;
    if (w === publico) return true;
    try { return w.opener === window; } catch (e) { return false; }
  }

  // fn(mensaje, evento) para cada mensaje de esta app que venga de una ventana conocida:
  // en control, del proyector que abrimos; en el proyector, de la ventana que lo abrió.
  // Cualquier otra ventana (otra pestaña, un iframe…) se ignora.
  function alRecibir(fn) {
    window.addEventListener('message', (ev) => {
      const m = ev.data;
      if (!m || typeof m !== 'object' || m.app !== APP) return;
      const deControl = !!window.opener && ev.source === window.opener;
      if (!deControl && !esNuestroPublico(ev.source)) return;
      if (m.tipo === 'pedir-estado' && !deControl) publico = ev.source; // reconexión tras recargar control
      fn(m, ev);
    });
  }

  const api = { abrirPublico, enviarEstado, alRecibir, pedirEstado, hayPublico };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.Bingo = Object.assign(window.Bingo || {}, api);
})();
