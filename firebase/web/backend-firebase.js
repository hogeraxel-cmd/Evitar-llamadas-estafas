// Backend de Firebase para la app web. Mismo contrato que public/backend-local.js.
// Se empaqueta con `npm run build:web` y queda en ../public/backend-firebase.js.
//
// Regla de oro: el celular solo LEE (con las reglas de firestore.rules) y todo lo que cambia datos
// pasa por las funciones de la nube, que validan quien es cada persona. Aqui no se decide nada de seguridad.
import { initializeApp } from 'firebase/app';
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber, signOut, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, doc, getDoc, getDocs, collection, query, where, orderBy, onSnapshot, updateDoc, serverTimestamp, connectFirestoreEmulator } from 'firebase/firestore';
import { getFunctions, httpsCallable, connectFunctionsEmulator } from 'firebase/functions';
import { getMessaging, getToken, deleteToken, isSupported, onMessage } from 'firebase/messaging';
import { tituloAviso, opcionesAviso } from './aviso.js';
import { analizar, PREGUNTAS } from '../../src/riesgo.js';
import { vistaSolicitante, vistaObjetivo, estadoEfectivo, VERSION_CONSENTIMIENTO } from '../functions/src/textos.js';

const REGION = 'southamerica-west1';   // debe coincidir con functions/index.js

const MENSAJES = {
  'auth/invalid-phone-number': 'El número no es válido. Escríbalo así: +56 9 1234 5678.',
  'auth/missing-phone-number': 'Escriba su número de celular.',
  'auth/too-many-requests': 'Demasiados intentos. Espere unos minutos e intente de nuevo.',
  'auth/invalid-verification-code': 'El código no es correcto. Revíselo e intente de nuevo.',
  'auth/missing-verification-code': 'Escriba el código de 6 números.',
  'auth/code-expired': 'El código venció. Pida uno nuevo.',
  'auth/captcha-check-failed': 'No se pudo comprobar que usted es una persona. Intente de nuevo.',
  'auth/network-request-failed': 'No hay conexión. Revise su internet.',
  'auth/quota-exceeded': 'Se acabaron los mensajes por hoy. Intente más tarde.',
  'auth/operation-not-allowed': 'Este país no está habilitado para el ingreso por mensaje de texto.',
  'functions/unavailable': 'No hay conexión con el servidor. Intente de nuevo.',
  'functions/unauthenticated': 'Su sesión venció. Vuelva a ingresar.',
  'functions/internal': 'Algo salió mal. Intente de nuevo.',
};
// Los mensajes de nuestras funciones ya vienen en español claro (ej. "Código inválido o vencido"): se muestran tal cual.
function traducir(e) {
  const c = e?.code ?? '';
  if (MENSAJES[c]) return new Error(MENSAJES[c]);
  if (c.startsWith('functions/') && e.message && e.message !== 'internal') return new Error(e.message);
  return new Error('No se pudo completar. Intente de nuevo.');
}

// Solo Chile (la politica de SMS del proyecto tambien lo exige). Acepta 9 1234 5678, 56912345678 y +56 9 1234 5678.
function normalizarTelefono(t) {
  const d = String(t ?? '').replace(/[^\d+]/g, '');
  if (/^\+\d{8,15}$/.test(d)) return d;
  if (/^56\d{9}$/.test(d)) return '+' + d;
  if (/^9\d{8}$/.test(d)) return '+56' + d;
  throw new Error('Escriba su número con el código del país, por ejemplo +56 9 1234 5678.');
}

export function crear(config, { emulador = false, vapidKey } = {}) {
  // En modo emulador se usa un proyecto de PRUEBA (demo-): asi, aunque los emuladores estuvieran apagados,
  // la app jamas llegaria al proyecto real.
  const app = initializeApp(emulador ? { ...config, projectId: 'demo-alo-seguro' } : config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const fn = getFunctions(app, REGION);
  if (emulador) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectFunctionsEmulator(fn, '127.0.0.1', 5001);
    auth.settings.appVerificationDisabledForTesting = true;   // en los emuladores no hay reCAPTCHA real
  }

  let yo = null;
  let confirmacion = null;
  let verificador = null;
  const respondidas = new Set();   // para no volver a mostrar un aviso ya contestado mientras llega la actualizacion

  const llamar = (nombre, datos) => httpsCallable(fn, nombre)(datos ?? {}).then(r => r.data, e => { throw traducir(e); });
  const comoMiembro = (familiaId, d) => { const { vistoEn, ...resto } = d.data(); return { id: d.id, familiaId, ...resto, usaLaApp: vistoEn != null }; };

  async function perfil() {
    const u = auth.currentUser;
    yo = null;
    if (!u) return null;
    const us = await getDoc(doc(db, 'usuarios', u.uid));
    if (!us.exists()) return null;                       // inicio sesion pero aun no tiene familia
    const { familiaId } = us.data();
    const m = await getDoc(doc(db, `familias/${familiaId}/miembros/${u.uid}`));
    if (!m.exists()) return null;
    yo = { ...comoMiembro(familiaId, m), consentimientoOk: us.data().consentimiento?.version === VERSION_CONSENTIMIENTO };
    return yo;
  }

  // ---- avisos push (no existen en los emuladores, que no incluyen mensajeria) ----
  const clave = () => `fcm_${yo?.id}`;
  const leerLocal = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const guardarLocal = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
  const obtenerToken = () => getToken(getMessaging(app), { vapidKey });
  // El navegador avisa al proceso de segundo plano solo si NINGUNA pestaña de la app esta visible. Si hay una visible
  // (por ejemplo en otra ventana) el mensaje llega a la pagina, que lo muestra si la persona no la esta mirando.
  async function mostrarAviso(d) {
    const registros = await navigator.serviceWorker.getRegistrations();
    const reg = registros.find(r => r.scope.includes('firebase-cloud-messaging-push-scope'));
    if (!reg) throw new Error('Los avisos no están activos en este teléfono.');
    await reg.showNotification(tituloAviso(d), opcionesAviso(d));
  }
  let escuchando = false;
  async function escucharConLaAppAbierta() {
    if (escuchando || !(await isSupported().catch(() => false))) return;
    escuchando = true;
    onMessage(getMessaging(app), payload => {
      if (document.hasFocus()) return;           // si la esta mirando, ya ve el pedido en pantalla
      mostrarAviso(payload.data ?? {}).catch(() => {});
    });
  }
  const notificaciones = emulador || !vapidKey ? undefined : {
    // 'activas' | 'inactivas' | 'bloqueadas' | 'no-soportado'
    async estado() {
      if (typeof Notification === 'undefined' || !(await isSupported().catch(() => false))) return 'no-soportado';
      if (Notification.permission === 'denied') return 'bloqueadas';
      return Notification.permission === 'granted' && leerLocal(clave()) ? 'activas' : 'inactivas';
    },
    // Debe llamarse desde un toque de la persona: el navegador no deja pedir el permiso de otra forma.
    async activar() {
      if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') {
        throw new Error('No se activaron los avisos: el navegador no dio permiso.');
      }
      let token;
      try { token = await obtenerToken(); } catch { token = null; }
      if (!token) throw new Error('No se pudieron activar los avisos en este teléfono. Intente de nuevo.');
      await llamar('registrarPush', { token });
      guardarLocal(clave(), token);
    },
    // Muestra un aviso local para comprobar que el navegador y el sistema los dejan pasar (no pasa por Google).
    async probar() {
      await mostrarAviso({ titulo: 'Prueba de avisos', cuerpo: 'Si ve este aviso, su teléfono está listo para recibir los de verdad.', tag: 'prueba' });
    },
    async desactivar() {
      const t = leerLocal(clave());
      if (t) await llamar('quitarPush', { token: t }).catch(() => {});
      try { await deleteToken(getMessaging(app)); } catch { /* ya no estaba */ }
      guardarLocal(clave(), null);
    },
  };

  return {
    modo: 'firebase',
    notificaciones,
    etiquetaSalir: 'Salir',

    // ---- sesion ----
    async iniciar() { await auth.authStateReady(); return perfil(); },
    hayUsuario: () => !!auth.currentUser,
    async enviarCodigo(telefono) {
      const numero = normalizarTelefono(telefono);
      try { verificador?.clear(); } catch { /* ya estaba limpio */ }
      verificador = new RecaptchaVerifier(auth, 'recaptcha', { size: 'invisible' });
      try { confirmacion = await signInWithPhoneNumber(auth, numero, verificador); }
      catch (e) { try { verificador.clear(); } catch { /* nada */ } verificador = null; throw traducir(e); }
    },
    async confirmarCodigo(codigo) {
      if (!confirmacion) throw new Error('Primero pida el código.');
      try { await confirmacion.confirm(String(codigo).trim()); } catch (e) { throw traducir(e); }
      confirmacion = null;
      return perfil();
    },
    async salir() {
      // Este telefono deja de recibir los avisos de esta cuenta (si otra persona entra aqui, no recibe los ajenos).
      const t = yo && leerLocal(clave());
      if (t) await llamar('quitarPush', { token: t }).catch(() => {});
      yo = null; confirmacion = null;
      await signOut(auth);
    },
    marcarVisto() {
      // Unico dato que el celular escribe: avisa a la familia que esta persona ya usa la app.
      if (yo) updateDoc(doc(db, `familias/${yo.familiaId}/miembros/${yo.id}`), { vistoEn: serverTimestamp() }).catch(() => {});
      // Si los avisos ya estaban activados en este telefono, se renueva el token (cambia de vez en cuando)
      // y se restaura despues de volver a ingresar.
      if (notificaciones && typeof Notification !== 'undefined' && Notification.permission === 'granted' && leerLocal(clave())) {
        escucharConLaAppAbierta();
        obtenerToken().then(t => { if (t) { guardarLocal(clave(), t); return llamar('registrarPush', { token: t }); } }).catch(() => {});
      }
    },

    // ---- familia e invitaciones ----
    // El numero con que ingreso es su "numero de siempre" por defecto (se puede cambiar despues).
    // `aceptoCondiciones` lo marca la pantalla de condiciones; el servidor exige la version vigente.
    async crearFamilia({ aceptoCondiciones, ...datos }) {
      await llamar('crearFamilia', { ...datos, telefono: auth.currentUser?.phoneNumber, consentimiento: aceptoCondiciones ? VERSION_CONSENTIMIENTO : undefined });
      return perfil();
    },
    async unirse({ aceptoCondiciones, ...datos }) {
      await llamar('unirse', { ...datos, telefono: auth.currentUser?.phoneNumber, consentimiento: aceptoCondiciones ? VERSION_CONSENTIMIENTO : undefined });
      return perfil();
    },
    // Quien ya tenia cuenta antes de las condiciones (o si cambian) las acepta al volver a ingresar.
    async aceptarCondiciones() { await llamar('aceptarCondiciones', { version: VERSION_CONSENTIMIENTO }); if (yo) yo.consentimientoOk = true; },
    // Borra la cuenta y los datos (el servidor decide que se va con ella). Despues, limpia lo de este telefono.
    async eliminarCuenta() {
      await llamar('eliminarCuenta', { confirmar: true });
      try { await deleteToken(getMessaging(app)); } catch { /* sin avisos activados */ }
      guardarLocal(clave(), null);
      yo = null; confirmacion = null;
      try { await signOut(auth); } catch { /* la cuenta de acceso ya no existe */ }
    },
    invitar: () => llamar('crearInvitacion'),

    // ---- lecturas ----
    async miembros() {
      const s = await getDocs(collection(db, `familias/${yo.familiaId}/miembros`));
      return s.docs.map(d => comoMiembro(yo.familiaId, d));
    },
    async palabra() {
      const d = await getDoc(doc(db, `familias/${yo.familiaId}/ajustes/palabra`));
      return d.exists() ? d.data().palabra : null;
    },
    definirPalabra: palabra => llamar('definirPalabraClave', { palabra }),
    async definirTelefono(telefono) { const r = await llamar('definirTelefono', { telefono }); yo = { ...yo, telefono: r.telefono }; return yo; },

    // ---- verificaciones ----
    crearVerificacion: objetivoId => llamar('crearVerificacion', { objetivoId }),
    seguirVerificacion(sol, cb) {
      let ultimo = null, vencimiento = null;
      const emitir = () => { if (ultimo) cb(vistaSolicitante({ ...ultimo, estado: estadoEfectivo(ultimo) }, sol.desafio)); };
      const parar = onSnapshot(doc(db, 'verificaciones', sol.id), snap => {
        if (!snap.exists()) return;
        ultimo = { id: snap.id, ...snap.data() };
        emitir();
        // Si nadie respondio, la tarea programada tarda hasta un minuto en marcarla vencida: la app no espera.
        clearTimeout(vencimiento);
        if (ultimo.estado === 'pendiente') vencimiento = setTimeout(emitir, Math.max(0, ultimo.expira - Date.now()) + 300);
      }, () => {});
      return () => { parar(); clearTimeout(vencimiento); };
    },
    seguirPendientes(cb) {
      const q = query(collection(db, 'verificaciones'), where('objetivoId', '==', yo.id), where('estado', '==', 'pendiente'));
      let docs = null;
      const emitir = () => docs && cb(docs.filter(v => !respondidas.has(v.id) && estadoEfectivo(v) === 'pendiente').map(vistaObjetivo));
      const parar = onSnapshot(q, snap => { docs = snap.docs.map(d => ({ id: d.id, ...d.data() })); emitir(); }, () => {});
      const reloj = setInterval(emitir, 5000);    // retira un aviso cuando se vence aunque no llegue otra actualizacion
      return () => { parar(); clearInterval(reloj); };
    },
    seguirAlertas(cb) {
      const q = query(collection(db, 'alertas'), where('familiaId', '==', yo.familiaId), orderBy('cuando', 'desc'));
      return onSnapshot(q, snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() })).reverse()), () => {});
    },
    async responder(id, cuerpo) {
      respondidas.add(id);
      try { return await llamar('responderVerificacion', { id, ...cuerpo }); }
      catch (e) { respondidas.delete(id); throw e; }
    },

    // ---- detector: corre en el telefono, el texto de la llamada no sale de ahi ----
    preguntas: () => PREGUNTAS,
    analizar: async datos => analizar(datos),
  };
}
