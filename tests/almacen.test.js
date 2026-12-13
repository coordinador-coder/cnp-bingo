const test = require('node:test');
const assert = require('node:assert');
const { crearSesion, aplicar } = require('../js/nucleo/sesion.js');
const { crearAlmacen } = require('../js/almacen.js');

function falso({ cuota = Infinity } = {}) {
  const d = new Map();
  const tam = () => [...d.values()].reduce((a, v) => a + v.length, 0);
  return {
    d,
    getItem: (k) => (d.has(k) ? d.get(k) : null),
    setItem(k, v) {
      const previo = d.has(k) ? d.get(k).length : 0;
      if (tam() - previo + String(v).length > cuota) {
        const e = new Error('cuota'); e.name = 'QuotaExceededError'; throw e;
      }
      d.set(k, String(v));
    },
    removeItem: (k) => { d.delete(k); },
  };
}
function sesionCon(n = 0) {
  let s = crearSesion({ modo: 'real', ahora: 1000 });
  s = aplicar(s, { tipo: 'NUEVA_PARTIDA', t: 1100 }).sesion;
  for (let i = 0; i < n; i++) s = aplicar(s, { tipo: 'SACAR_BOLA', t: 2000 + i * 2000, rng: () => 0 }).sesion;
  return s;
}

test('guardar y cargar devuelve una sesión igual', () => {
  const a = crearAlmacen(falso());
  const s = sesionCon(3);
  assert.deepStrictEqual(a.guardar(s), { ok: true });
  assert.deepStrictEqual(a.cargar(), s);
});

test('cargar sin nada guardado devuelve null', () => {
  assert.strictEqual(crearAlmacen(falso()).cargar(), null);
});

test('clave actual corrupta: recupera la última instantánea válida', () => {
  const st = falso();
  const a = crearAlmacen(st);
  a.guardar(sesionCon(1));
  const ultima = sesionCon(2);
  a.guardar(ultima);
  st.setItem('cnp-bingo-actual', '{roto');
  assert.deepStrictEqual(a.cargar(), ultima);
});

test('clave actual con JSON válido pero forma incorrecta también recupera', () => {
  const st = falso();
  const a = crearAlmacen(st);
  const s = sesionCon(1);
  a.guardar(s);
  st.setItem('cnp-bingo-actual', '[1,2]');
  assert.deepStrictEqual(a.cargar(), s);
  st.setItem('cnp-bingo-actual', 'null');
  assert.deepStrictEqual(a.cargar(), s);
});

test('histórico corrupto no rompe nada', () => {
  const st = falso();
  const a = crearAlmacen(st);
  st.setItem('cnp-bingo-hist', 'basura');
  assert.deepStrictEqual(a.instantaneas(), []);
  assert.strictEqual(a.guardar(sesionCon(1)).ok, true);
  assert.strictEqual(a.instantaneas().length, 1);
});

test('QuotaExceededError: guardar devuelve error y no lanza', () => {
  const a = crearAlmacen(falso({ cuota: 10 }));
  assert.deepStrictEqual(a.guardar(sesionCon(2)), { ok: false, error: 'No se puede guardar en el navegador' });
});

test('setItem que lanza siempre y getItem que lanza: nada lanza', () => {
  const roto = {
    getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); },
  };
  const a = crearAlmacen(roto);
  assert.strictEqual(a.guardar(sesionCon()).ok, false);
  assert.strictEqual(a.cargar(), null);
  assert.deepStrictEqual(a.instantaneas(), []);
});

test('con cuota justa se descartan instantáneas antiguas para poder guardar', () => {
  const s = sesionCon(2);
  const n = JSON.stringify(s).length;
  const st = falso({ cuota: Math.round(n * 3.5) });
  const a = crearAlmacen(st);
  for (let i = 0; i < 6; i++) assert.strictEqual(a.guardar(sesionCon(i % 3)).ok, true);
  assert.ok(a.instantaneas().length >= 1);
  assert.ok(a.instantaneas().length < 6);
});

test('el anillo guarda como mucho 20 instantáneas, las más recientes', () => {
  const a = crearAlmacen(falso());
  for (let i = 0; i < 25; i++) a.guardar(sesionCon(i % 5 + 1) && { ...sesionCon(1), id: 'ses-' + i });
  const h = a.instantaneas();
  assert.strictEqual(h.length, 20);
  assert.strictEqual(h[19].sesion.id, 'ses-24');
  assert.strictEqual(h[0].sesion.id, 'ses-5');
});

test('comprobación abierta se recupera intacta, también desde la instantánea', () => {
  const st = falso();
  const a = crearAlmacen(st);
  let s = sesionCon(2);
  s = aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 9000, jugada: 'linea' }).sesion;
  s = aplicar(s, { tipo: 'REGISTRAR_COMPROBACION', t: 9100, carton: 7, filas: [[1, 2]], resultado: false }).sesion;
  a.guardar(s);
  assert.deepStrictEqual(a.cargar().comprobacion, s.comprobacion);
  assert.ok(a.cargar().comprobacion.intentos.length === 1);
  st.setItem('cnp-bingo-actual', '{roto');
  assert.deepStrictEqual(a.cargar().comprobacion, s.comprobacion);
});

test('archivarYEmpezar sin BORRAR lanza y no toca nada', () => {
  const a = crearAlmacen(falso());
  const s = sesionCon(1);
  a.guardar(s);
  assert.throws(() => a.archivarYEmpezar());
  assert.throws(() => a.archivarYEmpezar('borrar'));
  assert.deepStrictEqual(a.cargar(), s);
});

test('archivarYEmpezar con BORRAR archiva, limpia la actual y no resucita', () => {
  const st = falso();
  const a = crearAlmacen(st);
  const s = sesionCon(2);
  a.guardar(s);
  const arch = a.archivarYEmpezar('BORRAR');
  assert.deepStrictEqual(arch.sesion, s);
  assert.strictEqual(st.getItem('cnp-bingo-actual'), null);
  assert.strictEqual(a.cargar(), null);
  assert.deepStrictEqual(a.archivadas().map((x) => x.sesion), [s]);
  assert.deepStrictEqual(a.instantaneas(), []);
});

test('lo archivado sobrevive a más de 20 guardados de la sesión nueva', () => {
  const a = crearAlmacen(falso());
  const vieja = sesionCon(2);
  a.guardar(vieja);
  a.archivarYEmpezar('BORRAR');
  for (let i = 0; i < 30; i++) a.guardar({ ...sesionCon(1), id: 'nueva-' + i });
  assert.deepStrictEqual(a.archivadas().map((x) => x.sesion), [vieja]);
});

test('archivarYEmpezar sin sesión actual no falla', () => {
  const a = crearAlmacen(falso());
  assert.strictEqual(a.archivarYEmpezar('BORRAR'), null);
});

test('si el archivo no se puede escribir, la sesión actual no se borra', () => {
  const st = falso();
  const a = crearAlmacen(st);
  const s = sesionCon(2);
  a.guardar(s);
  st.setItem = () => { throw new Error('lleno'); };
  assert.strictEqual(a.archivarYEmpezar('BORRAR'), null);
  assert.deepStrictEqual(a.cargar(), s);
});

test('un guardar fallido deja intacta la sesión actual anterior', () => {
  const st = falso();
  const a = crearAlmacen(st);
  const s = sesionCon(2);
  a.guardar(s);
  const original = st.setItem;
  st.setItem = (k, v) => { if (k === 'cnp-bingo-actual') throw new Error('x'); return original(k, v); };
  assert.strictEqual(a.guardar(sesionCon(3)).ok, false);
  assert.deepStrictEqual(a.cargar(), s);
});

test('registro con elemento nulo no hace lanzar a guardar', () => {
  const a = crearAlmacen(falso());
  const s = sesionCon(1);
  s.registro.push(null);
  assert.doesNotThrow(() => a.guardar(s));
});

test('esCambioAjeno detecta cambios de la sesión hechos por otra ventana', () => {
  const { esCambioAjeno } = require('../js/almacen.js');
  const area = {};
  assert.strictEqual(esCambioAjeno({ key: 'cnp-bingo-actual', storageArea: area }, area), true);
  assert.strictEqual(esCambioAjeno({ key: null, storageArea: area }, area), true);
  assert.strictEqual(esCambioAjeno({ key: 'otra-cosa', storageArea: area }, area), false);
  assert.strictEqual(esCambioAjeno({ key: 'cnp-bingo-actual', storageArea: {} }, area), false);
  assert.strictEqual(esCambioAjeno(null, area), false);
});
