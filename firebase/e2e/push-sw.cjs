// Verifica el proceso de avisos: recibe un push de DATOS (como lo manda FCM) y pide mostrar la notificacion correcta.
// Este navegador sin pantalla no concede el permiso de notificaciones a los procesos de segundo plano, asi que
// se intercepta showNotification para ver QUE pide mostrar.
//   cd firebase && npm run e2e:push        (necesita Playwright; no usa la nube ni los emuladores)
const { chromium } = require('playwright');
const path = require('node:path');
const BASE = 'http://127.0.0.1:3960';
(async () => {
  const { crearServidor } = await import(path.resolve(__dirname, '../../src/server.js'));
  const srv = crearServidor();
  await new Promise(ok => srv.listen(3960, '127.0.0.1', ok));
  const b = await chromium.launch(); const ctx = await b.newContext(); const page = await ctx.newPage();
  await page.goto(BASE + '/index.html?local=1');
  await page.evaluate(async () => {
    const r = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/firebase-cloud-messaging-push-scope' });
    for (let i = 0; i < 50 && !r.active; i++) await new Promise(ok => setTimeout(ok, 100));
  });
  const otra = await ctx.newPage(); await otra.goto('about:blank'); await page.close();   // app "cerrada"
  const cdp = await ctx.newCDPSession(otra); const registros = [];
  cdp.on('ServiceWorker.workerRegistrationUpdated', e => registros.push(...e.registrations));
  await cdp.send('ServiceWorker.enable'); await new Promise(ok => setTimeout(ok, 800));
  const reg = registros.find(r => r.scopeURL.includes('firebase-cloud-messaging-push-scope'));
  const w = ctx.serviceWorkers().find(x => x.url().endsWith('firebase-messaging-sw.js'));
  await w.evaluate(() => { self.__pedidas = []; self.registration.showNotification = (titulo, op) => { self.__pedidas.push({ titulo, ...op }); return Promise.resolve(); }; });
  const enviar = data => cdp.send('ServiceWorker.deliverPushMessage', { origin: BASE, registrationId: reg.registrationId,
    data: JSON.stringify({ from: '916954641840', fcmMessageId: 'p-' + Math.random(), data }) });

  await enviar({ titulo: 'Rosa está verificando una llamada', cuerpo: '¿Estás hablando con Rosa? Abre Aló Seguro y toca el número que te diga.', url: '/', tag: 'verif-123' });
  await new Promise(ok => setTimeout(ok, 1200));
  const [n] = await w.evaluate(() => self.__pedidas);
  console.log('Notificacion pedida:', JSON.stringify(n));
  let fallas = 0;
  const ok = (c, t) => { if (!c) fallas++; console.log(c ? '  OK   ' : '  FALLA', t); };
  ok(n?.titulo === 'Rosa está verificando una llamada', 'titulo correcto');
  ok(/Abre Aló Seguro/.test(n?.body), 'cuerpo correcto');
  ok(n?.tag === 'verif-123', 'lleva tag (el mismo pedido reemplaza al anterior, no suena dos veces)');
  ok(n?.requireInteraction === true, 'se queda hasta que la persona la toque');
  ok(n?.icon === '/icon-192.png', 'usa el icono PNG');
  ok(n?.data?.url === '/', 'al tocarla abre la app');
  ok(!/desafio|número \d\d/i.test(JSON.stringify(n)), 'no incluye ningun numero de verificacion');

  // mensaje sin tag ni titulo: no se rompe y usa valores por defecto
  await enviar({ cuerpo: 'solo cuerpo' });
  await new Promise(ok2 => setTimeout(ok2, 1000));
  const todas = await w.evaluate(() => self.__pedidas);
  ok(todas.length === 2 && todas[1].titulo === 'Aló Seguro' && !('tag' in todas[1]), 'sin titulo ni tag usa "Aló Seguro" y no inventa tag');
  await b.close(); srv.close();
  process.exit(fallas ? 1 : 0);
})().catch(e => { console.error('FALLO', e.message.split('\n')[0]); process.exit(1); });
