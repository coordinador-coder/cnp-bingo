const test = require('node:test');
const assert = require('node:assert');
const { crearSesion, aplicar } = require('../js/nucleo/sesion.js');
const { aCSV, informeTexto, nombreRespaldo } = require('../js/nucleo/exportar.js');

const hora = (h, m) => new Date(2026, 11, 20, h, m).getTime();

function sesion() {
  let s = crearSesion({ modo: 'real', ahora: hora(17, 0) });
  s = aplicar(s, { tipo: 'NUEVA_PARTIDA', t: hora(17, 0) }).sesion;
  s = aplicar(s, { tipo: 'SACAR_BOLA', t: hora(17, 1), rng: () => 0 }).sesion; // 1
  s = aplicar(s, { tipo: 'SACAR_BOLA', t: hora(17, 2), rng: () => 0 }).sesion; // 2
  const g = (o) => ({ jugada: 'linea', carton: 12, nombre: 'Ana', premioId: 'vino', codigoVale: null, extra: null, t: hora(17, 5), ...o });
  s = aplicar(s, { tipo: 'ENTREGAR_PREMIO', t: hora(17, 5), ganador: g({}) }).sesion;
  s = aplicar(s, { tipo: 'ENTREGAR_PREMIO', t: hora(17, 9), ganador: g({ jugada: 'bingo', carton: 3, nombre: 'Luis; "el Tuerto"', premioId: 'vale-cena', extra: 'Mesa 4\nfondo', t: hora(17, 9) }) }).sesion;
  s = aplicar(s, { tipo: 'NUEVA_PARTIDA', t: hora(17, 30), confirmacion: 'NUEVA' }).sesion;
  s = aplicar(s, { tipo: 'ENTREGAR_PREMIO', t: hora(17, 40), ganador: g({ premioId: 'osasuna', nombre: null, carton: null, t: hora(17, 40) }) }).sesion;
  // Se quita el premio de la lista después de entregarlo: el CSV cae al id.
  s = aplicar(s, { tipo: 'EDITAR_PREMIOS', t: hora(17, 50), premios: s.premios.filter((p) => p.id !== 'osasuna') }).sesion;
  return s;
}

test('aCSV empieza con BOM y cabecera, una fila por ganador, separador ; y \\r\\n', () => {
  const csv = aCSV(sesion());
  assert.ok(csv.startsWith('\uFEFFPartida;Jugada;'));
  const lineas = csv.split('\r\n');
  assert.strictEqual(lineas[0], '\uFEFFPartida;Jugada;Ganador/a;Cartón n.º;¿Válido?;Premio;Código vale;Extra;Hora');
  assert.strictEqual(lineas.length, 1 + 3 + 1); // cabecera + 3 filas + final vacío
  assert.strictEqual(lineas[4], '');
});

test('aCSV: contenido de filas, escapado y premio borrado', () => {
  const csv = aCSV(sesion());
  assert.ok(csv.includes('\r\n1;Línea;Ana;12;Sí;Vino;;;17:05\r\n'));
  assert.ok(csv.includes('\r\n1;Bingo;"Luis; ""el Tuerto""";3;Sí;Vale cena;BN26-01;"Mesa 4\nfondo";17:09\r\n'));
  assert.ok(csv.includes('\r\n2;Línea;;;Sí;osasuna;;;17:40\r\n'));
});

test('aCSV de sesión sin ganadores: solo cabecera', () => {
  const csv = aCSV(crearSesion({ modo: 'real', ahora: 1 }));
  assert.strictEqual(csv, '\uFEFFPartida;Jugada;Ganador/a;Cartón n.º;¿Válido?;Premio;Código vale;Extra;Hora\r\n');
});

test('informeTexto: bolas en orden y ganadores por partida', () => {
  const t = informeTexto(sesion());
  assert.ok(t.includes('Partida 1'));
  assert.ok(t.includes('Bolas (2): 1, 2'));
  assert.ok(t.includes('Partida 2'));
  assert.ok(t.includes('Bolas (0)'));
  assert.ok(/Línea.*cartón 12.*Ana.*Vino/.test(t));
  assert.ok(/Bingo.*cartón 3.*Vale cena.*BN26-01.*Mesa 4/s.test(t));
  assert.ok(t.indexOf('Partida 1') < t.indexOf('Partida 2'));
});

test('informeTexto sin partidas no falla', () => {
  assert.ok(typeof informeTexto(crearSesion({ modo: 'real', ahora: 1 })) === 'string');
});

test('nombreRespaldo usa hora local con ceros', () => {
  assert.strictEqual(nombreRespaldo({}, new Date(2026, 11, 5, 9, 7).getTime()), 'bingo-2026-12-05-0907.json');
  assert.strictEqual(nombreRespaldo({}, new Date(2026, 0, 31, 23, 59).getTime()), 'bingo-2026-01-31-2359.json');
});

test('aCSV neutraliza campos de texto que empiezan por = + - @', () => {
  let s = crearSesion({ modo: 'real', ahora: 1 });
  s = aplicar(s, { tipo: 'NUEVA_PARTIDA', t: 1 }).sesion;
  s = aplicar(s, { tipo: 'ENTREGAR_PREMIO', t: 5, ganador: { jugada: 'linea', carton: 4, nombre: '=HYPERLINK("x")', premioId: 'vino', extra: '@a', t: 5 } }).sesion;
  const csv = aCSV(s);
  assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'));
  assert.ok(csv.includes(";'@a;"));
});
