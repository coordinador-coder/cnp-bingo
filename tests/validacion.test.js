const test = require('node:test');
const assert = require('node:assert');
const {
  parsearNumeros, decenaDe, validarFila, validarBingo,
} = require('../js/nucleo/validacion.js');
const { crearSesion, aplicar } = require('../js/nucleo/sesion.js');

const F1 = [12, 25, 49, 71, 81];
const F2 = [4, 29, 34, 53, 79];
const F3 = [18, 37, 57, 68, 90];
const todas = () => new Set([...F1, ...F2, ...F3]);

test('parsearNumeros con dígitos y separadores', () => {
  assert.deepStrictEqual(parsearNumeros('12 25, 49 y 71. 81').numeros, F1);
  assert.deepStrictEqual(parsearNumeros('12\n25').numeros, [12, 25]);
});

test('parsearNumeros con palabras', () => {
  assert.deepStrictEqual(parsearNumeros('cuarenta y cinco noventa veintitrés').numeros, [45, 90, 23]);
  assert.deepStrictEqual(parsearNumeros('Quince, VEINTITRES, dieciseis, dieciséis').numeros, [15, 23, 16, 16]);
  assert.deepStrictEqual(parsearNumeros('veintiuno treinta y uno ochenta y nueve uno diez').numeros, [21, 31, 89, 1, 10]);
  assert.deepStrictEqual(parsearNumeros('cuarenta y cinco y setenta y uno').numeros, [45, 71]);
});

test('parsearNumeros separa lo no entendido', () => {
  const r = parsearNumeros('12 hola 25');
  assert.deepStrictEqual(r.numeros, [12, 25]);
  assert.deepStrictEqual(r.noEntendido, ['hola']);
});

test('decenaDe', () => {
  assert.strictEqual(decenaDe(90), 8);
  assert.strictEqual(decenaDe(9), 0);
  assert.strictEqual(decenaDe(10), 1);
  assert.strictEqual(decenaDe(89), 8);
});

test('validarFila válida', () => {
  const r = validarFila(F1, new Set(F1));
  assert.strictEqual(r.valida, true);
  assert.deepStrictEqual(r.forma, []);
});

test('validarFila con un número sin salir', () => {
  const r = validarFila(F1, new Set([12, 25, 49, 71]));
  assert.strictEqual(r.valida, false);
  assert.deepStrictEqual(r.porNumero.find((x) => x.n === 81), { n: 81, salio: false });
});

test('validarFila errores de forma', () => {
  const s = todas();
  assert.ok(validarFila([12, 17, 49, 71, 81], s).forma.includes('Dos números de la misma decena: 12 y 17'));
  assert.ok(validarFila([12, 25, 49, 71], s).forma.includes('Debe tener 5 números'));
  assert.ok(validarFila([0, 25, 49, 71, 81], s).forma.includes('Número fuera de 1–90: 0'));
  assert.ok(validarFila([12, 25, 49, 71, 91], s).forma.includes('Número fuera de 1–90: 91'));
  assert.ok(validarFila([25, 12, 49, 71, 81], s).forma.includes('Números no ordenados'));
  assert.strictEqual(validarFila([12, 17, 49, 71, 81], new Set([12, 17, 49, 71, 81])).valida, false);
});

test('validarBingo', () => {
  const ok = validarBingo([F1, F2, F3], todas());
  assert.strictEqual(ok.valido, true);
  assert.strictEqual(ok.filas.length, 3);
  const s = todas(); s.delete(4);
  assert.strictEqual(validarBingo([F1, F2, F3], s).valido, false);
  assert.strictEqual(validarBingo([F1, F2], todas()).valido, false);
});

test('validarBingo rechaza números repetidos entre filas', () => {
  const rep = validarBingo([F1, F1, F3], new Set([...F1, ...F3]));
  assert.strictEqual(rep.valido, false);
  assert.ok(rep.mensajes.includes('Número repetido en otra fila: 12'));
  const comp = [4, 29, 34, 53, 81];
  const uno = validarBingo([F1, comp, F3], new Set([...F1, ...comp, ...F3]));
  assert.strictEqual(uno.valido, false);
  assert.deepStrictEqual(uno.repetidos, [81]);
  assert.deepStrictEqual(validarBingo([F1, F2, F3], todas()).repetidos, []);
});

test('SACAR_BOLA acepta una bola con hora anterior a la última (reloj atrasado)', () => {
  let s = aplicar(crearSesion({ modo: 'real', ahora: 1 }), { tipo: 'NUEVA_PARTIDA', t: 1 }).sesion;
  s = aplicar(s, { tipo: 'SACAR_BOLA', t: 100000, rng: () => 0 }).sesion;
  const r = aplicar(s, { tipo: 'SACAR_BOLA', t: 50000, rng: () => 0 });
  assert.strictEqual(r.error, null);
  assert.strictEqual(r.sesion.partidas[0].bolas.length, 2);
});

test('REGISTRAR_COMPROBACION guarda el intento y el registro', () => {
  let s = aplicar(crearSesion({ modo: 'real', ahora: 1 }), { tipo: 'NUEVA_PARTIDA', t: 1 }).sesion;
  const sin = aplicar(s, { tipo: 'REGISTRAR_COMPROBACION', t: 2, carton: '1127AG', filas: [F1], resultado: true });
  assert.ok(sin.error);
  s = aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 3, jugada: 'linea' }).sesion;
  const r = aplicar(s, { tipo: 'REGISTRAR_COMPROBACION', t: 4, carton: '1127AG', filas: [F1], resultado: true });
  assert.strictEqual(r.error, null);
  assert.deepStrictEqual(r.sesion.comprobacion.intentos, [{ t: 4, carton: '1127AG', filas: [F1], resultado: true }]);
  assert.strictEqual(r.sesion.registro.at(-1).tipo, 'REGISTRAR_COMPROBACION');
});

test('parsearNumeros no confunde propiedades heredadas con números', () => {
  const a = parsearNumeros('constructor 12');
  assert.deepStrictEqual(a.numeros, [12]);
  assert.deepStrictEqual(a.noEntendido, ['constructor']);
  const b = parsearNumeros('treinta y constructor');
  assert.deepStrictEqual(b.numeros, [30]);
  assert.deepStrictEqual(b.noEntendido, ['constructor']);
  assert.deepStrictEqual(parsearNumeros('toString valueOf').noEntendido, ['toString', 'valueOf']);
});
