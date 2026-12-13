// Cámara (experimental): lee los números de un cartón con la webcam para rellenar la comprobación.
// El operador SIEMPRE revisa y confirma; el teclado sigue siendo el camino seguro. Apagada por defecto.
// Nada pesado se carga hasta pulsar 📷 por primera vez (Tesseract.js, en vendor/tesseract/, sin CDN).
(function () {
  'use strict';

  const FILAS = 3;
  const COLUMNAS = 9;

  const decenaDe = (n) => (n >= 90 ? 8 : Math.floor(n / 10));
  const valido = (n) => Number.isInteger(n) && n >= 1 && n <= 90;
  const mediana = (xs) => {
    if (!xs.length) return NaN;
    const s = xs.slice().sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  // Números de la columna c (0–8): 1–9, 10–19, …, 80–90.
  const enColumna = (n, c) => valido(n) && decenaDe(n) === c;

  // Fila bien formada: 5 números de 1–90 con decenas distintas y en orden.
  function filaBien(nums) {
    if (nums.length !== 5 || !nums.every(valido)) return false;
    for (let i = 1; i < nums.length; i++) if (decenaDe(nums[i]) <= decenaDe(nums[i - 1])) return false;
    return true;
  }

  // Corrección de una lectura de 2 cifras que no cuadra con su columna: solo dar la vuelta a las cifras
  // («17» en la columna 70–79 → 71). Cambiar una cifra por la de la columna sería adivinar («58» en 70–79
  // ¿78? ¿71?): null. Una lectura de 1 cifra fuera de la columna 1–9 tampoco se completa.
  function corregir(texto, c) {
    const t = texto.replace(/^0+(?=\d)/, '');
    if (t.length !== 2 || t[1] === '0') return null; // «10» → «01» sería adivinar
    const vuelta = parseInt(t[1] + t[0], 10);
    return enColumna(vuelta, c) ? vuelta : null;
  }

  // detecciones: [{texto, x, y, w?, h?}] (x, y = centro de la palabra en una imagen de ancho × alto que
  // contiene la rejilla del cartón). Devuelve las 3 filas de 5 números, o null si no cuadra (nunca adivina).
  function ajustarRejilla(detecciones, ancho, alto) {
    if (!Array.isArray(detecciones) || !(ancho > 0) || !(alto > 0)) return null;
    const anchoCol = ancho / COLUMNAS;
    let ds = [];
    detecciones.forEach((d) => {
      if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.y)) return;
      if (d.x < 0 || d.x > ancho || d.y < 0 || d.y > alto) return;
      const t = String(d.texto == null ? '' : d.texto).trim();
      // Solo cifras: «1.127», «A0193157»… son la cabecera, no casillas.
      if (!/^\d{1,4}$/.test(t)) return;
      const h = Number.isFinite(d.h) && d.h > 0 ? d.h : null;
      if (t.length === 4) {
        // Dos casillas pegadas leídas como una palabra («1225»): se parte por la mitad.
        const w = Number.isFinite(d.w) && d.w > 0 ? d.w : 2 * anchoCol;
        ds.push({ texto: t.slice(0, 2), x: d.x - w / 4, y: d.y, h });
        ds.push({ texto: t.slice(2), x: d.x + w / 4, y: d.y, h });
      } else if (t.length === 3) {
        // Casilla de 1–9 pegada a la de 10–19 («418» = 4 y 18). Cualquier otro caso: no se adivina.
        if (t[0] === '0' || t[1] !== '1') return;
        const w = Number.isFinite(d.w) && d.w > 0 ? d.w : 2 * anchoCol;
        ds.push({ texto: t[0], x: d.x - w / 3, y: d.y, h });
        ds.push({ texto: t.slice(1), x: d.x + w / 6, y: d.y, h });
      } else {
        ds.push({ texto: t, x: d.x, y: d.y, h });
      }
    });
    if (!ds.length) return null;

    // Ruido pequeño (cabecera, restos del dibujo): mucho más bajo que los números de las casillas.
    const alturas = ds.map((d) => d.h).filter((h) => h != null);
    const hMed = alturas.length ? mediana(alturas) : alto / FILAS * 0.6;
    if (alturas.length) ds = ds.filter((d) => d.h == null || d.h >= 0.6 * hMed);

    // Filas: se agrupan por altura (el cartón puede estar algo girado: no se exige una línea recta).
    ds.sort((a, b) => a.y - b.y);
    const grupos = [];
    ds.forEach((d) => {
      const g = grupos[grupos.length - 1];
      if (g && d.y - g[g.length - 1].y <= 0.5 * hMed) g.push(d);
      else grupos.push([d]);
    });
    if (grupos.length < FILAS) return null;
    // Si hay grupos de más, se quedan los 3 con más lecturas (en su orden de arriba abajo).
    const filas = grupos.length === FILAS ? grupos
      : grupos.map((g, i) => ({ g, i })).sort((a, b) => b.g.length - a.g.length || a.i - b.i)
        .slice(0, FILAS).sort((a, b) => a.i - b.i).map((x) => x.g);

    const out = [];
    for (const fila of filas) {
      if (fila.length !== 5) return null;
      fila.sort((a, b) => a.x - b.x);
      const nums = fila.map((d) => parseInt(d.texto, 10));
      // Cada número tiene que ser de la columna en que se ha visto (aunque la fila parezca bien formada:
      // «58» leído en la columna 70–79 no vale). Si no, se intenta corregir (como mucho 2 por fila).
      let cambios = 0;
      const corr = fila.map((d, i) => {
        const c = Math.min(COLUMNAS - 1, Math.max(0, Math.floor(d.x / anchoCol)));
        if (enColumna(nums[i], c)) return nums[i];
        cambios++;
        return corregir(d.texto, c);
      });
      if (cambios > 2 || corr.some((n) => n == null) || !filaBien(corr)) return null;
      out.push(corr);
    }
    return cartonBien(out) ? out : null;
  }

  // Comprobaciones del cartón entero: 15 números distintos, como mucho 3 por columna y, en cada columna,
  // de menor a mayor de arriba abajo (así se imprimen los cartones).
  function cartonBien(filas) {
    const todos = filas.flat();
    if (todos.length !== 15 || new Set(todos).size !== 15) return false;
    for (let c = 0; c < COLUMNAS; c++) {
      const col = filas.map((f) => f.find((n) => decenaDe(n) === c)).filter((n) => n != null);
      if (col.length > 3) return false;
      for (let i = 1; i < col.length; i++) if (col[i] <= col[i - 1]) return false;
    }
    return true;
  }

  // ---------- Imagen: rectificar la rejilla, limpiar casillas negras y bordes ----------

  // Homografía que lleva los 4 puntos «de» a los 4 puntos «a» (cada uno [x, y]). null si no se puede.
  function homografia(de, a) {
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = de[i];
      const [u, v] = a[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    // Gauss con pivote parcial.
    const n = 8;
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        if (!f) continue;
        for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    const h = b.map((v, i) => v / A[i][i]);
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }

  function aplicarHomografia(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  }

  // RGBA → gris (0–255).
  function aGris(rgba, w, h) {
    const g = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000;
    return g;
  }

  function umbralOtsu(gris) {
    const hist = new Array(256).fill(0);
    for (let i = 0; i < gris.length; i++) hist[gris[i]]++;
    const total = gris.length;
    let suma = 0;
    for (let i = 0; i < 256; i++) suma += i * hist[i];
    let sumB = 0; let wB = 0; let mejor = 0; let umbral = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (suma - sumB) / wF;
      const v = wB * wF * (mB - mF) * (mB - mF);
      if (v > mejor) { mejor = v; umbral = t; }
    }
    return umbral;
  }

  // gris: imagen w×h; esquinas: [arriba-izq, arriba-der, abajo-der, abajo-izq] de la rejilla de 3×9.
  // Devuelve la rejilla enderezada en blanco y negro (0 = tinta, 255 = papel), con las casillas negras
  // (sin número) y las líneas entre casillas borradas, para que el OCR solo vea los números.
  function prepararRejilla(gris, w, h, esquinas, opciones) {
    const o = Object.assign({ celdaW: 80, celdaH: 110, margen: 0.1, negra: 0.45, gris: false }, opciones);
    const W = o.celdaW * COLUMNAS;
    const Hh = o.celdaH * FILAS;
    const H = homografia([[0, 0], [W, 0], [W, Hh], [0, Hh]], esquinas);
    if (!H) return null;
    const rect = new Uint8Array(W * Hh);
    for (let y = 0; y < Hh; y++) {
      for (let x = 0; x < W; x++) {
        const [sx, sy] = aplicarHomografia(H, x + 0.5, y + 0.5);
        const fx = sx - 0.5; const fy = sy - 0.5;
        const x0 = Math.max(0, Math.min(w - 1, Math.floor(fx)));
        const y0 = Math.max(0, Math.min(h - 1, Math.floor(fy)));
        const x1 = Math.min(w - 1, x0 + 1); const y1 = Math.min(h - 1, y0 + 1);
        const ax = Math.max(0, Math.min(1, fx - x0)); const ay = Math.max(0, Math.min(1, fy - y0));
        const a = gris[y0 * w + x0] * (1 - ax) + gris[y0 * w + x1] * ax;
        const b = gris[y1 * w + x0] * (1 - ax) + gris[y1 * w + x1] * ax;
        rect[y * W + x] = a * (1 - ay) + b * ay;
      }
    }
    const u = umbralOtsu(rect);
    // Salida con huecos entre casillas: así el OCR no junta dos casillas vecinas en una palabra («1225»).
    const ext = 0.3; // se mira algo más que la casilla: si el encuadre no es exacto, el número no se corta
    const vw = Math.round(o.celdaW * (1 + 2 * ext)); const vh = Math.round(o.celdaH * (1 + 2 * ext));
    const slotW = vw + 4; const slotH = vh + 4;
    const SW = slotW * COLUMNAS; const SH = slotH * FILAS;
    const pix = new Uint8Array(SW * SH).fill(255);
    const vacias = [];
    const casillas = []; // huecos con tinta: los que hay que leer
    const mx = Math.round(o.celdaW * o.margen);
    const my = Math.round(o.celdaH * o.margen);
    const area = o.celdaW * o.celdaH;
    for (let f = 0; f < FILAS; f++) {
      for (let c = 0; c < COLUMNAS; c++) {
        // ¿Casilla negra (sin número)? Se mira solo el interior.
        let oscuros = 0;
        for (let y = f * o.celdaH + my; y < (f + 1) * o.celdaH - my; y++) {
          for (let x = c * o.celdaW + mx; x < (c + 1) * o.celdaW - mx; x++) if (rect[y * W + x] <= u) oscuros++;
        }
        const negra = oscuros / ((o.celdaW - 2 * mx) * (o.celdaH - 2 * my)) >= o.negra;
        vacias.push(negra);
        if (negra) continue;
        // Ventana alrededor de la casilla; se quedan las manchas cuyo centro cae dentro de la casilla.
        const wx = c * o.celdaW - Math.round(o.celdaW * ext); const wy = f * o.celdaH - Math.round(o.celdaH * ext);
        const tinta = new Uint8Array(vw * vh);
        for (let y = 0; y < vh; y++) {
          const ry = wy + y;
          if (ry < 0 || ry >= Hh) continue;
          for (let x = 0; x < vw; x++) {
            const rx = wx + x;
            if (rx >= 0 && rx < W && rect[ry * W + rx] <= u) tinta[y * vw + x] = 1;
          }
        }
        const cx0 = c * o.celdaW - wx; const cy0 = f * o.celdaH - wy;
        const dx = c * slotW + 2; const dy = f * slotH + 2;
        let hayTinta = false;
        componentes(tinta, vw, vh).forEach((k) => {
          const bw = k.x1 - k.x0 + 1; const bh = k.y1 - k.y0 + 1;
          const n = k.puntos.length;
          if (n < 0.004 * area || n > 0.35 * area) return; // motas / trozos de casilla negra
          if (bh < 0.3 * o.celdaH) return; // restos de líneas horizontales, puntos
          if (bh > 0.95 * o.celdaH || bw > 0.95 * o.celdaW) return; // líneas de la rejilla (un número cabe en su casilla)
          let sx = 0; let sy = 0;
          k.puntos.forEach((q) => { sx += q % vw; sy += Math.floor(q / vw); });
          sx /= n; sy /= n;
          if (sx < cx0 || sx >= cx0 + o.celdaW || sy < cy0 || sy >= cy0 + o.celdaH) return; // es de la vecina
          if (bw < 0.12 * o.celdaW && bh > 0.85 * o.celdaH) { // ¿línea vertical suelta junto al borde?
            const centro = sx - cx0;
            if (centro < 0.15 * o.celdaW || centro > 0.85 * o.celdaW) return;
          }
          hayTinta = true;
          k.puntos.forEach((q) => {
            const qx = q % vw; const qy = (q - qx) / vw;
            if (!o.gris) { pix[(dy + qy) * SW + dx + qx] = 0; return; }
            // En gris (bordes suaves, mejor para el OCR): la tinta y 2 píxeles alrededor, tal como se ven.
            for (let ey = -2; ey <= 2; ey++) for (let ex = -2; ex <= 2; ex++) {
              const lx = qx + ex; const ly = qy + ey;
              const rx = wx + lx; const ry = wy + ly;
              if (lx < 0 || ly < 0 || lx >= vw || ly >= vh || rx < 0 || ry < 0 || rx >= W || ry >= Hh) continue;
              pix[(dy + ly) * SW + dx + lx] = Math.min(pix[(dy + ly) * SW + dx + lx], rect[ry * W + rx]);
            }
          });
        });
        if (hayTinta) casillas.push({ fila: f, col: c, left: c * slotW, top: f * slotH, width: slotW, height: slotH });
      }
    }
    return { pixeles: pix, ancho: SW, alto: SH, vacias, casillas };
  }

  // Manchas de tinta conectadas (4 vecinos) de una imagen 0/1 de w×h.
  function componentes(t, w, h) {
    const visto = new Uint8Array(w * h);
    const out = [];
    const pila = [];
    for (let i = 0; i < t.length; i++) {
      if (!t[i] || visto[i]) continue;
      const k = { puntos: [], x0: w, y0: h, x1: 0, y1: 0 };
      visto[i] = 1; pila.push(i);
      while (pila.length) {
        const p = pila.pop();
        k.puntos.push(p);
        const x = p % w; const y = (p - x) / w;
        if (x < k.x0) k.x0 = x; if (x > k.x1) k.x1 = x; if (y < k.y0) k.y0 = y; if (y > k.y1) k.y1 = y;
        if (x > 0 && t[p - 1] && !visto[p - 1]) { visto[p - 1] = 1; pila.push(p - 1); }
        if (x < w - 1 && t[p + 1] && !visto[p + 1]) { visto[p + 1] = 1; pila.push(p + 1); }
        if (y > 0 && t[p - w] && !visto[p - w]) { visto[p - w] = 1; pila.push(p - w); }
        if (y < h - 1 && t[p + w] && !visto[p + w]) { visto[p + w] = 1; pila.push(p + w); }
      }
      out.push(k);
    }
    return out;
  }

  // Marco de la rejilla dentro de una zona algo mayor que el marco guía. Para cada columna se mira qué parte
  // de la altura tiene tinta en una franja estrecha (así una línea algo torcida también cuenta); la línea del
  // marco es el máximo cerca de cada borde. Igual con las filas. Devuelve las 4 esquinas, o null (entonces se
  // usa el marco guía tal cual).
  function buscarMarco(gris, w, h) {
    const u = umbralOtsu(gris);
    const cobertura = (largo, corto, oscuro) => {
      const r = Math.max(2, Math.round(largo * 0.004));
      const p = new Float64Array(largo);
      for (let i = 0; i < largo; i++) {
        let n = 0;
        for (let j = 0; j < corto; j++) {
          for (let k = Math.max(0, i - r); k <= Math.min(largo - 1, i + r); k++) if (oscuro(k, j)) { n++; break; }
        }
        p[i] = n / corto;
      }
      return p;
    };
    const px = cobertura(w, h, (x, y) => gris[y * w + x] <= u);
    const py = cobertura(h, w, (y, x) => gris[y * w + x] <= u);
    // Desde el borde hacia dentro: la primera línea casi tan alta como la mejor de la zona (las líneas de
    // dentro de la rejilla también son largas: vale la de fuera), y luego su punto más alto.
    const pico = (p, desde, hasta) => {
      const paso = hasta > desde ? 1 : -1;
      let m = 0;
      for (let i = desde; i !== hasta; i += paso) m = Math.max(m, p[i]);
      if (m <= 0.7) return -1;
      for (let i = desde; i !== hasta; i += paso) {
        if (p[i] < 0.8 * m) continue;
        while (i + paso !== hasta && p[i + paso] > p[i]) i += paso;
        let k = i; // la franja hace una meseta de su mismo ancho: el centro es la línea
        while (k + paso !== hasta && p[k + paso] === p[i]) k += paso;
        return Math.round((i + k) / 2);
      }
      return -1;
    };
    const izq = pico(px, 0, Math.round(w * 0.3));
    const der = pico(px, w - 1, Math.round(w * 0.7));
    const arr = pico(py, 0, Math.round(h * 0.3));
    const aba = pico(py, h - 1, Math.round(h * 0.7));
    if (izq < 0 || der < 0 || arr < 0 || aba < 0) return null;
    return [[izq, arr], [der, arr], [der, aba], [izq, aba]];
  }

  // Palabras del resultado de Tesseract.js (data.blocks → paragraphs → lines → words) → detecciones.
  function palabrasADetecciones(data) {
    const out = [];
    ((data && data.blocks) || []).forEach((b) => (b.paragraphs || []).forEach((p) => (p.lines || []).forEach((l) =>
      (l.words || []).forEach((wd) => {
        const bb = wd.bbox;
        if (!bb) return;
        out.push({ texto: wd.text, x: (bb.x0 + bb.x1) / 2, y: (bb.y0 + bb.y1) / 2, w: bb.x1 - bb.x0, h: bb.y1 - bb.y0 });
      }))));
    return out;
  }

  // Variantes de la misma foto que se leen y se votan. Los números del cartón son muy altos y estrechos y
  // Tesseract los lee mejor «ensanchados» (casilla más ancha que alta). Elegidas con la foto del 1.127
  // (scripts/probar-ocr.js): con 4 variantes votadas no hubo ninguna lectura equivocada, solo «null».
  const VARIANTES = [
    { celdaW: 200, celdaH: 110, gris: true, psm: '8' },
    { celdaW: 170, celdaH: 110, gris: true, psm: '7' },
    { celdaW: 120, celdaH: 110, gris: false, psm: '8' },
    { celdaW: 60, celdaH: 40, gris: true, psm: '7' },
  ];


  // Votación de las lecturas de una casilla de la columna col (0–8). Gana una lectura solo si la repiten al
  // menos 2 variantes y ninguna otra lectura tiene tantos votos (empate → null: no se adivina). Si la ganadora
  // no cabe en la columna se devuelve igual, para que ajustarRejilla intente darle la vuelta («17» → 71).
  function votar(lecturas, col) {
    const cuenta = new Map();
    lecturas.forEach((t) => {
      const s = String(t == null ? '' : t).trim().replace(/^0+(?=\d)/, '');
      if (/^\d{1,2}$/.test(s)) cuenta.set(s, (cuenta.get(s) || 0) + 1);
    });
    const orden = [...cuenta].sort((a, b) => b[1] - a[1]);
    if (!orden.length || orden[0][1] < 2) return null;
    if (orden.length > 1 && orden[1][1] === orden[0][1]) {
      // Empate: solo se desempata si exactamente una de las empatadas cabe en la columna.
      const empatadas = orden.filter(([, n]) => n === orden[0][1]);
      const caben = empatadas.filter(([t]) => enColumna(parseInt(t, 10), col));
      return caben.length === 1 ? caben[0][0] : null;
    }
    return orden[0][0];
  }

  // Lee el cartón: foto en gris (w×h) y esquinas de la rejilla. motor.psm(modo) cambia el modo de página de
  // Tesseract; motor.leer(prep, rect) lee un trozo de la rejilla preparada y devuelve el texto.
  // Devuelve { filas (o null), detecciones, lecturas } (lecturas: por casilla, para depurar).
  async function leerCarton(gris, w, h, esquinas, motor, variantes) {
    const lecturas = {};
    for (const v of variantes || VARIANTES) {
      const prep = prepararRejilla(gris, w, h, esquinas, v);
      if (!prep) return { filas: null, detecciones: [], lecturas };
      await motor.psm(v.psm);
      for (const k of prep.casillas) {
        const t = await motor.leer(prep, { left: k.left, top: k.top, width: k.width, height: k.height });
        (lecturas[k.fila * COLUMNAS + k.col] = lecturas[k.fila * COLUMNAS + k.col] || []).push(t);
      }
    }
    // Detecciones en una rejilla normalizada de 900 × 300 (casillas de 100 × 100).
    const detecciones = [];
    Object.keys(lecturas).forEach((i) => {
      const f = Math.floor(i / COLUMNAS); const c = i % COLUMNAS;
      const t = votar(lecturas[i], c);
      if (t != null) detecciones.push({ texto: t, x: c * 100 + 50, y: f * 100 + 50, h: 60 });
    });
    return { filas: ajustarRejilla(detecciones, 900, 300), detecciones, lecturas };
  }

  // Texto de un resultado de Tesseract.js (solo dígitos).
  const textoDe = (data) => palabrasADetecciones(data).map((p) => p.texto).join('') || String((data && data.text) || '').replace(/\D/g, '');

  const api = { ajustarRejilla, homografia, aplicarHomografia, aGris, umbralOtsu, prepararRejilla, buscarMarco,
    palabrasADetecciones, votar, leerCarton, VARIANTES, filaBien, cartonBien };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window === 'undefined') return;

  // ---------- Navegador ----------
  const B = (window.Bingo = window.Bingo || {});
  const CLAVE = 'cnp-bingo-camara';
  const RUTA = 'vendor/tesseract/';
  const abs = (r) => new URL(r, location.href).href;

  // Solo por http(s) (o localhost): desde file:// el navegador no deja arrancar el lector (Worker).
  const hayApi = () => /^https?:$/.test(location.protocol)
    && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof Worker !== 'undefined';
  const activa = () => { try { return localStorage.getItem(CLAVE) === '1'; } catch (e) { return false; } };
  function alternar() {
    const on = !activa();
    try { localStorage.setItem(CLAVE, on ? '1' : '0'); } catch (e) { return activa(); }
    if (!on) { cerrarVista(); liberarLector(); }
    return on;
  }

  let cargaLib = null;
  function cargarLibreria() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (cargaLib) return cargaLib;
    cargaLib = new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = RUTA + 'tesseract.min.js';
      s.onload = () => (window.Tesseract ? ok(window.Tesseract) : mal(new Error('sin Tesseract')));
      s.onerror = () => mal(new Error('no se ha podido cargar el lector'));
      document.head.appendChild(s);
    }).catch((e) => { cargaLib = null; throw e; });
    return cargaLib;
  }

  let lector = null;
  function dameLector() {
    if (lector) return lector;
    lector = cargarLibreria().then(async (T) => {
      const w = await T.createWorker('eng', 1, {
        workerPath: abs(RUTA + 'worker.min.js'),
        corePath: abs(RUTA + 'tesseract-core-simd-lstm.wasm.js'),
        langPath: abs(RUTA.replace(/\/$/, '')),
        gzip: true,
        workerBlobURL: false,
        cacheMethod: 'none',
      });
      try {
        await w.setParameters({ tessedit_char_whitelist: '0123456789' });
      } catch (e) {
        try { await w.terminate(); } catch (e2) { /* nada */ }
        throw e;
      }
      return w;
    }).catch((e) => { lector = null; throw e; });
    return lector;
  }

  // Suelta el worker (opción apagada o lectura fallida): la próxima vez se crea de nuevo.
  function liberarLector() {
    const l = lector;
    lector = null;
    if (l) l.then((w) => w.terminate()).catch(() => { /* nada */ });
  }

  // Motor de lectura para leerCarton: cada casilla en un lienzo pequeño (mandar el lienzo entero de la rejilla
  // en cada lectura con «rectangle» es mucho más lento: el worker recibe la imagen completa cada vez).
  async function motorNavegador() {
    const w = await dameLector();
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d');
    return {
      psm: (m) => w.setParameters({ tessedit_pageseg_mode: m }),
      leer: async (prep, r) => {
        cv.width = r.width; cv.height = r.height;
        const img = ctx.createImageData(r.width, r.height);
        for (let y = 0; y < r.height; y++) {
          for (let x = 0; x < r.width; x++) {
            const v = prep.pixeles[(r.top + y) * prep.ancho + r.left + x];
            const j = (y * r.width + x) * 4;
            img.data[j] = img.data[j + 1] = img.data[j + 2] = v; img.data[j + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
        return textoDe((await w.recognize(cv, {}, { blocks: true, text: true })).data);
      },
    };
  }

  // ---------- Vista de la cámara ----------
  let dlg = null;
  let flujo = null;
  let sesionVista = 0;
  const cerrarVista = () => { if (dlg && dlg.open) dlg.close(); };
  function pararCamara() {
    if (flujo) flujo.getTracks().forEach((t) => { try { t.stop(); } catch (e) { /* nada */ } });
    flujo = null;
    if (dlg) dlg.querySelector('video').srcObject = null;
  }

  function crearDialogo() {
    const d = document.createElement('dialog');
    d.className = 'dlg dlg-camara';
    d.innerHTML = '<h2>📷 Leer el cartón con la cámara (experimental)</h2>'
      + '<div class="cam-visor"><video autoplay playsinline muted></video><div class="cam-guia"></div></div>'
      + '<p class="nota">Pon la rejilla de números dentro del marco (las 3 filas y las 9 columnas, sin la cabecera), '
      + 'de frente y quieto. Luego revisa los números: <strong>tú confirmas siempre</strong>.</p>'
      + '<p class="cam-estado" role="status"></p>'
      + '<div class="fila-botones"><button type="button" class="btn-sec cam-cancelar">Cancelar (escribirlo)</button>'
      + '<button type="button" class="btn-grande verde cam-capturar">📸 Capturar</button></div>';
    const guia = d.querySelector('.cam-guia');
    for (let i = 0; i < FILAS * COLUMNAS; i++) guia.appendChild(document.createElement('span'));
    document.body.appendChild(d);
    d.addEventListener('close', pararCamara);
    return d;
  }

  // Abre la vista; opciones.alLeer(filas) recibe las 3 filas leídas; opciones.alFallo(mensaje) si no.
  function abrir(opciones) {
    if (!hayApi()) { opciones.alFallo('La cámara no está disponible aquí: usa el teclado'); return; }
    if (!dlg) dlg = crearDialogo();
    const video = dlg.querySelector('video');
    const estado = dlg.querySelector('.cam-estado');
    const capturar = dlg.querySelector('.cam-capturar');
    const cancelar = dlg.querySelector('.cam-cancelar');
    let ocupado = false;
    const sesion = ++sesionVista; // un resultado de una vista ya cerrada no debe tocar la nueva
    const vigente = () => sesion === sesionVista && dlg.open;
    pararCamara();
    estado.textContent = 'Encendiendo la cámara…';
    capturar.disabled = true;
    cancelar.onclick = () => dlg.close();
    // «Capturar» solo cuando el vídeo ya tiene imagen (tamaño conocido).
    video.onloadedmetadata = () => { if (vigente() && flujo && video.videoWidth) capturar.disabled = false; };
    if (!dlg.open) dlg.showModal();
    dameLector().catch(() => { /* se vuelve a intentar al capturar */ }); // se va cargando mientras se encuadra

    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        if (!vigente()) { s.getTracks().forEach((t) => t.stop()); return; }
        pararCamara();
        flujo = s;
        video.srcObject = s;
        estado.textContent = '';
        if (video.videoWidth) capturar.disabled = false;
      })
      .catch(() => {
        if (!vigente()) return;
        // Permiso denegado, sin webcam u ocupada: aviso claro y el diálogo sigue (Cancelar → teclado).
        const msg = 'No se puede usar la cámara: revisa el permiso o escríbelo';
        estado.textContent = msg;
        if (opciones.alFallo) opciones.alFallo(msg);
      });

    capturar.onclick = async () => {
      if (ocupado || !flujo || !video.videoWidth) return;
      ocupado = true;
      capturar.disabled = true;
      estado.textContent = 'Leyendo… (la primera vez tarda unos segundos)';
      let filas = null;
      let fallo = null;
      try {
        filas = await leerFotograma(video, dlg.querySelector('.cam-guia'));
      } catch (e) {
        console.error(e);
        liberarLector();
        fallo = 'La lectura con cámara no funciona en este ordenador. Escríbelo';
      }
      ocupado = false;
      if (!vigente()) return;
      if (filas) { dlg.close(); opciones.alLeer(filas); return; }
      capturar.disabled = false;
      estado.textContent = fallo || 'No se ha podido leer. Escríbelo (o prueba otra vez, más de frente y con más luz)';
      if (opciones.alFallo) opciones.alFallo(fallo || 'No se ha podido leer. Escríbelo');
    };
  }

  // Foto del vídeo → zona del marco guía (con algo de holgura) → marco real de la rejilla → OCR.
  async function leerFotograma(video, guia) {
    const vw = video.videoWidth; const vh = video.videoHeight;
    const rv = video.getBoundingClientRect(); const rg = guia.getBoundingClientRect();
    // object-fit: contain → escala y bandas del vídeo dentro de su caja.
    const esc = Math.min(rv.width / vw, rv.height / vh);
    const ox = rv.left + (rv.width - vw * esc) / 2; const oy = rv.top + (rv.height - vh * esc) / 2;
    const holgX = rg.width * 0.08; const holgY = rg.height * 0.12;
    const sx = Math.max(0, Math.round((rg.left - holgX - ox) / esc));
    const sy = Math.max(0, Math.round((rg.top - holgY - oy) / esc));
    const sw = Math.min(vw - sx, Math.round((rg.width + 2 * holgX) / esc));
    const sh = Math.min(vh - sy, Math.round((rg.height + 2 * holgY) / esc));
    const cv = document.createElement('canvas');
    cv.width = sw; cv.height = sh;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);
    const gris = aGris(ctx.getImageData(0, 0, sw, sh).data, sw, sh);
    const gx = holgX / esc; const gy = holgY / esc;
    const guiaEsq = [[gx, gy], [sw - gx, gy], [sw - gx, sh - gy], [gx, sh - gy]];
    const marco = buscarMarco(gris, sw, sh);
    // Primero con el marco encontrado; si no cuadra, con el marco guía tal cual.
    const motor = await motorNavegador();
    for (const esq of marco ? [marco, guiaEsq] : [guiaEsq]) {
      const r = await leerCarton(gris, sw, sh, esq, motor);
      if (r.filas) return r.filas;
    }
    return null;
  }

  // Para probar sin webcam (desde la consola): una imagen o lienzo y, si se sabe, las esquinas de la rejilla.
  // p. ej. const i = new Image(); i.src = 'tests/fixtures/carton-1127.jpg'; await i.decode();
  //        await Bingo.camara.leerImagen(i, [[328, 1250], [1036, 1266], [1052, 1660], [238, 1638]])
  async function leerImagen(fuente, esquinas) {
    const w = fuente.naturalWidth || fuente.videoWidth || fuente.width;
    const h = fuente.naturalHeight || fuente.videoHeight || fuente.height;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(fuente, 0, 0, w, h);
    const gris = aGris(ctx.getImageData(0, 0, w, h).data, w, h);
    const esq = esquinas || buscarMarco(gris, w, h) || [[0, 0], [w, 0], [w, h], [0, h]];
    return leerCarton(gris, w, h, esq, await motorNavegador());
  }

  B.camara = { hayApi, activa, alternar, abrir, leerImagen, parar: () => { cerrarVista(); pararCamara(); } };
})();
