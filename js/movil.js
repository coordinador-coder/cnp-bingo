// Página del móvil (la del QR): solo lectura. Lee la fila «actual» de bingo_espejo en Supabase,
// se suscribe a Realtime y además consulta cada 15 s por si Realtime se corta.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const CONSULTA_CADA = 15000;
  const SALA_CAIDA = 60000; // sin latido nuevo en este tiempo → «Sin conexión con la sala»
  const fmtCarton = (c) => (typeof c === 'number' ? String(c).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : String(c));
  const textoJugada = (j) => (j === 'bingo' ? 'BINGO' : 'LÍNEA');
  const decena = (n) => (n === 90 ? 8 : Math.floor(n / 10));

  function h(tag, cls, texto) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto != null) e.textContent = texto;
    return e;
  }

  // ---------- Tablero ----------
  const casillas = [];
  for (let n = 1; n <= 90; n++) {
    const c = h('span', 'casilla', String(n));
    casillas[n] = c;
    $('tablero').append(c);
  }

  // ---------- Estado ----------
  let latidoVisto = null; // valor de `latido` de la última fila
  let vivoDesde = 0;      // hora LOCAL en que vimos cambiar el latido (evita líos de relojes)
  let hayFila = false;
  let ultimaBola = null;

  function pintarEspera(texto) {
    $('juego').hidden = true;
    $('espera').hidden = false;
    $('espera-texto').textContent = texto;
  }

  function recibir(fila) {
    if (!fila || !fila.estado) {
      hayFila = false;
      pintarEspera('El bingo aún no ha empezado. ¡Enseguida!');
      comprobarSala();
      return;
    }
    hayFila = true;
    if (fila.latido !== latidoVisto) {
      const t = Date.parse(fila.latido);
      // La primera vez se fía del reloj del servidor (sin pasar de «ahora»); luego, de cuándo cambia.
      vivoDesde = latidoVisto == null && Number.isFinite(t) ? Math.min(Date.now(), t) : Date.now();
      latidoVisto = fila.latido;
    }
    pintar(fila.estado);
    comprobarSala();
  }

  function comprobarSala() {
    $('sin-sala').hidden = !hayFila || Date.now() - vivoDesde <= SALA_CAIDA;
  }

  function pintar(v) {
    $('ensayo').hidden = !v.ensayo;
    if (v.partida == null) {
      pintarEspera('El bingo aún no ha empezado. ¡Enseguida!');
      pintarAnuncio(v.anuncio);
      return;
    }
    $('espera').hidden = true;
    $('juego').hidden = false;

    const cab = $('partida');
    cab.textContent = '';
    cab.append(h('span', null, 'Partida ' + v.partida));
    if (v.fase === 'cerrada') cab.append(h('span', 'fase cerrada', 'TERMINADA'));
    else cab.append(h('span', null, 'Jugamos a'), h('span', 'fase ' + (v.fase === 'bingo' ? 'bingo' : 'linea'), textoJugada(v.fase)));

    const bolas = Array.isArray(v.bolas) ? v.bolas : [];
    const ult = bolas.length ? bolas[bolas.length - 1] : null;
    const bola = $('bola');
    $('bola-num').textContent = ult == null ? '–' : String(ult);
    bola.classList.toggle('vacia', ult == null);
    const clave = v.partida + ':' + bolas.length;
    if (ult != null && ultimaBola != null && clave !== ultimaBola) {
      bola.classList.remove('entra'); void bola.offsetWidth; bola.classList.add('entra');
    }
    ultimaBola = clave;
    $('contador').textContent = bolas.length === 1 ? '1 bola de 90' : bolas.length + ' bolas de 90';
    const ant = $('anteriores');
    ant.textContent = '';
    bolas.slice(-6, -1).reverse().forEach((n) => ant.append(h('span', null, String(n))));

    const salidas = new Set(bolas);
    $('tablero').classList.toggle('cerrada', v.fase === 'cerrada');
    for (let n = 1; n <= 90; n++) {
      casillas[n].classList.toggle('salida', salidas.has(n));
      casillas[n].classList.toggle('ultima', n === ult);
    }
    pintarAnuncio(v.anuncio, salidas);
  }

  function pintarAnuncio(a, salidas) {
    const caja = $('anuncio');
    caja.textContent = '';
    if (!a || !a.tipo) { caja.hidden = true; return; }
    caja.className = 'anuncio ' + a.tipo;
    const jug = textoJugada(a.jugada);
    const carton = a.carton == null ? null : 'Cartón n.º ' + fmtCarton(a.carton);
    if (a.tipo === 'comprobando') {
      caja.append(h('div', 'an-tit', '¡' + jug + '!'), h('div', 'an-sub puntos', 'Comprobando'));
    } else if (a.tipo === 'correcta' || a.tipo === 'premio') {
      caja.append(h('div', 'an-tit', a.jugada === 'bingo' ? '🎉 ¡BINGO!' : '✅ ¡LÍNEA CORRECTA!'));
      if (carton) caja.append(h('div', 'an-sub', carton));
      const dib = dibujarCarton(a.filas, a.tipo === 'premio' ? null : a.resultados, salidas);
      if (dib) caja.append(dib);
      if (a.tipo === 'premio' && a.premio) {
        const p = h('div', 'an-premio', '🎁 ' + (a.premio.nombre || ''));
        if (a.premio.extra) p.append(h('small', null, '+ ' + a.premio.extra));
        caja.append(p);
      }
    } else if (a.tipo === 'incorrecta') {
      caja.append(h('div', 'an-tit', '❌ No es correcta'));
      if (carton) caja.append(h('div', 'an-sub', carton));
      const dib = dibujarCarton(a.filas, a.resultados, salidas);
      if (dib) caja.append(dib);
    } else if (a.tipo === 'premios-del-dia') {
      caja.append(h('div', 'an-tit', 'Hoy hay en juego…'));
      const lista = Array.isArray(a.premiosDelDia) ? a.premiosDelDia : [];
      if (lista.length) {
        const ul = h('ul', 'lista-premios');
        lista.forEach((x) => { const li = h('li'); li.append(h('span', null, '🎁 ' + x.nombre), h('b', 'num', '× ' + x.quedan)); ul.append(li); });
        caja.append(ul);
      } else caja.append(h('div', 'an-sub', '¡Muchos premios sorpresa!'));
    } else { caja.hidden = true; return; }
    caja.hidden = false;
  }

  // Cartón 9 columnas (como el de verdad); si la fila no encaja, lista de números.
  function dibujarCarton(filas, resultados, salidas) {
    if (!Array.isArray(filas) || !filas.some((f) => Array.isArray(f) && f.length)) return null;
    const salio = (i, n) => {
      const r = resultados && resultados[i] && resultados[i].find((x) => x.n === n);
      return r ? !!r.salio : !!(salidas && salidas.has(n));
    };
    const caja = h('div', 'carton');
    filas.forEach((f, i) => {
      if (!Array.isArray(f) || !f.length) return;
      const cols = new Array(9).fill(null);
      let encaja = f.every((n) => Number.isInteger(n) && n >= 1 && n <= 90);
      if (encaja) f.forEach((n) => { if (cols[decena(n)] != null) encaja = false; else cols[decena(n)] = n; });
      const fila = h('div', encaja ? 'carton-fila' : 'carton-lista');
      (encaja ? cols : f).forEach((n) => fila.append(n == null ? h('span', 'negra')
        : h('span', Number.isInteger(n) && salio(i, n) ? 'si' : 'no', String(n))));
      caja.append(fila);
    });
    return caja;
  }

  // ---------- Conexión ----------
  const C = window.CNP_CONFIG || {};
  const lib = window.supabase;
  if (!lib || typeof lib.createClient !== 'function' || !C.SUPABASE_URL || !C.SUPABASE_CLAVE) {
    pintarEspera('No se ha podido cargar la página. Prueba a recargarla.');
    return;
  }
  const cliente = lib.createClient(C.SUPABASE_URL, C.SUPABASE_CLAVE, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  let consultando = false;
  async function consultar() {
    if (consultando) return;
    consultando = true;
    try {
      const { data, error } = await cliente.from('bingo_espejo').select('estado, latido').eq('id', 'actual').maybeSingle();
      if (error) throw error;
      recibir(data);
    } catch (e) {
      if (!hayFila) pintarEspera('Sin conexión a internet. Reintentando…');
      comprobarSala();
    } finally {
      consultando = false;
    }
  }

  cliente.channel('espejo-movil')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bingo_espejo', filter: 'id=eq.actual' }, (payload) => {
      if (payload && payload.new && payload.new.estado) recibir(payload.new);
    })
    .subscribe((estado) => { if (estado === 'SUBSCRIBED') consultar(); });

  consultar();
  setInterval(consultar, CONSULTA_CADA);
  setInterval(comprobarSala, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) consultar(); });
  window.addEventListener('online', consultar);
}());
