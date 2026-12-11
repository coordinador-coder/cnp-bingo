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
    assert.ok(fs.existsSync(path.join(RAIZ, a)), 'no existe: ' + a);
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

test('las páginas cargan registro-sw.js', () => {
  for (const p of ['index.html', 'publico.html', 'movil.html', 'qr.html']) {
    const html = fs.readFileSync(path.join(RAIZ, p), 'utf8');
    assert.ok(html.includes('js/registro-sw.js'), p + ' no registra el service worker');
  }
});

test('el manifiesto se enlaza solo por http(s) desde registro-sw.js', () => {
  const js = fs.readFileSync(path.join(RAIZ, 'js/registro-sw.js'), 'utf8');
  assert.ok(js.includes("'manifest.webmanifest'") && js.includes('https?'));
});
