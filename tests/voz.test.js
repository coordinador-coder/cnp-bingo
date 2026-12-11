const test = require('node:test');
const assert = require('node:assert');
const { partesAudio, nombreNumero } = require('../js/voz.js');

test('partesAudio: números directos', () => {
  assert.deepStrictEqual(partesAudio(1), ['1']);
  assert.deepStrictEqual(partesAudio(15), ['15']);
  assert.deepStrictEqual(partesAudio(20), ['20']);
  assert.deepStrictEqual(partesAudio(30), ['30']);
  assert.deepStrictEqual(partesAudio(80), ['80']);
  assert.deepStrictEqual(partesAudio(90), ['90']);
});
test('partesAudio: 16-19 = dieci + unidad', () => {
  assert.deepStrictEqual(partesAudio(16), ['dieci', '6']);
  assert.deepStrictEqual(partesAudio(19), ['dieci', '9']);
});
test('partesAudio: 21-29 = veinti + unidad', () => {
  assert.deepStrictEqual(partesAudio(21), ['veinti', '1']);
  assert.deepStrictEqual(partesAudio(29), ['veinti', '9']);
});
test('partesAudio: 31-89 = decenay + unidad', () => {
  assert.deepStrictEqual(partesAudio(31), ['treintay', '1']);
  assert.deepStrictEqual(partesAudio(45), ['cuarentay', '5']);
  assert.deepStrictEqual(partesAudio(79), ['setentay', '9']);
  assert.deepStrictEqual(partesAudio(81), ['ochentay', '1']);
  assert.deepStrictEqual(partesAudio(89), ['ochentay', '9']);
});
test('partesAudio: fuera de rango o no entero = []', () => {
  [0, 91, -3, 1.5, NaN, null, undefined, '45'].forEach((n) => assert.deepStrictEqual(partesAudio(n), []));
});
test('nombreNumero: texto para la voz del sistema', () => {
  assert.strictEqual(nombreNumero(45), 'cuarenta y cinco');
  assert.strictEqual(nombreNumero(16), 'dieciséis');
  assert.strictEqual(nombreNumero(21), 'veintiuno');
  assert.strictEqual(nombreNumero(90), 'noventa');
  assert.strictEqual(nombreNumero(7), 'siete');
  assert.strictEqual(nombreNumero(100), '');
});
