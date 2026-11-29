// Service worker minimo: hace la app instalable y guarda solo los archivos estaticos.
// Nunca se guardan respuestas de /api (contienen avisos y desafios).
const CACHE = 'alo-seguro-v6';
const ARCHIVOS = ['/', '/styles.css', '/iconos.css', '/app.js', '/texto.js', '/config.js', '/backend-local.js', '/backend-firebase.js', '/ayuda.html', '/privacidad.html', '/icon.svg', '/manifest.webmanifest', '/fonts/atkinson-hyperlegible-latin-400-normal.woff2', '/fonts/atkinson-hyperlegible-latin-700-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.startsWith('/api')) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
