// Proceso de segundo plano que muestra los avisos push cuando la app esta cerrada.
// Se empaqueta con `npm run build:web` en ../public/firebase-messaging-sw.js (Firebase lo busca ahi).
// Los avisos llegan como solo DATOS (functions/index.js) y aqui se decide como mostrarlos, para no duplicarlos.
import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';
import { firebaseConfig } from '../../public/config.js';

const messaging = getMessaging(initializeApp(firebaseConfig));

onBackgroundMessage(messaging, payload => {
  const d = payload.data ?? {};
  return self.registration.showNotification(d.titulo || 'Aló Seguro', {
    body: d.cuerpo || '',
    ...(d.tag ? { tag: d.tag } : {}),            // el mismo pedido no suena dos veces
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    lang: 'es',
    vibrate: [200, 100, 200, 100, 200],
    requireInteraction: true,                     // se queda hasta que la persona lo toque
    data: { url: d.url || '/' },
  });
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
