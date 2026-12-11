// Dibuja un QR como SVG, en local, con vendor/qrcode.js (qrcode-generator, MIT). Sin internet.
(function () {
  'use strict';
  const SVG = 'http://www.w3.org/2000/svg';

  // Devuelve un <svg> con el QR del texto, o null si la librería no está o el texto es vacío.
  function dibujarQR(texto, titulo) {
    if (!texto || typeof window.qrcode !== 'function') return null;
    try {
      const q = window.qrcode(0, 'M');
      q.addData(String(texto));
      q.make();
      const n = q.getModuleCount();
      const m = 2; // margen blanco (en módulos)
      const lado = n + m * 2;
      let d = '';
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += 'M' + (x + m) + ' ' + (y + m) + 'h1v1h-1z';
      }
      const svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + lado + ' ' + lado);
      svg.setAttribute('shape-rendering', 'crispEdges');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', titulo || ('Código QR: ' + texto));
      const fondo = document.createElementNS(SVG, 'rect');
      fondo.setAttribute('width', lado); fondo.setAttribute('height', lado); fondo.setAttribute('fill', '#fff');
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('d', d); path.setAttribute('fill', '#000');
      svg.append(fondo, path);
      return svg;
    } catch (e) {
      return null;
    }
  }

  window.Bingo = Object.assign(window.Bingo || {}, { dibujarQR });
})();
