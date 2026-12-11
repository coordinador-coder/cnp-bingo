// npm run version: recalcula la huella de los archivos y sube VERSION en precache.js.
// Hay que ejecutarlo después de cambiar cualquier archivo de la app, antes de publicar.
const fs = require('node:fs');
const path = require('node:path');
const { RAIZ, leerPrecache, calcular } = require('./huella.js');

const p = leerPrecache();
const huella = calcular(p.ARCHIVOS);
if (huella === p.HUELLA) {
  console.log('Sin cambios: versión ' + p.VERSION + ' (' + huella + ').');
  process.exit(0);
}
const ruta = path.join(RAIZ, 'precache.js');
let s = fs.readFileSync(ruta, 'utf8');
s = s.replace(/VERSION: \d+,/, 'VERSION: ' + (p.VERSION + 1) + ',').replace(/HUELLA: '[0-9a-f]*',/, "HUELLA: '" + huella + "',");
fs.writeFileSync(ruta, s);
console.log('Versión ' + p.VERSION + ' -> ' + (p.VERSION + 1) + ', huella ' + huella + '. Ya se puede publicar.');
