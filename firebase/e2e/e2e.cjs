// Prueba de punta a punta: 3 personas en 3 navegadores contra los EMULADORES de Firebase
// (login por telefono, funciones, reglas de seguridad y tiempo real). No toca la nube.
//
//   cd firebase && npm run e2e        (necesita Java y Playwright: npm i -D playwright)
const { chromium } = require('playwright');
const path = require('node:path');
const PROYECTO = 'demo-alo-seguro';
const PUERTO = 3950;
const URL_APP = `http://127.0.0.1:${PUERTO}/?emulador=1`;
const out = process.env.E2E_SALIDA;

// El emulador de Auth guarda los codigos SMS que "enviaria": se leen de su API.
async function codigoPara(telefono) {
  for (let i = 0; i < 30; i++) {
    const r = await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROYECTO}/verificationCodes`)).json();
    const c = r.verificationCodes.filter(x => x.phoneNumber === telefono.replace(/\s/g, '')).pop();
    if (c) return c.code;
    await new Promise(ok => setTimeout(ok, 200));
  }
  throw new Error('No llego el codigo de ' + telefono);
}
const paso = t => console.log('·', t);
const paginas = [], erroresGlobal = [];

(async () => {
  const { crearServidor } = await import(path.resolve(__dirname, '../../src/server.js'));
  const srv = crearServidor(undefined, { emuladores: true });
  await new Promise(ok => srv.listen(PUERTO, '127.0.0.1', ok));
  const b = await chromium.launch();
  const errores = erroresGlobal;
  const abrir = async () => {
    const c = await b.newContext({ viewport: { width: 400, height: 900 } });
    const p = await c.newPage();
    paginas.push(p);
    p.on('response', r => {
      const u = r.url().replace(/\?.*/, '');
      // Esperados: el emulador de Auth no implementa recaptchaConfig (501) y el intento de reutilizar un codigo da 404.
      const esperado = (r.status() === 501 && u.endsWith('/v2/recaptchaConfig')) || (r.status() === 404 && u.endsWith('/southamerica-west1/unirse'));
      if (r.status() >= 400 && !esperado) errores.push(`HTTP ${r.status()} ${r.request().method()} ${u}`);
    });
    p.on('pageerror', e => errores.push('pageerror: ' + e.message));
    p.on('console', m => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errores.push(m.text()));
    await p.goto(URL_APP);
    return p;
  };
  const ingresar = async (p, telefono) => {
    await p.getByLabel('Su número de celular').fill(telefono);
    await p.getByRole('button', { name: 'Enviarme un código' }).click();
    await p.getByLabel('Código de 6 números').waitFor();
    await p.getByLabel('Código de 6 números').fill(await codigoPara(telefono));
    await p.getByRole('button', { name: 'Entrar' }).click();
  };
  const formulario = (p, titulo) => p.locator('form', { hasText: titulo });
  const unirse = async (p, codigo, nombre, rol) => {
    const f = formulario(p, 'Unirme con un código');
    await f.getByLabel('Código de invitación').fill(codigo);
    await f.getByLabel('Su nombre').fill(nombre);
    await f.getByLabel('Usted es').selectOption(rol);
    await f.getByRole('button', { name: 'Unirme' }).click();
  };

  const camila = await abrir(), rosa = await abrir(), nico = await abrir();

  paso('Camila ingresa con su telefono y crea la familia (queda como admin)');
  await ingresar(camila, '+56 9 1111 1111');
  const fc = formulario(camila, 'Crear una familia');
  await fc.getByLabel('Nombre de la familia').fill('Los Pérez');
  await fc.getByLabel('Su nombre').fill('Camila (hija)');
  await fc.getByLabel('Usted es').selectOption('familiar');
  await fc.getByRole('button', { name: 'Crear familia' }).click();
  await camila.getByRole('heading', { name: 'Hola, Camila' }).waitFor();

  paso('Camila crea dos invitaciones (de un solo uso)');
  const invitar = async () => {
    await camila.getByRole('button', { name: 'Crear código de invitación' }).click();
    await camila.locator('.numero.codigo').waitFor();
    const codigo = (await camila.locator('.numero.codigo').innerText()).trim();
    return codigo;
  };
  const cod1 = await invitar();
  paso('  código 1: ' + cod1.length + ' caracteres');

  paso('Rosa ingresa y se une con el codigo');
  await ingresar(rosa, '+56 9 2222 2222');
  await unirse(rosa, cod1, 'Rosa (abuela)', 'adulto_mayor');
  await rosa.getByRole('heading', { name: 'Hola, Rosa' }).waitFor();

  paso('El mismo codigo NO sirve una segunda vez');
  const intruso = await abrir();
  await ingresar(intruso, '+56 9 9999 9999');
  await unirse(intruso, cod1, 'Intruso', 'familiar');
  console.log('  ->', (await intruso.locator('.estado.mal').innerText()).trim());

  paso('Camila crea otro codigo y Nico se une');
  await camila.getByRole('button', { name: 'Crear código de invitación' }).click();
  await camila.waitForFunction(c => document.querySelector('.numero.codigo')?.textContent.trim() !== c, cod1);
  const cod2 = (await camila.locator('.numero.codigo').innerText()).trim();
  await ingresar(nico, '+56 9 3333 3333');
  await unirse(nico, cod2, 'Nico (nieto)', 'familiar');
  await nico.getByRole('heading', { name: 'Hola, Nico' }).waitFor();

  paso('Rosa recarga la pagina y sigue dentro (sesion guardada)');
  await rosa.reload();
  await rosa.getByRole('heading', { name: 'Hola, Rosa' }).waitFor();

  paso('Rosa verifica a Nico: Nico recibe el aviso en tiempo real y elige el numero');
  await rosa.getByRole('button', { name: /Dice ser Nico/ }).click();
  await rosa.getByRole('button', { name: /Verificar con el teléfono de Nico/ }).click();
  const numero = (await rosa.locator('.numero').first().innerText()).trim();
  await nico.locator('#pin').waitFor({ timeout: 10000 });
  await nico.locator('#pin').fill('1234');
  await nico.getByRole('button', { name: 'Continuar' }).click();
  const opciones = await nico.locator('.opciones .btn').allInnerTexts();
  console.log('  Nico ve', opciones.length, 'opciones; Rosa ve el numero', numero, '; esta entre las opciones:', opciones.includes(numero));
  await nico.getByRole('button', { name: numero, exact: true }).click();
  await rosa.locator('.estado.verificado').waitFor({ timeout: 10000 });
  console.log('  Rosa:', (await rosa.locator('.estado.verificado').first().innerText()).trim());

  paso('Segunda verificacion: Nico responde "No estoy hablando con Rosa"');
  await rosa.getByRole('button', { name: /Verificar con el teléfono de Nico/ }).click();
  await nico.locator('#pin').waitFor({ timeout: 10000 });
  await nico.locator('#pin').fill('1234');
  await nico.getByRole('button', { name: 'Continuar' }).click();
  await nico.getByRole('button', { name: /No estoy hablando con/ }).click();
  await rosa.locator('.estado.mal').first().waitFor({ timeout: 10000 });
  console.log('  Rosa:', (await rosa.locator('.estado.mal').first().innerText()).trim().slice(0, 75));

  paso('La alerta le llega a Camila y a Rosa, sin recargar');
  await camila.locator('.alerta.alta').waitFor({ timeout: 10000 });
  console.log('  Camila:', (await camila.locator('.alerta.alta').first().innerText()).replace(/\n+/g, ' | ').slice(0, 110));

  paso('El detector corre en el telefono: Rosa marca preguntas y recibe el resultado');
  await rosa.getByRole('button', { name: /dinero/i }).first().click();
  await rosa.getByRole('button', { name: 'Revisar' }).click();
  console.log('  ', (await rosa.getByText(/Cuidado: parece una estafa|Tenga cuidado|No vemos señales/).innerText()).trim());

  paso('Nico guarda la palabra de la familia y Rosa puede verla');
  const det = nico.locator('details.card');
  if ((await det.getAttribute('open')) === null) await nico.getByText('Preparar la ayuda para la familia').click();
  await nico.locator('#pal').fill('chancho');
  await nico.getByRole('button', { name: 'Guardar palabra' }).click();
  await nico.getByText(/Palabra guardada/).waitFor();
  await rosa.getByRole('button', { name: /Dice ser Nico/ }).click();
  await rosa.getByText('Ver la palabra').waitFor();
  console.log('  Rosa ve la opcion "Ver la palabra"');

  paso('Salir cierra la sesion');
  await nico.getByRole('button', { name: 'Salir' }).click();
  await nico.getByLabel('Su número de celular').waitFor();

  if (out) { await rosa.screenshot({ path: out + '/fb-rosa.png' }); await camila.screenshot({ path: out + '/fb-camila.png' }); }
  console.log('Errores de consola:', errores.length ? errores : 'ninguno');
  await b.close(); srv.close();
  process.exit(errores.length ? 1 : 0);
})().catch(async e => {
  console.error('FALLO', e.message.split('\n')[0]);
  for (const [i, p] of paginas.entries()) console.error(`--- pantalla ${i + 1}:`, (await p.locator('main').innerText().catch(() => '?')).replace(/\n+/g, ' | ').slice(0, 300));
  console.error('--- errores de consola:', erroresGlobal.slice(0, 8));
  process.exit(1);
});
