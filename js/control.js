// Pantalla de control: la usa el voluntario en el portátil mientras Cristina canta las bolas.
(function () {
  'use strict';

  const B = window.Bingo;
  const $ = (id) => document.getElementById(id);

  // ---------- Utilidades de DOM (siempre textContent: los nombres los escribe la gente) ----------
  function h(tag, props) {
    const e = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach((k) => {
        const v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'value') e.value = v;
        else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      });
    }
    for (let i = 2; i < arguments.length; i++) {
      [].concat(arguments[i]).forEach((c) => {
        if (c == null || c === false) return;
        e.append(c instanceof Node ? c : String(c));
      });
    }
    return e;
  }

  function errorFatal(msg) {
    console.error(msg);
    document.body.prepend(h('div', { class: 'banner-fatal', role: 'alert', text: msg }));
  }

  const NECESARIO = ['crearSesion', 'aplicar', 'partidaActual', 'bolasSalidas', 'sugerencias',
    'siguienteCodigoVale', 'parsearNumeros', 'validarFila', 'validarBingo', 'aCSV', 'informeTexto',
    'nombreRespaldo', 'crearAlmacen', 'esCambioAjeno', 'abrirPublico', 'enviarEstado', 'alRecibir'];
  const falta = !B ? ['window.Bingo'] : NECESARIO.filter((k) => typeof B[k] !== 'function');
  if (falta.length || !B.manejadores || !B.manejadores.ENTREGAR_PREMIO) {
    errorFatal('Error al cargar la aplicación (falta: ' + (falta.join(', ') || 'premios.js')
      + '). No la uses así: avisa a Jon.');
    return;
  }

  const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  const pad = (n) => String(n).padStart(2, '0');
  const hora = (t) => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const horaSeg = (t) => hora(t) + ':' + pad(new Date(t).getSeconds());
  const fmtCarton = (c) => (typeof c === 'number' ? String(c).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : String(c));
  const textoJugada = (j) => (j === 'bingo' ? 'BINGO' : 'LÍNEA');
  const sonido = B.sonido || { ding() {}, alternar() { return false; }, activo: () => false };
  const voz = B.voz || { cantar() {}, alternar() { return false; }, activo: () => false, parar() {},
    dictar() { return null; }, detener() {}, terminar() {}, motivoNoDisponible: () => 'api', dictadoDisponible: () => false, hayApi: () => false };
  // Espejo en el móvil (Supabase). Si no ha cargado, el juego sigue igual: «Móviles: no disponible».
  // Cámara (experimental, apagada por defecto). Si no ha cargado, no aparece y todo sigue con el teclado.
  const camara = B.camara || { hayApi: () => false, activa: () => false, alternar: () => false, abrir() {}, parar() {} };
  const espejo = B.espejo || { iniciar() { return false; }, publicar() {}, estado: () => 'no-disponible',
    alCambiarEstado() {}, entrar: async () => ({ ok: false, error: 'El espejo no está disponible en este ordenador' }), salir: async () => {} };
  const CONFIG = window.CNP_CONFIG || {};

  function leerCarton(texto) {
    const s = String(texto || '').trim();
    if (!s) return null;
    const sinPuntos = s.replace(/[.\s]/g, '');
    return /^\d+$/.test(sinPuntos) ? parseInt(sinPuntos, 10) : s;
  }

  function nombrePremio(id) {
    const p = sesion && sesion.premios.find((x) => x.id === id);
    return p ? p.nombre : String(id);
  }

  // ---------- Estado ----------
  let almacen = null;
  try {
    const ls = window.localStorage;
    ls.getItem('cnp-bingo-prueba');
    almacen = B.crearAlmacen(ls);
  } catch (e) {
    almacen = null;
  }

  let sesion = almacen ? almacen.cargar() : null;
  let guardado = { ok: !!almacen, t: null };
  let anuncio = null;
  let premiosDelDia = false;
  let comp = null; // estado de pantalla de la comprobación (no se guarda: se reconstruye de la sesión)
  let temporizador = null;
  let noSacarHasta = 0; // tras empezar partida, el doble clic no debe sacar ya la primera bola

  const partida = () => (sesion ? B.partidaActual(sesion) : null);
  const enCurso = () => { const p = partida(); return p && p.fase !== 'cerrada' ? p : null; };
  const hayDialogo = () => !!document.querySelector('dialog[open]');

  // ---------- Guardar, enviar y pintar ----------
  // Otra ventana de control ha cambiado la sesión guardada: esta queda bloqueada hasta recargar.
  let bloqueada = false;
  function guardar() {
    if (!sesion || bloqueada) return;
    const r = almacen ? almacen.guardar(sesion) : { ok: false };
    guardado = { ok: r.ok, t: Date.now() };
  }

  function enviar() {
    B.enviarEstado(sesion, anuncio);
    try { espejo.publicar(sesion, anuncio); } catch (e) { /* el espejo nunca rompe el juego */ }
  }

  // Aplica una acción del núcleo. Tras cada cambio: guardar → enviar al proyector → pintar.
  function despachar(accion, opciones) {
    if (!sesion) return null;
    if (bloqueada) { avisar('Hay otra ventana de control abierta: pulsa «Usar esta ventana»', 'error'); return null; }
    if (!Number.isFinite(accion.t)) accion.t = Date.now();
    const r = B.aplicar(sesion, accion);
    if (r.error) {
      avisar(r.error, 'error');
      return null;
    }
    sesion = r.sesion;
    guardar();
    if (opciones && 'anuncio' in opciones) anuncio = opciones.anuncio;
    enviar();
    pintar();
    if (r.aviso) avisar(r.aviso, 'atencion', 6000);
    return r;
  }

  // Los diálogos modales están en la «capa superior», por encima de cualquier z-index: si hay uno
  // abierto, los avisos se meten dentro de él para que se vean. En la comprobación, además, el aviso
  // queda escrito en una línea fija del propio diálogo.
  let compMensaje = null;
  function avisar(texto, tipo, ms) {
    const caja = $('avisos');
    const abierto = document.querySelector('dialog[open]');
    const destino = abierto || document.body;
    if (caja.parentNode !== destino) destino.append(caja);
    if (abierto && abierto.id === 'dlg-comp') {
      compMensaje = { texto, tipo, t: Date.now() };
      pintarMensajeComp();
    }
    const a = h('div', { class: 'aviso ' + (tipo || ''), role: tipo === 'error' ? 'alert' : 'status', text: texto });
    caja.append(a);
    while (caja.children.length > 3) caja.firstChild.remove();
    setTimeout(() => a.remove(), ms || (tipo === 'error' ? 5000 : 3500));
  }

  // ---------- Descargas ----------
  function descargar(nombre, contenido, tipo) {
    try {
      const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
      const a = h('a', { href: url, download: nombre });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      return true;
    } catch (e) {
      avisar('No se ha podido descargar el archivo', 'error');
      return false;
    }
  }

  function descargarRespaldo() {
    if (!sesion) { avisar('No hay sesión que guardar', 'error'); return false; }
    return descargar(B.nombreRespaldo(sesion, Date.now()), JSON.stringify(sesion, null, 2), 'application/json');
  }

  function exportarCSV() {
    if (!sesion) return;
    descargar(B.nombreRespaldo(sesion, Date.now()).replace(/\.json$/, '-ganadores.csv'),
      B.aCSV(sesion), 'text/csv;charset=utf-8');
  }

  function imprimirInforme() {
    if (!sesion) return;
    const cab = 'Club Natación Pamplona — Bingo de Navidad'
      + (sesion.modo === 'ensayo' ? ' (ENSAYO)' : '') + '\nImpreso: ' + new Date().toLocaleString('es-ES') + '\n\n';
    $('impresion').textContent = cab + B.informeTexto(sesion);
    window.print();
  }

  // ---------- Pintar la pantalla principal ----------
  const casillas = [];
  (function crearTablero() {
    const t = $('tablero');
    for (let n = 1; n <= 90; n++) {
      const c = h('div', { class: 'casilla', text: n });
      casillas[n] = c;
      t.append(c);
    }
  }());

  function pintar() {
    const p = partida();
    const vivo = enCurso();
    const comprobando = !!(sesion && sesion.comprobacion);

    // Cabecera
    const modo = $('modo');
    modo.textContent = !sesion ? '' : sesion.modo === 'ensayo' ? 'ENSAYO' : 'REAL';
    modo.className = 'modo' + (sesion && sesion.modo === 'ensayo' ? ' ensayo' : '');
    document.body.classList.toggle('ensayo', !!(sesion && sesion.modo === 'ensayo'));
    const info = $('info-partida');
    info.textContent = '';
    if (!sesion) info.textContent = '';
    else if (!p) info.textContent = 'Aún no ha empezado ninguna partida';
    else if (!vivo) info.textContent = 'Partida ' + p.numero + ' cerrada';
    else {
      info.append('Partida ' + p.numero + ' · Jugamos a ',
        h('span', { class: 'fase', text: textoJugada(p.fase) }),
        comprobando ? ' · comprobando…' : '');
    }
    const eg = $('estado-guardado');
    if (!sesion) { eg.textContent = ''; eg.className = 'estado-guardado'; }
    else if (guardado.ok) {
      eg.textContent = '✔ Guardado' + (guardado.t ? ' ' + horaSeg(guardado.t) : '');
      eg.className = 'estado-guardado ok';
    } else {
      eg.textContent = '⚠ SIN GUARDAR';
      eg.className = 'estado-guardado mal';
    }
    $('aviso-guardado').hidden = !sesion || guardado.ok;
    $('aviso-guardado-texto').textContent = almacen
      ? '⚠ No se ha podido guardar en el navegador. Descarga un respaldo ahora y avisa a Jon.'
      : '⚠ Este navegador no deja guardar. Se sigue jugando, pero descarga un respaldo a menudo.';
    $('btn-proyector').classList.toggle('conectado', B.hayPublico ? B.hayPublico() : false);
    $('btn-proyector').textContent = (B.hayPublico && B.hayPublico())
      ? '📽️ Proyector conectado' : '📽️ Abrir pantalla del proyector';

    // Bola actual y anteriores
    const bolas = p ? p.bolas : [];
    const ult = bolas.length ? bolas[bolas.length - 1].n : null;
    const bola = $('bola');
    $('bola-num').textContent = ult == null ? '–' : ult;
    bola.classList.toggle('vacia', ult == null);
    $('contador').textContent = p ? bolas.length + ' de 90 bolas' : '';
    const ant = $('anteriores');
    ant.textContent = '';
    const previas = bolas.slice(-6, -1).reverse();
    if (previas.length) {
      ant.append(...previas.map((b) => h('span', { text: b.n })));
    }

    // Botones de bola / nueva partida
    const sacar = $('btn-sacar');
    const nueva = $('btn-nueva');
    sacar.hidden = !vivo;
    nueva.hidden = !!vivo || !sesion;
    if (!vivo && sesion) {
      nueva.textContent = '';
      nueva.append(p ? 'EMPEZAR PARTIDA ' + (p.numero + 1) : 'EMPEZAR PARTIDA 1',
        h('small', { text: p ? 'la partida ' + p.numero + ' está cerrada' : 'pulsa para empezar' }));
    }
    const espera = restanteBola();
    sacar.disabled = !vivo || comprobando || bolas.length >= 90 || espera > 0;
    sacar.classList.toggle('bloqueado', comprobando || bolas.length >= 90);
    sacar.firstChild.nodeValue = comprobando ? 'BOMBO PARADO' : bolas.length >= 90 ? 'NO QUEDAN BOLAS' : 'SACAR BOLA';
    $('sacar-ayuda').textContent = comprobando ? 'se está comprobando un cartón' : 'barra espaciadora';
    clearTimeout(temporizador);
    if (espera > 0) {
      sacar.style.setProperty('--espera', espera + 'ms');
      sacar.classList.remove('enfriando');
      void sacar.offsetWidth; // reinicia la animación de la barra
      sacar.classList.add('enfriando');
      temporizador = setTimeout(pintar, espera + 30);
    } else {
      sacar.classList.remove('enfriando');
    }

    // Tablero
    const salidas = p ? B.bolasSalidas(p) : new Set();
    for (let n = 1; n <= 90; n++) {
      casillas[n].classList.toggle('salida', salidas.has(n));
      casillas[n].classList.toggle('ultima', n === ult && !!vivo);
    }
    $('tablero').classList.toggle('cerrada', !vivo && !!p);

    // LÍNEA / BINGO
    const bl = $('btn-linea');
    const bb = $('btn-bingo');
    bl.disabled = !vivo || comprobando || vivo.fase !== 'linea';
    bb.disabled = !vivo || comprobando || vivo.fase !== 'bingo';
    bl.classList.toggle('activa', !!vivo && vivo.fase === 'linea');
    bb.classList.toggle('activa', !!vivo && vivo.fase === 'bingo');

    pintarPremios();
    pintarRegistro();
    const pd = $('btn-premios-dia');
    pd.setAttribute('aria-pressed', premiosDelDia ? 'true' : 'false');
    pd.textContent = premiosDelDia ? '🎁 Ocultar premios del día' : '🎁 Mostrar premios del día';
    pd.disabled = !sesion || comprobando;
    $('btn-premios').disabled = !sesion;
  }

  function restanteBola() {
    const p = enCurso();
    if (!p || !p.bolas.length) return 0;
    const pasado = Date.now() - p.bolas[p.bolas.length - 1].t;
    if (pasado < 0) return 0; // el reloj ha retrocedido: se puede sacar bola
    return Math.max(0, Math.min(B.INTERVALO_MIN_BOLA, B.INTERVALO_MIN_BOLA - pasado));
  }

  function pintarPremios() {
    const ul = $('lista-premios');
    ul.textContent = '';
    if (!sesion) return;
    sesion.premios.forEach((pr) => {
      const quedan = pr.cantidad - pr.entregados;
      const cls = quedan <= 0 ? 'agotado' : quedan <= 2 ? 'poco' : '';
      ul.append(h('li', { class: cls, title: pr.entregados + ' entregados de ' + pr.cantidad },
        h('span', { text: pr.nombre + (pr.soloMayores ? ' (+18)' : '') }),
        h('b', { text: quedan <= 0 ? 'agotado' : quedan })));
    });
  }

  function textoRegistro(r) {
    const d = r.datos || {};
    switch (r.tipo) {
      case 'NUEVA_PARTIDA': return ['Empieza la partida ' + d.numero, 'bien'];
      case 'SACAR_BOLA': return ['Bola ' + d.n, 'bola-r'];
      case 'DESHACER_BOLA': return ['Deshecha la bola ' + d.n + ' (partida ' + d.partida + ')', 'mal'];
      case 'ABRIR_COMPROBACION': return ['¡' + textoJugada(d.jugada) + '! Comprobando…', ''];
      case 'REGISTRAR_COMPROBACION':
        return ['Cartón ' + (d.carton == null ? 'sin n.º' : fmtCarton(d.carton)) + ': '
          + (d.resultado ? 'correcto' : 'NO es correcto'), d.resultado ? 'bien' : 'mal'];
      case 'ENTREGAR_PREMIO': {
        const partes = ['Premio ' + textoJugada(d.jugada).toLowerCase() + ': ' + nombrePremio(d.premioId)];
        if (d.codigoVale) partes.push(d.codigoVale);
        if (d.extra) partes.push('+ ' + d.extra);
        partes.push('cartón ' + (d.carton == null ? 'sin n.º' : fmtCarton(d.carton)));
        if (d.nombre) partes.push(d.nombre);
        return [partes.join(' · '), 'premio'];
      }
      case 'CERRAR_COMPROBACION':
        return [d.siguiente === 'cerrar' ? 'Partida ' + d.partida + ' cerrada'
          : d.siguiente === 'bingo' ? (d.jugada === 'linea' ? 'Pasamos a BINGO' : 'Seguimos jugando a BINGO')
            : 'Seguimos jugando a LÍNEA', ''];
      case 'EDITAR_PREMIOS': return ['Lista de premios cambiada', ''];
      default: return [r.tipo, ''];
    }
  }

  function pintarRegistro() {
    const ol = $('lista-registro');
    ol.textContent = '';
    if (!sesion) return;
    const ult = sesion.registro.slice(-80).reverse();
    ult.forEach((r) => {
      const [texto, cls] = textoRegistro(r);
      ol.append(h('li', null, h('span', { class: 'hora', text: Number.isFinite(r.t) ? hora(r.t) : '' }),
        h('span', { class: cls, text: texto })));
    });
  }

  // ---------- Acciones principales ----------
  function sacarBola() {
    const p = enCurso();
    if (!p || hayDialogo() || sesion.comprobacion) return;
    if (restanteBola() > 0 || Date.now() < noSacarHasta) return; // doble clic: se ignora sin molestar
    const r = despachar({ tipo: 'SACAR_BOLA', t: Date.now(), rng },
      premiosDelDia ? { anuncio: null } : undefined);
    if (!r) return;
    premiosDelDia = false;
    sonido.ding();
    const bola = $('bola');
    bola.classList.remove('pop');
    void bola.offsetWidth;
    bola.classList.add('pop');
    pintar();
    const v = enCurso();
    if (v && v.bolas.length) voz.cantar(v.bolas[v.bolas.length - 1].n, { alAviso: (t) => avisar(t, 'atencion', 6000) });
  }

  function nuevaPartida() {
    if (!sesion) return;
    if (sesion.comprobacion) { avisar('Primero termina la comprobación', 'error'); return; }
    const vivo = enCurso();
    const empezar = (confirmacion) => {
      voz.parar();
      const anterior = enCurso();
      noSacarHasta = Date.now() + 600;
      // «Premios del día» se mantiene en el proyector hasta la primera bola.
      const r = despachar({ tipo: 'NUEVA_PARTIDA', t: Date.now(), confirmacion }, { anuncio: premiosDelDia ? anuncio : null });
      if (!r) return;
      if (anterior && anterior.bolas.length) descargarRespaldo();
      avisar('Empieza la partida ' + r.sesion.partidas.length + '. ¡Suerte!', 'bien');
      pintar();
    };
    if (vivo && vivo.bolas.length > 0) {
      pedirPalabra({
        titulo: 'La partida ' + vivo.numero + ' está a medias',
        texto: 'Han salido ' + vivo.bolas.length + ' bolas. Si empiezas otra, esta se cierra y no se puede seguir.',
        palabra: 'NUEVA',
        boton: 'Cerrar esta y empezar otra',
      }).then((ok) => { if (ok) empezar(ok); });
    } else {
      empezar(undefined);
    }
  }

  function deshacerBola() {
    const p = enCurso();
    if (!p || !p.bolas.length) { avisar('No hay bolas que deshacer', 'error'); return; }
    if (sesion.comprobacion) { avisar('Primero termina la comprobación', 'error'); return; }
    const n = p.bolas[p.bolas.length - 1].n;
    pedirPalabra({
      titulo: 'Deshacer la bola ' + n,
      texto: 'Solo si se ha sacado sin querer. Quedará anotado en el registro.',
      palabra: 'DESHACER',
      boton: 'Deshacer la bola ' + n,
    }).then((ok) => {
      if (ok) voz.parar();
      if (ok && despachar({ tipo: 'DESHACER_BOLA', t: Date.now(), confirmacion: ok })) {
        avisar('Bola ' + n + ' deshecha', 'atencion');
      }
    });
  }

  function borrarSesion() {
    if (!sesion) return;
    pedirPalabra({
      titulo: 'Borrar sesión y empezar de cero',
      texto: 'Se descargará un respaldo y la sesión se guardará archivada en este navegador (no se pierde). '
        + 'La pantalla quedará vacía para empezar otra (por ejemplo, pasar del ensayo al bingo de verdad).',
      palabra: 'BORRAR',
      boton: 'Archivar y empezar de cero',
    }).then((ok) => {
      if (!ok) return;
      if (bloqueada) { avisar('Hay otra ventana de control abierta: no se ha borrado nada', 'error'); return; }
      const descargado = descargarRespaldo();
      if (!descargado && !almacen) {
        avisar('No se ha podido descargar el respaldo y el navegador no guarda: no se ha borrado nada', 'error', 7000);
        return;
      }
      if (almacen) {
        let snap = null;
        try { snap = almacen.archivarYEmpezar(ok); } catch (e) { snap = null; }
        if (!snap && almacen.cargar()) {
          avisar('No se ha podido archivar la sesión: no se ha borrado nada', 'error');
          return;
        }
      }
      document.querySelectorAll('dialog[open]').forEach((d) => d.close());
      sesion = null;
      anuncio = null;
      premiosDelDia = false;
      comp = null;
      guardado = { ok: !!almacen, t: null };
      enviar();
      pintar();
      elegirModo();
    });
  }

  function alternarPremiosDelDia() {
    if (!sesion || sesion.comprobacion) return;
    premiosDelDia = !premiosDelDia;
    anuncio = premiosDelDia ? { tipo: 'premios-del-dia', jugada: null, carton: null, premio: null } : null;
    enviar();
    pintar();
  }

  // ---------- Diálogo: elegir modo ----------
  function elegirModo() {
    const d = $('dlg-modo');
    if (!d.open) d.showModal();
  }
  function crear(modo) {
    if (bloqueada) { avisar('Hay otra ventana de control abierta: no se ha creado nada', 'error'); return; }
    sesion = B.crearSesion({ modo, ahora: Date.now() });
    guardar();
    $('dlg-modo').close();
    anuncio = null;
    enviar();
    pintar();
    avisar(modo === 'ensayo' ? 'Modo ENSAYO: nada de esto cuenta' : 'Sesión del bingo de verdad creada', 'bien');
  }
  $('modo-real').addEventListener('click', () => crear('real'));
  $('modo-ensayo').addEventListener('click', () => crear('ensayo'));
  $('dlg-modo').addEventListener('cancel', (e) => e.preventDefault());
  $('dlg-modo').addEventListener('close', () => {
    setTimeout(() => { if (!sesion) elegirModo(); }, 0);
  });

  // ---------- Diálogo: confirmar escribiendo una palabra ----------
  let resolverPalabra = null;
  function pedirPalabra({ titulo, texto, palabra, boton }) {
    const d = $('dlg-palabra');
    $('palabra-titulo').textContent = titulo;
    $('palabra-texto').textContent = texto;
    $('palabra-objetivo').textContent = palabra;
    const inp = $('palabra-input');
    inp.value = '';
    inp.dataset.palabra = palabra;
    $('palabra-ok').textContent = boton;
    $('palabra-ok').disabled = true;
    if (d.open) d.close();
    d.showModal();
    inp.focus();
    return new Promise((res) => { resolverPalabra = res; });
  }
  function palabraEscrita() {
    const inp = $('palabra-input');
    return inp.value.trim().toUpperCase() === inp.dataset.palabra ? inp.dataset.palabra : null;
  }
  function terminarPalabra(valor) {
    const res = resolverPalabra;
    resolverPalabra = null;
    if ($('dlg-palabra').open) $('dlg-palabra').close();
    if (res) res(valor);
  }
  $('palabra-input').addEventListener('input', () => { $('palabra-ok').disabled = !palabraEscrita(); });
  $('palabra-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (palabraEscrita()) terminarPalabra(palabraEscrita()); }
  });
  $('palabra-ok').addEventListener('click', () => { const p = palabraEscrita(); if (p) terminarPalabra(p); });
  $('palabra-cancelar').addEventListener('click', () => terminarPalabra(null));
  $('dlg-palabra').addEventListener('cancel', (e) => { e.preventDefault(); terminarPalabra(null); });
  $('dlg-palabra').addEventListener('close', () => { if (resolverPalabra) terminarPalabra(null); });
  // Al cerrarse cualquier diálogo, los avisos vuelven a la página.
  document.querySelectorAll('dialog').forEach((d) => d.addEventListener('close', () => {
    if ($('avisos').parentNode === d) document.body.append($('avisos'));
  }));

  // ---------- Diálogo: comprobación ----------
  function abrirComprobacion(jugada) {
    const p = enCurso();
    if (!p || hayDialogo()) return;
    if (sesion.comprobacion) { mostrarComprobacion(); return; }
    if (p.fase !== jugada) {
      avisar('Ahora se juega a ' + textoJugada(p.fase) + ', no a ' + textoJugada(jugada), 'error');
      return;
    }
    premiosDelDia = false;
    const r = despachar({ tipo: 'ABRIR_COMPROBACION', t: Date.now(), jugada },
      { anuncio: { tipo: 'comprobando', jugada, carton: null, premio: null } });
    if (!r) return;
    comp = { paso: 'entrada' };
    mostrarComprobacion();
  }

  // Ganadores ya premiados en la comprobación abierta, y aciertos pendientes de premio.
  function cuentasComprobacion() {
    const c = sesion.comprobacion;
    const p = partida();
    const correctas = c.intentos.filter((i) => i.resultado);
    const premiados = p ? p.ganadores.filter((g) => g.t >= c.abierta && g.jugada === c.jugada) : [];
    return { correctas, premiados, pendientes: correctas.length - premiados.length };
  }

  // Tras recargar la página, se reconstruye el paso de la comprobación a partir de la sesión guardada.
  function reconstruirPaso() {
    const c = sesion.comprobacion;
    const { correctas, pendientes } = cuentasComprobacion();
    if (pendientes > 0) {
      const ult = correctas[correctas.length - 1];
      return { paso: 'premio', carton: ult.carton, premio: nuevoPremio(c.jugada) };
    }
    if (c.intentos.length) return { paso: 'resultado', ultimo: null };
    return { paso: 'entrada' };
  }

  // Premios que salen como botones grandes; el resto va en «Otro premio» (mismo criterio que premios.js).
  const PRINCIPALES = { linea: ['toalla', 'vino'], bingo: ['vale-cena'] };

  function nuevoPremio(jugada) {
    return { mayor: null, premioId: null, codigo: '', extra: '', nombre: '', jugada };
  }

  let pasoMostrado = null;
  const mensajeRecien = () => !!(compMensaje && Date.now() - compMensaje.t < 300);
  function mostrarComprobacion() {
    if (!sesion || !sesion.comprobacion) return;
    if (!comp) comp = reconstruirPaso();
    const d = $('dlg-comp');
    // Bloqueo antidoble clic solo al abrir o al cambiar de paso (no en cada repintado).
    if (!d.open || pasoMostrado !== comp) {
      compBloqueadaHasta = Date.now() + 450;
      if (pasoMostrado !== comp && pasoMostrado !== null && !mensajeRecien()) compMensaje = null;
      pasoMostrado = comp;
    }
    pintarComprobacion();
    if (!d.open) d.showModal();
    const f = d.querySelector('[data-foco]');
    if (f) f.focus();
    else if (document.activeElement && d.contains(document.activeElement)) document.activeElement.blur();
  }
  $('dlg-comp').addEventListener('cancel', (e) => e.preventDefault()); // Esc no cierra: hay que decidir
  // Chrome puede cerrar el diálogo con un segundo Esc sin pasar por 'cancel': si la comprobación sigue
  // abierta en la sesión, se vuelve a mostrar (si no, el bombo quedaría bloqueado sin forma de seguir).
  // Se reabre tal cual, sin repintar, para no perder lo que ya se había escrito.
  $('dlg-comp').addEventListener('close', () => {
    setTimeout(() => {
      const d = $('dlg-comp');
      if (d.open) return;
      if (sesion && sesion.comprobacion) {
        if (comp && d.querySelector('#comp-contenido').childNodes.length) d.showModal();
        else mostrarComprobacion();
      } else {
        voz.detener();
        camara.parar();
        compMensaje = null;
        pasoMostrado = null;
      }
    }, 0);
  });

  function cabeceraComp(jugada, titulo) {
    return h('div', { class: 'comp-cab' },
      h('span', { class: 'etq ' + jugada, text: textoJugada(jugada) }),
      h('h2', { text: titulo }),
      h('span', { class: 'bloq', text: '🔒 Bombo parado' }));
  }

  // Un doble clic no debe pulsar también el botón que aparece en el mismo sitio en el paso siguiente.
  let compBloqueadaHasta = 0;
  $('dlg-comp').addEventListener('click', (e) => {
    if (Date.now() < compBloqueadaHasta) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  function pintarComprobacion() {
    const caja = $('comp-contenido');
    botonesMic.length = 0;
    voz.detener(); // los campos se vuelven a crear: el dictado en marcha ya no tendría dónde escribir
    caja.textContent = '';
    const jugada = sesion.comprobacion.jugada;
    if (comp.paso === 'entrada') caja.append(pasoEntrada(jugada));
    else if (comp.paso === 'premio') caja.append(pasoPremio(jugada));
    else caja.append(pasoResultado(jugada));
    caja.append(h('p', { id: 'comp-mensaje', class: 'comp-mensaje', role: 'alert' }));
    pintarMensajeComp();
  }

  // Línea de avisos dentro del diálogo (errores del núcleo, «Elige un premio», «Quedan 2: Vino»…).
  // Se mantiene hasta el siguiente cambio de paso.
  function pintarMensajeComp() {
    const el = document.getElementById('comp-mensaje');
    if (!el) return;
    el.textContent = compMensaje ? compMensaje.texto : '';
    el.className = 'comp-mensaje' + (compMensaje ? ' ' + (compMensaje.tipo || '') : '');
    el.hidden = !compMensaje;
  }

  // 🎤 junto al campo de números: pulsar = empezar a dictar, volver a pulsar = parar. Lo dictado se escribe
  // en el campo (y dispara el «input» normal: chips y validación); el operador lo revisa antes de comprobar.
  const botonesMic = [];
  function pintarMic(m) {
    const motivo = voz.motivoNoDisponible();
    m.btn.disabled = !!motivo;
    m.nota.hidden = !motivo;
    m.nota.textContent = motivo === 'api' ? 'Dictado no disponible en este navegador: usa el teclado' : 'Sin internet: usa el teclado';
    m.btn.title = motivo ? m.nota.textContent : 'Dictar los números';
    if (motivo && m.parar) m.parar();
  }
  const refrescarMics = () => botonesMic.forEach(pintarMic);
  window.addEventListener('online', refrescarMics);
  window.addEventListener('offline', refrescarMics);

  function botonDictado(inp) {
    const btn = h('button', { class: 'btn-mic', type: 'button', text: '🎤', 'aria-label': 'Dictar los números', 'aria-pressed': 'false' });
    const nota = h('span', { class: 'voz-sin', hidden: true });
    const m = { btn, nota, parar: null };
    let escuchando = false;
    const estado = (v) => { escuchando = v; btn.classList.toggle('on', v); btn.setAttribute('aria-pressed', String(v)); };
    m.parar = () => { if (escuchando) { voz.detener(); estado(false); } };
    btn.addEventListener('click', () => {
      if (escuchando) { voz.terminar(); estado(false); return; }
      const base = inp.value.trim();
      estado(true);
      voz.dictar({
        alTexto: (t) => { inp.value = (base ? base + ' ' : '') + t; inp.dispatchEvent(new Event('input', { bubbles: true })); },
        alError: (msg) => { avisar(msg, 'atencion', 6000); },
        alFin: () => estado(false),
      });
    });
    botonesMic.push(m);
    pintarMic(m);
    return h('div', { class: 'voz-caja' }, btn, nota);
  }

  // 📷 (una por comprobación, no por campo): lee el cartón con la webcam y rellena los campos; los chips y la
  // validación son los de siempre y el operador confirma. Si no se lee: «No se ha podido leer. Escríbelo».
  function botonCamara(jugada, inputs, salidas) {
    if (!camara.activa() || !camara.hayApi()) return h('div');
    const nota = h('span', { class: 'cam-nota', role: 'status' });
    const btn = h('button', { class: 'btn-mic btn-cam', type: 'button', text: '📷', title: 'Leer el cartón con la cámara (experimental)',
      'aria-label': 'Leer el cartón con la cámara' });
    btn.addEventListener('click', () => {
      nota.textContent = '';
      nota.className = 'cam-nota';
      camara.abrir({
        alLeer: (filas) => {
          let elegidas = filas;
          let texto = '📷 Leído con la cámara: comprueba que coincide con el cartón.';
          if (inputs.length === 1) {
            // Línea: se pone la fila del cartón con más números salidos (normalmente la que ha cantado).
            const salidosEn = (f) => f.filter((n) => salidas.has(n)).length;
            let mejor = 0;
            filas.forEach((f, i) => { if (salidosEn(f) > salidosEn(filas[mejor])) mejor = i; });
            elegidas = [filas[mejor]];
            texto = '📷 Leído con la cámara (fila ' + (mejor + 1) + ' del cartón): comprueba que es la de la línea.';
          }
          elegidas.forEach((f, i) => {
            if (!inputs[i]) return;
            inputs[i].value = f.join(' ');
            inputs[i].dispatchEvent(new Event('input', { bubbles: true }));
          });
          nota.textContent = texto;
          nota.className = 'cam-nota bien';
          if (inputs[0]) inputs[0].focus();
        },
        alFallo: (msg) => {
          nota.textContent = msg;
          nota.className = 'cam-nota mal';
        },
      });
    });
    return h('div', { class: 'cam-caja' }, btn, nota);
  }

  function pasoEntrada(jugada) {
    const nFilas = jugada === 'bingo' ? 3 : 1;
    const salidas = B.bolasSalidas(partida());
    const frag = document.createDocumentFragment();
    frag.append(cabeceraComp(jugada, '¡' + textoJugada(jugada) + '! Comprobando cartón'));
    frag.append(h('p', { class: 'nota', text: nFilas === 1
      ? 'Escribe los 5 números de la línea, separados por espacios. Verde = ha salido; rojo = no ha salido.'
      : 'Escribe las 3 filas del cartón (5 números cada una). Verde = ha salido; rojo = no ha salido.' }));

    const rejilla = h('div', { class: 'comp-rejilla' });
    const inpCarton = h('input', { id: 'c-carton', inputmode: 'numeric', autocomplete: 'off', placeholder: 'p. ej. 1127', 'data-foco': true });
    const inputs = [];
    rejilla.append(h('label', { class: 'campo' }, 'N.º de cartón', inpCarton), botonCamara(jugada, inputs, salidas));
    const salidasFila = [];
    for (let i = 0; i < nFilas; i++) {
      const inp = h('input', { autocomplete: 'off', spellcheck: 'false', placeholder: '12 25 49 71 81', 'data-fila': i });
      const fb = h('div');
      inputs.push(inp);
      salidasFila.push(fb);
      rejilla.append(h('label', { class: 'campo' }, nFilas === 1 ? 'Números de la línea' : 'Fila ' + (i + 1),
        h('div', { class: 'voz-fila' }, inp, botonDictado(inp))), fb);
    }
    frag.append(rejilla);
    const veredicto = h('div', { class: 'veredicto', hidden: true });
    frag.append(veredicto);

    const btnOk = h('button', { class: 'btn-grande verde', type: 'button', disabled: true, text: '✅ Correcta → entregar premio' });
    const btnNo = h('button', { class: 'btn-grande rojo', type: 'button', text: '❌ No es correcta' });
    const intentos = sesion.comprobacion.intentos.length;
    const btnCancelar = intentos === 0
      ? h('button', { class: 'enlace', type: 'button', text: 'Se ha pulsado sin querer / nadie ha cantado → seguir jugando' })
      : h('button', { class: 'enlace', type: 'button', text: 'Volver sin comprobar este cartón' });
    frag.append(h('div', { class: 'comp-pie' }, btnCancelar, h('div', { class: 'derecha' }, btnNo, btnOk)));

    function evaluar() {
      const filas = inputs.map((inp) => B.parsearNumeros(inp.value));
      const res = filas.map((f) => B.validarFila(f.numeros, salidas));
      filas.forEach((f, i) => {
        const fb = salidasFila[i];
        fb.textContent = '';
        const chips = h('div', { class: 'chips' });
        res[i].porNumero.forEach((x) => chips.append(h('span', { class: 'chip ' + (x.salio ? 'si' : 'no'), text: x.n })));
        f.noEntendido.forEach((w) => chips.append(h('span', { class: 'chip raro', text: w })));
        fb.append(chips);
        const problemas = h('ul', { class: 'problemas' });
        if (f.numeros.length || f.noEntendido.length) {
          res[i].forma.forEach((m) => problemas.append(h('li', {
            text: m === 'Debe tener 5 números' ? m + ' (hay ' + f.numeros.length + ')' : m })));
          const faltan = res[i].porNumero.filter((x) => !x.salio).map((x) => x.n);
          if (faltan.length) problemas.append(h('li', { text: 'No han salido: ' + faltan.join(', ') }));
          if (f.noEntendido.length) problemas.append(h('li', { class: 'raro', text: 'No entiendo: ' + f.noEntendido.join(', ') }));
          if (res[i].valida && !f.noEntendido.length) fb.append(h('div', { class: 'fila-ok', text: '✔ Fila bien: los 5 han salido' }));
        }
        if (problemas.children.length) fb.append(problemas);
      });
      const vb = nFilas === 1 ? null : B.validarBingo(filas.map((f) => f.numeros), salidas);
      const valida = nFilas === 1 ? res[0].valida : vb.valido;
      if (vb && vb.mensajes.length && filas.some((f) => f.numeros.length)) {
        const ul = h('ul', { class: 'problemas' });
        vb.mensajes.forEach((m) => ul.append(h('li', { text: m })));
        salidasFila[salidasFila.length - 1].append(ul);
      }
      const limpio = filas.every((f) => !f.noEntendido.length);
      btnOk.disabled = !(valida && limpio);
      return { filas: filas.map((f) => f.numeros), resultados: res.map((r) => r.porNumero), valida: valida && limpio };
    }

    function comprobar() {
      const e = evaluar();
      veredicto.hidden = false;
      veredicto.className = 'veredicto ' + (e.valida ? 'bien' : 'mal');
      veredicto.textContent = e.valida
        ? '✔ Todo correcto. Si los números son los del cartón, pulsa «Correcta».'
        : '✘ No vale: mira los números en rojo y los errores de arriba.';
    }

    inputs.forEach((inp) => inp.addEventListener('input', () => { veredicto.hidden = true; evaluar(); }));
    inpCarton.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inputs[0].focus(); } });
    inputs.forEach((inp, i) => inp.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (i < inputs.length - 1) inputs[i + 1].focus();
      else comprobar();
    }));

    function registrar(resultado) {
      const e = evaluar();
      if (resultado && !e.valida) return;
      const carton = leerCarton(inpCarton.value);
      const filas = e.filas;
      const r = despachar({ tipo: 'REGISTRAR_COMPROBACION', t: Date.now(), carton, filas, resultado }, {
        anuncio: { tipo: resultado ? 'correcta' : 'incorrecta', jugada, carton, premio: null, filas, resultados: e.resultados },
      });
      if (!r) return;
      comp = resultado
        ? { paso: 'premio', carton, premio: nuevoPremio(jugada) }
        : { paso: 'resultado', ultimo: { ok: false, carton } };
      mostrarComprobacion();
    }
    btnOk.addEventListener('click', () => { if (!btnOk.disabled) registrar(true); });
    btnNo.addEventListener('click', () => registrar(false));
    btnCancelar.addEventListener('click', () => {
      if (intentos === 0) cerrarComprobacion(partida().fase);
      else { comp = { paso: 'resultado', ultimo: null }; mostrarComprobacion(); }
    });
    return frag;
  }

  function pasoPremio(jugada) {
    const pr = comp.premio;
    const frag = document.createDocumentFragment();
    const cart = comp.carton == null ? '' : ' · cartón ' + fmtCarton(comp.carton);
    frag.append(cabeceraComp(jugada, '✅ ' + (jugada === 'bingo' ? '¡BINGO!' : '¡LÍNEA CORRECTA!') + cart));

    if (pr.mayor === null) {
      frag.append(h('p', { style: 'font-size:28px;font-weight:800;text-align:center;margin:24px 0 8px', text: '¿El ganador o la ganadora es mayor de 18?' }));
      const si = h('button', { class: 'btn-grande azul', type: 'button', style: 'min-width:220px;min-height:110px;font-size:34px', text: 'Sí' });
      const no = h('button', { class: 'btn-grande naranja', type: 'button', style: 'min-width:220px;min-height:110px;font-size:34px', text: 'No' });
      si.addEventListener('click', () => elegirEdad(true));
      no.addEventListener('click', () => elegirEdad(false));
      frag.append(h('div', { class: 'fila-botones grande' }, si, no));
      return frag;
    }

    const todas = B.sugerencias(jugada, pr.mayor, sesion.premios);
    const sug = todas.filter((p) => PRINCIPALES[jugada].includes(p.id));
    const otros = todas.filter((p) => !PRINCIPALES[jugada].includes(p.id)).concat(sesion.premios
      .filter((p) => !todas.some((s) => s.id === p.id) && (pr.mayor || !p.soloMayores))
      .map((p) => Object.assign({}, p, { agotado: p.entregados >= p.cantidad })));
    const boton = (p, pequeno) => {
      const quedan = p.cantidad - p.entregados;
      const b = h('button', {
        type: 'button',
        class: 'btn-premio' + (pequeno ? ' pequeno' : '') + (p.agotado ? ' agotado' : '') + (pr.premioId === p.id ? ' elegido' : ''),
      }, p.nombre, h('small', { text: p.agotado ? 'AGOTADO' : 'quedan ' + quedan }));
      b.addEventListener('click', () => {
        pr.premioId = p.id;
        if (p.esVale && !pr.codigo) pr.codigo = B.siguienteCodigoVale(sesion) || '';
        pintarComprobacion();
      });
      return b;
    };
    frag.append(h('div', { class: 'sub', text: 'Premio sugerido' + (pr.mayor ? '' : ' (menor de edad)') }));
    if (sug.length) frag.append(h('div', { class: 'premios-botones' }, sug.map((p) => boton(p, false))));
    else frag.append(h('p', { class: 'nota', text: 'No hay premio sugerido en la lista: elige otro.' }));
    if (otros.length) {
      frag.append(h('div', { class: 'sub', text: 'Otro premio' }));
      frag.append(h('div', { class: 'premios-botones' }, otros.map((p) => boton(p, true))));
    }

    const elegido = sesion.premios.find((p) => p.id === pr.premioId);
    const campos = h('div', { class: 'campos-premio' });
    const campo = (etq, clave, ph) => {
      const inp = h('input', { autocomplete: 'off', placeholder: ph || '', value: pr[clave] });
      inp.addEventListener('input', () => { pr[clave] = inp.value; });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); entregar(); } });
      campos.append(h('label', { class: 'campo' }, etq, inp));
      return inp;
    };
    if (elegido && elegido.esVale) campo('Código del vale', 'codigo', 'BN26-01');
    campo('Premio extra (opcional)', 'extra', 'p. ej. Cóctel del bar');
    campos.append(h('p', { class: 'nota', text: 'Se verá en pantalla y en los móviles' }));
    campo('Nombre o n.º de socio (opcional)', 'nombre', '');
    frag.append(campos);

    const btnEntregar = h('button', { class: 'btn-grande verde', type: 'button', disabled: !elegido,
      text: elegido ? '🎁 Entregar: ' + elegido.nombre : 'Elige un premio' });
    btnEntregar.addEventListener('click', entregar);
    const volver = h('button', { class: 'enlace', type: 'button', text: '← Cambiar la respuesta de la edad' });
    volver.addEventListener('click', () => { pr.mayor = null; pr.premioId = null; pr.codigo = ''; pintarComprobacion(); });
    frag.append(h('div', { class: 'comp-pie' }, volver, h('div', { class: 'derecha' }, btnEntregar)));

    function entregar() {
      const p = sesion.premios.find((x) => x.id === pr.premioId);
      if (!p) { avisar('Elige un premio', 'error'); return; }
      const t = Date.now();
      const ganador = {
        jugada, carton: comp.carton, nombre: pr.nombre.trim() || null, premioId: p.id,
        codigoVale: p.esVale ? (pr.codigo.trim() || null) : null, extra: pr.extra.trim() || null, t,
      };
      const r = despachar({ tipo: 'ENTREGAR_PREMIO', t, ganador });
      if (!r) return;
      const g = B.partidaActual(sesion).ganadores.slice(-1)[0];
      const premio = { id: p.id, nombre: p.nombre, extra: g.extra, codigoVale: g.codigoVale, ganador: g.nombre };
      anuncio = { tipo: 'premio', jugada, carton: comp.carton, premio };
      enviar();
      comp = { paso: 'resultado', ultimo: { ok: true, carton: comp.carton, premio } };
      mostrarComprobacion();
    }
    return frag;
  }

  function elegirEdad(mayor) {
    const pr = comp.premio;
    pr.mayor = mayor;
    pr.premioId = null;
    pr.codigo = '';
    // En el bingo el vale de cena viene ya elegido (se puede cambiar).
    if (pr.jugada === 'bingo') {
      const s = B.sugerencias('bingo', mayor, sesion.premios)
        .find((p) => PRINCIPALES.bingo.includes(p.id) && !p.agotado);
      if (s) {
        pr.premioId = s.id;
        if (s.esVale) pr.codigo = B.siguienteCodigoVale(sesion) || '';
      }
    }
    pintarComprobacion();
  }

  function pasoResultado(jugada) {
    const frag = document.createDocumentFragment();
    const { premiados } = cuentasComprobacion();
    frag.append(cabeceraComp(jugada, '¿Y ahora?'));
    const u = comp.ultimo;
    if (u) {
      const cart = u.carton == null ? 'El cartón' : 'El cartón ' + fmtCarton(u.carton);
      if (u.ok) {
        const extra = [u.premio.codigoVale, u.premio.extra ? '+ ' + u.premio.extra : null].filter(Boolean).join(' · ');
        frag.append(h('div', { class: 'resultado bien', text: '🎁 ' + cart + ' se lleva: ' + u.premio.nombre + (extra ? ' (' + extra + ')' : '') }));
      } else {
        frag.append(h('div', { class: 'resultado mal', text: '❌ ' + cart + ' no es correcto.' }));
      }
    }
    if (premiados.length) {
      frag.append(h('div', { class: 'sub', text: 'Premiados en esta ' + (jugada === 'bingo' ? 'jugada de bingo' : 'línea') }));
      frag.append(h('ol', { class: 'ganadores-comp' }, premiados.map((g) => h('li', {
        text: (g.carton == null ? 'Cartón sin n.º' : 'Cartón ' + fmtCarton(g.carton)) + ' — ' + nombrePremio(g.premioId)
          + (g.codigoVale ? ' ' + g.codigoVale : '') + (g.extra ? ' + ' + g.extra : '') + (g.nombre ? ' (' + g.nombre + ')' : ''),
      }))));
    }
    const otro = h('button', { class: 'btn-grande gris', type: 'button', text: '🔎 Comprobar otro cartón' });
    otro.append(h('small', { text: 'si han cantado a la vez' }));
    otro.addEventListener('click', () => {
      comp = { paso: 'entrada' };
      anuncio = { tipo: 'comprobando', jugada, carton: null, premio: null };
      enviar();
      mostrarComprobacion();
    });
    const sig = h('div', { class: 'siguiente' }, otro);
    // Sin foco automático: un Intro o un espacio sueltos no deben elegir por nadie.
    const opcion = (texto, sub, clase, siguiente) => {
      const b = h('button', { class: 'btn-grande ' + clase, type: 'button' }, texto, h('small', { text: sub }));
      b.addEventListener('click', () => cerrarComprobacion(siguiente));
      sig.append(b);
    };
    if (jugada === 'linea') {
      if (premiados.length) {
        opcion('▶ Otra línea', 'se sigue jugando a línea', 'verde', 'linea');
        opcion('▶ Pasamos a BINGO', 'ya no hay más líneas', 'rojo', 'bingo');
      } else {
        opcion('▶ Seguir jugando', 'a LÍNEA', 'azul', 'linea');
      }
    } else if (premiados.length) {
      opcion('🏁 Cerrar partida', 'se guarda y se descarga un respaldo', 'azul', 'cerrar');
    } else {
      opcion('▶ Seguir jugando', 'a BINGO', 'azul', 'bingo');
    }
    frag.append(sig);
    return frag;
  }

  function cerrarComprobacion(siguiente) {
    const p = partida();
    const r = despachar({ tipo: 'CERRAR_COMPROBACION', t: Date.now(), siguiente }, { anuncio: null });
    if (!r) return;
    comp = null;
    $('dlg-comp').close();
    if (siguiente === 'cerrar') {
      descargarRespaldo();
      avisar('Partida ' + p.numero + ' cerrada. Se ha descargado un respaldo.', 'bien', 5000);
    } else if (siguiente === 'bingo' && p.fase === 'linea') {
      avisar('¡Pasamos a BINGO!', 'bien');
    }
    pintar();
  }

  // ---------- Diálogo: editar premios ----------
  function abrirPremios() {
    if (!sesion) return;
    const tb = $('premios-filas');
    tb.textContent = '';
    sesion.premios.forEach((p) => tb.append(filaPremio(p)));
    $('premios-error').textContent = '';
    $('dlg-premios').showModal();
  }
  function filaPremio(p) {
    const tr = h('tr', { 'data-id': p.id });
    const quitar = h('button', { class: 'btn-sec', type: 'button', text: 'Quitar',
      disabled: p.entregados > 0, title: p.entregados > 0 ? 'Ya se ha entregado alguno: pon la cantidad a 0' : null });
    quitar.addEventListener('click', () => tr.remove());
    tr.append(
      h('td', null, h('input', { type: 'text', class: 'p-nombre', value: p.nombre })),
      h('td', null, h('input', { type: 'number', class: 'p-cantidad', min: 0, step: 1, value: p.cantidad })),
      h('td', { class: 'num', text: p.entregados }),
      h('td', null, h('input', { type: 'checkbox', class: 'p-mayores', checked: p.soloMayores })),
      h('td', null, h('input', { type: 'checkbox', class: 'p-vale', checked: p.esVale })),
      h('td', null, quitar));
    return tr;
  }
  $('premios-anadir').addEventListener('click', () => {
    const id = 'premio-' + Date.now().toString(36);
    const tr = filaPremio({ id, nombre: '', cantidad: 1, entregados: 0, soloMayores: false, esVale: false });
    $('premios-filas').append(tr);
    tr.querySelector('.p-nombre').focus();
  });
  $('premios-cancelar').addEventListener('click', () => $('dlg-premios').close());
  $('premios-guardar').addEventListener('click', () => {
    const premios = [...$('premios-filas').querySelectorAll('tr')].map((tr) => ({
      id: tr.dataset.id,
      nombre: tr.querySelector('.p-nombre').value,
      cantidad: Number(tr.querySelector('.p-cantidad').value === '' ? NaN : tr.querySelector('.p-cantidad').value),
      soloMayores: tr.querySelector('.p-mayores').checked,
      esVale: tr.querySelector('.p-vale').checked,
    }));
    const r = B.aplicar(sesion, { tipo: 'EDITAR_PREMIOS', t: Date.now(), premios });
    if (r.error) { $('premios-error').textContent = r.error; return; }
    despachar({ tipo: 'EDITAR_PREMIOS', t: Date.now(), premios });
    $('dlg-premios').close();
    avisar('Premios guardados', 'bien');
  });

  // ---------- Menú ----------
  function abrirMenu() {
    if (!sesion) return;
    const comprobando = !!sesion.comprobacion;
    const vivo = enCurso();
    $('m-nueva').disabled = comprobando;
    $('m-deshacer').disabled = comprobando || !vivo || !vivo.bolas.length;
    $('m-sonido').textContent = sonido.activo() ? '🔔 Sonido de bola: activado' : '🔕 Sonido de bola: apagado';
    $('m-nieve').textContent = textoNieve();
    $('m-voz').textContent = textoVoz();
    $('m-camara').hidden = !camara.hayApi();
    $('m-camara').textContent = textoCamara();
    $('dlg-menu').showModal();
  }
  const delMenu = (fn) => () => { $('dlg-menu').close(); fn(); };
  $('m-nueva').addEventListener('click', delMenu(nuevaPartida));
  $('m-deshacer').addEventListener('click', delMenu(deshacerBola));
  $('m-respaldo').addEventListener('click', delMenu(descargarRespaldo));
  $('m-csv').addEventListener('click', delMenu(exportarCSV));
  $('m-imprimir').addEventListener('click', delMenu(imprimirInforme));
  $('m-borrar').addEventListener('click', delMenu(borrarSesion));
  $('m-cerrar').addEventListener('click', () => $('dlg-menu').close());
  // Nieve del proyector: se guarda en el navegador y el proyector la lee (evento «storage» y cada estado).
  const CLAVE_NIEVE = 'cnp-bingo-nieve';
  const hayNieve = () => { try { return localStorage.getItem(CLAVE_NIEVE) !== '0'; } catch (e) { return true; } };
  const textoNieve = () => (hayNieve() ? '❄️ Nieve en el proyector: sí' : '❄️ Nieve en el proyector: no');
  $('m-nieve').addEventListener('click', () => {
    try { localStorage.setItem(CLAVE_NIEVE, hayNieve() ? '0' : '1'); } catch (e) { avisar('Este navegador no deja guardar la opción', 'error'); }
    $('m-nieve').textContent = textoNieve();
    enviar();
  });
  const textoCamara = () => (camara.activa() ? '📷 Cámara (experimental): activada' : '📷 Cámara (experimental): apagada');
  $('m-camara').addEventListener('click', () => {
    camara.alternar();
    $('m-camara').textContent = textoCamara();
    if (sesion && sesion.comprobacion && comp && comp.paso === 'entrada') {
      avisar('El botón 📷 aparece en la próxima comprobación', 'atencion', 4000);
    }
  });
  const textoVoz = () => (voz.activo() ? '🗣️ Voz que canta: activada' : '🗣️ Voz que canta: apagada');
  $('m-voz').addEventListener('click', () => { voz.alternar(); $('m-voz').textContent = textoVoz(); });
  $('m-sonido').addEventListener('click', () => {
    const on = sonido.alternar();
    $('m-sonido').textContent = on ? '🔔 Sonido de bola: activado' : '🔕 Sonido de bola: apagado';
  });

  // ---------- Móviles (espejo en Supabase) y QR ----------
  const TEXTO_MOVILES = {
    'no-disponible': 'Móviles: no disponible',
    desconectado: 'Móviles: desconectado',
    conectando: 'Móviles: conectando…',
    conectado: 'Móviles: conectado',
    'sin-conexion': 'Móviles: sin conexión',
    'sin-permiso': 'Móviles: sin permiso',
  };
  function pintarMoviles() {
    const e = espejo.estado();
    const b = $('estado-moviles');
    b.textContent = '📱 ' + (TEXTO_MOVILES[e] || 'Móviles: …');
    b.className = 'estado-moviles' + (e === 'conectado' ? ' conectado' : e === 'sin-conexion' || e === 'sin-permiso' ? ' mal' : '');
    if (!$('dlg-moviles').open) return;
    const conSesion = e === 'conectado' || e === 'conectando' || e === 'sin-conexion' || e === 'sin-permiso';
    $('moviles-estado').textContent = e === 'no-disponible'
      ? 'El espejo no está disponible en este ordenador (no se ha cargado la librería). El bingo funciona igual.'
      : e === 'sin-permiso' ? 'Este usuario no tiene permiso para publicar.'
        : e === 'sin-conexion' ? 'Sin conexión: se reintenta solo cada 10 segundos. El bingo sigue igual.'
          : e === 'conectado' ? '✔ Conectado: los móviles ven la partida.'
            : e === 'conectando' ? 'Conectando…' : 'Desconectado: escribe el correo y la contraseña del operador.';
    $('moviles-entrar').hidden = conSesion && e !== 'sin-permiso';
    $('moviles-ok').hidden = conSesion && e !== 'sin-permiso';
    $('moviles-salir').hidden = !conSesion;
    $('moviles-ok').disabled = e === 'no-disponible';
  }
  espejo.alCambiarEstado(() => {
    pintarMoviles();
    if (espejo.estado() === 'sin-permiso') avisar('Este usuario no tiene permiso para publicar', 'error', 7000);
  });
  function abrirMoviles() {
    $('moviles-error').textContent = '';
    $('moviles-clave').value = '';
    $('dlg-moviles').showModal();
    pintarMoviles();
    if (!$('moviles-entrar').hidden) $('moviles-email').focus();
  }
  $('moviles-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = $('moviles-ok');
    if (btn.disabled) return;
    btn.disabled = true;
    $('moviles-error').textContent = '';
    const r = await espejo.entrar($('moviles-email').value, $('moviles-clave').value);
    $('moviles-clave').value = ''; // la contraseña no se queda en ningún sitio
    btn.disabled = false;
    if (!r.ok) $('moviles-error').textContent = r.error;
    pintarMoviles();
  });
  $('moviles-salir').addEventListener('click', async () => { await espejo.salir(); pintarMoviles(); });
  $('moviles-cerrar').addEventListener('click', () => $('dlg-moviles').close());
  $('dlg-moviles').addEventListener('close', () => { $('moviles-clave').value = ''; }); // también con Esc
  // Versión en marcha (de precache.js) y aviso de versión nueva: nunca se recarga solo.
  const pre = window.CNP_PRECACHE;
  if (pre) $('m-version').textContent = 'Versión v' + pre.VERSION + ' · ' + pre.HUELLA;
  window.addEventListener('cnp-version-nueva', () => {
    avisar('Hay una versión nueva. Recarga cuando no haya una partida en juego.', 'atencion', 30000);
  });
  // «Instalar en este ordenador»: solo aparece cuando el navegador lo permite (js/registro-sw.js).
  const inst = window.CNP_INSTALAR;
  if (inst) {
    const pintarInstalar = () => { $('m-instalar').hidden = !inst.disponible(); };
    inst.alCambiar(pintarInstalar);
    pintarInstalar();
    $('m-instalar').addEventListener('click', delMenu(async () => {
      const r = await inst.instalar();
      if (r === 'accepted') avisar('Instalando el Bingo CNP en este ordenador…', 'info', 5000);
    }));
  }
  $('m-moviles').addEventListener('click', delMenu(abrirMoviles));
  $('m-qr').addEventListener('click', delMenu(() => {
    if (!CONFIG.URL_MOVIL) {
      avisar('El QR aún no está configurado: falta la dirección de la página del móvil (URL_MOVIL en config.js). Avisa a Jon.', 'atencion', 8000);
      return;
    }
    const w = window.open('qr.html', 'cnp-bingo-qr');
    if (!w) avisar('El navegador ha bloqueado la ventana: permite las ventanas emergentes para esta página', 'error', 7000);
  }));
  $('estado-moviles').addEventListener('click', (e) => { e.currentTarget.blur(); abrirMoviles(); });
  espejo.iniciar({ url: CONFIG.SUPABASE_URL, clave: CONFIG.SUPABASE_CLAVE });
  pintarMoviles();

  // ---------- Botones de la pantalla principal ----------
  // Tras cada clic se quita el foco del botón para que la barra espaciadora no lo vuelva a pulsar.
  const alPulsar = (id, fn) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); fn(); });
  alPulsar('btn-sacar', sacarBola);
  alPulsar('btn-nueva', nuevaPartida);
  alPulsar('btn-linea', () => abrirComprobacion('linea'));
  alPulsar('btn-bingo', () => abrirComprobacion('bingo'));
  alPulsar('btn-premios', abrirPremios);
  alPulsar('btn-premios-dia', alternarPremiosDelDia);
  alPulsar('btn-menu', abrirMenu);
  alPulsar('btn-respaldo-banner', descargarRespaldo);
  alPulsar('btn-proyector', () => {
    const w = B.abrirPublico();
    if (!w) avisar('El navegador ha bloqueado la ventana: permite las ventanas emergentes para esta página', 'error', 7000);
    else setTimeout(() => { enviar(); pintar(); }, 400);
  });

  // ---------- Teclado ----------
  const escribiendo = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (hayDialogo() || escribiendo(e.target) || !sesion) return;
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) sacarBola();
    } else if (e.key === 'l' || e.key === 'L') {
      e.preventDefault(); // si no, la «l» acabaría escrita en el campo del cartón
      if (!e.repeat) abrirComprobacion('linea');
    } else if (e.key === 'b' || e.key === 'B') {
      e.preventDefault();
      if (!e.repeat) abrirComprobacion('bingo');
    }
  });
  document.addEventListener('keyup', (e) => {
    if ((e.code === 'Space' || e.key === ' ') && !hayDialogo() && !escribiendo(e.target)) e.preventDefault();
  });

  // ---------- Otra ventana de control ----------
  window.addEventListener('storage', (ev) => {
    let ls = null;
    try { ls = window.localStorage; } catch (e) { /* nada */ }
    if (bloqueada || !B.esCambioAjeno(ev, ls)) return;
    bloqueada = true;
    $('aviso-otra-ventana').hidden = false;
    pintar();
  });
  $('btn-usar-ventana').addEventListener('click', () => { location.reload(); });

  // ---------- Canal con el proyector ----------
  B.alRecibir((m) => {
    if (m.tipo !== 'pedir-estado') return;
    // El proyector lo pide al abrirse y luego cada pocos segundos (para notar cortes):
    // se contesta siempre, pero solo se repinta si cambia el aviso de «Proyector conectado».
    const antes = $('btn-proyector').classList.contains('conectado');
    enviar();
    if (antes !== B.hayPublico()) pintar();
  });

  // ---------- Arranque ----------
  pintar();
  if (!sesion) elegirModo();
  else {
    enviar();
    if (sesion.comprobacion) mostrarComprobacion();
  }
  window.addEventListener('focus', () => pintar());
}());
