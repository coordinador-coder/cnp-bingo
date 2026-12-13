const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const sandbox = {};
new Function('self', fs.readFileSync(path.join(RAIZ, 'precache.js'), 'utf8'))(sandbox);
const { CACHE, ARCHIVOS } = sandbox.CNP_PRECACHE;

function listar(dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true })) {
    const rel = dir + '/' + e.name;
    if (e.isDirectory()) out.push(...listar(rel)); else out.push(rel);
  }
  return out;
}

test('cada archivo de la lista de precarga existe', () => {
  assert.ok(ARCHIVOS.length > 0);
  for (const a of ARCHIVOS) {
    assert.ok(!a.startsWith('/') && !a.startsWith('http'), 'ruta relativa: ' + a);
    const dir = path.dirname(path.join(RAIZ, a));
    // Exacto en mayúsculas/minúsculas: GitHub Pages distingue y Windows no.
    assert.ok(fs.existsSync(dir) && fs.readdirSync(dir).includes(path.basename(a)), 'no existe (o mayúsculas distintas): ' + a);
  }
  assert.strictEqual(new Set(ARCHIVOS).size, ARCHIVOS.length, 'hay archivos repetidos');
});

test('todo lo necesario sin internet está en la lista', () => {
  const necesarios = [
    ...['css', 'js', 'vendor', 'assets'].flatMap(listar),
    'index.html', 'publico.html', 'movil.html', 'qr.html', 'config.js', 'manifest.webmanifest', 'precache.js',
  ];
  const faltan = necesarios.filter((f) => !ARCHIVOS.includes(f));
  assert.deepStrictEqual(faltan, [], 'faltan en precache.js: ' + faltan.join(', '));
});

test('versión de caché con nombre y el manifiesto apunta a archivos de la lista', () => {
  assert.match(CACHE, /^cnp-bingo-v\d+$/);
  const m = JSON.parse(fs.readFileSync(path.join(RAIZ, 'manifest.webmanifest'), 'utf8'));
  assert.strictEqual(m.start_url, './index.html');
  assert.strictEqual(m.scope, './');
  for (const i of m.icons) assert.ok(ARCHIVOS.includes(i.src), 'icono fuera de la lista: ' + i.src);
  assert.ok(ARCHIVOS.includes(m.start_url.replace('./', '')));
});

test('movil.html no carga registro-sw.js (no precachear 8 MB en cada móvil)', () => {
  const html = fs.readFileSync(path.join(RAIZ, 'movil.html'), 'utf8');
  assert.ok(!html.includes('registro-sw'));
  assert.ok(!html.includes('manifest'));
});

test('las páginas cargan registro-sw.js', () => {
  for (const p of ['index.html', 'publico.html', 'qr.html']) {
    const html = fs.readFileSync(path.join(RAIZ, p), 'utf8');
    assert.ok(html.includes('js/registro-sw.js'), p + ' no registra el service worker');
  }
});

test('el manifiesto se enlaza solo por http(s) desde registro-sw.js', () => {
  const js = fs.readFileSync(path.join(RAIZ, 'js/registro-sw.js'), 'utf8');
  assert.ok(js.includes("'manifest.webmanifest'") && js.includes('https?'));
});

test('la huella de precache.js coincide con el contenido de los archivos', () => {
  const { calcular } = require('../scripts/huella.js');
  const real = calcular(ARCHIVOS);
  assert.strictEqual(real, sandbox.CNP_PRECACHE.HUELLA,
    'Has cambiado archivos de la app sin actualizar la versión. Ejecuta `npm run version` y vuelve a probar.');
  assert.ok(Number.isInteger(sandbox.CNP_PRECACHE.VERSION));
  assert.strictEqual(CACHE, 'cnp-bingo-v' + sandbox.CNP_PRECACHE.VERSION);
});

test('el service worker registra con updateViaCache none y los audios no son fatales', () => {
  assert.ok(fs.readFileSync(path.join(RAIZ, 'js/registro-sw.js'), 'utf8').includes("updateViaCache: 'none'"));
  assert.ok(fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8').includes('Promise.allSettled'));
});

test('el lector de la cámara (vendor/tesseract/) se precarga sin ser fatal y la app no lo carga al arrancar', () => {
  const sw = fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');
  assert.ok(/NO_FATALES = \[[^\]]*'vendor\/tesseract\/'/.test(sw), 'vendor/tesseract/ debe ser no fatal en sw.js');
  assert.ok(ARCHIVOS.some((a) => a.startsWith('vendor/tesseract/')));
  for (const p of ['index.html', 'publico.html', 'movil.html', 'qr.html']) {
    assert.ok(!fs.readFileSync(path.join(RAIZ, p), 'utf8').includes('tesseract'), p + ' no debe cargar Tesseract al arrancar');
  }
  // Sin CDN: el lector se carga de vendor/tesseract/ con rutas locales.
  const cam = fs.readFileSync(path.join(RAIZ, 'js/camara.js'), 'utf8');
  assert.ok(!/https?:\/\//.test(cam.replace(/\/\/.*$/gm, '')), 'camara.js no debe usar URLs externas');
  assert.ok(cam.includes("'vendor/tesseract/'"));
});
