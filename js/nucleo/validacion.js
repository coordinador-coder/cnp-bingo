(function () {
  'use strict';

  const UNIDADES = {
    uno: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  };
  const ESPECIALES = {
    diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
    dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20,
  };
  const DECENAS = {
    treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  };
  // veintiuno, veintidos, veintitres...
  Object.keys(UNIDADES).forEach((k) => { ESPECIALES['veinti' + k] = 20 + UNIDADES[k]; });

  const tiene = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const sinAcentos = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function parsearNumeros(texto) {
    const originales = String(texto == null ? '' : texto).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const tokens = originales.map(sinAcentos);
    const numeros = [];
    const noEntendido = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (/^\d+$/.test(t)) {
        numeros.push(parseInt(t, 10));
      } else if (tiene(DECENAS, t)) {
        if (tokens[i + 1] === 'y' && tiene(UNIDADES, tokens[i + 2])) {
          numeros.push(DECENAS[t] + UNIDADES[tokens[i + 2]]);
          i += 2;
        } else {
          numeros.push(DECENAS[t]);
        }
      } else if (tiene(ESPECIALES, t)) {
        numeros.push(ESPECIALES[t]);
      } else if (tiene(UNIDADES, t)) {
        numeros.push(UNIDADES[t]);
      } else if (t === 'y') {
        // separador
      } else {
        noEntendido.push(originales[i]);
      }
    }
    return { numeros, noEntendido };
  }

  function decenaDe(n) {
    return n >= 90 ? 8 : Math.floor(n / 10);
  }

  function validarFila(numeros, salidas) {
    const forma = [];
    if (numeros.length !== 5) forma.push('Debe tener 5 números');
    numeros.forEach((n) => {
      if (!Number.isInteger(n) || n < 1 || n > 90) forma.push('Número fuera de 1–90: ' + n);
    });
    const validos = numeros.filter((n) => Number.isInteger(n) && n >= 1 && n <= 90);
    for (let i = 0; i < validos.length; i++) {
      for (let j = i + 1; j < validos.length; j++) {
        if (decenaDe(validos[i]) === decenaDe(validos[j])) {
          forma.push('Dos números de la misma decena: ' + validos[i] + ' y ' + validos[j]);
        }
      }
    }
    for (let i = 1; i < numeros.length; i++) {
      if (numeros[i] <= numeros[i - 1]) { forma.push('Números no ordenados'); break; }
    }
    const porNumero = numeros.map((n) => ({ n, salio: salidas.has(n) }));
    const valida = forma.length === 0 && porNumero.every((x) => x.salio);
    return { forma, porNumero, valida };
  }

  function validarBingo(filas, salidas) {
    const resultados = filas.map((f) => validarFila(f, salidas));
    const vistos = new Set();
    const repetidos = [];
    filas.forEach((f) => (f || []).forEach((n) => {
      if (vistos.has(n)) { if (!repetidos.includes(n)) repetidos.push(n); } else vistos.add(n);
    }));
    const mensajes = repetidos.map((n) => 'Número repetido en otra fila: ' + n);
    const valido = filas.length === 3 && resultados.every((r) => r.valida) && repetidos.length === 0;
    return { filas: resultados, valido, repetidos, mensajes };
  }

  const api = { parsearNumeros, decenaDe, validarFila, validarBingo };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.Bingo = Object.assign(window.Bingo || {}, api);
})();
