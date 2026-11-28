// Configuracion publica de la app web. El firebaseConfig NO es un secreto: identifica el proyecto y
// viaja a todos los navegadores. La seguridad esta en las reglas de Firestore, en que las funciones
// validan todo, y (antes de publicar) en restringir la clave por dominio y activar App Check.
export const firebaseConfig = {
  apiKey: 'AIzaSyBsSKBXMtxh98uTABvarCY0s9hb_fmXUVg',
  authDomain: 'alo-seguro.firebaseapp.com',
  projectId: 'alo-seguro',
  storageBucket: 'alo-seguro.firebasestorage.app',
  messagingSenderId: '916954641840',
  appId: '1:916954641840:web:2c5912ce1e61c375909275',
};

// Clave PUBLICA para avisos push (Configuracion del proyecto > Cloud Messaging > Certificados push web).
export const vapidKey = 'BM8UlWLTV7fPPSH1E5Crzx5wqTQuEePivPPhPGPaLa5ra8J-n2m4EIjQI9U1Og_NzgypznVPr2zEqV9zZYZpsIU';

const guardar = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
const leer = k => { try { return localStorage.getItem(k); } catch { return null; } };

// Decide con que backend habla la app:
//  - en el sitio publicado (*.web.app / *.firebaseapp.com): siempre Firebase;
//  - en tu computador: el servidor local, salvo que abras  ?firebase=1  (se recuerda)  o  ?local=1;
//  - ?emulador=1 (solo en localhost) usa los emuladores de Firebase en vez de la nube.
export function elegirModo(loc = globalThis.location) {
  const q = new URLSearchParams(loc.search);
  const publicado = /\.(web\.app|firebaseapp\.com)$/.test(loc.hostname);
  const enLocal = ['localhost', '127.0.0.1'].includes(loc.hostname);
  if (q.has('local')) guardar('modo', null);
  if (q.has('firebase') || q.has('emulador')) guardar('modo', 'firebase');
  const firebase = publicado || q.has('firebase') || q.has('emulador') || (!q.has('local') && leer('modo') === 'firebase');
  return { firebase, emulador: enLocal && q.has('emulador') };
}
