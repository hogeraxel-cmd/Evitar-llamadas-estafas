// Textos compartidos entre las funciones y la app (functions/src/textos.js). No necesitan el emulador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { vistaSolicitante, vistaObjetivo, estadoEfectivo, nombreCorto, ESTADOS } from '../functions/src/textos.js';

const base = { id: 'v1', solicitante: 'Rosa', objetivo: 'Nico', opciones: ['11', '22', '33'], estado: 'pendiente', expira: 1000, desafio: '22' };

test('Nico nunca recibe cual numero es el correcto', () => {
  const vista = vistaObjetivo(base);
  assert.ok(!('desafio' in vista));
  assert.ok(!JSON.stringify(vista).includes('desafio'));
  assert.deepEqual(vista.opciones, ['11', '22', '33']);
  assert.match(vista.mensaje, /Rosa está verificando una llamada/);
});

test('Rosa ve un mensaje distinto segun el estado, y el numero solo mientras espera', () => {
  const m = e => vistaSolicitante({ ...base, estado: e }, '22').mensaje;
  assert.match(m('pendiente'), /Esperando que Nico toque el número 22/);
  assert.match(m('verificado'), /es de verdad/);
  assert.match(m('no_soy_yo'), /Es una estafa/);
  assert.match(m('rechazado'), /No transfiera/);
  assert.match(m('expirado'), /número de siempre/);
  for (const e of Object.values(ESTADOS)) assert.ok(m(e), e);
});

test('una verificacion pendiente se ve vencida aunque la tarea programada aun no la marque', () => {
  assert.equal(estadoEfectivo(base, 999), 'pendiente');
  assert.equal(estadoEfectivo(base, 1000), 'expirado');
  assert.equal(estadoEfectivo({ ...base, estado: 'verificado' }, 5000), 'verificado');   // una respuesta final no cambia
});

test('nombreCorto quita el parentesco', () => {
  assert.equal(nombreCorto('Rosa (abuela)'), 'Rosa');
  assert.equal(nombreCorto('Nico'), 'Nico');
});
