// Pantalla del público (proyector). Solo pinta lo que le manda la ventana de control.
// Nunca muestra nombres ni números de socio: del ganador solo se ve el cartón y el premio.
(function () {
  'use strict';

  const B = window.Bingo;
  const $ = (id) => document.getElementById(id);
  const CLAVE_NIEVE = 'cnp-bingo-nieve';
  const PEDIR_CADA = 2000;        // mientras no llega el estado
  const LATIDO_CADA = 4000;       // ya conectados: se vuelve a pedir para notar si se corta
  const SIN_NOTICIAS = 10000;     // pasado esto sin estado, aparece «Reconectando…»
  const sinMovimiento = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Utilidades ----------
  function h(tag, attrs, ...hijos) {
    const el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        if (k === 'text') el.textContent = attrs[k];
        else if (k === 'class') el.className = attrs[k];
        else el.setAttribute(k, attrs[k]);
      });
    }
    hijos.flat().forEach((x) => { if (x != null) el.append(x); });
    return el;
  }
  const fmtCarton = (c) => (typeof c === 'number' ? String(c).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : String(c));
  const textoJugada = (j) => (j === 'bingo' ? 'BINGO' : 'LÍNEA');
  const decena = (n) => (n === 90 ? 8 : Math.floor(n / 10));
  const partidaActual = (s) => (s && Array.isArray(s.partidas) && s.partidas.length ? s.partidas[s.partidas.length - 1] : null);

  // ---------- Estado de la pantalla ----------
  let ultimo = null;          // último mensaje de estado recibido { sesion, anuncio }
  let ultimaVez = 0;          // cuándo llegó
  let bolaPintada = null;     // { partida, n, cuantas } de la bola grande que se ve
  let claveAnuncio = null;    // para lanzar el confeti solo al cambiar de anuncio

  // ---------- Tablero (se crea una vez) ----------
  const casillas = [];
  (function crearTablero() {
    const t = $('tablero');
    for (let n = 1; n <= 90; n++) {
      const c = h('span', { class: 'casilla', text: String(n) });
      casillas[n] = c;
      t.append(c);
    }
  }());

  // ---------- Pintar ----------
  function pintar() {
    const sesion = ultimo && ultimo.sesion;
    const anuncio = ultimo && ultimo.anuncio;
    const p = partidaActual(sesion);

    $('marca-ensayo').hidden = !(sesion && sesion.modo === 'ensayo');

    if (!p) {
      $('juego').hidden = true;
      $('espera').hidden = false;
      $('espera-sub').textContent = !window.opener ? 'Abre esta pantalla desde la de control (botón 📽️).'
        : !ultimo ? 'Conectando con la pantalla de control…'
          : '¡Enseguida empezamos!';
      bolaPintada = null;
    } else {
      $('espera').hidden = true;
      $('juego').hidden = false;
      pintarPartida(p);
    }
    pintarAnuncio(anuncio, sesion, p);
  }

  function pintarPartida(p) {
    const bolas = Array.isArray(p.bolas) ? p.bolas : [];
    const cerrada = p.fase === 'cerrada';

    const cab = $('partida');
    cab.textContent = '';
    cab.append(h('span', { text: 'Partida ' + p.numero }), h('span', { class: 'sep', text: '·' }));
    if (cerrada) cab.append(h('span', { class: 'fase cerrada', text: 'TERMINADA' }));
    else cab.append(h('span', { text: 'Jugamos a' }), h('span', { class: 'fase ' + p.fase, text: textoJugada(p.fase) }));

    // Bola grande, con animación solo cuando sale una bola nueva
    const ult = bolas.length ? bolas[bolas.length - 1].n : null;
    const bola = $('bola');
    $('bola-num').textContent = ult == null ? '–' : String(ult);
    bola.classList.toggle('vacia', ult == null);
    const nueva = ult != null && bolaPintada && bolaPintada.partida === p.numero
      && bolas.length > bolaPintada.cuantas && bolaPintada.n !== ult;
    const primeraDeLaPartida = ult != null && bolaPintada && bolaPintada.partida !== p.numero;
    if (nueva || primeraDeLaPartida) {
      bola.classList.remove('entra');
      void bola.offsetWidth;
      bola.classList.add('entra');
    }
    bolaPintada = { partida: p.numero, n: ult, cuantas: bolas.length };

    $('contador').textContent = bolas.length === 1 ? '1 bola de 90' : bolas.length + ' bolas de 90';

    const previas = bolas.slice(-6, -1).reverse();
    const ant = $('anteriores');
    ant.textContent = '';
    previas.forEach((b) => ant.append(h('span', { text: String(b.n) })));
    $('anteriores-bloque').classList.toggle('vacio', previas.length === 0);

    const salidas = new Set(bolas.map((b) => b.n));
    $('tablero').classList.toggle('cerrada', cerrada);
    for (let n = 1; n <= 90; n++) {
      casillas[n].classList.toggle('salida', salidas.has(n));
      casillas[n].classList.toggle('ultima', n === ult);
    }
  }

  // ---------- Anuncios ----------
  function pintarAnuncio(a, sesion, p) {
    const caja = $('anuncio');
    const tipos = ['comprobando', 'correcta', 'incorrecta', 'premio', 'premios-del-dia'];
    if (!a || !sesion || !tipos.includes(a.tipo)) {
      caja.hidden = true;
      claveAnuncio = null;
      return;
    }
    const clave = [a.tipo, a.jugada, a.carton, a.premio && a.premio.id].join('|');
    const cambia = clave !== claveAnuncio;
    claveAnuncio = clave;
    if (cambia) {
      caja.hidden = true; // reinicia la animación de entrada
      void caja.offsetWidth;
    }
    caja.className = 'anuncio ' + a.tipo;
    const tit = $('an-titulo');
    const sub = $('an-sub');
    const cart = $('an-carton');
    const prem = $('an-premio');
    tit.textContent = ''; tit.className = 'an-titulo'; tit.style.color = '';
    sub.textContent = ''; sub.className = 'an-sub';
    cart.textContent = '';
    prem.textContent = '';
    const jug = textoJugada(a.jugada);
    const textoCarton = a.carton == null ? null : 'Cartón n.º ' + fmtCarton(a.carton);

    if (a.tipo === 'comprobando') {
      tit.textContent = '¡' + jug + '!';
      tit.classList.add('enorme');
      sub.textContent = 'Comprobando';
      sub.classList.add('puntos');
    } else if (a.tipo === 'correcta' || a.tipo === 'premio') {
      tit.textContent = a.jugada === 'bingo' ? '🎉 ¡BINGO!' : '✅ ¡LÍNEA CORRECTA!';
      if (a.jugada === 'bingo') tit.style.color = 'var(--dorado)';
      if (textoCarton) sub.textContent = textoCarton;
      const filas = a.tipo === 'premio' ? filasDelAcierto(sesion, a) : a.filas;
      const resultados = a.tipo === 'premio' ? null : a.resultados;
      const dibujo = dibujarCarton(filas, resultados, p);
      if (dibujo) cart.append(dibujo);
      if (a.tipo === 'premio' && a.premio) {
        // Solo el nombre del premio y el extra: ni el ganador ni el código del vale.
        prem.append('🎁 Premio: ' + (a.premio.nombre || ''));
        if (a.premio.extra) prem.append(h('small', { text: '+ ' + a.premio.extra }));
      }
      if (cambia) confeti();
    } else if (a.tipo === 'incorrecta') {
      tit.textContent = '❌ No es correcta';
      if (textoCarton) sub.textContent = textoCarton;
      const dibujo = dibujarCarton(a.filas, a.resultados, p);
      if (dibujo) cart.append(dibujo);
    } else if (a.tipo === 'premios-del-dia') {
      tit.textContent = 'Hoy hay en juego…';
      tit.style.color = 'var(--dorado)';
      const lista = (sesion.premios || []).filter((x) => x && (x.cantidad - x.entregados) > 0);
      if (lista.length) {
        cart.append(h('ul', { class: 'lista-premios' }, lista.map((x) => h('li', null,
          h('span', { text: '🎁 ' + x.nombre }), h('b', { class: 'num', text: '× ' + (x.cantidad - x.entregados) })))));
      } else {
        sub.textContent = '¡Muchos premios sorpresa!';
      }
    }
    caja.hidden = false;
  }

  // En el anuncio del premio no vienen las filas: se toman del acierto registrado en la comprobación.
  function filasDelAcierto(sesion, a) {
    const c = sesion.comprobacion;
    if (!c || !Array.isArray(c.intentos)) return null;
    for (let i = c.intentos.length - 1; i >= 0; i--) {
      const x = c.intentos[i];
      if (x.resultado && x.carton === a.carton) return x.filas;
    }
    return null;
  }

  // Dibuja las filas tecleadas como el cartón real: cada número en la columna de su decena.
  function dibujarCarton(filas, resultados, p) {
    if (!Array.isArray(filas) || !filas.length) return null;
    const salidas = new Set(p && Array.isArray(p.bolas) ? p.bolas.map((b) => b.n) : []);
    const salio = (i, n) => {
      const r = resultados && resultados[i] && resultados[i].find((x) => x.n === n);
      return r ? !!r.salio : salidas.has(n);
    };
    const filasValidas = filas.filter((f) => Array.isArray(f) && f.length);
    if (!filasValidas.length) return null;
    const caja = h('div', { class: 'carton' });
    const rejilla = h('div', { class: 'carton-rejilla' });
    const sueltas = [];
    filas.forEach((f, i) => {
      if (!Array.isArray(f) || !f.length) return;
      const nums = f.filter((n) => Number.isInteger(n));
      const cols = new Array(9).fill(null);
      let encaja = nums.length === f.length && nums.every((n) => n >= 1 && n <= 90);
      if (encaja) nums.forEach((n) => { if (cols[decena(n)] != null) encaja = false; else cols[decena(n)] = n; });
      if (encaja) {
        cols.forEach((n) => rejilla.append(n == null ? h('span', { class: 'negra' })
          : h('span', { class: salio(i, n) ? 'si' : 'no', text: String(n) })));
      } else {
        sueltas.push(h('div', { class: 'carton-fila-lista' },
          f.map((n) => h('span', { class: Number.isInteger(n) && salio(i, n) ? 'si' : 'no', text: String(n) }))));
      }
    });
    if (rejilla.children.length) caja.append(rejilla);
    if (rejilla.children.length === 9 && !sueltas.length) caja.classList.add('una-fila');
    sueltas.forEach((s) => caja.append(s));
    caja.append(h('div', { class: 'carton-leyenda' }, h('i', { class: 'si' }), 'ha salido', h('i', { class: 'no' }), 'no ha salido'));
    return caja;
  }

  // ---------- Confeti (canvas propio, sin librerías) ----------
  let confetiActivo = null;
  function confeti() {
    if (sinMovimiento()) return;
    const cv = $('confeti');
    const ctx = cv.getContext('2d');
    const W = cv.width = window.innerWidth;
    const H = cv.height = window.innerHeight;
    const colores = ['#ffc928', '#ffffff', '#d62828', '#1f9a43', '#1e6fd9', '#ff8a00'];
    const piezas = [];
    const total = Math.round(Math.min(260, W / 6));
    for (let i = 0; i < total; i++) {
      const izq = i % 2 === 0;
      piezas.push({
        x: izq ? -10 : W + 10, y: H * (0.55 + Math.random() * 0.35),
        vx: (izq ? 1 : -1) * (W * (0.004 + Math.random() * 0.009)), vy: -H * (0.012 + Math.random() * 0.016),
        r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
        w: 6 + Math.random() * 10, hh: 8 + Math.random() * 14, c: colores[i % colores.length],
      });
    }
    const inicio = performance.now();
    const id = {};
    confetiActivo = id;
    (function paso(ahora) {
      if (confetiActivo !== id) return;
      const t = ahora - inicio;
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = t > 3500 ? Math.max(0, 1 - (t - 3500) / 1000) : 1;
      piezas.forEach((q) => {
        q.vy += H * 0.00042; q.vx *= 0.99; q.x += q.vx; q.y += q.vy; q.r += q.vr;
        ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.r);
        ctx.fillStyle = q.c; ctx.fillRect(-q.w / 2, -q.hh / 2, q.w, q.hh * Math.abs(Math.cos(q.r * 2)) + 2);
        ctx.restore();
      });
      if (t < 4500) requestAnimationFrame(paso);
      else { ctx.clearRect(0, 0, W, H); confetiActivo = null; }
    }(inicio));
  }

  // ---------- Nieve (canvas propio, suave; se puede apagar y se recuerda) ----------
  const nieve = { on: true, copos: [], rafa: null };
  function leerNieve() {
    try { return localStorage.getItem(CLAVE_NIEVE) !== '0'; } catch (e) { return true; }
  }
  function ponerNieve(on, guardar) {
    nieve.on = on;
    if (guardar) { try { localStorage.setItem(CLAVE_NIEVE, on ? '1' : '0'); } catch (e) { /* sin guardar */ } }
    $('btn-nieve').setAttribute('aria-pressed', String(on));
    $('btn-nieve').textContent = on ? '❄ Nieve: sí' : '❄ Nieve: no';
    arrancarNieve();
  }
  function arrancarNieve() {
    const cv = $('nieve');
    const ctx = cv.getContext('2d');
    const activa = nieve.on && !sinMovimiento();
    if (!activa) {
      if (nieve.rafa) cancelAnimationFrame(nieve.rafa);
      nieve.rafa = null;
      ctx.clearRect(0, 0, cv.width, cv.height);
      return;
    }
    if (nieve.rafa) return;
    const medir = () => {
      cv.width = window.innerWidth; cv.height = window.innerHeight;
      const total = Math.round(cv.width / 22);
      nieve.copos = [];
      for (let i = 0; i < total; i++) {
        nieve.copos.push({
          x: Math.random() * cv.width, y: Math.random() * cv.height,
          r: 1 + Math.random() * 3 * (cv.height / 1080 + 0.3), v: 0.3 + Math.random() * 0.9,
          f: Math.random() * Math.PI * 2, a: 0.35 + Math.random() * 0.5,
        });
      }
    };
    medir();
    nieve.medir = medir;
    let antes = performance.now();
    const paso = (ahora) => {
      const dt = Math.min(50, ahora - antes) / 16.7;
      antes = ahora;
      ctx.clearRect(0, 0, cv.width, cv.height);
      nieve.copos.forEach((c) => {
        c.y += c.v * dt; c.f += 0.01 * dt; c.x += Math.sin(c.f) * 0.3 * dt;
        if (c.y > cv.height + 5) { c.y = -5; c.x = Math.random() * cv.width; }
        ctx.globalAlpha = c.a; ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill();
      });
      nieve.rafa = requestAnimationFrame(paso);
    };
    nieve.rafa = requestAnimationFrame(paso);
  }
  window.addEventListener('resize', () => { if (nieve.rafa && nieve.medir) nieve.medir(); });
  window.addEventListener('storage', (e) => { if (e.key === CLAVE_NIEVE) ponerNieve(leerNieve(), false); });
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.addEventListener) mq.addEventListener('change', arrancarNieve);
  }

  // ---------- Mandos: solo aparecen al mover el ratón ----------
  let temporizadorRaton = null;
  document.addEventListener('mousemove', () => {
    document.body.classList.add('raton');
    document.body.classList.remove('sin-raton');
    clearTimeout(temporizadorRaton);
    temporizadorRaton = setTimeout(() => {
      document.body.classList.remove('raton');
      document.body.classList.add('sin-raton');
    }, 2500);
  });
  function pantallaCompleta() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    } catch (e) { /* sin pantalla completa */ }
  }
  $('btn-nieve').addEventListener('click', (e) => { e.currentTarget.blur(); ponerNieve(!nieve.on, true); });
  $('btn-completa').addEventListener('click', (e) => { e.currentTarget.blur(); pantallaCompleta(); });
  document.addEventListener('dblclick', pantallaCompleta);
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.key === 'n' || e.key === 'N') ponerNieve(!nieve.on, true);
    else if (e.key === 'f' || e.key === 'F') pantallaCompleta();
  });

  // ---------- Conexión con la ventana de control ----------
  function pedir() {
    const o = window.opener;
    if (!o || o.closed) return false;
    return B.pedirEstado();
  }
  B.alRecibir((m) => {
    if (m.tipo !== 'estado') return;
    ultimo = { sesion: m.sesion || null, anuncio: m.anuncio || null };
    ultimaVez = Date.now();
    $('reconectando').hidden = true;
    const n = leerNieve();
    if (n !== nieve.on) ponerNieve(n, false);
    pintar();
  });
  function vigilar() {
    const ahora = Date.now();
    if (!ultimo || ahora - ultimaVez >= LATIDO_CADA - 100) pedir();
    // Si se corta, se queda lo último que se veía y solo aparece un aviso pequeño.
    $('reconectando').hidden = !(ultimo && ahora - ultimaVez > SIN_NOTICIAS && window.opener !== null);
  }
  setInterval(vigilar, PEDIR_CADA);
  window.addEventListener('focus', pedir);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pedir(); });

  // ---------- QR de la página del móvil ----------
  // Sin URL_MOVIL en config.js (o sin la librería) el hueco sigue oculto.
  (function ponerQR() {
    const url = window.CNP_CONFIG && window.CNP_CONFIG.URL_MOVIL;
    const svg = url && typeof B.dibujarQR === 'function' ? B.dibujarQR(url, 'QR para seguir el bingo en el móvil') : null;
    if (!svg) return;
    $('qr-movil-img').append(svg);
    $('qr-movil').hidden = false;
  }());

  // ---------- Arranque ----------
  ponerNieve(leerNieve(), false);
  pintar();
  pedir();
}());
