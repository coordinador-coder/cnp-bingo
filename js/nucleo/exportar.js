(function () {
  'use strict';

  const CABECERA = ['Partida', 'Jugada', 'Ganador/a', 'Cartón n.º', '¿Válido?', 'Premio', 'Código vale', 'Extra', 'Hora'];
  const pad = (n) => String(n).padStart(2, '0');

  function nombreRespaldo(sesion, t) {
    const d = new Date(t);
    return 'bingo-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
      + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.json';
  }

  function hhmm(t) {
    if (!Number.isFinite(t)) return '';
    const d = new Date(t);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function campo(v) {
    let s = v == null ? '' : String(v);
    // Evita inyección de fórmulas en Excel en campos de texto.
    if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s;
    return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  const jugadaTexto = (j) => (j === 'bingo' ? 'Bingo' : 'Línea');

  function nombrePremio(sesion, id) {
    const p = sesion.premios.find((x) => x.id === id);
    return p ? p.nombre : id;
  }

  // Una fila por ganador de todas las partidas. Solo los ganadores válidos reciben premio, así que '¿Válido?' = 'Sí'.
  function aCSV(sesion) {
    const filas = [CABECERA];
    sesion.partidas.forEach((p) => {
      p.ganadores.forEach((g) => {
        filas.push([p.numero, jugadaTexto(g.jugada), g.nombre, g.carton, 'Sí',
          nombrePremio(sesion, g.premioId), g.codigoVale, g.extra, hhmm(g.t)]);
      });
    });
    return '\uFEFF' + filas.map((f) => f.map(campo).join(';')).join('\r\n') + '\r\n';
  }

  function informeTexto(sesion) {
    const l = ['INFORME DEL BINGO', ''];
    if (!sesion.partidas.length) l.push('No se ha jugado ninguna partida.');
    sesion.partidas.forEach((p) => {
      l.push('Partida ' + p.numero);
      l.push('Bolas (' + p.bolas.length + '): ' + p.bolas.map((b) => b.n).join(', '));
      if (!p.ganadores.length) l.push('Ganadores: ninguno');
      else {
        l.push('Ganadores:');
        p.ganadores.forEach((g) => {
          const partes = [jugadaTexto(g.jugada)];
          partes.push(g.carton == null ? 'cartón sin indicar' : 'cartón ' + g.carton);
          if (g.nombre) partes.push(g.nombre);
          partes.push(nombrePremio(sesion, g.premioId));
          if (g.codigoVale) partes.push('código ' + g.codigoVale);
          if (g.extra) partes.push('extra: ' + g.extra);
          const h = hhmm(g.t);
          if (h) partes.push(h);
          l.push('  - ' + partes.join(' | '));
        });
      }
      l.push('');
    });
    return l.join('\n');
  }

  const api = { aCSV, informeTexto, nombreRespaldo };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.Bingo = Object.assign(window.Bingo || {}, api);
})();
