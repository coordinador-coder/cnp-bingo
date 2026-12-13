(function () {
  'use strict';

  const INTERVALO_MIN_BOLA = 1500;
  const TOTAL_BOLAS = 90;

  function premiosIniciales() {
    const m = typeof module !== 'undefined' ? require('./premios.js') : window.Bingo;
    return JSON.parse(JSON.stringify(m.PREMIOS_INICIALES));
  }

  function crearSesion({ modo, ahora }) {
    return {
      version: 1,
      id: 'ses-' + ahora.toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      modo,
      creada: ahora,
      partidas: [],
      premios: premiosIniciales(),
      registro: [],
      comprobacion: null,
    };
  }

  function partidaActual(sesion) {
    return sesion.partidas.length ? sesion.partidas[sesion.partidas.length - 1] : null;
  }

  function bolasSalidas(partida) {
    return new Set(partida.bolas.map((b) => b.n));
  }

  // --- Manejadores: reciben una copia profunda `s` (mutable) y devuelven
  // { datos } si va bien o { error } si no. El reductor añade la entrada al registro.

  function enCurso(s) {
    const p = partidaActual(s);
    return p && p.fase !== 'cerrada' ? p : null;
  }

  const manejadores = {
    NUEVA_PARTIDA(s, a) {
      if (s.comprobacion) return { error: 'Hay una comprobación abierta' };
      const actual = enCurso(s);
      if (actual && actual.bolas.length > 0 && a.confirmacion !== 'NUEVA') {
        return { error: "Hay una partida a medias: escribe 'NUEVA' para confirmar" };
      }
      if (actual) actual.fase = 'cerrada';
      const numero = s.partidas.length + 1;
      s.partidas.push({ numero, bolas: [], fase: 'linea', ganadores: [] });
      return { datos: { numero } };
    },

    SACAR_BOLA(s, a) {
      const p = enCurso(s);
      if (!p) return { error: 'No hay partida en curso' };
      if (!Number.isFinite(a.t)) return { error: 'Hora no válida' };
      if (s.comprobacion) return { error: 'Hay una comprobación abierta' };
      if (p.bolas.length >= TOTAL_BOLAS) return { error: 'Ya han salido las 90 bolas' };
      const ultima = p.bolas[p.bolas.length - 1];
      if (ultima && a.t >= ultima.t && a.t - ultima.t < INTERVALO_MIN_BOLA) {
        return { error: 'Espera un momento antes de sacar otra bola' };
      }
      const salidas = bolasSalidas(p);
      const quedan = [];
      for (let n = 1; n <= TOTAL_BOLAS; n++) if (!salidas.has(n)) quedan.push(n);
      let idx = Math.floor(a.rng() * quedan.length);
      if (!Number.isInteger(idx) || idx < 0) idx = 0;
      if (idx >= quedan.length) idx = quedan.length - 1;
      const n = quedan[idx];
      p.bolas.push({ n, t: a.t });
      return { datos: { n, partida: p.numero } };
    },

    DESHACER_BOLA(s, a) {
      const p = enCurso(s);
      if (!p) return { error: 'No hay partida en curso' };
      if (s.comprobacion) return { error: 'Hay una comprobación abierta' };
      if (p.bolas.length === 0) return { error: 'No hay bolas que deshacer' };
      if (a.confirmacion !== 'DESHACER') {
        return { error: "Escribe 'DESHACER' para confirmar" };
      }
      const { n } = p.bolas.pop();
      return { datos: { n, partida: p.numero } };
    },

    ABRIR_COMPROBACION(s, a) {
      const p = enCurso(s);
      if (!p) return { error: 'No hay partida en curso' };
      if (s.comprobacion) return { error: 'Hay una comprobación abierta' };
      if (a.jugada !== 'linea' && a.jugada !== 'bingo') return { error: 'Jugada no válida' };
      if (p.fase !== a.jugada) {
        return { error: 'La partida está en fase de ' + (p.fase === 'linea' ? 'línea' : 'bingo') };
      }
      s.comprobacion = { jugada: a.jugada, abierta: a.t, intentos: [] };
      return { datos: { jugada: a.jugada, partida: p.numero } };
    },

    CERRAR_COMPROBACION(s, a) {
      const p = enCurso(s);
      if (!s.comprobacion || !p) return { error: 'No hay comprobación abierta' };
      if (!['linea', 'bingo', 'cerrar'].includes(a.siguiente)) {
        return { error: 'Opción no válida' };
      }
      if (a.siguiente === 'linea' && p.fase === 'bingo') {
        return { error: 'No se puede volver de bingo a línea' };
      }
      p.fase = a.siguiente === 'cerrar' ? 'cerrada' : a.siguiente;
      const jugada = s.comprobacion.jugada;
      s.comprobacion = null;
      return { datos: { jugada, siguiente: a.siguiente, partida: p.numero } };
    },

    REGISTRAR_COMPROBACION(s, a) {
      if (!s.comprobacion) return { error: 'No hay comprobación abierta' };
      s.comprobacion.intentos.push({
        t: a.t, carton: a.carton == null ? null : a.carton, filas: a.filas, resultado: !!a.resultado,
      });
      return { datos: { carton: a.carton == null ? null : a.carton, resultado: !!a.resultado } };
    },
  };

  function aplicar(sesion, accion) {
    const tipo = accion && accion.tipo;
    const manejador = Object.prototype.hasOwnProperty.call(manejadores, tipo) ? manejadores[tipo] : null;
    if (!manejador) return { sesion, error: 'Acción desconocida: ' + tipo, aviso: null };
    const copia = JSON.parse(JSON.stringify(sesion));
    const r = manejador(copia, accion);
    if (r.error) return { sesion, error: r.error, aviso: null };
    copia.registro.push({ t: accion.t, tipo: accion.tipo, datos: r.datos || {} });
    return { sesion: copia, error: null, aviso: r.aviso || null };
  }

  const api = { crearSesion, aplicar, partidaActual, bolasSalidas, INTERVALO_MIN_BOLA, manejadores };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.Bingo = Object.assign(window.Bingo || {}, api);
  // En Node, cargar premios.js para que registre sus manejadores (ciclo seguro: exports ya está puesto).
  if (typeof module !== 'undefined') require('./premios.js');
})();
