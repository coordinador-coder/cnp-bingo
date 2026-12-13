const test = require('node:test');
const assert = require('node:assert');
const { crearSesion, aplicar, partidaActual } = require('../js/nucleo/sesion.js');
const { PREMIOS_INICIALES, sugerencias, siguienteCodigoVale } = require('../js/nucleo/premios.js');

function conPartida() {
  return aplicar(crearSesion({ modo: 'real', ahora: 1000 }), { tipo: 'NUEVA_PARTIDA', t: 1000 }).sesion;
}
function entregar(s, premioId, extra = {}, t = 2000) {
  return aplicar(s, {
    tipo: 'ENTREGAR_PREMIO', t,
    ganador: { jugada: 'linea', carton: null, nombre: null, premioId, codigoVale: null, extra: null, t, ...extra },
  });
}
function conStock(s, id, cantidad, entregados = 0) {
  const premios = s.premios.map((p) => ({ ...p, cantidad: id === p.id ? cantidad : p.cantidad }));
  s = aplicar(s, { tipo: 'EDITAR_PREMIOS', t: 1500, premios }).sesion;
  if (entregados) {
    s = JSON.parse(JSON.stringify(s));
    s.premios.find((p) => p.id === id).entregados = entregados;
  }
  return s;
}

test('crearSesion inicializa premios con copia de PREMIOS_INICIALES', () => {
  const s = crearSesion({ modo: 'real', ahora: 1 });
  assert.deepStrictEqual(s.premios, PREMIOS_INICIALES);
  assert.notStrictEqual(s.premios, PREMIOS_INICIALES);
  s.premios[0].cantidad = 99;
  assert.notStrictEqual(PREMIOS_INICIALES[0].cantidad, 99);
  const v = PREMIOS_INICIALES.find((p) => p.id === 'vino');
  assert.strictEqual(v.cantidad, 30);
  assert.strictEqual(v.soloMayores, true);
  assert.strictEqual(PREMIOS_INICIALES.find((p) => p.id === 'vale-cena').esVale, true);
  assert.strictEqual(PREMIOS_INICIALES.find((p) => p.id === 'toalla').cantidad, 0);
  assert.strictEqual(PREMIOS_INICIALES.find((p) => p.id === 'osasuna').cantidad, 4);
});

test('sugerencias de línea: sin vino si no es mayor; toalla y vino primero aunque agotados', () => {
  const s = crearSesion({ modo: 'real', ahora: 1 });
  const menor = sugerencias('linea', false, s.premios);
  assert.ok(!menor.some((p) => p.id === 'vino'));
  const mayor = sugerencias('linea', true, s.premios);
  assert.deepStrictEqual(mayor.slice(0, 2).map((p) => p.id), ['toalla', 'vino']);
  assert.strictEqual(mayor[0].agotado, true); // cantidad 0
  assert.strictEqual(mayor[1].agotado, false);
  assert.deepStrictEqual(mayor.slice(2).map((p) => p.id), ['vale-cena', 'osasuna']);
});

test('sugerencias de línea: otros sin stock se omiten', () => {
  let s = crearSesion({ modo: 'real', ahora: 1 });
  s = conStock(s, 'osasuna', 0);
  assert.ok(!sugerencias('linea', true, s.premios).some((p) => p.id === 'osasuna'));
});

test('sugerencias de bingo: vale cena primero', () => {
  const s = crearSesion({ modo: 'real', ahora: 1 });
  assert.strictEqual(sugerencias('bingo', true, s.premios)[0].nombre, 'Vale cena');
  assert.strictEqual(sugerencias('bingo', false, s.premios)[0].nombre, 'Vale cena');
  assert.ok(!sugerencias('bingo', false, s.premios).some((p) => p.soloMayores));
});

test('códigos de vale: secuencial y rellena huecos tras corrección manual', () => {
  let s = conPartida();
  s = entregar(s, 'vale-cena', { jugada: 'bingo' }).sesion;
  s = entregar(s, 'vale-cena', { jugada: 'bingo' }).sesion;
  const g = partidaActual(s).ganadores;
  assert.deepStrictEqual(g.map((x) => x.codigoVale), ['BN26-01', 'BN26-02']);
  assert.strictEqual(siguienteCodigoVale(s), 'BN26-03');
  s = JSON.parse(JSON.stringify(s));
  partidaActual(s).ganadores[1].codigoVale = 'BN26-05';
  assert.strictEqual(siguienteCodigoVale(s), 'BN26-02');
});

test('código de vale ya dado a mano no se sobrescribe; sin códigos -> null y aviso', () => {
  let s = conPartida();
  s = entregar(s, 'vale-cena', { codigoVale: 'BN26-07' }).sesion;
  assert.strictEqual(partidaActual(s).ganadores[0].codigoVale, 'BN26-07');
  s = JSON.parse(JSON.stringify(s));
  partidaActual(s).ganadores = Array.from({ length: 15 }, (_, i) => ({
    premioId: 'vale-cena', codigoVale: 'BN26-' + String(i + 1).padStart(2, '0'),
  }));
  assert.strictEqual(siguienteCodigoVale(s), null);
  const r = entregar(s, 'vale-cena');
  assert.strictEqual(r.error, null);
  assert.strictEqual(r.aviso, 'No quedan códigos de vale');
  const g = partidaActual(r.sesion).ganadores;
  assert.strictEqual(g[g.length - 1].codigoVale, null);
});

test('empate: dos entregas de línea -> 2 ganadores y entregados = 2', () => {
  let s = conPartida();
  s = entregar(s, 'vino').sesion;
  s = entregar(s, 'vino').sesion;
  assert.strictEqual(partidaActual(s).ganadores.length, 2);
  assert.strictEqual(s.premios.find((p) => p.id === 'vino').entregados, 2);
  assert.strictEqual(s.registro.filter((e) => e.tipo === 'ENTREGAR_PREMIO').length, 2);
});

test('avisos de stock: quedan N, agotado, y nunca error', () => {
  let s = conStock(conPartida(), 'vino', 3);
  let r = entregar(s, 'vino');
  assert.strictEqual(r.aviso, 'Quedan 2: Vino');
  r = entregar(r.sesion, 'vino');
  assert.strictEqual(r.aviso, 'Quedan 1: Vino');
  r = entregar(r.sesion, 'vino');
  assert.strictEqual(r.aviso, 'Se ha agotado: Vino');
  r = entregar(r.sesion, 'vino');
  assert.strictEqual(r.error, null);
  assert.strictEqual(r.aviso, 'Se ha agotado: Vino');
  assert.strictEqual(r.sesion.premios.find((p) => p.id === 'vino').entregados, 4);
  const lejos = entregar(conPartida(), 'vino');
  assert.strictEqual(lejos.aviso, null);
});

test('extra se guarda en el ganador y en el registro', () => {
  const r = entregar(conPartida(), 'osasuna', { extra: 'Cóctel del bar' });
  assert.strictEqual(partidaActual(r.sesion).ganadores[0].extra, 'Cóctel del bar');
  const e = r.sesion.registro[r.sesion.registro.length - 1];
  assert.strictEqual(e.datos.extra, 'Cóctel del bar');
});

test('ENTREGAR_PREMIO: errores', () => {
  const sin = entregar(crearSesion({ modo: 'real', ahora: 1 }), 'vino');
  assert.strictEqual(sin.error, 'No hay partida en curso');
  const r = entregar(conPartida(), 'nada');
  assert.strictEqual(r.error, 'Premio desconocido');
});

test('EDITAR_PREMIOS: valida y conserva entregados', () => {
  let s = entregar(conPartida(), 'vino').sesion;
  const base = s.premios.map((p) => ({ ...p }));
  const ok = aplicar(s, {
    tipo: 'EDITAR_PREMIOS', t: 3000,
    premios: base.map((p) => (p.id === 'vino' ? { ...p, cantidad: 40, entregados: 0 } : p)),
  });
  assert.strictEqual(ok.error, null);
  const v = ok.sesion.premios.find((p) => p.id === 'vino');
  assert.strictEqual(v.cantidad, 40);
  assert.strictEqual(v.entregados, 1);
  const malos = [
    base.map((p) => ({ ...p, nombre: p.id === 'vino' ? '  ' : p.nombre })),
    base.map((p) => ({ ...p, cantidad: p.id === 'vino' ? -1 : p.cantidad })),
    base.map((p) => ({ ...p, cantidad: p.id === 'vino' ? 1.5 : p.cantidad })),
    base.map((p) => ({ ...p, id: 'toalla' })),
  ];
  for (const premios of malos) {
    const r = aplicar(s, { tipo: 'EDITAR_PREMIOS', t: 3000, premios });
    assert.ok(r.error, 'debería dar error');
    assert.strictEqual(r.sesion, s);
  }
  const nuevo = aplicar(s, { tipo: 'EDITAR_PREMIOS', t: 3000, premios: [...base, { id: 'camiseta', nombre: 'Camiseta', cantidad: 5, soloMayores: false, esVale: false }] });
  assert.strictEqual(nuevo.sesion.premios.find((p) => p.id === 'camiseta').entregados, 0);
});

test('ABRIR_COMPROBACION exige jugada acorde a la fase', () => {
  const s = conPartida();
  assert.strictEqual(aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 1, jugada: 'bingo' }).error, 'La partida está en fase de línea');
  let b = aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 1, jugada: 'linea' }).sesion;
  b = aplicar(b, { tipo: 'CERRAR_COMPROBACION', t: 2, siguiente: 'bingo' }).sesion;
  assert.strictEqual(aplicar(b, { tipo: 'ABRIR_COMPROBACION', t: 3, jugada: 'linea' }).error, 'La partida está en fase de bingo');
  assert.strictEqual(aplicar(b, { tipo: 'ABRIR_COMPROBACION', t: 3, jugada: 'bingo' }).error, null);
});

test('ABRIR_COMPROBACION rechaza partida cerrada', () => {
  let s = conPartida();
  s = aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 1, jugada: 'linea' }).sesion;
  s = aplicar(s, { tipo: 'CERRAR_COMPROBACION', t: 2, siguiente: 'cerrar' }).sesion;
  assert.ok(aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 3, jugada: 'linea' }).error);
});

test('CERRAR_COMPROBACION no vuelve de bingo a línea', () => {
  let s = conPartida();
  s = aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 1, jugada: 'linea' }).sesion;
  s = aplicar(s, { tipo: 'CERRAR_COMPROBACION', t: 2, siguiente: 'bingo' }).sesion;
  s = aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 3, jugada: 'bingo' }).sesion;
  const r = aplicar(s, { tipo: 'CERRAR_COMPROBACION', t: 4, siguiente: 'linea' });
  assert.ok(r.error);
  assert.strictEqual(r.sesion, s);
});

test('codigoVale vacío o solo espacios cuenta como null (se asigna automático)', () => {
  let s = conPartida();
  let r = entregar(s, 'vale-cena', { codigoVale: '' });
  assert.strictEqual(partidaActual(r.sesion).ganadores[0].codigoVale, 'BN26-01');
  r = entregar(r.sesion, 'vale-cena', { codigoVale: '   ' });
  assert.strictEqual(partidaActual(r.sesion).ganadores[1].codigoVale, 'BN26-02');
  r = entregar(r.sesion, 'vale-cena', { codigoVale: '  X-9 ' });
  assert.strictEqual(partidaActual(r.sesion).ganadores[2].codigoVale, 'X-9');
});

test('aviso conserva la mayúscula original del nombre del premio', () => {
  const s = conStock(conPartida(), 'osasuna', 1);
  assert.strictEqual(entregar(s, 'osasuna').aviso, 'Se ha agotado: Equipación Osasuna');
});

test('ENTREGAR_PREMIO funciona en una partida recién cerrada', () => {
  let s = conPartida();
  s = aplicar(s, { tipo: 'NUEVA_PARTIDA', t: 1200 }).sesion; // cierra la 1 y abre la 2 (vacía)
  s = aplicar(s, { tipo: 'ABRIR_COMPROBACION', t: 1300, jugada: 'linea' }).sesion;
  s = aplicar(s, { tipo: 'CERRAR_COMPROBACION', t: 1400, siguiente: 'cerrar' }).sesion;
  assert.strictEqual(partidaActual(s).fase, 'cerrada');
  const r = entregar(s, 'vino');
  assert.strictEqual(r.error, null);
  assert.strictEqual(partidaActual(r.sesion).ganadores.length, 1);
});

test('un código de vale escrito a mano que ya se entregó da aviso (sin bloquear)', () => {
  let s = conPartida();
  s = entregar(s, 'vale-cena', { codigoVale: 'BN26-07' }).sesion;
  const r = entregar(s, 'vale-cena', { codigoVale: 'BN26-07' });
  assert.strictEqual(r.error, null);
  assert.ok(r.aviso.includes('Ese código de vale ya se entregó: BN26-07'));
  assert.strictEqual(partidaActual(r.sesion).ganadores.length, 2);
});
