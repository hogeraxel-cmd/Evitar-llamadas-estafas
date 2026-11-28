// Service worker minimo: hace la app instalable y guarda solo los archivos estaticos.
// Nunca se guardan respuestas de /api (contienen avisos y desafios).
const CACHE = 'alo-seguro-v5';
const ARCHIVOS = ['/', '/styles.css', '/app.js', '/icon.svg', '/manifest.webmanifest', '/config.js', '/backend-local.js', '/backend-firebase.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.startsWith('/api')) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
