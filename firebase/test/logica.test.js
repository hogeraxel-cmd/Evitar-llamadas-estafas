// Pruebas de la logica (functions/src/logica.js) contra el emulador de Firestore.
import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import * as L from '../functions/src/logica.js';

const PROYECTO = 'demo-alo-seguro';
const host = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
let db;
// Misma configuracion por defecto que usa functions/index.js (initializeApp() sin opciones).
process.env.GCLOUD_PROJECT ??= PROYECTO;
before(() => { db = getFirestore(initializeApp()); });
beforeEach(async () => { await fetch(`http://${host}/emulator/v1/projects/${PROYECTO}/databases/(default)/documents`, { method: 'DELETE' }); });

const T0 = 1_800_000_000_000;
const C = { consentimiento: L.VERSION_CONSENTIMIENTO };   // las condiciones aceptadas
const falla = (promesa, codigo, patron) => assert.rejects(promesa, e => e instanceof L.ErrorApp && e.codigo === codigo && (!patron || patron.test(e.message)), `esperaba ${codigo}`);
const alertas = async () => (await db.collection('alertas').orderBy('cuando').get()).docs.map(d => d.data());

// Camila crea la familia (admin) e invita a Rosa y Nico.
async function familia() {
  const { familiaId } = await L.crearFamilia(db, 'camila', { ...C, nombreFamilia: 'Los Perez', nombre: 'Camila (hija)', rol: 'familiar', telefono: '+56 9 2222 2222' }, { ahora: T0 });
  const unir = async (uid, nombre, rol, desfase) => {
    const { codigo } = await L.crearInvitacion(db, 'camila', { ahora: T0 });
    await L.unirse(db, uid, { ...C, codigo, nombre, rol }, { ahora: T0 + desfase });
  };
  await unir('rosa', 'Rosa (abuela)', 'adulto_mayor', 1000);
  await unir('nico', 'Nico (nieto)', 'familiar', 2000);
  return familiaId;
}

test('crear familia deja a quien la crea como admin y no se puede crear otra', async () => {
  const { familiaId } = await L.crearFamilia(db, 'camila', { ...C, nombreFamilia: 'Los Perez', nombre: 'Camila', rol: 'familiar' }, { ahora: T0 });
  const m = (await db.doc(`familias/${familiaId}/miembros/camila`).get()).data();
  assert.equal(m.admin, true);
  assert.equal((await db.doc('usuarios/camila').get()).data().familiaId, familiaId);
  await falla(L.crearFamilia(db, 'camila', { ...C, nombreFamilia: 'Otra', nombre: 'C', rol: 'familiar' }), 'failed-precondition');
});

test('datos invalidos no crean nada', async () => {
  await falla(L.crearFamilia(db, 'x', { ...C, nombreFamilia: '  ', nombre: 'C', rol: 'familiar' }), 'invalid-argument');
  await falla(L.crearFamilia(db, 'x', { ...C, nombreFamilia: 'F', nombre: 'C', rol: 'admin' }), 'invalid-argument');
  await falla(L.crearFamilia(db, 'x', { ...C, nombreFamilia: 'F', nombre: 'C', rol: 'familiar', telefono: '123' }), 'invalid-argument');
  assert.equal((await db.collection('familias').get()).size, 0);
});

test('invitaciones: solo el admin invita, el codigo es de un solo uso y se guarda como hash', async () => {
  const fid = await familia();
  const { codigo } = await L.crearInvitacion(db, 'camila', { ahora: T0 });
  const ids = (await db.collection('invitaciones').get()).docs.map(d => d.id);
  assert.ok(!ids.some(id => id.includes(codigo)), 'el codigo no debe estar en claro');
  await L.unirse(db, 'eva', { ...C, codigo, nombre: 'Eva', rol: 'familiar' }, { ahora: T0 });
  assert.equal((await db.doc('usuarios/eva').get()).data().familiaId, fid);
  await falla(L.unirse(db, 'otro', { ...C, codigo, nombre: 'Otro', rol: 'familiar' }, { ahora: T0 }), 'not-found', /inválido o vencido/);
  await falla(L.crearInvitacion(db, 'rosa'), 'permission-denied');   // Rosa no es admin
  await falla(L.crearInvitacion(db, 'desconocido'), 'permission-denied');
});

test('una invitacion vence a las 24 horas y los codigos falsos no sirven', async () => {
  await L.crearFamilia(db, 'camila', { ...C, nombreFamilia: 'F', nombre: 'Camila', rol: 'familiar' }, { ahora: T0 });
  const { codigo } = await L.crearInvitacion(db, 'camila', { ahora: T0 });
  await falla(L.unirse(db, 'a', { ...C, codigo, nombre: 'A', rol: 'familiar' }, { ahora: T0 + L.VIGENCIA_INVITACION_MS + 1 }), 'not-found');
  await falla(L.unirse(db, 'a', { ...C, codigo: 'ZZZZZZZZ', nombre: 'A', rol: 'familiar' }, { ahora: T0 }), 'not-found');
  await falla(L.unirse(db, 'a', { ...C, codigo: '', nombre: 'A', rol: 'familiar' }, { ahora: T0 }), 'not-found');
});

test('unirse con nombre invalido no gasta el codigo', async () => {
  await L.crearFamilia(db, 'camila', { ...C, nombreFamilia: 'F', nombre: 'Camila', rol: 'familiar' }, { ahora: T0 });
  const { codigo } = await L.crearInvitacion(db, 'camila', { ahora: T0 });
  await falla(L.unirse(db, 'a', { ...C, codigo, nombre: '  ', rol: 'familiar' }, { ahora: T0 }), 'invalid-argument');
  await L.unirse(db, 'a', { ...C, codigo, nombre: 'Ana', rol: 'familiar' }, { ahora: T0 });   // el mismo codigo aun sirve
});

test('adivinar codigos queda limitado a 10 intentos por hora y luego se reinicia', async () => {
  await L.crearFamilia(db, 'camila', { ...C, nombreFamilia: 'F', nombre: 'Camila', rol: 'familiar' }, { ahora: T0 });
  for (let i = 0; i < L.MAX_INTENTOS_INVITACION; i++) await falla(L.unirse(db, 'atacante', { ...C, codigo: 'AAAAAAA' + i, nombre: 'X', rol: 'familiar' }, { ahora: T0 }), 'not-found');
  await falla(L.unirse(db, 'atacante', { ...C, codigo: 'AAAAAAAZ', nombre: 'X', rol: 'familiar' }, { ahora: T0 + 1000 }), 'resource-exhausted');
  // ni siquiera con el codigo bueno, mientras dure el bloqueo
  const { codigo } = await L.crearInvitacion(db, 'camila', { ahora: T0 });
  await falla(L.unirse(db, 'atacante', { ...C, codigo, nombre: 'X', rol: 'familiar' }, { ahora: T0 + 2000 }), 'resource-exhausted');
  await L.unirse(db, 'atacante', { ...C, codigo, nombre: 'X', rol: 'familiar' }, { ahora: T0 + 3600_001 });
});

test('verificar: crea 6 opciones, el numero correcto esta en privado y entre las opciones', async () => {
  await familia();
  const r = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 });
  const v = (await db.doc(`verificaciones/${r.id}`).get()).data();
  const priv = (await db.doc(`verificaciones/${r.id}/privado/desafio`).get()).data();
  assert.equal(v.opciones.length, 6);
  assert.equal(new Set(v.opciones).size, 6);
  assert.ok(v.opciones.includes(priv.desafio));
  assert.equal(r.desafio, priv.desafio);
  assert.ok(!JSON.stringify(v).includes('desafio'), 'el documento que lee Nico no debe traer el numero');
  assert.equal(v.expira, T0 + L.VIGENCIA_VERIFICACION_MS);
  assert.equal(v.solicitante, 'Rosa');   // nombre corto, sin "(abuela)"
  assert.match(r.mensaje, /Esperando que Nico/);
});

test('verificar: validaciones de familia, de uno mismo y de sesion', async () => {
  await familia();
  await L.crearFamilia(db, 'eva', { ...C, nombreFamilia: 'Otra', nombre: 'Eva', rol: 'familiar' }, { ahora: T0 });
  await falla(L.crearVerificacion(db, 'rosa', { objetivoId: 'eva' }), 'invalid-argument', /misma familia/);
  await falla(L.crearVerificacion(db, 'rosa', { objetivoId: 'rosa' }), 'invalid-argument', /uno mismo/);
  await falla(L.crearVerificacion(db, 'rosa', {}), 'invalid-argument');
  await falla(L.crearVerificacion(db, 'nadie', { objetivoId: 'nico' }), 'permission-denied');
  await falla(L.crearVerificacion(db, 'eva', { objetivoId: 'nico' }), 'invalid-argument');
});

test('si Rosa toca dos veces, se reusa la pendiente y los numeros coinciden; vencida, se crea otra', async () => {
  await familia();
  const a = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 });
  const b = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 + 5000 });
  assert.equal(b.id, a.id);
  assert.equal(b.desafio, a.desafio);
  assert.equal((await db.collection('verificaciones').get()).size, 1);
  const c = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 + L.VIGENCIA_VERIFICACION_MS + 1 });
  assert.notEqual(c.id, a.id);
});

test('Nico elige el numero correcto: verificado y sin alertas', async () => {
  await familia();
  const r = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 });
  const out = await L.responderVerificacion(db, 'nico', { id: r.id, eleccion: r.desafio }, { ahora: T0 + 10_000 });
  assert.equal(out.estado, 'verificado');
  assert.match(out.mensaje, /es de verdad/);
  assert.equal((await alertas()).length, 0);
});

test('numero equivocado: rechazado y alerta media', async () => {
  await familia();
  const r = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 });
  const mal = (await db.doc(`verificaciones/${r.id}`).get()).data().opciones.find(o => o !== r.desafio);
  assert.equal((await L.responderVerificacion(db, 'nico', { id: r.id, eleccion: mal }, { ahora: T0 + 1000 })).estado, 'rechazado');
  const [a] = await alertas();
  assert.equal(a.gravedad, 'media');
  assert.match(a.texto, /número equivocado/);
});

test('"No soy yo": estafa confirmada y alerta alta que nombra a las dos personas', async () => {
  await familia();
  const r = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 });
  const out = await L.responderVerificacion(db, 'nico', { id: r.id, noSoyYo: true }, { ahora: T0 + 1000 });
  assert.equal(out.estado, 'no_soy_yo');
  assert.match(out.mensaje, /estafa/i);
  const [a] = await alertas();
  assert.equal(a.gravedad, 'alta');
  assert.match(a.texto, /alguien llamó a Rosa haciéndose pasar por Nico/);
  assert.equal(a.familiaId, (await db.doc('usuarios/rosa').get()).data().familiaId);
});

test('solo Nico responde; Rosa o Camila no pueden responder por el', async () => {
  await familia();
  const r = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 });
  for (const uid of ['rosa', 'camila']) await falla(L.responderVerificacion(db, uid, { id: r.id, eleccion: r.desafio }, { ahora: T0 }), 'permission-denied');
  await falla(L.responderVerificacion(db, 'nico', { id: 'no-existe', eleccion: '11' }, { ahora: T0 }), 'not-found');
  assert.equal((await db.doc(`verificaciones/${r.id}`).get()).data().estado, 'pendiente');
});

test('una respuesta final no se puede cambiar', async () => {
  await familia();
  const r = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 });
  await L.responderVerificacion(db, 'nico', { id: r.id, noSoyYo: true }, { ahora: T0 + 1000 });
  const out = await L.responderVerificacion(db, 'nico', { id: r.id, eleccion: r.desafio }, { ahora: T0 + 2000 });
  assert.equal(out.estado, 'no_soy_yo');
  assert.equal((await alertas()).length, 1);
});

test('responder tarde: expirado y aviso a la familia, aunque el numero sea el correcto', async () => {
  await familia();
  const r = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 });
  const out = await L.responderVerificacion(db, 'nico', { id: r.id, eleccion: r.desafio }, { ahora: T0 + L.VIGENCIA_VERIFICACION_MS });
  assert.equal(out.estado, 'expirado');
  assert.match((await alertas())[0].texto, /no hubo respuesta/);
});

test('la tarea programada vence las pendientes una sola vez', async () => {
  await familia();
  const r1 = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 });
  await L.crearVerificacion(db, 'rosa', { objetivoId: 'camila' }, { ahora: T0 + 60_000 });
  assert.equal(await L.vencerPendientes(db, { ahora: T0 + 30_000 }), 0);                 // nada vencido aun
  assert.equal(await L.vencerPendientes(db, { ahora: T0 + L.VIGENCIA_VERIFICACION_MS }), 1);   // solo la primera
  assert.equal((await db.doc(`verificaciones/${r1.id}`).get()).data().estado, 'expirado');
  assert.equal(await L.vencerPendientes(db, { ahora: T0 + L.VIGENCIA_VERIFICACION_MS }), 0);   // no duplica
  assert.equal((await alertas()).length, 1);
  assert.equal(await L.vencerPendientes(db, { ahora: T0 + 10 * L.VIGENCIA_VERIFICACION_MS }), 1);
  assert.equal((await alertas()).length, 2);
});

test('numero de siempre y palabra de la familia: validan y exigen ser miembro', async () => {
  const fid = await familia();
  assert.deepEqual(await L.definirTelefono(db, 'nico', { telefono: '+56 (9) 1111-1111' }), { telefono: '+56 9 11111111' });
  assert.equal((await db.doc(`familias/${fid}/miembros/nico`).get()).data().telefono, '+56 9 11111111');
  await falla(L.definirTelefono(db, 'nico', { telefono: '12' }), 'invalid-argument');
  await falla(L.definirTelefono(db, 'intruso', { telefono: '+56 9 1111 1111' }), 'permission-denied');
  await L.definirPalabraClave(db, 'rosa', { palabra: ' chancho ' }, { ahora: T0 });
  assert.equal((await db.doc(`familias/${fid}/ajustes/palabra`).get()).data().palabra, 'chancho');
  await falla(L.definirPalabraClave(db, 'rosa', { palabra: 'ab' }), 'invalid-argument');
  await falla(L.definirPalabraClave(db, 'intruso', { palabra: 'chancho' }), 'permission-denied');
});

test('el modulo de funciones carga y expone todo lo que la app va a llamar', async () => {
  const idx = await import('../functions/index.js');
  for (const n of ['crearFamilia', 'crearInvitacion', 'unirse', 'aceptarCondiciones', 'eliminarCuenta', 'definirTelefono', 'definirPalabraClave', 'crearVerificacion', 'responderVerificacion', 'registrarPush', 'quitarPush', 'vencerVerificaciones', 'limpiarAntiguos']) {
    assert.equal(typeof idx[n], 'function', n);
  }
});


// ---------- avisos push ----------
const tok = n => `token-${n}-`.padEnd(40, 'x');              // 40 caracteres validos
// FCM falso: guarda lo que se le pide enviar y puede declarar tokens muertos.
function fcm({ muertos = [], falla = false } = {}) {
  const enviados = [];
  const notificar = async (tokens, aviso) => {
    if (falla) throw new Error('FCM caido');
    enviados.push({ tokens, aviso });
    return { invalidos: tokens.filter(t => muertos.includes(t)) };
  };
  return { enviados, notificar };
}
const tokensDe = async uid => (await db.doc(`usuarios/${uid}`).get()).data().tokensPush ?? [];

test('registrarPush: guarda el token, no repite y conserva solo los 5 telefonos mas recientes', async () => {
  await familia();
  assert.deepEqual(await L.registrarPush(db, 'nico', { token: tok(1) }), { dispositivos: 1 });
  await L.registrarPush(db, 'nico', { token: tok(1) });                      // el mismo telefono otra vez
  assert.deepEqual(await tokensDe('nico'), [tok(1)]);
  for (let i = 2; i <= 7; i++) await L.registrarPush(db, 'nico', { token: tok(i) });
  const t = await tokensDe('nico');
  assert.equal(t.length, L.MAX_DISPOSITIVOS);
  assert.deepEqual(t, [tok(3), tok(4), tok(5), tok(6), tok(7)]);
});

test('registrarPush: valida el token y exige pertenecer a una familia', async () => {
  await familia();
  for (const malo of ['', 'corto', 'con espacios y simbolos <script>'.padEnd(40, 'x'), null, 'x'.repeat(5000)]) {
    await falla(L.registrarPush(db, 'nico', { token: malo }), 'invalid-argument');
  }
  await falla(L.registrarPush(db, 'desconocido', { token: tok(1) }), 'permission-denied');
});

test('quitarPush borra solo ese token y no falla si no existe', async () => {
  await familia();
  await L.registrarPush(db, 'nico', { token: tok(1) });
  await L.registrarPush(db, 'nico', { token: tok(2) });
  await L.quitarPush(db, 'nico', { token: tok(1) });
  assert.deepEqual(await tokensDe('nico'), [tok(2)]);
  await L.quitarPush(db, 'nico', { token: tok(9) });
  await L.quitarPush(db, 'nadie', { token: tok(1) });
});

test('al pedir una verificacion, solo Nico recibe el aviso, con quien pide y sin el numero', async () => {
  await familia();
  await L.registrarPush(db, 'nico', { token: tok(1) });
  await L.registrarPush(db, 'camila', { token: tok(2) });
  const f = fcm();
  const r = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0, notificar: f.notificar });
  assert.equal(f.enviados.length, 1);
  assert.deepEqual(f.enviados[0].tokens, [tok(1)]);                        // Camila no
  const a = f.enviados[0].aviso;
  assert.match(a.titulo, /Rosa está verificando una llamada/);
  assert.match(a.cuerpo, /Abre Aló Seguro/);
  // El aviso tiene otros numeros (hora de vencimiento, id), asi que buscar el numero secreto en todo el texto daria
  // falsos positivos al azar. Lo que importa: ni el texto visible ni ningun campo llevan el desafio.
  assert.ok(!/\d/.test(`${a.titulo} ${a.cuerpo}`), 'el texto visible del aviso no debe llevar cifras');
  assert.ok(!Object.keys(a).some(k => /desafio/i.test(k)), 'el aviso no debe traer el desafio');
  assert.ok(!Object.values(a).some(v => v === r.desafio || v === Number(r.desafio)), 'ningun campo del aviso es el numero secreto');
  assert.equal(a.vence, T0 + L.VIGENCIA_VERIFICACION_MS);
});

test('si Rosa toca dos veces no se vuelve a molestar a Nico', async () => {
  await familia();
  await L.registrarPush(db, 'nico', { token: tok(1) });
  const f = fcm();
  await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0, notificar: f.notificar });
  await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 + 3000, notificar: f.notificar });
  assert.equal(f.enviados.length, 1);
});

test('sin telefonos registrados no se llama a FCM', async () => {
  await familia();
  const f = fcm();
  await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0, notificar: f.notificar });
  assert.equal(f.enviados.length, 0);
});

test('los tokens que FCM dice que ya no existen se borran', async () => {
  await familia();
  await L.registrarPush(db, 'nico', { token: tok(1) });
  await L.registrarPush(db, 'nico', { token: tok(2) });
  const f = fcm({ muertos: [tok(1)] });
  await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0, notificar: f.notificar });
  assert.deepEqual(await tokensDe('nico'), [tok(2)]);
});

test('si FCM falla, la verificacion se crea igual', async () => {
  await familia();
  await L.registrarPush(db, 'nico', { token: tok(1) });
  const f = fcm({ falla: true });
  const r = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0, notificar: f.notificar });
  assert.equal((await db.doc(`verificaciones/${r.id}`).get()).data().estado, 'pendiente');
  const out = await L.responderVerificacion(db, 'nico', { id: r.id, noSoyYo: true }, { ahora: T0 + 1000, notificar: f.notificar });
  assert.equal(out.estado, 'no_soy_yo');                                   // y la alerta tambien
  assert.equal((await alertas()).length, 1);
});

test('estafa confirmada: suena el telefono de toda la familia, menos el de quien respondio', async () => {
  await familia();
  for (const [u, n] of [['rosa', 1], ['nico', 2], ['camila', 3]]) await L.registrarPush(db, u, { token: tok(n) });
  const r = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 });
  const f = fcm();
  await L.responderVerificacion(db, 'nico', { id: r.id, noSoyYo: true }, { ahora: T0 + 1000, notificar: f.notificar });
  assert.equal(f.enviados.length, 1);
  assert.deepEqual(f.enviados[0].tokens.sort(), [tok(1), tok(3)]);         // Rosa y Camila; Nico no
  assert.equal(f.enviados[0].aviso.titulo, 'Alerta: intento de estafa');
  assert.match(f.enviados[0].aviso.cuerpo, /alguien llamó a Rosa haciéndose pasar por Nico/);
});

test('las verificaciones confirmadas, equivocadas o vencidas NO hacen sonar a la familia', async () => {
  await familia();
  for (const [u, n] of [['rosa', 1], ['nico', 2], ['camila', 3]]) await L.registrarPush(db, u, { token: tok(n) });
  const f = fcm();
  const ok = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 });
  await L.responderVerificacion(db, 'nico', { id: ok.id, eleccion: ok.desafio }, { ahora: T0 + 1000, notificar: f.notificar });
  const mal = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 + 2000 });
  const equivocado = (await db.doc(`verificaciones/${mal.id}`).get()).data().opciones.find(o => o !== mal.desafio);
  await L.responderVerificacion(db, 'nico', { id: mal.id, eleccion: equivocado }, { ahora: T0 + 3000, notificar: f.notificar });
  const tarde = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 + 10_000 });
  await L.responderVerificacion(db, 'nico', { id: tarde.id, eleccion: tarde.desafio }, { ahora: T0 + 10_000 + L.VIGENCIA_VERIFICACION_MS, notificar: f.notificar });
  assert.equal(f.enviados.length, 0);
});


// ---------- consentimiento ----------
test('sin aceptar las condiciones no se crea la familia ni se entra con un codigo', async () => {
  await falla(L.crearFamilia(db, 'camila', { nombreFamilia: 'F', nombre: 'Camila', rol: 'familiar' }), 'failed-precondition', /condiciones/);
  await falla(L.crearFamilia(db, 'camila', { nombreFamilia: 'F', nombre: 'Camila', rol: 'familiar', consentimiento: 'version-vieja' }), 'failed-precondition');
  assert.equal((await db.collection('familias').get()).size, 0);
  await L.crearFamilia(db, 'camila', { ...C, nombreFamilia: 'F', nombre: 'Camila', rol: 'familiar' }, { ahora: T0 });
  const { codigo } = await L.crearInvitacion(db, 'camila', { ahora: T0 });
  await falla(L.unirse(db, 'rosa', { codigo, nombre: 'Rosa', rol: 'adulto_mayor' }, { ahora: T0 }), 'failed-precondition', /condiciones/);
  assert.equal((await db.doc('usuarios/rosa').get()).exists, false);
  assert.equal((await db.doc('intentosInvitacion/rosa').get()).exists, false, 'no cuenta como intento de adivinar el codigo');
  await L.unirse(db, 'rosa', { ...C, codigo, nombre: 'Rosa', rol: 'adulto_mayor' }, { ahora: T0 });   // el codigo seguia vigente
});

test('queda guardado que version de las condiciones acepto cada persona y cuando', async () => {
  await familia();
  for (const uid of ['camila', 'rosa', 'nico']) {
    assert.deepEqual((await db.doc(`usuarios/${uid}`).get()).data().consentimiento.version, L.VERSION_CONSENTIMIENTO);
  }
  assert.equal((await db.doc('usuarios/rosa').get()).data().consentimiento.cuando, T0 + 1000);
});

test('aceptarCondiciones: quien ya tenia cuenta las acepta; version equivocada o desconocido, no', async () => {
  await familia();
  await db.doc('usuarios/rosa').update({ consentimiento: FieldValue.delete() });          // cuenta anterior a las condiciones
  assert.equal((await db.doc('usuarios/rosa').get()).data().consentimiento, undefined);
  await falla(L.aceptarCondiciones(db, 'rosa', { version: 'otra' }), 'failed-precondition');
  await falla(L.aceptarCondiciones(db, 'desconocido', { version: L.VERSION_CONSENTIMIENTO }), 'permission-denied');
  await L.aceptarCondiciones(db, 'rosa', { version: L.VERSION_CONSENTIMIENTO }, { ahora: T0 + 5 });
  assert.deepEqual((await db.doc('usuarios/rosa').get()).data().consentimiento, { version: L.VERSION_CONSENTIMIENTO, cuando: T0 + 5 });
});

// ---------- borrar la cuenta ----------
const existe = async ruta => (await db.doc(ruta).get()).exists;
// Rosa verifica a Nico (el responde "no soy yo": alerta alta) y a Camila (confirma). Devuelve los ids.
async function conHistorial(fid) {
  const v1 = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 + 10_000 });
  await L.responderVerificacion(db, 'nico', { id: v1.id, noSoyYo: true }, { ahora: T0 + 11_000 });
  const v2 = await L.crearVerificacion(db, 'rosa', { objetivoId: 'camila' }, { ahora: T0 + 20_000 });
  await L.responderVerificacion(db, 'camila', { id: v2.id, eleccion: v2.desafio }, { ahora: T0 + 21_000 });
  await L.definirPalabraClave(db, 'rosa', { palabra: 'chancho' }, { ahora: T0 });
  return { v1: v1.id, v2: v2.id, fid };
}

test('eliminarCuenta exige confirmar y no borra nada si no se confirma', async () => {
  await familia();
  await falla(L.eliminarCuenta(db, 'nico', {}), 'failed-precondition', /confirmar/);
  await falla(L.eliminarCuenta(db, 'nico', { confirmar: 'si' }), 'failed-precondition');
  assert.ok(await existe('usuarios/nico'));
});

test('borrar a un familiar: se van su cuenta, sus verificaciones y las alertas que mencionan su nombre; el resto queda', async () => {
  const fid = await familia();
  const { v1, v2 } = await conHistorial(fid);
  await L.registrarPush(db, 'nico', { token: tok(1) });
  const borradas = [];
  await L.eliminarCuenta(db, 'nico', { confirmar: true }, { borrarAuth: async uid => borradas.push(uid) });
  assert.deepEqual(borradas, ['nico']);
  assert.equal(await existe('usuarios/nico'), false);
  assert.equal(await existe(`familias/${fid}/miembros/nico`), false);
  assert.equal(await existe(`verificaciones/${v1}`), false);
  assert.equal(await existe(`verificaciones/${v1}/privado/desafio`), false);
  assert.equal((await alertas()).length, 0, 'la alerta de la estafa en la que participo tambien se borra');
  // lo demas sigue
  assert.ok(await existe(`verificaciones/${v2}`));
  assert.ok(await existe('usuarios/rosa') && await existe('usuarios/camila'));
  assert.equal((await db.collection(`familias/${fid}/miembros`).get()).size, 2);
  assert.ok(await existe(`familias/${fid}/ajustes/palabra`));
});

test('si se va quien administraba y quedan otros, pasa a la persona mas antigua', async () => {
  const fid = await familia();
  await L.eliminarCuenta(db, 'camila', { confirmar: true });
  assert.equal((await db.doc(`familias/${fid}/miembros/rosa`).get()).data().admin, true);     // Rosa entro antes que Nico
  assert.equal((await db.doc(`familias/${fid}/miembros/nico`).get()).data().admin, false);
  const { codigo } = await L.crearInvitacion(db, 'rosa', { ahora: T0 });                      // y ya puede invitar
  assert.equal(codigo.length, 8);
});

test('si se va la ultima persona, desaparece la familia con todo lo suyo', async () => {
  const fid = await familia();
  await conHistorial(fid);
  await L.crearInvitacion(db, 'camila', { ahora: T0 });                                       // una invitacion sin usar
  for (const uid of ['nico', 'rosa', 'camila']) await L.eliminarCuenta(db, uid, { confirmar: true });
  for (const coleccion of ['familias', 'verificaciones', 'alertas', 'invitaciones', 'usuarios']) {
    assert.equal((await db.collection(coleccion).get()).size, 0, coleccion);
  }
  assert.equal((await db.collection(`familias/${fid}/miembros`).get()).size, 0);
  assert.equal(await existe(`familias/${fid}/ajustes/palabra`), false);
});

test('borrar una cuenta no toca a otra familia', async () => {
  await familia();
  await L.crearFamilia(db, 'eva', { ...C, nombreFamilia: 'Otra', nombre: 'Eva', rol: 'familiar' }, { ahora: T0 });
  const { codigo } = await L.crearInvitacion(db, 'eva', { ahora: T0 });
  await L.eliminarCuenta(db, 'camila', { confirmar: true });
  await L.eliminarCuenta(db, 'rosa', { confirmar: true });
  await L.eliminarCuenta(db, 'nico', { confirmar: true });
  assert.ok(await existe('usuarios/eva'));
  assert.equal((await db.collection('familias').get()).size, 1);
  assert.ok(codigo && (await db.collection('invitaciones').get()).size === 1);
});

test('si se interrumpe al borrar la cuenta de acceso, se puede repetir y termina bien', async () => {
  await familia();
  await assert.rejects(L.eliminarCuenta(db, 'nico', { confirmar: true }, { borrarAuth: async () => { throw new Error('red caida'); } }), /red caida/);
  assert.equal(await existe('usuarios/nico'), false, 'los datos ya se habian borrado');
  const borradas = [];
  await L.eliminarCuenta(db, 'nico', { confirmar: true }, { borrarAuth: async uid => borradas.push(uid) });   // reintento
  assert.deepEqual(borradas, ['nico']);
  await L.eliminarCuenta(db, 'quien-nunca-entro', { confirmar: true });                                      // sin familia: tampoco falla
});

// ---------- retencion ----------
test('limpiarAntiguos borra verificaciones y alertas de mas de 90 dias y deja lo reciente', async () => {
  const fid = await familia();
  const dia = 86_400_000;
  const vieja = await L.crearVerificacion(db, 'rosa', { objetivoId: 'nico' }, { ahora: T0 + 1000 });
  await L.responderVerificacion(db, 'nico', { id: vieja.id, noSoyYo: true }, { ahora: T0 + 2000 });
  const nueva = await L.crearVerificacion(db, 'rosa', { objetivoId: 'camila' }, { ahora: T0 + 80 * dia });
  await L.responderVerificacion(db, 'camila', { id: nueva.id, noSoyYo: true }, { ahora: T0 + 80 * dia + 1000 });
  assert.equal((await alertas()).length, 2);
  const r = await L.limpiarAntiguos(db, { ahora: T0 + 91 * dia });
  assert.deepEqual(r, { verificaciones: 1, alertas: 1 });
  assert.equal(await existe(`verificaciones/${vieja.id}`), false);
  assert.equal(await existe(`verificaciones/${vieja.id}/privado/desafio`), false);
  assert.ok(await existe(`verificaciones/${nueva.id}`));
  assert.equal((await alertas()).length, 1);
  assert.ok(await existe(`familias/${fid}`), 'la familia y sus datos no se tocan');
  assert.deepEqual(await L.limpiarAntiguos(db, { ahora: T0 + 91 * dia }), { verificaciones: 0, alertas: 0 });   // ya no queda nada viejo
});
