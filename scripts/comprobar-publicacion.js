// node scripts/comprobar-publicacion.js https://coordinador-coder.github.io/cnp-bingo/
// Pide cada archivo precargado a la web publicada e informa de los que no devuelven 200.
const { leerPrecache } = require('./huella.js');

const base = process.argv[2];
if (!base) { console.error('Uso: node scripts/comprobar-publicacion.js <urlBase>'); process.exit(2); }
const raiz = base.endsWith('/') ? base : base + '/';
const p = leerPrecache();

(async () => {
  const malos = [];
  for (const a of [...p.ARCHIVOS, 'sw.js']) {
    try {
      const r = await fetch(new URL(a, raiz), { cache: 'no-store' });
      await r.arrayBuffer(); // leer el cuerpo entero (si no, Node puede fallar al cerrar)
      if (r.status !== 200) malos.push(a + ' -> ' + r.status);
    } catch (e) { malos.push(a + ' -> ' + e.message); }
  }
  if (malos.length) { console.error('FALLAN ' + malos.length + ':\n' + malos.join('\n')); process.exit(1); }
  console.log('OK: ' + (p.ARCHIVOS.length + 1) + ' archivos devuelven 200 (versión ' + p.VERSION + ').');
})();
