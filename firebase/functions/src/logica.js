// Logica de Alo Seguro sobre Firestore (etapa 2). Es la de src/verificacion.js, pero guardada en
// la nube y ejecutada por Cloud Functions: el celular no es de fiar, asi que nada de esto corre alli.
//
// Cada funcion recibe `db` (Firestore de firebase-admin), el `uid` de quien llama (ya autenticado
// por Firebase) y los datos. Todas aceptan `ahora` para poder probarlas con un reloj falso.
import { randomInt, createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { ESTADOS, nombreCorto, vistaSolicitante, VERSION_CONSENTIMIENTO } from './textos.js';

export { ESTADOS, nombreCorto, VERSION_CONSENTIMIENTO };

export class ErrorApp extends Error {
  // codigo usa los mismos nombres que HttpsError: 'invalid-argument', 'permission-denied',
  // 'not-found', 'failed-precondition', 'resource-exhausted'.
  constructor(codigo, mensaje) { super(mensaje); this.codigo = codigo; }
}

export const ROLES = ['adulto_mayor', 'familiar'];
export const VIGENCIA_VERIFICACION_MS = 120_000;
export const VIGENCIA_INVITACION_MS = 24 * 3600_000;   // plan: la invitacion vence en 24 h
export const MAX_INTENTOS_INVITACION = 10;             // por persona y por hora
export const MAX_DISPOSITIVOS = 5;                     // telefonos con avisos por persona
export const DIAS_RETENCION = 90;                      // verificaciones y alertas se borran solas despues de este tiempo
const NUM_OPCIONES = 6;
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sin 0/O/1/I

const sha = s => createHash('sha256').update(s).digest('hex');
const dosDigitos = () => String(randomInt(10, 100));
// Deja solo digitos, espacios y un "+" inicial (se usa en un enlace tel:).
export const limpiarTelefono = t => String(t ?? '').replace(/[^\d+ ]/g, '').replace(/(?!^)\+/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);

function mezclar(lista) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(0, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function texto(valor, campo, { min = 1, max = 60 } = {}) {
  const v = String(valor ?? '').trim().replace(/\s+/g, ' ');
  if (v.length < min) throw new ErrorApp('invalid-argument', `Falta ${campo}`);
  if (v.length > max) throw new ErrorApp('invalid-argument', `${campo} es demasiado largo`);
  return v;
}
// Nadie entra sin aceptar las condiciones vigentes: se guarda que version aceptó y cuándo.
function exigirConsentimiento(datos) {
  if (datos?.consentimiento !== VERSION_CONSENTIMIENTO) throw new ErrorApp('failed-precondition', 'Debe aceptar las condiciones de uso y de privacidad para continuar.');
}
function telefonoOpcional(t) {
  const v = limpiarTelefono(t);
  if (v && v.replace(/\D/g, '').length < 8) throw new ErrorApp('invalid-argument', 'Número muy corto');
  return v;
}

const refUsuario = (db, uid) => db.doc(`usuarios/${uid}`);

async function familiaDe(tx, db, uid) {
  const u = await tx.get(refUsuario(db, uid));
  if (!u.exists) throw new ErrorApp('permission-denied', 'No pertenece a ninguna familia');
  return u.data().familiaId;
}

// ---------- familias e invitaciones ----------
export async function crearFamilia(db, uid, datos, { ahora = Date.now() } = {}) {
  const nombreFamilia = texto(datos?.nombreFamilia, 'el nombre de la familia');
  const nombre = texto(datos?.nombre, 'el nombre');
  if (!ROLES.includes(datos?.rol)) throw new ErrorApp('invalid-argument', 'Rol invalido');
  const telefono = telefonoOpcional(datos?.telefono);
  exigirConsentimiento(datos);
  return db.runTransaction(async tx => {
    if ((await tx.get(refUsuario(db, uid))).exists) throw new ErrorApp('failed-precondition', 'Ya pertenece a una familia');
    const familiaRef = db.collection('familias').doc();
    tx.set(familiaRef, { nombre: nombreFamilia, creada: ahora });
    tx.set(familiaRef.collection('miembros').doc(uid), { nombre, rol: datos.rol, admin: true, telefono, creada: ahora });
    tx.set(refUsuario(db, uid), { familiaId: familiaRef.id, consentimiento: { version: VERSION_CONSENTIMIENTO, cuando: ahora } });
    return { familiaId: familiaRef.id };
  });
}

// Solo el admin invita. El codigo se guarda como hash: ni leyendo la base se puede usar.
export async function crearInvitacion(db, uid, { ahora = Date.now() } = {}) {
  return db.runTransaction(async tx => {
    const familiaId = await familiaDe(tx, db, uid);
    const yo = await tx.get(db.doc(`familias/${familiaId}/miembros/${uid}`));
    if (!yo.exists || yo.data().admin !== true) throw new ErrorApp('permission-denied', 'Solo quien creó la familia puede invitar');
    const codigo = Array.from({ length: 8 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');
    const vence = ahora + VIGENCIA_INVITACION_MS;
    tx.set(db.doc(`invitaciones/${sha(codigo)}`), { familiaId, creadaPor: uid, vence, usada: false });
    return { codigo, vence };
  });
}

// Cuenta el intento ANTES de mirar el codigo y en su propia transaccion: si no, un intento
// fallido revertiria su propio conteo y se podrian probar codigos sin limite.
async function contarIntento(db, uid, ahora) {
  await db.runTransaction(async tx => {
    const ref = db.doc(`intentosInvitacion/${uid}`);
    const d = await tx.get(ref);
    const { n = 0, desde = 0 } = d.exists ? d.data() : {};
    const nuevaVentana = ahora - desde >= 3600_000;
    if (!nuevaVentana && n >= MAX_INTENTOS_INVITACION) throw new ErrorApp('resource-exhausted', 'Demasiados intentos. Espere una hora.');
    tx.set(ref, nuevaVentana ? { n: 1, desde: ahora } : { n: n + 1, desde });
  });
}

export async function unirse(db, uid, datos, { ahora = Date.now() } = {}) {
  const nombre = texto(datos?.nombre, 'el nombre');
  if (!ROLES.includes(datos?.rol)) throw new ErrorApp('invalid-argument', 'Rol invalido');
  const telefono = telefonoOpcional(datos?.telefono);
  exigirConsentimiento(datos);                                  // antes de contar el intento: no lo gasta
  const codigo = String(datos?.codigo ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  await contarIntento(db, uid, ahora);
  return db.runTransaction(async tx => {
    if ((await tx.get(refUsuario(db, uid))).exists) throw new ErrorApp('failed-precondition', 'Ya pertenece a una familia');
    const refInv = db.doc(`invitaciones/${sha(codigo)}`);
    const inv = await tx.get(refInv);
    if (!codigo || !inv.exists || inv.data().usada || inv.data().vence <= ahora) throw new ErrorApp('not-found', 'Código inválido o vencido');
    const { familiaId } = inv.data();
    tx.set(db.doc(`familias/${familiaId}/miembros/${uid}`), { nombre, rol: datos.rol, admin: false, telefono, creada: ahora });
    tx.set(refUsuario(db, uid), { familiaId, consentimiento: { version: VERSION_CONSENTIMIENTO, cuando: ahora } });
    tx.update(refInv, { usada: true, usadaPor: uid, usadaEn: ahora });   // un solo uso
    return { familiaId };
  });
}

// Quien ya tenía cuenta antes de las condiciones (o si cambian) las acepta aquí.
export async function aceptarCondiciones(db, uid, { version }, { ahora = Date.now() } = {}) {
  if (version !== VERSION_CONSENTIMIENTO) throw new ErrorApp('failed-precondition', 'Las condiciones cambiaron. Recargue la página e intente de nuevo.');
  const ref = refUsuario(db, uid);
  return db.runTransaction(async tx => {
    if (!(await tx.get(ref)).exists) throw new ErrorApp('permission-denied', 'No pertenece a ninguna familia');
    tx.update(ref, { consentimiento: { version, cuando: ahora } });
    return { ok: true };
  });
}

// ---------- borrar datos ----------
async function borrarVarios(refs) { await Promise.all(refs.map(r => r.delete())); }

// Una verificacion, su numero secreto y las alertas que nacieron de ella.
async function borrarVerificacion(db, ref) {
  const alertas = await db.collection('alertas').where('solicitudId', '==', ref.id).get();
  await borrarVarios(alertas.docs.map(d => d.ref));
  await ref.collection('privado').doc('desafio').delete();
  await ref.delete();
}

async function borrarFamilia(db, familiaId) {
  const vs = await db.collection('verificaciones').where('familiaId', '==', familiaId).get();
  for (const v of vs.docs) await borrarVerificacion(db, v.ref);
  const [alertas, invitaciones] = await Promise.all([
    db.collection('alertas').where('familiaId', '==', familiaId).get(),
    db.collection('invitaciones').where('familiaId', '==', familiaId).get(),
  ]);
  await borrarVarios([...alertas.docs, ...invitaciones.docs].map(d => d.ref));
  await db.doc(`familias/${familiaId}/ajustes/palabra`).delete();
  await db.doc(`familias/${familiaId}`).delete();
}

// Derecho a borrar los propios datos. Se borra: la cuenta, el perfil dentro de la familia, los telefonos
// con avisos, las verificaciones en que participó (y las alertas que nacieron de ellas, que mencionan
// nombres) y las invitaciones que creó. Si era la unica persona, desaparece la familia; si era quien la
// administraba y quedan otras, pasa a la mas antigua. Se puede repetir sin problema si algo se interrumpe.
// `borrarAuth(uid)` borra la cuenta de acceso (se inyecta para poder probarlo sin Firebase Auth).
export async function eliminarCuenta(db, uid, { confirmar } = {}, { borrarAuth } = {}) {
  if (confirmar !== true) throw new ErrorApp('failed-precondition', 'Falta confirmar que quiere borrar sus datos.');
  const u = await refUsuario(db, uid).get();
  const familiaId = u.exists ? u.data().familiaId : null;
  if (familiaId) {
    for (const campo of ['solicitanteId', 'objetivoId']) {
      const vs = await db.collection('verificaciones').where(campo, '==', uid).get();
      for (const v of vs.docs) await borrarVerificacion(db, v.ref);
    }
    const refMiembro = db.doc(`familias/${familiaId}/miembros/${uid}`);
    const eraAdmin = (await refMiembro.get()).data()?.admin === true;
    await refMiembro.delete();
    const quedan = await db.collection(`familias/${familiaId}/miembros`).get();
    if (quedan.empty) await borrarFamilia(db, familiaId);
    else if (eraAdmin && !quedan.docs.some(d => d.data().admin === true)) {
      const masAntiguo = quedan.docs.slice().sort((a, b) => (a.data().creada ?? 0) - (b.data().creada ?? 0))[0];
      await masAntiguo.ref.update({ admin: true });
    }
  }
  const invitaciones = await db.collection('invitaciones').where('creadaPor', '==', uid).get();
  await borrarVarios(invitaciones.docs.map(d => d.ref));
  await Promise.all([refUsuario(db, uid).delete(), db.doc(`intentosInvitacion/${uid}`).delete()]);
  if (borrarAuth) await borrarAuth(uid);                       // al final: si falla, se puede reintentar
  return { ok: true };
}

// Retencion: lo que ya no sirve se borra solo. Corre una vez al dia (functions/index.js).
export async function limpiarAntiguos(db, { ahora = Date.now(), dias = DIAS_RETENCION, tope = 400 } = {}) {
  const limite = ahora - dias * 86400_000;
  const [vs, alertas] = await Promise.all([
    db.collection('verificaciones').where('creada', '<', limite).limit(tope).get(),
    db.collection('alertas').where('cuando', '<', limite).limit(tope).get(),
  ]);
  for (const v of vs.docs) await borrarVerificacion(db, v.ref);
  await borrarVarios(alertas.docs.map(d => d.ref));
  return { verificaciones: vs.size, alertas: alertas.size };
}

// ---------- avisos push ----------
// Los tokens de cada telefono se guardan en usuarios/{uid}.tokensPush, que SOLO lee su dueno
// (los miembros de la familia leen los perfiles de los demas, pero no este documento).
export async function registrarPush(db, uid, { token }) {
  const t = String(token ?? '');
  if (!/^[A-Za-z0-9_:.\-]{20,4096}$/.test(t)) throw new ErrorApp('invalid-argument', 'El teléfono no envió un identificador válido para los avisos.');
  return db.runTransaction(async tx => {
    const ref = refUsuario(db, uid);
    const u = await tx.get(ref);
    if (!u.exists) throw new ErrorApp('permission-denied', 'No pertenece a ninguna familia');
    const tokens = (u.data().tokensPush ?? []).filter(x => x !== t);
    tokens.push(t);
    const quedan = tokens.slice(-MAX_DISPOSITIVOS);          // si hay muchos, se descartan los mas antiguos
    tx.update(ref, { tokensPush: quedan });
    return { dispositivos: quedan.length };
  });
}

export async function quitarPush(db, uid, { token }) {
  await refUsuario(db, uid).update({ tokensPush: FieldValue.arrayRemove(String(token ?? '')) }).catch(() => {});
  return { ok: true };
}

// Manda un aviso a las personas `uids`. `notificar(tokens, aviso)` es quien habla con FCM (se inyecta, asi
// la logica se prueba sin red) y devuelve { invalidos: [...] }: esos tokens ya no existen y se borran.
// Un fallo al avisar NUNCA debe romper la verificacion: se registra y se sigue.
async function avisar(db, notificar, uids, aviso) {
  if (!notificar || !uids.length) return;
  try {
    const snaps = await db.getAll(...uids.map(u => refUsuario(db, u)));
    const dueno = new Map();                                  // token -> documento del usuario
    for (const s of snaps) for (const t of (s.data()?.tokensPush ?? [])) dueno.set(t, s.ref);
    if (!dueno.size) { console.log(JSON.stringify({ evento: 'push-omitido', motivo: 'ninguna persona tiene avisos activados', tag: aviso.tag })); return; }
    const { invalidos = [] } = (await notificar([...dueno.keys()], aviso)) ?? {};
    await Promise.all(invalidos.map(t => dueno.get(t)?.update({ tokensPush: FieldValue.arrayRemove(t) })));
  } catch (e) {
    console.error('No se pudo enviar el aviso push:', e?.message ?? e);
  }
}
async function miembrosDeFamilia(db, familiaId) {
  return (await db.collection(`familias/${familiaId}/miembros`).get()).docs.map(d => d.id);
}

// ---------- perfil y palabra de la familia ----------
// El "numero de siempre": Rosa puede cortar y llamar ahi, aunque el familiar no tenga la app.
export async function definirTelefono(db, uid, { telefono }) {
  const t = limpiarTelefono(telefono);
  if (t.replace(/\D/g, '').length < 8) throw new ErrorApp('invalid-argument', 'Número muy corto');
  return db.runTransaction(async tx => {
    const familiaId = await familiaDe(tx, db, uid);
    tx.update(db.doc(`familias/${familiaId}/miembros/${uid}`), { telefono: t });
    return { telefono: t };
  });
}

export async function definirPalabraClave(db, uid, { palabra }, { ahora = Date.now() } = {}) {
  const p = String(palabra ?? '').trim();
  if (p.length < 3 || p.length > 40) throw new ErrorApp('invalid-argument', 'La palabra debe tener entre 3 y 40 letras');
  return db.runTransaction(async tx => {
    const familiaId = await familiaDe(tx, db, uid);
    tx.set(db.doc(`familias/${familiaId}/ajustes/palabra`), { palabra: p, definidaPor: uid, cuando: ahora });
    return { definida: true };
  });
}

// ---------- verificaciones ----------
export async function crearVerificacion(db, uid, { objetivoId }, { ahora = Date.now(), vigenciaMs = VIGENCIA_VERIFICACION_MS, notificar } = {}) {
  const { vista, nueva } = await db.runTransaction(async tx => {
    const familiaId = await familiaDe(tx, db, uid);
    if (!objetivoId || typeof objetivoId !== 'string') throw new ErrorApp('invalid-argument', 'Falta a quién verificar');
    if (objetivoId === uid) throw new ErrorApp('invalid-argument', 'No se puede verificar a uno mismo');
    const [yo, obj] = await Promise.all([
      tx.get(db.doc(`familias/${familiaId}/miembros/${uid}`)),
      tx.get(db.doc(`familias/${familiaId}/miembros/${objetivoId}`)),
    ]);
    if (!obj.exists) throw new ErrorApp('invalid-argument', 'Solo se puede verificar a alguien de la misma familia');

    // Si ya hay una pendiente hacia el mismo familiar (toco dos veces), se devuelve esa:
    // asi Rosa y Nico siempre ven el mismo numero.
    const previas = await tx.get(db.collection('verificaciones')
      .where('solicitanteId', '==', uid).where('objetivoId', '==', objetivoId).where('estado', '==', ESTADOS.PENDIENTE));
    const vigente = previas.docs.find(d => d.data().expira > ahora);
    if (vigente) {
      const priv = await tx.get(vigente.ref.collection('privado').doc('desafio'));
      return { vista: vistaSolicitante({ id: vigente.id, ...vigente.data() }, priv.data().desafio), nueva: null };
    }

    const desafio = dosDigitos();
    const distractores = new Set();
    while (distractores.size < NUM_OPCIONES - 1) { const d = dosDigitos(); if (d !== desafio) distractores.add(d); }
    const ref = db.collection('verificaciones').doc();
    const v = {
      familiaId, solicitanteId: uid, objetivoId,
      solicitante: nombreCorto(yo.data().nombre), objetivo: nombreCorto(obj.data().nombre),
      opciones: mezclar([desafio, ...distractores]),
      estado: ESTADOS.PENDIENTE, creada: ahora, expira: ahora + vigenciaMs, intentos: 0,
    };
    tx.set(ref, v);
    tx.set(ref.collection('privado').doc('desafio'), { desafio });
    return { vista: vistaSolicitante({ id: ref.id, ...v }, desafio), nueva: { id: ref.id, solicitante: v.solicitante } };
  });
  // Solo la PRIMERA vez: si Rosa toca dos veces se reusa la pendiente y no se vuelve a molestar a Nico.
  if (nueva) {
    await avisar(db, notificar, [objetivoId], {
      titulo: `${nueva.solicitante} está verificando una llamada`,
      cuerpo: `¿Estás hablando con ${nueva.solicitante}? Abre Aló Seguro y toca el número que te diga.`,
      url: '/', tag: `verif-${nueva.id}`, vence: ahora + vigenciaMs,
    });
  }
  return vista;
}

function nuevaAlerta(db, tx, v, gravedad, textoAlerta, ahora) {
  tx.set(db.collection('alertas').doc(), { familiaId: v.familiaId, solicitudId: v.id, gravedad, texto: textoAlerta, cuando: ahora });
}
function textoVencida(v) {
  return `${v.solicitante} pidió verificar a ${v.objetivo} y no hubo respuesta. Conviene llamar a ${v.objetivo} por otro medio.`;
}

export async function responderVerificacion(db, uid, { id, eleccion, noSoyYo = false }, { ahora = Date.now(), notificar } = {}) {
  if (!id || typeof id !== 'string') throw new ErrorApp('invalid-argument', 'Falta la verificación');
  let alertaAlta = null;
  const vista = await db.runTransaction(async tx => {
    alertaAlta = null;                                         // la transaccion puede reintentarse
    const ref = db.doc(`verificaciones/${id}`);
    const [snap, priv] = await Promise.all([tx.get(ref), tx.get(db.doc(`verificaciones/${id}/privado/desafio`))]);
    if (!snap.exists) throw new ErrorApp('not-found', 'Verificación inexistente');
    const v = { id, ...snap.data() };
    if (v.objetivoId !== uid) throw new ErrorApp('permission-denied', 'No autorizado');
    const desafio = priv.data().desafio;
    if (v.estado !== ESTADOS.PENDIENTE) return vistaSolicitante(v, desafio);   // una respuesta final no se cambia

    if (v.expira <= ahora) {                                                     // se paso el tiempo
      tx.update(ref, { estado: ESTADOS.EXPIRADO });
      nuevaAlerta(db, tx, v, 'media', textoVencida(v), ahora);
      return vistaSolicitante({ ...v, estado: ESTADOS.EXPIRADO }, desafio);
    }
    if (noSoyYo === true) {
      tx.update(ref, { estado: ESTADOS.NO_SOY_YO });
      const texto = `Intento de estafa: alguien llamó a ${v.solicitante} haciéndose pasar por ${v.objetivo}. ${v.objetivo} confirmó que no estaba llamando.`;
      nuevaAlerta(db, tx, v, 'alta', texto, ahora);
      alertaAlta = { familiaId: v.familiaId, id: v.id, texto };
      return vistaSolicitante({ ...v, estado: ESTADOS.NO_SOY_YO }, desafio);
    }
    if (String(eleccion) === desafio) {
      tx.update(ref, { estado: ESTADOS.VERIFICADO, intentos: v.intentos + 1 });
      return vistaSolicitante({ ...v, estado: ESTADOS.VERIFICADO }, desafio);
    }
    tx.update(ref, { estado: ESTADOS.RECHAZADO, intentos: v.intentos + 1 });
    nuevaAlerta(db, tx, v, 'media', `${v.solicitante} pidió verificar a ${v.objetivo} y se eligió un número equivocado. No se pudo confirmar la llamada.`, ahora);
    return vistaSolicitante({ ...v, estado: ESTADOS.RECHAZADO }, desafio);
  });
  // Solo las alertas ALTAS hacen sonar los telefonos de la familia (menos el de quien acaba de responder).
  if (alertaAlta) {
    const familia = (await miembrosDeFamilia(db, alertaAlta.familiaId)).filter(m => m !== uid);
    await avisar(db, notificar, familia, { titulo: 'Alerta: intento de estafa', cuerpo: alertaAlta.texto, url: '/', tag: `alerta-${alertaAlta.id}` });
  }
  return vista;
}

// Pasa a "expirado" las verificaciones que se quedaron sin respuesta y avisa a la familia.
// La corre una funcion programada cada minuto; responderVerificacion tambien lo hace al vuelo.
export async function vencerPendientes(db, { ahora = Date.now() } = {}) {
  const vencidas = await db.collection('verificaciones')
    .where('estado', '==', ESTADOS.PENDIENTE).where('expira', '<=', ahora).get();
  let n = 0;
  for (const d of vencidas.docs) {
    const hecho = await db.runTransaction(async tx => {
      const s = await tx.get(d.ref);                                             // otra instancia pudo cambiarla
      if (!s.exists || s.data().estado !== ESTADOS.PENDIENTE || s.data().expira > ahora) return false;
      const v = { id: s.id, ...s.data() };
      tx.update(d.ref, { estado: ESTADOS.EXPIRADO });
      nuevaAlerta(db, tx, v, 'media', textoVencida(v), ahora);
      return true;
    });
    if (hecho) n++;
  }
  return n;
}
