const test = require('node:test');
const assert = require('node:assert');
const {
  crearSesion, aplicar, partidaActual, bolasSalidas, INTERVALO_MIN_BOLA,
} = require('../js/nucleo/sesion.js');

const rng = () => Math.random();

function conPartida() {
  const r = aplicar(crearSesion({ modo: 'real', ahora: 1000 }), { tipo: 'NUEVA_PARTIDA', t: 1000 });
  assert.strictEqual(r.error, null);
  return r.sesion;
}

test('crearSesion devuelve la estructura inicial', () => {
  const s = crearSesion({ modo: 'ensayo', ahora: 5 });
  assert.strictEqual(s.version, 1);
  assert.strictEqual(typeof s.id, 'string');
  assert.strictEqual(s.modo, 'ensayo');
  assert.strictEqual(s.creada, 5);
  assert.deepStrictEqual([s.partidas, s.registro, s.comprobacion], [[], [], null]);
  assert.ok(s.premios.length > 0);
  assert.strictEqual(partidaActual(s), null);
  assert.strictEqual(INTERVALO_MIN_BOLA, 1500);
});

test('sacar 90 bolas da 1..90 sin repetir', () => {
  let s = conPartida();
  for (let i = 0; i < 90; i++) {
    const r = aplicar(s, { tipo: 'SACAR_BOLA', t: 2000 * (i + 1), rng });
    assert.strictEqual(r.error, null);
    assert.strictEqual(r.aviso, null);
    s = r.sesion;
  }
  const p = partidaActual(s);
  const ns = p.bolas.map((b) => b.n).sort((a, b) => a - b);
  assert.deepStrictEqual(ns, Array.from({ length: 90 }, (_, i) => i + 1));
  assert.strictEqual(bolasSalidas(p).size, 90);
  const r = aplicar(s, { tipo: 'SACAR_BOLA', t: 2000 * 91, rng });
  assert.strictEqual(r.error, 'Ya han salido las 90 bolas');
  assert.strictEqual(r.sesion, s);
});

test('no saca dos bolas en menos de 1500 ms', () => {
  let s = conPartida();
  s = aplicar(s, { tipo: 'SACAR_BOLA', t: 10000, rng }).sesion;
  const r = aplicar(s, { tipo: 'SACAR_BOLA', t: 10500, rng });
  assert.ok(r.error);
  assert.strictEqual(partidaActual(r.sesion).bolas.length, 1);
  const ok = aplicar(s, { tipo: 'SACAR_BOLA', t: 11500, rng });
  assert.strictEqual(ok.error, null);
});

test('no saca bola con comprobación abierta', () => {
  let s = conPartida();
  s = aplicar(s, { tipo: 'SACAR_BOLA', t: 3000, rng }).sesion;
  s = aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 4000, jugada: 'linea' }).sesion;
  assert.strictEqual(s.comprobacion.jugada, 'linea');
  assert.strictEqual(s.comprobacion.abierta, 4000);
  const r = aplicar(s, { tipo: 'SACAR_BOLA', t: 9000, rng });
  assert.strictEqual(r.error, 'Hay una comprobación abierta');
});

test('sin partida no se saca bola', () => {
  const r = aplicar(crearSesion({ modo: 'real', ahora: 0 }), { tipo: 'SACAR_BOLA', t: 5000, rng });
  assert.ok(r.error);
});

test("nueva partida con una a medias exige confirmación 'NUEVA'", () => {
  let s = conPartida();
  s = aplicar(s, { tipo: 'SACAR_BOLA', t: 3000, rng }).sesion;
  const bolas = JSON.parse(JSON.stringify(partidaActual(s).bolas));
  const sin = aplicar(s, { tipo: 'NUEVA_PARTIDA', t: 4000 });
  assert.ok(sin.error);
  assert.strictEqual(sin.sesion.partidas.length, 1);
  const con = aplicar(s, { tipo: 'NUEVA_PARTIDA', t: 4000, confirmacion: 'NUEVA' });
  assert.strictEqual(con.error, null);
  assert.strictEqual(con.sesion.partidas.length, 2);
  assert.strictEqual(con.sesion.partidas[0].fase, 'cerrada');
  assert.deepStrictEqual(con.sesion.partidas[0].bolas, bolas);
  assert.strictEqual(partidaActual(con.sesion).numero, 2);
  assert.strictEqual(partidaActual(con.sesion).fase, 'linea');
});

test("deshacer exige 'DESHACER' y queda en el registro", () => {
  let s = conPartida();
  s = aplicar(s, { tipo: 'SACAR_BOLA', t: 3000, rng }).sesion;
  const n = partidaActual(s).bolas[0].n;
  assert.ok(aplicar(s, { tipo: 'DESHACER_BOLA', t: 4000 }).error);
  const r = aplicar(s, { tipo: 'DESHACER_BOLA', t: 4000, confirmacion: 'DESHACER' });
  assert.strictEqual(r.error, null);
  assert.strictEqual(partidaActual(r.sesion).bolas.length, 0);
  const e = r.sesion.registro.at(-1);
  assert.strictEqual(e.tipo, 'DESHACER_BOLA');
  assert.strictEqual(e.datos.n, n);
});

test('aplicar no muta la sesión de entrada', () => {
  let s = conPartida();
  s = aplicar(s, { tipo: 'SACAR_BOLA', t: 3000, rng }).sesion;
  const antes = JSON.stringify(s);
  aplicar(s, { tipo: 'SACAR_BOLA', t: 6000, rng });
  aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 6000, jugada: 'linea' });
  aplicar(s, { tipo: 'DESHACER_BOLA', t: 6000, confirmacion: 'DESHACER' });
  aplicar(s, { tipo: 'NUEVA_PARTIDA', t: 6000, confirmacion: 'NUEVA' });
  assert.strictEqual(JSON.stringify(s), antes);
});

test('cada acción válida añade una entrada al registro', () => {
  let s = conPartida();
  s = aplicar(s, { tipo: 'SACAR_BOLA', t: 3000, rng }).sesion;
  assert.deepStrictEqual(s.registro.map((e) => e.tipo), ['NUEVA_PARTIDA', 'SACAR_BOLA']);
  assert.strictEqual(typeof s.registro[1].datos.n, 'number');
});

test("CERRAR_COMPROBACION siguiente:'bingo' pasa de línea a bingo; 'cerrar' cierra la partida", () => {
  let s = conPartida();
  s = aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 4000, jugada: 'linea' }).sesion;
  const b = aplicar(s, { tipo: 'CERRAR_COMPROBACION', t: 5000, siguiente: 'bingo' });
  assert.strictEqual(b.error, null);
  assert.strictEqual(partidaActual(b.sesion).fase, 'bingo');
  assert.strictEqual(b.sesion.comprobacion, null);
  const c = aplicar(s, { tipo: 'CERRAR_COMPROBACION', t: 5000, siguiente: 'cerrar' });
  assert.strictEqual(partidaActual(c.sesion).fase, 'cerrada');
  assert.ok(aplicar(b.sesion, { tipo: 'CERRAR_COMPROBACION', t: 6000, siguiente: 'bingo' }).error);
});

test('acción desconocida da error', () => {
  const s = conPartida();
  assert.ok(aplicar(s, { tipo: 'XYZ', t: 1 }).error);
});

test('tipo heredado de Object.prototype no ejecuta nada', () => {
  const s = conPartida();
  const r = aplicar(s, { tipo: 'constructor', t: 1 });
  assert.strictEqual(r.error, 'Acción desconocida: constructor');
  assert.strictEqual(r.sesion, s);
});

test('SACAR_BOLA rechaza t no finito y protege contra rng fuera de rango', () => {
  const s = conPartida();
  assert.strictEqual(aplicar(s, { tipo: 'SACAR_BOLA', t: NaN, rng }).error, 'Hora no válida');
  assert.strictEqual(aplicar(s, { tipo: 'SACAR_BOLA', t: undefined, rng }).error, 'Hora no válida');
  for (const v of [1, 5, -1, NaN, undefined]) {
    const r = aplicar(s, { tipo: 'SACAR_BOLA', t: 5000, rng: () => v });
    assert.strictEqual(r.error, null);
    const n = partidaActual(r.sesion).bolas[0].n;
    assert.ok(Number.isInteger(n) && n >= 1 && n <= 90);
  }
});
