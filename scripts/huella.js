// Huella (sha256) del contenido de los archivos precargados, sin contar precache.js (que la guarda).
// Los finales de línea se normalizan en los archivos de texto para que dé igual en Windows y en Git.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const RAIZ = path.join(__dirname, '..');
const BINARIOS = /\.(png|wav|ico|jpg|jpeg|gif|woff2?|gz|wasm)$/i;

function leerPrecache() {
  const g = {};
  new Function('self', fs.readFileSync(path.join(RAIZ, 'precache.js'), 'utf8'))(g);
  return g.CNP_PRECACHE;
}

function calcular(archivos) {
  const h = crypto.createHash('sha256');
  for (const a of archivos.filter((x) => x !== 'precache.js').slice().sort()) {
    let b = fs.readFileSync(path.join(RAIZ, a));
    if (!BINARIOS.test(a)) b = Buffer.from(b.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
    h.update(a + '\0');
    h.update(b);
    h.update('\0');
  }
  return h.digest('hex').slice(0, 12);
}

module.exports = { RAIZ, leerPrecache, calcular };
