const test = require('node:test');
const assert = require('node:assert');
const { vistaPublica } = require('../js/espejo.js');

function sesionConGanador() {
  return {
    version: 1, id: 'ses-x', modo: 'real', creada: 1,
    premios: [{ id: 'cesta', nombre: 'Cesta de Navidad', cantidad: 2, entregados: 1, soloMayores: false, esVale: false },
      { id: 'vale', nombre: 'Vale cena', cantidad: 3, entregados: 1, soloMayores: true, esVale: true }],
    registro: [{ t: 5, tipo: 'ENTREGAR_PREMIO', datos: { nombre: 'Ana', socio: 4321 } }],
    comprobacion: {
      jugada: 'bingo', abierta: 10, socio: 4321,
      intentos: [
        { t: 11, carton: 777, filas: [[1, 2]], resultado: false, nombre: 'Pepe' },
        { t: 12, carton: 1234, filas: [[3, 15, 27]], resultado: true },
      ],
    },
    partidas: [
      { numero: 1, fase: 'cerrada', bolas: [{ n: 50, t: 1 }], ganadores: [] },
      {
        numero: 2, fase: 'bingo',
        bolas: [{ n: 15, t: 1 }, { n: 3, t: 2 }, { n: 27, t: 3 }],
        ganadores: [{ jugada: 'linea', carton: 1234, nombre: 'Ana', socio: 4321, premioId: 'vale', codigoVale: 'BN26-01', extra: 'botella', t: 4 }],
      },
    ],
  };
}

test('vistaPublica: partida, fase y bolas en orden', () => {
  const v = vistaPublica(sesionConGanador(), null);
  assert.strictEqual(v.partida, 2);
  assert.strictEqual(v.fase, 'bingo');
  assert.deepStrictEqual(v.bolas, [15, 3, 27]);
  assert.strictEqual(v.anuncio, null);
});

test('vistaPublica: sin nombres, socios, códigos de vale ni registro', () => {
  const s = sesionConGanador();
  const anuncio = { tipo: 'premio', jugada: 'linea', carton: 1234,
    premio: { id: 'vale', nombre: 'Vale cena', extra: 'botella', codigoVale: 'BN26-01', ganador: 'Ana' } };
  const json = JSON.stringify(vistaPublica(s, anuncio));
  assert.ok(!json.includes('Ana'), json);
  assert.ok(!json.includes('BN26-01'), json);
  assert.ok(!json.includes('4321'), json);
  assert.ok(!json.includes('Pepe'), json);
  assert.ok(!json.includes('registro'), json);
  assert.ok(!json.includes('intentos'), json);
  const v = vistaPublica(s, anuncio);
  assert.deepStrictEqual(v.anuncio.premio, { nombre: 'Vale cena', extra: 'botella' });
  assert.strictEqual(v.anuncio.carton, 1234);
  assert.strictEqual(v.anuncio.jugada, 'linea');
  // El dibujo del cartón: filas del acierto registrado
  assert.deepStrictEqual(v.anuncio.filas, [[3, 15, 27]]);
});

test('vistaPublica: anuncio de comprobación incorrecta conserva filas y resultados (solo n/salio)', () => {
  const anuncio = { tipo: 'incorrecta', jugada: 'linea', carton: 5, premio: null, filas: [[1, 2]],
    resultados: [[{ n: 1, salio: true, nombre: 'Ana' }, { n: 2, salio: false }]] };
  const v = vistaPublica(sesionConGanador(), anuncio);
  assert.deepStrictEqual(v.anuncio.filas, [[1, 2]]);
  assert.deepStrictEqual(v.anuncio.resultados, [[{ n: 1, salio: true }, { n: 2, salio: false }]]);
  assert.ok(!JSON.stringify(v).includes('Ana'));
});

test('vistaPublica: premios del día con lo que queda, y tipos desconocidos se descartan', () => {
  const v = vistaPublica(sesionConGanador(), { tipo: 'premios-del-dia', jugada: null, carton: null, premio: null });
  assert.deepStrictEqual(v.anuncio.premiosDelDia, [{ nombre: 'Cesta de Navidad', quedan: 1 }, { nombre: 'Vale cena', quedan: 2 }]);
  assert.strictEqual(vistaPublica(sesionConGanador(), { tipo: 'raro' }).anuncio, null);
});

test('vistaPublica: sin sesión o sin partidas', () => {
  assert.deepStrictEqual(vistaPublica(null, null), { partida: null, fase: null, bolas: [], ensayo: false, anuncio: null });
  const s = sesionConGanador(); s.partidas = []; s.modo = 'ensayo';
  const v = vistaPublica(s, null);
  assert.strictEqual(v.partida, null);
  assert.strictEqual(v.ensayo, true);
});

// ---------- Cliente del espejo con una librería falsa (sin red) ----------
const { crearEspejo } = require('../js/espejo.js');

function libFalsa(respuestas) {
  const filas = [];
  let avisarAuth = null;
  const cliente = {
    auth: {
      onAuthStateChange(cb) { avisarAuth = cb; return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithPassword: async () => ({ data: { session: { access_token: 'x' } }, error: null }),
      signOut: async () => ({ error: null }),
    },
    from() {
      return {
        upsert(fila) {
          filas.push(fila);
          const r = respuestas.length ? respuestas.shift() : { error: null };
          const p = r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
          p.abortSignal = () => p;
          return p;
        },
      };
    },
  };
  return { lib: { createClient: () => cliente }, filas, entrarSesion: () => avisarAuth('SIGNED_IN', { access_token: 'x' }) };
}
const vaciar = () => new Promise((r) => setImmediate(r));
async function avanzar(t, ms) { t.mock.timers.tick(ms); for (let i = 0; i < 5; i++) await vaciar(); }

test('espejo: sin librería queda «no-disponible» y publicar no rompe nada', () => {
  const e = crearEspejo();
  assert.strictEqual(e.iniciar({ url: 'u', clave: 'k', lib: null }), false);
  assert.strictEqual(e.estado(), 'no-disponible');
  assert.doesNotThrow(() => e.publicar(sesionConGanador(), null));
});

test('espejo: agrupa cambios (300 ms), publica la vista pública y queda «conectado»', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const f = libFalsa([]);
  const e = crearEspejo();
  e.iniciar({ url: 'u', clave: 'k', lib: f.lib });
  assert.strictEqual(e.estado(), 'desconectado');
  e.publicar(sesionConGanador(), null);
  assert.strictEqual(f.filas.length, 0, 'sin sesión no se envía');
  f.entrarSesion();
  await avanzar(t, 1);
  assert.strictEqual(f.filas.length, 1, 'al entrar se publica enseguida');
  assert.strictEqual(e.estado(), 'conectado');
  e.publicar(sesionConGanador(), null);
  e.publicar(sesionConGanador(), { tipo: 'comprobando', jugada: 'bingo', carton: null, premio: null });
  e.publicar(sesionConGanador(), { tipo: 'premio', jugada: 'linea', carton: 1234, premio: { nombre: 'Vale cena', ganador: 'Ana', codigoVale: 'BN26-01' } });
  await avanzar(t, 299);
  assert.strictEqual(f.filas.length, 1);
  await avanzar(t, 2);
  assert.strictEqual(f.filas.length, 2, 'tres cambios seguidos → un envío');
  const fila = f.filas[1];
  assert.strictEqual(fila.id, 'actual');
  assert.strictEqual(fila.estado.anuncio.tipo, 'premio');
  assert.ok(!JSON.stringify(fila).includes('Ana') && !JSON.stringify(fila).includes('BN26-01'));
  assert.ok(typeof fila.latido === 'string');
  e.parar();
});

test('espejo: si falla, «sin-conexion» y reintenta a los 10 s; latido cada 20 s', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const f = libFalsa([new Error('Failed to fetch'), { error: { code: '', message: 'TypeError: Failed to fetch' } }]);
  const e = crearEspejo();
  e.iniciar({ url: 'u', clave: 'k', lib: f.lib });
  e.publicar(sesionConGanador(), null);
  f.entrarSesion();
  await avanzar(t, 1);
  assert.strictEqual(e.estado(), 'sin-conexion');
  await avanzar(t, 2000);
  assert.strictEqual(f.filas.length, 1, 'no reintenta antes de 10 s');
  await avanzar(t, 10000);
  assert.strictEqual(f.filas.length, 2);
  assert.strictEqual(e.estado(), 'sin-conexion');
  await avanzar(t, 10000);
  assert.strictEqual(f.filas.length, 3);
  assert.strictEqual(e.estado(), 'conectado');
  await avanzar(t, 18000);
  assert.strictEqual(f.filas.length, 3, 'sin cambios no hay envío antes del latido');
  await avanzar(t, 2000);
  assert.strictEqual(f.filas.length, 4, 'latido a los 20 s');
  e.parar();
});

test('espejo: RLS (42501) → «sin-permiso» y deja de insistir', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const f = libFalsa([{ error: { code: '42501', message: 'new row violates row-level security policy for table "bingo_espejo"' } }]);
  const e = crearEspejo();
  const vistos = [];
  e.alCambiarEstado((s) => vistos.push(s));
  e.iniciar({ url: 'u', clave: 'k', lib: f.lib });
  f.entrarSesion();
  await avanzar(t, 1);
  assert.strictEqual(e.estado(), 'sin-permiso');
  e.publicar(sesionConGanador(), null);
  await avanzar(t, 60000);
  assert.strictEqual(f.filas.length, 1);
  assert.ok(vistos.includes('sin-permiso'));
  e.parar();
});

test('el cartón público son solo dígitos; vacío -> null', () => {
  const v = (carton) => vistaPublica(sesionConGanador(), { tipo: 'comprobando', jugada: 'linea', carton, premio: null }).anuncio.carton;
  assert.strictEqual(v(1234), 1234);
  assert.strictEqual(v('0042'), '0042');
  assert.strictEqual(v('Ana 12'), null);
  assert.strictEqual(v('Pepe'), null);
  assert.strictEqual(v(''), null);
  assert.strictEqual(v(-5), null);
  assert.strictEqual(v(1.5), null);
  assert.strictEqual(v('1234567'), null);
  assert.strictEqual(v(1234567), null);
  assert.strictEqual(v('123456'), '123456');
  assert.strictEqual(v(null), null);
});

test('el inicio de sesión no se cuelga: a los 15 s da un mensaje en español', async () => {
  const f = libFalsa();
  const cliente = f.lib.createClient();
  cliente.auth.signInWithPassword = () => new Promise(() => {});
  const e = crearEspejo();
  e.iniciar({ url: 'u', clave: 'k', lib: f.lib, limiteEntrar: 30 });
  const r = await e.entrar('a@b.c', 'x');
  e.parar();
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /demasiado/);
});
