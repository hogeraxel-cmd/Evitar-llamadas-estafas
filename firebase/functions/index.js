// Funciones que la app llama (callable) y la tarea programada. La logica esta en src/logica.js.
// Region: Santiago. Debe coincidir con la ubicacion de Firestore elegida al crear el proyecto.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import * as L from './src/logica.js';

initializeApp();
const REGION = 'southamerica-west1';
// Cloud Scheduler no existe en Santiago (southamerica-west1): publicar ahi la tarea falla con
// "not a valid location". La tarea va en Sao Paulo, que es la region mas cercana que lo tiene;
// igual escribe en Firestore (Santiago) sin problema.
const REGION_TAREA = 'southamerica-east1';

// Habla con Firebase Cloud Messaging. Los avisos son solo de DATOS: el telefono decide como mostrarlos
// (firebase-messaging-sw.js), asi no se duplican. TTL corto: un pedido de verificacion vence en 2 minutos,
// no sirve entregarlo mas tarde. Devuelve los tokens que ya no existen para que se borren.
const TOKEN_MUERTO = ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'];
async function notificar(tokens, aviso) {
  const r = await getMessaging().sendEachForMulticast({
    tokens,
    data: { titulo: aviso.titulo, cuerpo: aviso.cuerpo, url: aviso.url ?? '/', tag: aviso.tag ?? '' },
    webpush: { headers: { Urgency: 'high', TTL: '120' } },
  });
  const invalidos = [];
  r.responses.forEach((x, i) => { if (!x.success && TOKEN_MUERTO.includes(x.error?.code)) invalidos.push(tokens[i]); });
  // Resultado del envio (sin tokens ni datos personales): permite saber si Google lo acepto o por que lo rechazo.
  console.log(JSON.stringify({
    evento: 'push', tag: aviso.tag, aceptados: r.successCount, rechazados: r.failureCount,
    errores: r.responses.filter(x => !x.success).map(x => ({ codigo: x.error?.code, mensaje: x.error?.message })),
  }));
  return { invalidos };
}

// Exige sesion (Firebase Auth) y traduce los errores de la logica a errores que la app entiende.
// El uid sale SIEMPRE de la sesion, nunca de lo que mande el celular.
function llamable(fn) {
  return onCall({ region: REGION }, async req => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'Inicie sesión.');
    try {
      return await fn(getFirestore(), req.auth.uid, req.data ?? {});
    } catch (e) {
      if (e instanceof L.ErrorApp) throw new HttpsError(e.codigo, e.message);
      throw e;
    }
  });
}

export const crearFamilia = llamable(L.crearFamilia);
export const crearInvitacion = llamable(L.crearInvitacion);
export const unirse = llamable(L.unirse);
export const definirTelefono = llamable(L.definirTelefono);
export const definirPalabraClave = llamable(L.definirPalabraClave);
export const crearVerificacion = llamable((db, uid, datos) => L.crearVerificacion(db, uid, datos, { notificar }));
export const responderVerificacion = llamable((db, uid, datos) => L.responderVerificacion(db, uid, datos, { notificar }));
export const aceptarCondiciones = llamable(L.aceptarCondiciones);
// Borra tambien la cuenta de acceso; si ya no existia (se interrumpio antes), no es un error.
const borrarAuth = uid => getAuth().deleteUser(uid).catch(e => { if (e.code !== 'auth/user-not-found') throw e; });
export const eliminarCuenta = llamable((db, uid, datos) => L.eliminarCuenta(db, uid, datos, { borrarAuth }));
export const registrarPush = llamable(L.registrarPush);
export const quitarPush = llamable(L.quitarPush);

export const vencerVerificaciones = onSchedule({ region: REGION_TAREA, schedule: 'every 1 minutes' }, async () => {
  await L.vencerPendientes(getFirestore());
});

// Retencion: cada dia se borran las verificaciones y alertas de mas de 90 dias (ver L.DIAS_RETENCION).
export const limpiarAntiguos = onSchedule({ region: REGION_TAREA, schedule: 'every day 03:30', timeZone: 'America/Santiago' }, async () => {
  const r = await L.limpiarAntiguos(getFirestore());
  console.log(JSON.stringify({ evento: 'limpieza', ...r }));
});
