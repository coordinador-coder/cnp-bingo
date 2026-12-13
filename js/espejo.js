// Espejo en el móvil: el control (que manda y funciona sin internet) publica en Supabase una vista
// PÚBLICA y de solo lectura de la partida para que la gente siga las bolas en el móvil (QR).
// Reglas: nunca bloquea ni frena el juego (todo es asíncrono y con try/catch), y nunca envía
// nombres de ganadores, números de socio, códigos de vale ni el registro.
(function () {
  'use strict';

  const TIPOS = ['comprobando', 'correcta', 'incorrecta', 'premio', 'premios-del-dia'];
  const ESPERA_PUBLICAR = 300;   // ms: agrupa cambios seguidos en un solo envío
  const LATIDO_CADA = 20000;     // ms: «sigo vivo» aunque no salgan bolas
  const REINTENTO_CADA = 10000;  // ms: si falla, se reintenta el último estado
  let limiteEntrar = 15000;   // ms: el inicio de sesión no puede quedarse colgado
  const LIMITE_ENVIO = 8000;     // ms: un envío colgado no puede dejar el espejo parado

  // ---------- Vista pública (función pura; se prueba en Node) ----------
  const esEntero = (n) => Number.isInteger(n);
  // El cartón público es un entero de hasta 6 dígitos (nunca texto libre como un nombre); si no, null.
  function cartonPublico(c) {
    if (typeof c !== 'number' && typeof c !== 'string') return null;
    if (typeof c === 'number') return Number.isInteger(c) && c >= 0 && c <= 999999 ? c : null;
    return /^\d{1,6}$/.test(c) ? c : null;
  }

  function filasPublicas(filas) {
    if (!Array.isArray(filas)) return null;
    return filas.map((f) => (Array.isArray(f) ? f.filter((n) => esEntero(n) || typeof n === 'string') : []));
  }

  function resultadosPublicos(res) {
    if (!Array.isArray(res)) return null;
    return res.map((f) => (Array.isArray(f)
      ? f.filter((x) => x && typeof x === 'object').map((x) => ({ n: x.n, salio: !!x.salio }))
      : null));
  }

  // En el anuncio del premio no vienen las filas: se toman del acierto registrado (como el proyector).
  function filasDelAcierto(sesion, a) {
    const c = sesion && sesion.comprobacion;
    if (!c || !Array.isArray(c.intentos)) return null;
    for (let i = c.intentos.length - 1; i >= 0; i--) {
      const x = c.intentos[i];
      if (x && x.resultado && x.carton === a.carton) return x.filas;
    }
    return null;
  }

  function anuncioPublico(sesion, a) {
    if (!a || typeof a !== 'object' || !TIPOS.includes(a.tipo)) return null;
    const out = {
      tipo: a.tipo,
      jugada: a.jugada === 'bingo' || a.jugada === 'linea' ? a.jugada : null,
      carton: cartonPublico(a.carton),
      premio: null,
    };
    if (a.tipo === 'premio' && a.premio) {
      out.premio = { nombre: String(a.premio.nombre || ''), extra: a.premio.extra ? String(a.premio.extra) : null };
      out.filas = filasPublicas(filasDelAcierto(sesion, a));
    }
    if (a.tipo === 'correcta' || a.tipo === 'incorrecta') {
      out.filas = filasPublicas(a.filas);
      out.resultados = resultadosPublicos(a.resultados);
    }
    if (a.tipo === 'premios-del-dia') {
      out.premiosDelDia = (sesion && Array.isArray(sesion.premios) ? sesion.premios : [])
        .filter((p) => p && (p.cantidad - p.entregados) > 0)
        .map((p) => ({ nombre: String(p.nombre || ''), quedan: p.cantidad - p.entregados }));
    }
    return out;
  }

  // -> { partida, fase, bolas, ensayo, anuncio }
  function vistaPublica(sesion, anuncio) {
    const partidas = sesion && Array.isArray(sesion.partidas) ? sesion.partidas : [];
    const p = partidas.length ? partidas[partidas.length - 1] : null;
    return {
      partida: p ? p.numero : null,
      fase: p ? p.fase : null,
      bolas: p && Array.isArray(p.bolas) ? p.bolas.map((b) => b.n).filter(esEntero) : [],
      ensayo: !!(sesion && sesion.modo === 'ensayo'),
      anuncio: sesion ? anuncioPublico(sesion, anuncio) : null,
    };
  }

  // ---------- Cliente del espejo (solo navegador) ----------
  // estado(): 'no-disponible' | 'desconectado' | 'conectando' | 'conectado' | 'sin-conexion' | 'sin-permiso'
  function crearEspejo() {
    let cliente = null;
    let estado = 'no-disponible';
    let haySesionAuth = false;
    let ultimo = { sesion: null, anuncio: null };
    let ultimaVista = null;      // vista pública serializada de la última publicación pedida
    let cambio = true;           // hay algo sin publicar (o falló el último envío)
    let enVuelo = false;
    let ultimoOk = 0;
    let ultimoIntento = 0;
    let temporizador = null;
    let reloj = null;
    const oyentes = [];

    function poner(nuevo) {
      if (nuevo === estado) return;
      estado = nuevo;
      oyentes.forEach((fn) => { try { fn(estado); } catch (e) { /* nada */ } });
    }

    function clasificarError(error) {
      const code = String((error && error.code) || '');
      const msg = String((error && error.message) || '').toLowerCase();
      if (code === '42501' || msg.includes('row-level security') || msg.includes('permission denied')) return 'sin-permiso';
      if (code === 'PGRST301' || code === 'PGRST303' || msg.includes('jwt')) return 'desconectado';
      return 'sin-conexion';
    }

    function enviarAhora() {
      if (!cliente || !haySesionAuth || enVuelo) return;
      enVuelo = true;
      cambio = false;
      ultimoIntento = Date.now();
      let fila;
      try {
        fila = { id: 'actual', estado: vistaPublica(ultimo.sesion, ultimo.anuncio), latido: new Date().toISOString() };
      } catch (e) {
        enVuelo = false;
        return;
      }
      let peticion;
      try {
        peticion = cliente.from('bingo_espejo').upsert(fila);
        if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout && peticion.abortSignal) {
          peticion = peticion.abortSignal(AbortSignal.timeout(LIMITE_ENVIO));
        }
      } catch (e) {
        enVuelo = false; cambio = true; poner('sin-conexion');
        return;
      }
      Promise.resolve(peticion).then((r) => {
        if (r && r.error) {
          cambio = true;
          const tipo = clasificarError(r.error);
          if (tipo === 'desconectado') haySesionAuth = false;
          poner(tipo);
        } else {
          ultimoOk = Date.now();
          poner('conectado');
        }
      }).catch(() => {
        cambio = true;
        poner('sin-conexion');
      }).then(() => {
        enVuelo = false;
        if (cambio && estado === 'conectado') programar();
      });
    }

    function programar() {
      clearTimeout(temporizador);
      temporizador = setTimeout(enviarAhora, ESPERA_PUBLICAR);
    }

    function vigilar() {
      if (!haySesionAuth || enVuelo) return;
      if (estado === 'sin-permiso') return; // no insistir: hace falta otro usuario
      const ahora = Date.now();
      if (ahora - ultimoIntento < REINTENTO_CADA - 500) return; // como mucho, un intento cada 10 s
      if (cambio || ahora - ultimoOk >= LATIDO_CADA - 500) enviarAhora();
    }

    function alHaberSesion(s) {
      const antes = haySesionAuth;
      haySesionAuth = !!s;
      if (!haySesionAuth) { poner('desconectado'); return; }
      if (!antes) { poner('conectando'); cambio = true; enviarAhora(); }
    }

    // config: { url, clave, lib? }. Devuelve true si el cliente está disponible.
    // `lib` es la librería supabase-js (por defecto, window.supabase de vendor/supabase.js).
    function iniciar(config) {
      try {
        const lib = (config && config.lib) || (typeof window !== 'undefined' ? window.supabase : null);
        if (!config || !config.url || !config.clave || !lib || typeof lib.createClient !== 'function') {
          poner('no-disponible');
          return false;
        }
        if (config.limiteEntrar > 0) limiteEntrar = config.limiteEntrar;
        cliente = lib.createClient(config.url, config.clave, {
          auth: { persistSession: true, autoRefreshToken: true, storageKey: 'cnp-bingo-espejo-auth' },
        });
        poner('desconectado');
        cliente.auth.onAuthStateChange((evento, s) => {
          // Fuera del callback: la documentación pide no encadenar llamadas de Supabase dentro.
          setTimeout(() => alHaberSesion(s), 0);
        });
        if (!reloj) reloj = setInterval(vigilar, 2000);
        return true;
      } catch (e) {
        cliente = null;
        poner('no-disponible');
        return false;
      }
    }

    // Sin await en el juego: solo apunta el último estado y programa el envío.
    function publicar(sesion, anuncio) {
      try {
        ultimo = { sesion, anuncio };
        // Solo se publica si la vista pública ha cambiado (el latido de 20 s sigue aparte).
        const ser = JSON.stringify(vistaPublica(sesion, anuncio));
        if (ser === ultimaVista && !cambio) return;
        ultimaVista = ser;
        cambio = true;
        // Sin conexión no se insiste en cada bola: ya lo reintenta vigilar() cada 10 s.
        if (haySesionAuth && estado !== 'sin-permiso' && estado !== 'sin-conexion') programar();
      } catch (e) { /* el espejo nunca rompe el juego */ }
    }

    // La contraseña la escribe el operador; no se guarda aquí (supabase-js guarda solo la sesión).
    async function entrar(email, contrasena) {
      if (!cliente) return { ok: false, error: 'El espejo no está disponible en este ordenador' };
      try {
        let temporizadorEntrar;
        const tiempo = new Promise((resolve) => { temporizadorEntrar = setTimeout(() => resolve(null), limiteEntrar); });
        const r = await Promise.race([
          cliente.auth.signInWithPassword({ email: String(email || '').trim(), password: String(contrasena || '') }),
          tiempo,
        ]);
        clearTimeout(temporizadorEntrar);
        if (!r) return { ok: false, error: 'Tarda demasiado: comprueba la conexión a internet y vuelve a intentarlo' };
        if (r.error) {
          const m = String(r.error.message || '').toLowerCase();
          return { ok: false, error: m.includes('invalid') ? 'Correo o contraseña incorrectos' : 'No se ha podido entrar: ' + r.error.message };
        }
        haySesionAuth = false; // usuario nuevo: vuelve a publicar enseguida
        alHaberSesion(r.data && r.data.session);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: 'Sin conexión a internet' };
      }
    }

    async function salir() {
      if (!cliente) return;
      try { await cliente.auth.signOut({ scope: 'local' }); } catch (e) { /* nada */ }
      alHaberSesion(null);
    }

    return {
      iniciar, publicar, entrar, salir,
      estado: () => estado,
      alCambiarEstado(fn) { oyentes.push(fn); },
      parar() { clearTimeout(temporizador); clearInterval(reloj); reloj = null; },
    };
  }

  const api = { vistaPublica, crearEspejo };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') {
    window.Bingo = Object.assign(window.Bingo || {}, { vistaPublica, espejo: crearEspejo() });
  }
})();
