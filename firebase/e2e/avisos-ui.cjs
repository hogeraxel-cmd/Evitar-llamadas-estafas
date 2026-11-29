// Prueba la tarjeta "Avisos en este telefono" en sus 4 estados, sin nube: se sustituye backend-local.js por
// una copia con `notificaciones` simuladas.   cd firebase && npm run e2e:avisos   (necesita Playwright)
const { chromium } = require('playwright');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const PUERTO = 3961;
(async () => {
  const { crearServidor, sembrarDemo } = await import(path.resolve(__dirname, '../../src/server.js'));
  const { ServicioVerificacion } = await import(path.resolve(__dirname, '../../src/verificacion.js'));
  const servicio = new ServicioVerificacion(); sembrarDemo(servicio);
  const srv = crearServidor(servicio);
  await new Promise(ok => srv.listen(PUERTO, '127.0.0.1', ok));
  const original = readFileSync(path.resolve(__dirname, '../../public/backend-local.js'), 'utf8');
  const conAvisos = original.replace("modo: 'local',", "modo: 'local', notificaciones: globalThis.__avisos,");
  if (conAvisos === original) throw new Error('no se pudo preparar el backend de prueba');

  const b = await chromium.launch(); let fallas = 0; const errores = [];
  const ok = (c, t) => { if (!c) fallas++; console.log(c ? '  OK   ' : '  FALLA', t); };
  const abrir = async (estadoInicial, persona) => {
    const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
    p.on('pageerror', e => errores.push(e.message));
    await p.route('**/backend-local.js', r => r.fulfill({ contentType: 'text/javascript', body: conAvisos }));
    await p.addInitScript(estado => {
      // 'inactivas-niega': empieza inactiva y el navegador niega el permiso al intentar activar.
      const niega = estado === 'inactivas-niega';
      let actual = niega ? 'inactivas' : estado; globalThis.__llamadas = [];
      globalThis.__avisos = {
        estado: async () => actual,
        activar: async () => { __llamadas.push('activar'); if (niega) throw new Error('No se activaron los avisos: el navegador no dio permiso.'); actual = 'activas'; },
        probar: async () => { __llamadas.push('probar'); },
        desactivar: async () => { __llamadas.push('desactivar'); actual = 'inactivas'; },
      };
    }, estadoInicial);
    await p.goto(`http://127.0.0.1:${PUERTO}/?local=1`);
    await p.getByRole('button', { name: new RegExp(persona) }).click();
    return p;
  };

  console.log('· Estado "inactivas" (Rosa y un familiar ven la tarjeta; se activa y se desactiva)');
  const rosa = await abrir('inactivas', 'Rosa');
  await rosa.locator('details.mas', { hasText: 'Más opciones' }).locator('summary').click();   // para Rosa la tarjeta esta en "Más opciones"
  await rosa.getByRole('heading', { name: 'Reciba los avisos en este teléfono' }).waitFor();
  await rosa.getByRole('button', { name: 'Activar avisos' }).click();
  await rosa.getByRole('heading', { name: 'Avisos activos en este teléfono' }).waitFor();
  ok(true, 'tras activar pasa a "Avisos activos"');
  await rosa.getByRole('button', { name: 'Probar un aviso ahora' }).click();
  await rosa.getByText(/Le enviamos un aviso de prueba/).waitFor();
  await rosa.getByRole('button', { name: 'Probar un aviso ahora' }).click();          // otra vez
  await rosa.waitForFunction(() => globalThis.__llamadas.filter(x => x === 'probar').length === 2);
  ok((await rosa.getByText(/Le enviamos un aviso de prueba/).count()) === 1, 'tocar la prueba varias veces deja un solo mensaje');
  ok(await rosa.getByRole('heading', { name: 'Avisos activos en este teléfono' }).isVisible(), 'la prueba muestra su explicacion y la tarjeta sigue activa');
  await rosa.getByRole('button', { name: 'Desactivar avisos' }).click();
  await rosa.getByRole('heading', { name: 'Reciba los avisos en este teléfono' }).waitFor();
  ok((await rosa.evaluate(() => __llamadas)).join() === 'activar,probar,probar,desactivar', 'llamo a activar, probar (dos veces) y desactivar');
  const nico = await abrir('inactivas', 'Nico');
  await nico.getByRole('heading', { name: 'Reciba los avisos en este teléfono' }).waitFor();
  ok(true, 'el familiar tambien la ve');

  console.log('· Estado "bloqueadas"');
  const bloq = await abrir('bloqueadas', 'Nico');
  await bloq.getByRole('heading', { name: 'Los avisos están bloqueados' }).waitFor();
  ok(await bloq.getByText(/candado/).isVisible(), 'explica como desbloquear');
  ok((await bloq.getByRole('button', { name: /avisos/i }).count()) === 0, 'no ofrece un boton que no serviria');

  console.log('· Estado "no-soportado" (por ejemplo iPhone sin instalar)');
  const nosop = await abrir('no-soportado', 'Nico');
  await nosop.getByRole('heading', { name: 'Avisos no disponibles aquí' }).waitFor();
  ok(await nosop.getByText(/Agregar a inicio de pantalla/).isVisible(), 'explica como instalarla en iPhone');

  console.log('· Si el navegador no da permiso, se muestra el error y se puede reintentar');
  const niega = await abrir('inactivas-niega', 'Nico');
  await niega.getByRole('button', { name: 'Activar avisos' }).click();
  await niega.getByText('No se activaron los avisos: el navegador no dio permiso.').waitFor();
  ok(true, 'muestra el motivo');
  ok(await niega.getByRole('button', { name: 'Activar avisos' }).isEnabled(), 'el boton sigue disponible para reintentar');
  ok(await niega.getByRole('heading', { name: 'Reciba los avisos en este teléfono' }).isVisible(), 'sigue en estado inactivo');

  console.log('Errores de pagina:', errores.length ? errores : 'ninguno');
  await b.close(); srv.close();
  process.exit(fallas || errores.length ? 1 : 0);
})().catch(e => { console.error('FALLO', e.message.split('\n')[0]); process.exit(1); });
