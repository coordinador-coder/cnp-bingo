(function () {
  'use strict';

  const PREMIOS_INICIALES = [
    { id: 'toalla', nombre: 'Toalla', cantidad: 0, entregados: 0, soloMayores: false, esVale: false },
    { id: 'vino', nombre: 'Vino', cantidad: 30, entregados: 0, soloMayores: true, esVale: false },
    { id: 'vale-cena', nombre: 'Vale cena', cantidad: 15, entregados: 0, soloMayores: false, esVale: true },
    { id: 'osasuna', nombre: 'Equipación Osasuna', cantidad: 4, entregados: 0, soloMayores: false, esVale: false },
  ];
  const TOTAL_CODIGOS = 15;

  const copiar = (x) => JSON.parse(JSON.stringify(x));
  const codigo = (n) => 'BN26-' + String(n).padStart(2, '0');

  function sugerencias(jugada, mayorDeEdad, premios) {
    const visibles = premios.filter((p) => mayorDeEdad || !p.soloMayores);
    const marcar = (p) => Object.assign({}, p, { agotado: p.entregados >= p.cantidad });
    const primeros = jugada === 'bingo' ? ['vale-cena'] : ['toalla', 'vino'];
    const salida = [];
    primeros.forEach((id) => {
      const p = visibles.find((x) => x.id === id);
      if (p) salida.push(marcar(p));
    });
    visibles.forEach((p) => {
      if (!primeros.includes(p.id) && p.entregados < p.cantidad) salida.push(marcar(p));
    });
    return salida;
  }

  function siguienteCodigoVale(sesion) {
    const usados = new Set();
    sesion.partidas.forEach((p) => p.ganadores.forEach((g) => { if (g.codigoVale) usados.add(g.codigoVale); }));
    for (let n = 1; n <= TOTAL_CODIGOS; n++) if (!usados.has(codigo(n))) return codigo(n);
    return null;
  }

  function actual(s) {
    return s.partidas.length ? s.partidas[s.partidas.length - 1] : null;
  }

  const manejadores = {
    EDITAR_PREMIOS(s, a) {
      if (!Array.isArray(a.premios)) return { error: 'Lista de premios no válida' };
      const ids = new Set();
      const nuevos = [];
      for (const p of a.premios) {
        if (!p || typeof p.id !== 'string' || !p.id.trim()) return { error: 'Cada premio necesita un identificador' };
        if (typeof p.nombre !== 'string' || !p.nombre.trim()) return { error: 'El nombre del premio no puede estar vacío' };
        if (!Number.isInteger(p.cantidad) || p.cantidad < 0) {
          return { error: 'La cantidad de ' + p.nombre.trim() + ' debe ser un entero de 0 o más' };
        }
        if (ids.has(p.id)) return { error: 'Identificador de premio repetido: ' + p.id };
        ids.add(p.id);
        const previo = s.premios.find((x) => x.id === p.id);
        nuevos.push({
          id: p.id, nombre: p.nombre.trim(), cantidad: p.cantidad,
          entregados: previo ? previo.entregados : 0,
          soloMayores: !!p.soloMayores, esVale: !!p.esVale,
        });
      }
      s.premios = nuevos;
      return { datos: { premios: copiar(nuevos) } };
    },

    ENTREGAR_PREMIO(s, a) {
      const p = actual(s);
      if (!p) return { error: 'No hay partida en curso' };
      const g = a.ganador;
      if (!g || typeof g !== 'object') return { error: 'Ganador no válido' };
      if (g.jugada !== 'linea' && g.jugada !== 'bingo') return { error: 'Jugada no válida' };
      const premio = s.premios.find((x) => x.id === g.premioId);
      if (!premio) return { error: 'Premio desconocido' };
      const nulo = (v) => (v == null ? null : v);
      const texto = (v) => {
        if (v == null) return null;
        if (typeof v !== 'string') return v;
        return v.trim() || null;
      };
      const ganador = {
        jugada: g.jugada, carton: nulo(g.carton), nombre: nulo(g.nombre), premioId: premio.id,
        codigoVale: texto(g.codigoVale), extra: nulo(g.extra), t: Number.isFinite(g.t) ? g.t : a.t,
      };
      const avisos = [];
      if (ganador.codigoVale !== null && s.partidas.some((q) => q.ganadores.some((x) => x.codigoVale === ganador.codigoVale))) {
        avisos.push('Ese código de vale ya se entregó: ' + ganador.codigoVale);
      }
      if (premio.esVale && ganador.codigoVale === null) {
        ganador.codigoVale = siguienteCodigoVale(s);
        if (ganador.codigoVale === null) avisos.push('No quedan códigos de vale');
      }
      const antes = premio.entregados;
      premio.entregados = antes + 1;
      p.ganadores.push(ganador);
      const nombre = premio.nombre;
      const quedan = premio.cantidad - premio.entregados;
      if (antes >= premio.cantidad || quedan === 0) avisos.unshift('Se ha agotado: ' + nombre);
      else if (quedan <= 2) avisos.unshift('Quedan ' + quedan + ': ' + nombre);
      return { datos: Object.assign({ partida: p.numero }, ganador), aviso: avisos.length ? avisos.join('. ') : null };
    },
  };

  const api = { PREMIOS_INICIALES, sugerencias, siguienteCodigoVale };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.Bingo = Object.assign(window.Bingo || {}, api);

  // Registrar los manejadores en el reductor (carga perezosa para Node y navegador).
  const sesion = typeof module !== 'undefined' ? require('./sesion.js') : window.Bingo;
  if (sesion && sesion.manejadores) Object.assign(sesion.manejadores, manejadores);
  else if (typeof window !== 'undefined') {
    // En el navegador sesion.js debe cargarse antes: sin él no se podrían entregar premios.
    const msg = 'Error de carga: premios.js necesita sesion.js antes. No se podrán entregar premios.';
    console.error(msg);
    const mostrar = () => {
      const d = document.createElement('div');
      d.textContent = msg;
      d.setAttribute('role', 'alert');
      d.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#b71c1c;color:#fff;'
        + 'font:bold 20px sans-serif;padding:14px;text-align:center';
      document.body.appendChild(d);
    };
    if (document.body) mostrar(); else document.addEventListener('DOMContentLoaded', mostrar);
  }
})();
