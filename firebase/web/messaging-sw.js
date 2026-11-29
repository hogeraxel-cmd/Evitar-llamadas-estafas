// Proceso de segundo plano que muestra los avisos push cuando la app esta cerrada.
// Se empaqueta con `npm run build:web` en ../public/firebase-messaging-sw.js (Firebase lo busca ahi).
// Los avisos llegan como solo DATOS (functions/index.js) y aqui se decide como mostrarlos, para no duplicarlos.
import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';
import { firebaseConfig } from '../../public/config.js';
import { tituloAviso, opcionesAviso } from './aviso.js';

const messaging = getMessaging(initializeApp(firebaseConfig));

onBackgroundMessage(messaging, payload => {
  const d = payload.data ?? {};
  return self.registration.showNotification(tituloAviso(d), opcionesAviso(d));
});

// Tocar el aviso abre la app (o trae al frente la que ya estaba abierta).
self.addEventListener('notificationclick', evento => {
  evento.notification.close();
  const destino = new URL(evento.notification.data?.url || '/', self.location.origin).href;
  evento.waitUntil((async () => {
    const abiertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const propia = abiertas.find(c => c.url.startsWith(self.location.origin));
    if (propia) return propia.focus();
    return self.clients.openWindow(destino);
  })());
});
