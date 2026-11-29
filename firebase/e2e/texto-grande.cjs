// Comprueba que con la letra "muy grande" y en un telefono pequeno (320 px) nada se sale de la pantalla
// ni queda cortado, en las pantallas principales (modo local, sin nube).   cd firebase && npm run e2e:texto
const { chromium } = require('playwright');
const path = require('node:path');
const PUERTO = 3963;
(async () => {
  const { crearServidor, sembrarDemo } = await import(path.resolve(__dirname, '../../src/server.js'));
  const { ServicioVerificacion } = await import(path.resolve(__dirname, '../../src/verificacion.js'));
  const servicio = new ServicioVerificacion(); sembrarDemo(servicio);
  const srv = crearServidor(servicio);
  await new Promise(ok => srv.listen(PUERTO, '127.0.0.1', ok));
  const b = await chromium.launch(); let fallas = 0;
  const revisar = async (p, nombre) => {
    const r = await p.evaluate(() => {
      const ancho = document.documentElement.clientWidth;
      const afuera = [...document.querySelectorAll('body *')].filter(e => {
        const c = e.getBoundingClientRect();
        return c.width > 0 && (c.right > ancho + 1 || c.left < -1) && getComputedStyle(e).position !== 'fixed' && !e.closest('[hidden]');
      }).map(e => `${e.tagName.toLowerCase()}.${e.className || ''}`.slice(0, 50));
      return { scroll: document.documentElement.scrollWidth - ancho, afuera: [...new Set(afuera)].slice(0, 4) };
    });
    const bien = r.scroll <= 1 && r.afuera.length === 0;
    if (!bien) fallas++;
    console.log(bien ? '  OK   ' : '  FALLA', nombre, bien ? '' : JSON.stringify(r));
  };
  for (const nivel of ['normal', 'enorme']) {
    console.log(`· Letra ${nivel}, pantalla de 320 px`);
    const ctx = await b.newContext({ viewport: { width: 320, height: 640 } });
    await ctx.addInitScript(n => { try { localStorage.setItem('texto', n); } catch {} }, nivel);
    const rosa = await ctx.newPage();
    await rosa.goto(`http://127.0.0.1:${PUERTO}/?local=1`);
    await revisar(rosa, 'quien usa este telefono');
    await rosa.getByRole('button', { name: /Rosa/ }).click();
    await rosa.getByRole('heading', { name: 'Hola, Rosa' }).waitFor();
    await rosa.getByRole('button', { name: /Dice ser Nico/ }).click();
    await rosa.getByRole('button', { name: /Verificar con el teléfono de Nico/ }).waitFor();
    await revisar(rosa, 'Rosa: las tres formas de comprobar');
    await rosa.getByRole('button', { name: /Verificar con el teléfono de Nico/ }).click();
    await rosa.locator('.numero').first().waitFor();
    await revisar(rosa, 'Rosa: verificando (numero, pasos, tiempo)');
    await rosa.locator('details.mas', { hasText: '¿Fue una estafa?' }).locator('summary').first().click();
    await revisar(rosa, 'Rosa: preguntas de ¿Fue una estafa?');
    await rosa.locator('details.mas', { hasText: 'Más opciones' }).locator('summary').first().click();
    await revisar(rosa, 'Rosa: Más opciones');
    const ctxNico = await b.newContext({ viewport: { width: 320, height: 640 } });   // otro navegador: no comparte la sesion de Rosa
    await ctxNico.addInitScript(n => { try { localStorage.setItem('texto', n); } catch {} }, nivel);
    const nico = await ctxNico.newPage();
    await nico.goto(`http://127.0.0.1:${PUERTO}/?local=1`);
    await nico.getByRole('button', { name: /Nico/ }).click();
    await nico.locator('#pin').waitFor({ timeout: 10000 });
    await revisar(nico, 'Nico: PIN');
    await nico.locator('#pin').fill('1234'); await nico.getByRole('button', { name: 'Continuar' }).click();
    await nico.locator('.opciones').waitFor();
    await revisar(nico, 'Nico: numeros y boton rojo');
    for (const pag of ['/ayuda.html', '/privacidad.html']) { await nico.goto(`http://127.0.0.1:${PUERTO}${pag}`); await revisar(nico, pag); }
    await ctx.close(); await ctxNico.close();
  }
  await b.close(); srv.close();
  process.exit(fallas ? 1 : 0);
})().catch(e => { console.error('FALLO', e.message.split('\n')[0]); process.exit(1); });
