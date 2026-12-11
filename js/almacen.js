(function () {
  'use strict';

  const CLAVE_ACTUAL = 'cnp-bingo-actual';
  const CLAVE_HIST = 'cnp-bingo-hist';
  const MAX_INSTANTANEAS = 20;
  const ERROR_GUARDADO = 'No se puede guardar en el navegador';

  const esSesion = (s) => !!s && typeof s === 'object' && !Array.isArray(s)
    && Array.isArray(s.partidas) && Array.isArray(s.premios) && Array.isArray(s.registro);

  // Hora de la instantánea: la del último registro de la sesión o, si no hay, Date.now().
  function horaInstantanea(sesion) {
    const r = sesion.registro;
    const t = r.length ? r[r.length - 1].t : null;
    return Number.isFinite(t) ? t : Date.now();
  }

  // storage: objeto tipo Storage (getItem/setItem/removeItem). Ninguna llamada a él puede lanzar hacia fuera.
  function crearAlmacen(storage) {
    function leer(clave) {
      try { return storage.getItem(clave); } catch (e) { return null; }
    }
    function escribir(clave, texto) {
      try { storage.setItem(clave, texto); return true; } catch (e) { return false; }
    }
    function parsear(texto) {
      if (typeof texto !== 'string') return null;
      try { return JSON.parse(texto); } catch (e) { return null; }
    }

    // Instantáneas válidas, de la más antigua a la más reciente.
    function leerHist() {
      const arr = parsear(leer(CLAVE_HIST));
      if (!Array.isArray(arr)) return [];
      return arr.filter((x) => x && typeof x === 'object' && esSesion(x.sesion)
        && Number.isFinite(x.t)).slice(-MAX_INSTANTANEAS);
    }

    // Escribe el histórico; si no cabe, descarta las más antiguas y reintenta.
    function escribirHist(lista) {
      let l = lista.slice(-MAX_INSTANTANEAS);
      while (l.length) {
        if (escribir(CLAVE_HIST, JSON.stringify(l))) return true;
        l = l.slice(1);
      }
      return false;
    }

    function guardar(sesion) {
      try {
        if (!esSesion(sesion)) return { ok: false, error: ERROR_GUARDADO };
        const texto = JSON.stringify(sesion);
        let hist = leerHist();
        let escrita = escribir(CLAVE_ACTUAL, texto);
        // Sin sitio: liberar espacio descartando instantáneas antiguas, de una en una.
        while (!escrita && hist.length) {
          hist = hist.slice(1);
          escribirHist(hist);
          escrita = escribir(CLAVE_ACTUAL, texto);
        }
        if (!escrita) return { ok: false, error: ERROR_GUARDADO };
        // La sesión actual ya está a salvo; el histórico es un extra que se hace lo mejor posible.
        const ultima = hist[hist.length - 1];
        if (!ultima || JSON.stringify(ultima.sesion) !== texto) {
          hist.push({ t: horaInstantanea(sesion), sesion: JSON.parse(texto) });
          escribirHist(hist);
        }
        return { ok: true };
      } catch (e) {
        return { ok: false, error: ERROR_GUARDADO };
      }
    }

    function cargar() {
      const actual = parsear(leer(CLAVE_ACTUAL));
      if (esSesion(actual)) return actual;
      const hist = leerHist();
      return hist.length ? hist[hist.length - 1].sesion : null;
    }

    function instantaneas() {
      return leerHist();
    }

    // Archiva la sesión actual en el histórico y borra la clave actual. NO crea la sesión nueva
    // (eso lo hace quien llama con crearSesion). Devuelve la instantánea archivada, o null si no
    // había sesión o si no se pudo archivar (en ese caso la sesión actual NO se borra).
    function archivarYEmpezar(confirmacion) {
      if (confirmacion !== 'BORRAR') throw new Error("Escribe 'BORRAR' para confirmar");
      const sesion = cargar();
      if (!sesion) { try { storage.removeItem(CLAVE_ACTUAL); } catch (e) { /* nada */ } return null; }
      const hist = leerHist();
      const texto = JSON.stringify(sesion);
      let snap = hist[hist.length - 1];
      if (!snap || JSON.stringify(snap.sesion) !== texto) {
        snap = { t: horaInstantanea(sesion), sesion: JSON.parse(texto) };
        hist.push(snap);
        const l = hist.slice(-MAX_INSTANTANEAS);
        // La instantánea nueva debe quedar escrita antes de borrar nada.
        if (!escribir(CLAVE_HIST, JSON.stringify(l))) {
          if (!escribirHist([snap])) return null;
        }
      }
      try { storage.removeItem(CLAVE_ACTUAL); } catch (e) { return snap; }
      return snap;
    }

    return { guardar, cargar, instantaneas, archivarYEmpezar };
  }

  const api = { crearAlmacen };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.Bingo = Object.assign(window.Bingo || {}, api);
})();
