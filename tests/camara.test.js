const test = require('node:test');
const assert = require('node:assert');
const { ajustarRejilla, homografia, aplicarHomografia, umbralOtsu, prepararRejilla } = require('../js/camara.js');

// Cartón 1.127 serie AG (la foto de tests/fixtures/carton-1127.jpg).
const CARTON_1127 = [
  [12, 25, 49, 71, 81],
  [4, 29, 34, 53, 79],
  [18, 37, 57, 68, 90],
];
const ANCHO = 900;
const ALTO = 300;
const CELDA_W = ANCHO / 9;
const CELDA_H = ALTO / 3;
const col = (n) => (n >= 90 ? 8 : Math.floor(n / 10));

// Detecciones como las da el OCR: texto y centro de la palabra (y alto), en la columna de su decena.
function detecciones(carton, opciones) {
  const o = Object.assign({ inclinacion: 0 }, opciones);
  const out = [];
  carton.forEach((fila, f) => fila.forEach((n) => {
    const x = (col(n) + 0.5) * CELDA_W;
    out.push({ texto: String(n), x, y: (f + 0.5) * CELDA_H + o.inclinacion * x, h: CELDA_H * 0.6 });
  }));
  return out;
}

test('ajustarRejilla: el cartón 1.127 limpio', () => {
  assert.deepStrictEqual(ajustarRejilla(detecciones(CARTON_1127), ANCHO, ALTO), CARTON_1127);
});

test('ajustarRejilla: da igual el orden de las detecciones', () => {
  const d = detecciones(CARTON_1127).reverse();
  assert.deepStrictEqual(ajustarRejilla(d, ANCHO, ALTO), CARTON_1127);
});

test('ajustarRejilla: cartón algo girado (las filas no son horizontales)', () => {
  assert.deepStrictEqual(ajustarRejilla(detecciones(CARTON_1127, { inclinacion: 0.04 }), ANCHO, ALTO), CARTON_1127);
});

test('ajustarRejilla: «17» en la columna 8 (70–79) se corrige a 71', () => {
  const d = detecciones(CARTON_1127);
  d.find((x) => x.texto === '71').texto = '17';
  assert.deepStrictEqual(ajustarRejilla(d, ANCHO, ALTO), CARTON_1127);
});

test('ajustarRejilla: cifra de las decenas mal leída → null (cambiarla sería adivinar)', () => {
  const d = detecciones(CARTON_1127);
  d.find((x) => x.texto === '53').texto = '33'; // ¿53? ¿55?… en la columna 50–59: no se adivina
  assert.strictEqual(ajustarRejilla(d, ANCHO, ALTO), null);
});

test('ajustarRejilla: fila bien ordenada pero con un número fuera de su columna → null («58» en 70–79)', () => {
  const d = detecciones(CARTON_1127);
  d.find((x) => x.texto === '71').texto = '58'; // [12,25,49,58,81] parece una fila válida, pero 58 está en la columna 70–79
  assert.strictEqual(ajustarRejilla(d, ANCHO, ALTO), null);
});

test('ajustarRejilla: cartón con números repetidos o columnas desordenadas → null', () => {
  const { cartonBien } = require('../js/camara.js');
  assert.strictEqual(cartonBien(CARTON_1127), true);
  assert.strictEqual(cartonBien([[12, 25, 49, 71, 81], [4, 29, 34, 53, 79], [18, 37, 57, 68, 81]]), false); // 81 dos veces
  assert.strictEqual(cartonBien([[18, 25, 49, 71, 81], [4, 29, 34, 53, 79], [12, 37, 57, 68, 90]]), false); // 18 encima de 12
  // Mismo caso entrando por ajustarRejilla: 18 arriba y 12 abajo en la columna 10–19.
  const d = detecciones(CARTON_1127);
  d.find((x) => x.texto === '12').texto = '19';
  d.find((x) => x.texto === '18').texto = '11';
  assert.strictEqual(ajustarRejilla(d, ANCHO, ALTO), null);
});

test('ajustarRejilla: una fila con solo 4 números → null', () => {
  const d = detecciones(CARTON_1127).filter((x) => x.texto !== '29');
  assert.strictEqual(ajustarRejilla(d, ANCHO, ALTO), null);
});

test('ajustarRejilla: una fila con 6 números → null (no se adivina cuál sobra)', () => {
  const d = detecciones(CARTON_1127);
  d.push({ texto: '64', x: 6.5 * CELDA_W, y: 1.5 * CELDA_H, h: CELDA_H * 0.6 });
  assert.strictEqual(ajustarRejilla(d, ANCHO, ALTO), null);
});

test('ajustarRejilla: se ignora la cabecera (1.127, 1.920, A0193157) y lo que cae fuera', () => {
  const d = detecciones(CARTON_1127);
  const pequeña = CELDA_H * 0.15;
  d.push({ texto: '1.127', x: 100, y: 8, h: pequeña });
  d.push({ texto: '1127', x: 110, y: 9, h: pequeña }); // con la lista blanca de dígitos el punto desaparece
  d.push({ texto: '1920', x: 400, y: 8, h: pequeña });
  d.push({ texto: 'A0193157', x: 800, y: 10, h: pequeña * 1.5 });
  d.push({ texto: '0193157', x: 800, y: 10, h: pequeña * 1.5 });
  d.push({ texto: '45', x: -20, y: 150, h: CELDA_H * 0.6 }); // fuera de la imagen
  d.push({ texto: '', x: 300, y: 150, h: CELDA_H * 0.6 });
  d.push({ texto: '91', x: 850, y: 290, h: pequeña }); // fuera de 1–90 y pequeño
  assert.deepStrictEqual(ajustarRejilla(d, ANCHO, ALTO), CARTON_1127);
});

test('ajustarRejilla: dos casillas pegadas leídas como una palabra («1225») se separan', () => {
  const d = detecciones(CARTON_1127).filter((x) => x.texto !== '12' && x.texto !== '25');
  d.push({ texto: '1225', x: 2 * CELDA_W, y: 0.5 * CELDA_H, w: 2 * CELDA_W * 0.8, h: CELDA_H * 0.6 });
  assert.deepStrictEqual(ajustarRejilla(d, ANCHO, ALTO), CARTON_1127);
});

test('ajustarRejilla: ambiguo o imposible → null, nunca adivina', () => {
  const d = detecciones(CARTON_1127);
  d.find((x) => x.texto === '49').texto = '7'; // no cabe en la columna 40–49 ni dándole la vuelta
  d.find((x) => x.texto === '25').texto = '1';
  d.find((x) => x.texto === '81').texto = '3';
  assert.strictEqual(ajustarRejilla(d, ANCHO, ALTO), null);
  assert.strictEqual(ajustarRejilla([], ANCHO, ALTO), null);
  assert.strictEqual(ajustarRejilla(null, ANCHO, ALTO), null);
  assert.strictEqual(ajustarRejilla(detecciones(CARTON_1127), 0, ALTO), null);
});

test('ajustarRejilla: menos de 3 filas → null', () => {
  const d = detecciones(CARTON_1127).filter((x) => x.y < 2 * CELDA_H);
  assert.strictEqual(ajustarRejilla(d, ANCHO, ALTO), null);
});

test('homografia: lleva las 4 esquinas del cartón torcido a un rectángulo', () => {
  const origen = [[328, 1252], [1035, 1268], [1050, 1648], [240, 1628]];
  const destino = [[0, 0], [720, 0], [720, 360], [0, 360]];
  const H = homografia(destino, origen); // destino → origen (para muestrear)
  destino.forEach((p, i) => {
    const q = aplicarHomografia(H, p[0], p[1]);
    assert.ok(Math.abs(q[0] - origen[i][0]) < 1e-6 && Math.abs(q[1] - origen[i][1]) < 1e-6, 'esquina ' + i);
  });
  assert.strictEqual(homografia([[0, 0], [0, 0], [0, 0], [0, 0]], origen), null);
});

test('umbralOtsu: separa claro de oscuro', () => {
  const g = new Uint8Array(100);
  for (let i = 0; i < 100; i++) g[i] = i < 40 ? 20 + (i % 5) : 220 - (i % 7);
  const u = umbralOtsu(g);
  assert.ok(u >= 24 && u < 213, 'umbral ' + u);
});

test('prepararRejilla: las casillas negras quedan en blanco y las de número se conservan', () => {
  // Imagen sintética 90×30 (celdas de 10×10): casilla negra en (0,0), número (trazo vertical) en (0,1).
  const W = 90; const H = 30;
  const gris = new Uint8Array(W * H).fill(230);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) gris[y * W + x] = 15;
  for (let y = 2; y < 8; y++) gris[y * W + 15] = 15;
  const r = prepararRejilla(gris, W, H, [[0, 0], [W, 0], [W, H], [0, H]], { celdaW: 20, celdaH: 20 });
  // Cada casilla va en su hueco (9 × 3 huecos iguales, con separación entre ellas).
  assert.strictEqual(r.ancho % 9, 0);
  assert.strictEqual(r.alto % 3, 0);
  const sw = r.ancho / 9; const sh = r.alto / 3;
  const casilla = (f, c) => { let n = 0; for (let y = f * sh; y < (f + 1) * sh; y++) for (let x = c * sw; x < (c + 1) * sw; x++) if (r.pixeles[y * r.ancho + x] === 0) n++; return n; };
  assert.strictEqual(casilla(0, 0), 0, 'la casilla negra se borra');
  assert.ok(casilla(0, 1) > 0, 'el número se queda');
  assert.deepStrictEqual(r.vacias.slice(0, 2), [true, false]);
});

test('ajustarRejilla: una sola cifra fuera de la columna 1–9 no se completa («9» en 80–90 → null)', () => {
  const d = detecciones(CARTON_1127);
  d.find((x) => x.texto === '90').texto = '9';
  assert.strictEqual(ajustarRejilla(d, ANCHO, ALTO), null);
  const d2 = detecciones(CARTON_1127);
  d2.find((x) => x.texto === '29').texto = '2';
  assert.strictEqual(ajustarRejilla(d2, ANCHO, ALTO), null);
});

test('votar: hacen falta al menos 2 lecturas iguales y sin empate', () => {
  const { votar } = require('../js/camara.js');
  assert.strictEqual(votar(['29', '28', '29', '', '2'], 2), '29');
  assert.strictEqual(votar(['71', '7', '', '1'], 7), null); // una sola lectura que cabe no basta
  assert.strictEqual(votar(['71', '58', '58', ''], 7), '58'); // gana 58 (luego ajustarRejilla lo rechaza)
  assert.strictEqual(votar(['29', '28'], 2), null);
  assert.strictEqual(votar(['29', '29', '28', '28'], 2), null); // empate entre dos que caben
  assert.strictEqual(votar(['71', '71', '17', '17'], 7), '71'); // empate: solo una cabe en la columna
  assert.strictEqual(votar(['17', '17', '1'], 7), '17'); // no cabe, pero se repite: ajustarRejilla le da la vuelta
  assert.strictEqual(votar(['17', '4'], 7), null);
  assert.strictEqual(votar(['', '', ''], 3), null);
  assert.strictEqual(votar(['04', '4'], 0), '4');
});

test('buscarMarco: encuentra la línea exterior de la rejilla (no las de dentro) y si no hay, null', () => {
  const { buscarMarco } = require('../js/camara.js');
  const W = 300; const H = 120;
  const g = new Uint8Array(W * H).fill(235);
  const vline = (x, y0, y1) => { for (let y = y0; y <= y1; y++) for (let k = 0; k < 2; k++) g[y * W + x + k] = 20; };
  const hline = (y, x0, x1) => { for (let x = x0; x <= x1; x++) for (let k = 0; k < 2; k++) g[(y + k) * W + x] = 20; };
  // Rejilla de 30..270 × 15..105 con sus líneas interiores (9 columnas, 3 filas).
  for (let c = 0; c <= 9; c++) vline(30 + Math.round(c * 240 / 9), 15, 105);
  for (let f = 0; f <= 3; f++) hline(15 + f * 30, 30, 270);
  const m = buscarMarco(g, W, H);
  assert.ok(m, 'marco encontrado');
  assert.ok(Math.abs(m[0][0] - 30) <= 2 && Math.abs(m[0][1] - 15) <= 2, 'arriba-izq ' + m[0]);
  assert.ok(Math.abs(m[2][0] - 271) <= 2 && Math.abs(m[2][1] - 106) <= 2, 'abajo-der ' + m[2]);
  assert.strictEqual(buscarMarco(new Uint8Array(W * H).fill(235), W, H), null);
});

test('corregir no convierte «10»/«20» en un solo dígito', () => {
  const { ajustarRejilla } = require('../js/camara.js');
  const filas = [[10, 25, 49, 71, 81], [4, 29, 34, 53, 79], [18, 37, 57, 68, 90]];
  const ds = [];
  filas.forEach((f, r) => f.forEach((n) => {
    const c = n === 90 ? 8 : Math.floor(n / 10);
    ds.push({ texto: String(n), x: c * 100 + 50, y: r * 100 + 50 });
  }));
  // «10» leído en la columna 0 (1–9): no se le da la vuelta a «01»
  ds[0] = { texto: '10', x: 50, y: 50 };
  assert.strictEqual(ajustarRejilla(ds, 900, 300), null);
});
