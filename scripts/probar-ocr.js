// Prueba de integración del OCR (NO es un test de `npm test`: es lento y necesita wasm).
// Lee la foto del cartón 1.127 (tests/fixtures/carton-1127.jpg) con el mismo camino que la app:
// leerCarton (prepararRejilla en 5 variantes → Tesseract casilla a casilla → votación → ajustarRejilla) → (vendor/tesseract/eng.traineddata.gz, solo dígitos) → ajustarRejilla.
// A) 10 pruebas moviendo un poco las esquinas medidas a mano (±3 %: un cartón mal encuadrado).
// B) 10 pruebas como en la app: la foto puesta «de frente» dentro del marco guía con holgura, el cartón
//    desplazado y con otro tamaño dentro del marco (hasta ±5 %), buscarMarco y, si no cuadra, el marco guía.
//
// Necesita tesseract.js 7.0.0 y jpeg-js, que NO son dependencias de la app. Instálalos fuera del repo:
//   cd <carpeta temporal> && npm i tesseract.js@7.0.0 jpeg-js@0.4.4
//   node scripts/probar-ocr.js <carpeta temporal>/node_modules
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { aGris, prepararRejilla, leerCarton, buscarMarco, homografia, aplicarHomografia } = require('../js/camara.js');

const RAIZ = path.join(__dirname, '..');
const modulos = process.argv[2] || path.join(RAIZ, 'node_modules');
const req = createRequire(path.join(path.resolve(modulos), 'x.js'));
let T; let jpeg;
try { T = req('tesseract.js'); jpeg = req('jpeg-js'); } catch (e) {
  console.error('Falta tesseract.js o jpeg-js en ' + modulos + '. Mira las instrucciones al principio de este archivo.');
  process.exit(2);
}

const ESPERADO = [[12, 25, 49, 71, 81], [4, 29, 34, 53, 79], [18, 37, 57, 68, 90]];
// Esquinas de la rejilla en la foto (1500×2000), medidas a mano: arriba-izq, arriba-der, abajo-der, abajo-izq.
const ESQUINAS = [[328, 1250], [1036, 1266], [1052, 1660], [238, 1638]];

// Generador repetible (para que las 10 pruebas sean siempre las mismas).
// SEMILLA=1127 (por defecto) son las pruebas con las que se eligieron las variantes; usa otra (p. ej. 4242)
// para medir con pruebas nuevas.
let semilla = parseInt(process.env.SEMILLA || '1127', 10);
const azar = () => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla / 2147483648; };

function aPGM(p) {
  const cab = Buffer.from('P5\n' + p.ancho + ' ' + p.alto + '\n255\n', 'ascii');
  return Buffer.concat([cab, Buffer.from(p.pixeles)]);
}

(async () => {
  const foto = jpeg.decode(fs.readFileSync(path.join(RAIZ, 'tests/fixtures/carton-1127.jpg')), { useTArray: true });
  const gris = aGris(foto.data, foto.width, foto.height);
  const w = await T.createWorker('eng', 1, {
    langPath: path.join(RAIZ, 'vendor/tesseract'), gzip: true, cacheMethod: 'none',
  });
  await w.setParameters({ tessedit_char_whitelist: '0123456789' });
  const textoDe = (data) => String(data.text || '').replace(/\D/g, '');
  const pgms = new WeakMap();
  const motor = {
    psm: (m) => w.setParameters({ tessedit_pageseg_mode: m }),
    leer: async (prep, rectangle) => {
      if (!pgms.has(prep)) pgms.set(prep, aPGM(prep));
      return textoDe((await w.recognize(pgms.get(prep), { rectangle })).data);
    },
  };

  const pruebas = [{ nombre: 'esquinas exactas', esq: ESQUINAS }];
  for (let i = 1; i <= 10; i++) {
    const mov = 0.03; // hasta ±3 % del ancho/alto de la rejilla en cada esquina
    pruebas.push({ nombre: 'prueba ' + i, esq: ESQUINAS.map(([x, y]) => [x + (azar() * 2 - 1) * mov * 720, y + (azar() * 2 - 1) * mov * 390]) });
  }
  const total = { bien: 0, nulos: 0, mal: 0, numerosBien: 0, numeros: 0 };
  const apuntar = (nombre, filas, det, lecturas, t0, cuenta) => {
    const ok = JSON.stringify(filas) === JSON.stringify(ESPERADO);
    if (cuenta) {
      if (ok) total.bien++; else if (!filas) total.nulos++; else total.mal++;
      if (filas) { total.numeros += 15; total.numerosBien += filas.flat().filter((n, k) => n === ESPERADO.flat()[k]).length; }
    }
    console.log((ok ? 'BIEN ' : filas ? 'MAL  ' : 'NULO ') + nombre + ' (' + (Date.now() - t0) + ' ms): '
      + (filas ? filas.map((f) => f.join(' ')).join(' / ') : 'null') + '   OCR: ' + det.map((d) => d.texto).join(' '));
    if (process.env.DETALLE && !ok) console.log('   lecturas por casilla (fila·columna):', JSON.stringify(lecturas));
  };
  console.log('A) Esquinas medidas a mano, movidas hasta ±3 %:');
  for (const [i, p] of pruebas.entries()) {
    const t0 = Date.now();
    if (i === 0 && process.env.GUARDAR) fs.writeFileSync(process.env.GUARDAR, aPGM(prepararRejilla(gris, foto.width, foto.height, p.esq)));
    const { filas, detecciones: det, lecturas } = await leerCarton(gris, foto.width, foto.height, p.esq, motor);
    apuntar(p.nombre, filas, det, lecturas, t0, i > 0);
  }

  console.log('\nB) Como en la app (marco guía con holgura → buscarMarco → si no, el marco guía):');
  const GW = 800; const GH = 360; // marco guía
  const HX = GW * 0.08; const HY = GH * 0.12; // holgura alrededor (la misma que leerFotograma)
  const W = Math.round(GW + 2 * HX); const H = Math.round(GH + 2 * HY);
  const guia = [[HX, HY], [W - HX, HY], [W - HX, H - HY], [HX, H - HY]];
  for (let i = 1; i <= 10; i++) {
    const t0 = Date.now();
    // Dónde queda la rejilla de verdad dentro del marco guía (el operador no la encaja exacta).
    const d = () => (azar() * 2 - 1) * 0.05;
    const x0 = HX + d() * GW; const y0 = HY + d() * GH; const x1 = W - HX + d() * GW; const y1 = H - HY + d() * GH;
    const M = homografia([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], ESQUINAS);
    const vista = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [sx, sy] = aplicarHomografia(M, x + 0.5, y + 0.5);
      const X = Math.round(sx); const Y = Math.round(sy);
      vista[y * W + x] = X >= 0 && Y >= 0 && X < foto.width && Y < foto.height ? gris[Y * foto.width + X] : 128;
    }
    const marco = buscarMarco(vista, W, H);
    let r = { filas: null, detecciones: [], lecturas: {} };
    for (const esq of marco ? [marco, guia] : [guia]) {
      r = await leerCarton(vista, W, H, esq, motor);
      if (r.filas) break;
    }
    apuntar('vista ' + i + (marco ? ' (marco encontrado)' : ' (sin marco: guía)'), r.filas, r.detecciones, r.lecturas, t0, true);
  }
  await w.terminate();
  const n = total.bien + total.nulos + total.mal;
  console.log('\nTotal (A + B, ' + n + ' pruebas): cartón entero bien ' + total.bien + '/' + n + ' (' + Math.round(100 * total.bien / n)
    + ' %); sin lectura (null → «Escríbelo») ' + total.nulos + '; MAL ' + total.mal
    + '. Números bien en las lecturas dadas: ' + total.numerosBien + '/' + total.numeros + '.');
  console.log('Una lectura MAL sería peligrosa; un null no (el operador lo escribe).');
})().catch((e) => { console.error(e); process.exit(1); });
