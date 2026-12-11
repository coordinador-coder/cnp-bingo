// Voz: canto opcional de las bolas (apagado por defecto: la voz es la de Cristina) y dictado para
// rellenar los números de un cartón al comprobar. Ninguna de las dos cosas puede bloquear el juego.
(function () {
  'use strict';

  const CARPETA = 'assets/audio/';
  const DECENAS_Y = { 3: 'treintay', 4: 'cuarentay', 5: 'cincuentay', 6: 'sesentay', 7: 'setentay', 8: 'ochentay' };

  // Número → nombres de los .wav (sin extensión) que hay que encadenar. Fuera de 1–90 → [].
  function partesAudio(n) {
    if (!Number.isInteger(n) || n < 1 || n > 90) return [];
    if (n <= 15 || n === 20 || (n >= 30 && n % 10 === 0)) return [String(n)];
    const u = String(n % 10);
    if (n < 20) return ['dieci', u];
    if (n < 30) return ['veinti', u];
    return [DECENAS_Y[Math.floor(n / 10)], u];
  }

  const UNI = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once',
    'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte'];
  const DEC = { 30: 'treinta', 40: 'cuarenta', 50: 'cincuenta', 60: 'sesenta', 70: 'setenta', 80: 'ochenta', 90: 'noventa' };
  // Texto en español para la voz del sistema (alternativa si falla un .wav).
  function nombreNumero(n) {
    if (!Number.isInteger(n) || n < 1 || n > 90) return '';
    if (n <= 20) return UNI[n];
    if (n < 30) return 'veinti' + UNI[n - 20];
    const d = DEC[Math.floor(n / 10) * 10];
    return n % 10 === 0 ? d : d + ' y ' + UNI[n % 10];
  }

  const api = { partesAudio, nombreNumero };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window === 'undefined') return;

  const B = window.Bingo = window.Bingo || {};
  const CLAVE = 'cnp-bingo-voz';
  let canta = false; // apagado por defecto
  try { canta = window.localStorage.getItem(CLAVE) === 'si'; } catch (e) { /* sin almacenamiento */ }

  // ---------- Canto ----------
  let ficha = 0;          // cada bola nueva invalida el canto anterior
  let audioActual = null;
  let temporizador = null;
  let avisado = false;

  function parar() {
    ficha++;
    if (temporizador) { clearTimeout(temporizador); temporizador = null; }
    if (audioActual) { try { audioActual.pause(); } catch (e) { /* nada */ } audioActual = null; }
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* nada */ }
  }

  function hablar(n, alAviso, mia) {
    const ss = window.speechSynthesis;
    const texto = nombreNumero(n);
    let voz = null;
    try {
      if (!ss || typeof SpeechSynthesisUtterance === 'undefined') throw new Error('sin síntesis');
      const lista = ss.getVoices() || [];
      voz = lista.find((v) => /^es([-_]ES)?$/i.test(v.lang)) || lista.find((v) => /^es/i.test(v.lang)) || null;
      // Lista vacía = aún no cargadas: se intenta igualmente con es-ES. Lista con voces pero ninguna española = no hay.
      if (!voz && lista.length) throw new Error('sin voz española');
    } catch (e) {
      if (!avisado && alAviso) { avisado = true; alAviso('No hay voz en español en este ordenador'); }
      return;
    }
    if (mia !== ficha) return;
    try {
      const u = new SpeechSynthesisUtterance(texto);
      u.lang = 'es-ES';
      if (voz) u.voice = voz;
      ss.speak(u);
    } catch (e) { /* nunca romper el juego */ }
  }

  function cantar(n, opciones) {
    if (!canta) return;
    const alAviso = opciones && opciones.alAviso;
    try {
      parar();
      const mia = ficha;
      const partes = partesAudio(n);
      if (!partes.length) return;
      let fallo = false;
      const alternativa = () => { if (fallo || mia !== ficha) return; fallo = true; hablar(n, alAviso, mia); };
      const tocar = (i) => {
        if (mia !== ficha || fallo) return;
        if (i >= partes.length) { audioActual = null; return; }
        const a = new Audio(CARPETA + partes[i] + '.wav');
        audioActual = a;
        a.addEventListener('error', alternativa);
        a.addEventListener('ended', () => tocar(i + 1));
        const p = a.play();
        if (p && p.catch) p.catch(alternativa);
      };
      // Un instante después del «ding», y sin retrasar nada: la bola ya se ha sacado.
      temporizador = setTimeout(() => { temporizador = null; try { tocar(0); } catch (e) { alternativa(); } }, 350);
    } catch (e) { /* nunca romper el juego */ }
  }

  function alternar() {
    canta = !canta;
    try { window.localStorage.setItem(CLAVE, canta ? 'si' : 'no'); } catch (e) { /* nada */ }
    if (!canta) parar();
    return canta;
  }

  // ---------- Dictado ----------
  const dameReco = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  const hayApi = () => !!dameReco();
  const hayRed = () => navigator.onLine !== false;
  const dictadoDisponible = () => hayApi() && hayRed();

  const MENSAJES = {
    'not-allowed': 'No hay permiso para el micrófono: usa el teclado',
    'service-not-allowed': 'No hay permiso para el micrófono: usa el teclado',
    'network': 'Sin internet: usa el teclado',
    'no-speech': 'No se ha oído nada: prueba otra vez o usa el teclado',
    'audio-capture': 'No se encuentra el micrófono: usa el teclado',
  };

  let reco = null;
  let opActual = null;
  let finDado = true;
  // Avisa una sola vez de que la sesión terminó (para que su botón vuelva a «apagado»).
  function darFin() {
    const op = opActual;
    opActual = null;
    if (op && !finDado) { finDado = true; if (op.alFin) { try { op.alFin(); } catch (e) { /* nada */ } } }
  }
  // Corta ya (diálogo cerrado/repintado, o empieza otro dictado). Avisa a la sesión cortada.
  function detener() {
    const r = reco;
    reco = null;
    if (r) { try { r.abort(); } catch (e) { /* nada */ } }
    darFin();
  }
  // Parada pedida por el operador: stop() conserva las últimas palabras; alFin llega en onend.
  function terminar() {
    if (!reco) { darFin(); return; }
    try { reco.stop(); } catch (e) { detener(); }
  }
  // Por qué no hay dictado: 'api' (navegador sin reconocimiento), 'red' (sin internet) o null.
  const motivoNoDisponible = () => (!hayApi() ? 'api' : !hayRed() ? 'red' : null);

  // alTexto(texto): todo lo dictado en esta sesión (definitivo + provisional). alFin(): terminó.
  // alError(mensaje): mensaje corto en español.
  function dictar(op) {
    detener();
    if (!dictadoDisponible()) { if (op.alError) op.alError('Sin internet: usa el teclado'); if (op.alFin) op.alFin(); return null; }
    let r;
    try { const Reco = dameReco(); r = new Reco(); } catch (e) { if (op.alError) op.alError('No se puede usar el micrófono: usa el teclado'); if (op.alFin) op.alFin(); return null; }
    r.lang = 'es-ES';
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e) => {
      let t = '';
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript + ' ';
      if (reco === r && op.alTexto) op.alTexto(t.trim());
    };
    r.onerror = (e) => {
      if (reco !== r) return;
      if (op.alError) op.alError(MENSAJES[e.error] || 'El dictado ha fallado: usa el teclado');
    };
    r.onend = () => { if (reco === r) { reco = null; darFin(); } };
    reco = r;
    opActual = op;
    finDado = false;
    try { r.start(); } catch (e) { reco = null; if (op.alError) op.alError('No se puede usar el micrófono: usa el teclado'); darFin(); }
    return { detener };
  }

  B.voz = Object.assign({}, api, {
    cantar, alternar, activo: () => canta, parar,
    dictar, detener, terminar, motivoNoDisponible, dictadoDisponible, hayApi, hayRed,
  });
})();
