// Prueba de punta a punta: 3 personas en 3 navegadores contra los EMULADORES de Firebase
// (login por telefono, condiciones, funciones, reglas de seguridad y tiempo real). No toca la nube.
//
//   cd firebase && npm run e2e        (necesita Java y Playwright: npm i -D playwright)
//   E2E_SALIDA=carpeta  guarda capturas de cada pantalla;  E2E_OSCURO=1  las toma en modo oscuro.
const { chromium } = require('playwright');
const path = require('node:path');
const PROYECTO = 'demo-alo-seguro';
const PUERTO = 3950;
const URL_APP = `http://127.0.0.1:${PUERTO}/?emulador=1`;
const out = process.env.E2E_SALIDA;
const oscuro = !!process.env.E2E_OSCURO;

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
    const c = await b.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 2, colorScheme: oscuro ? 'dark' : 'light' });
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
  const foto = async (p, nombre, completa = false) => { if (out) await p.screenshot({ path: `${out}/${oscuro ? 'oscuro' : 'claro'}-${nombre}.png`, fullPage: completa }); };
  const ingresar = async (p, telefono) => {
    await p.getByLabel('Su número de celular').fill(telefono);
    await p.getByRole('button', { name: 'Enviarme un código' }).click();
    await p.getByLabel('Código de 6 números').waitFor();
    await p.getByLabel('Código de 6 números').fill(await codigoPara(telefono));
    await p.getByRole('button', { name: 'Entrar' }).click();
  };
  const aceptar = async p => {                                  // pantalla "Antes de empezar"
    await p.getByRole('heading', { name: 'Antes de empezar' }).waitFor();
    await p.getByRole('button', { name: 'Continuar' }).waitFor();
    await p.getByLabel(/Entiendo y acepto/).check();
    await p.getByRole('button', { name: 'Continuar' }).click();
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

  paso('La portada explica que hace la app y pide el telefono');
  await camila.getByRole('heading', { name: 'Compruebe quién la llama' }).waitFor();
  await foto(camila, '01-portada');

  paso('Camila ingresa con su telefono; antes de seguir debe aceptar las condiciones');
  await ingresar(camila, '+56 9 1111 1111');
  await camila.getByRole('heading', { name: 'Antes de empezar' }).waitFor();
  console.log('  "Continuar" bloqueado hasta aceptar:', await camila.getByRole('button', { name: 'Continuar' }).isDisabled());
  await foto(camila, '02-condiciones');
  await aceptar(camila);

  paso('Camila crea la familia (queda como admin)');
  const fc = formulario(camila, 'Crear una familia');
  await fc.getByLabel('Nombre de la familia').fill('Los Pérez');
  await fc.getByLabel('Su nombre').fill('Camila (hija)');
  await fc.getByLabel('Usted es').selectOption('familiar');
  await foto(camila, '03-familia');
  await fc.getByRole('button', { name: 'Crear familia' }).click();
  await camila.getByRole('heading', { name: 'Hola, Camila' }).waitFor();
  await foto(camila, '04-camila-inicio', true);

  paso('Camila crea dos invitaciones (de un solo uso)');
  const abrirMas = async p => { const d = p.locator('details.mas', { hasText: 'Más opciones' }); if ((await d.getAttribute('open')) === null) await d.locator('summary').first().click(); };
  const invitar = async () => {
    await abrirMas(camila);
    await camila.getByRole('button', { name: 'Crear código de invitación' }).click();
    await camila.locator('.numero.codigo').waitFor();
    return (await camila.locator('.numero.codigo').innerText()).trim();
  };
  const cod1 = await invitar();
  paso('  código 1: ' + cod1.length + ' caracteres');
  await foto(camila, '05-invitacion', true);

  paso('Rosa ingresa, acepta y se une con el codigo');
  await ingresar(rosa, '+56 9 2222 2222');
  await aceptar(rosa);
  await unirse(rosa, cod1, 'Rosa (abuela)', 'adulto_mayor');
  await rosa.getByRole('heading', { name: 'Hola, Rosa' }).waitFor();
  await foto(rosa, '06-rosa-inicio', true);

  paso('El mismo codigo NO sirve una segunda vez');
  const intruso = await abrir();
  await ingresar(intruso, '+56 9 9999 9999');
  await aceptar(intruso);
  await unirse(intruso, cod1, 'Intruso', 'familiar');
  console.log('  ->', (await intruso.locator('.estado.mal').innerText()).trim());
  await foto(intruso, '07-codigo-invalido');

  paso('Camila crea otro codigo y Nico se une');
  await camila.getByRole('button', { name: 'Crear código de invitación' }).click();
  await camila.waitForFunction(c => document.querySelector('.numero.codigo')?.textContent.trim() !== c, cod1);
  const cod2 = (await camila.locator('.numero.codigo').innerText()).trim();
  await ingresar(nico, '+56 9 3333 3333');
  await aceptar(nico);
  await unirse(nico, cod2, 'Nico (nieto)', 'familiar');
  await nico.getByRole('heading', { name: 'Hola, Nico' }).waitFor();

  paso('Una cuenta anterior a las condiciones debe aceptarlas al volver a entrar');
  // El id de Camila es el de su documento de miembro. La base de pruebas se lee con el token de administrador del emulador.
  const leer = async ruta => (await fetch(`http://127.0.0.1:8080/v1/projects/${PROYECTO}/databases/(default)/documents/${ruta}`, { headers: { Authorization: 'Bearer owner' } })).json();
  const familias = (await leer('familias')).documents ?? [];
  if (familias.length !== 1) throw new Error('se esperaba una sola familia y hay ' + familias.length);
  const miembros = (await leer(`familias/${familias[0].name.split('/').pop()}/miembros`)).documents ?? [];
  const uidCamila = miembros.find(m => m.fields.nombre.stringValue === 'Camila (hija)')?.name.split('/').pop();
  if (!uidCamila) throw new Error('no se encontro a Camila entre los miembros');
  const quitar = await fetch(`http://127.0.0.1:8080/v1/projects/${PROYECTO}/databases/(default)/documents/usuarios/${uidCamila}?updateMask.fieldPaths=consentimiento`,
    { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'content-type': 'application/json' }, body: JSON.stringify({ fields: {} }) });
  if (!quitar.ok) throw new Error('no se pudo preparar la cuenta anterior: ' + quitar.status);
  await camila.reload();
  await aceptar(camila);
  await camila.getByRole('heading', { name: 'Hola, Camila' }).waitFor();
  console.log('  Camila acepto de nuevo y entro');

  paso('Rosa recarga la pagina y sigue dentro (sesion guardada)');
  await rosa.reload();
  await rosa.getByRole('heading', { name: 'Hola, Rosa' }).waitFor();

  paso('Rosa verifica a Nico: Nico recibe el aviso en tiempo real y elige el numero');
  await rosa.getByRole('button', { name: /Dice ser Nico/ }).click();
  await foto(rosa, '08-rosa-tres-formas', true);
  await rosa.getByRole('button', { name: /Verificar con el teléfono de Nico/ }).click();
  const numero = (await rosa.locator('.numero').first().innerText()).trim();
  await nico.locator('#pin').waitFor({ timeout: 10000 });
  await foto(rosa, '09-rosa-verificando', true);
  await foto(nico, '10-nico-pin');
  await nico.locator('#pin').fill('1234');
  await nico.getByRole('button', { name: 'Continuar' }).click();
  const opciones = await nico.locator('.opciones .btn').allInnerTexts();
  console.log('  Nico ve', opciones.length, 'opciones; Rosa ve el numero', numero, '; esta entre las opciones:', opciones.includes(numero));
  await foto(nico, '11-nico-opciones');
  await nico.getByRole('button', { name: numero, exact: true }).click();
  await rosa.locator('.estado.verificado').waitFor({ timeout: 10000 });
  console.log('  Rosa:', (await rosa.locator('.estado.verificado').first().innerText()).trim());
  await foto(rosa, '12-rosa-confirmado', true);

  paso('Segunda verificacion: Nico responde "No estoy hablando con Rosa"');
  await rosa.getByRole('button', { name: /Verificar con el teléfono de Nico/ }).click();
  await nico.locator('#pin').waitFor({ timeout: 10000 });
  await nico.locator('#pin').fill('1234');
  await nico.getByRole('button', { name: 'Continuar' }).click();
  await nico.getByRole('button', { name: /No estoy hablando con/ }).click();
  await rosa.locator('.estado.mal').first().waitFor({ timeout: 10000 });
  console.log('  Rosa:', (await rosa.locator('.estado.mal').first().innerText()).trim().slice(0, 75));
  await foto(rosa, '13-rosa-estafa', true);

  paso('La alerta le llega a Camila y a Rosa, sin recargar');
  await camila.locator('.alerta.alta').waitFor({ timeout: 10000 });
  console.log('  Camila:', (await camila.locator('.alerta.alta').first().innerText()).replace(/\n+/g, ' | ').slice(0, 110));
  await foto(camila, '14-camila-alerta', true);

  paso('El detector corre en el telefono: Rosa marca preguntas y recibe el resultado');
  await rosa.locator('details.mas', { hasText: '¿Fue una estafa?' }).locator('summary').first().click();
  await rosa.getByRole('button', { name: /dinero/i }).first().click();
  await rosa.getByRole('button', { name: 'Revisar' }).click();
  console.log('  ', (await rosa.getByText(/Cuidado: parece una estafa|Tenga cuidado|No vemos señales/).innerText()).trim());

  paso('Nico guarda la palabra de la familia y Rosa puede verla');
  const ajustes = nico.locator('details.mas', { hasText: 'Preparar la ayuda para la familia' });
  if ((await ajustes.getAttribute('open')) === null) await ajustes.locator('summary').first().click();
  await nico.locator('#pal').fill('chancho');
  await nico.getByRole('button', { name: 'Guardar palabra' }).click();
  await nico.getByText(/Palabra guardada/).waitFor();
  await foto(nico, '15-nico-ajustes', true);
  await rosa.getByRole('button', { name: /Dice ser Nico/ }).click();
  await rosa.getByText('Ver la palabra').waitFor();
  console.log('  Rosa ve la opcion "Ver la palabra"');

  paso('Las paginas de ayuda y privacidad se abren');
  const ayuda = await abrir(); await ayuda.goto(`http://127.0.0.1:${PUERTO}/ayuda.html`);
  await ayuda.getByRole('heading', { name: 'Cómo usar Aló Seguro' }).waitFor(); await foto(ayuda, '16-ayuda', true);
  await ayuda.goto(`http://127.0.0.1:${PUERTO}/privacidad.html`);
  await ayuda.getByRole('heading', { name: 'Privacidad y condiciones de uso' }).waitFor(); await foto(ayuda, '17-privacidad', true);

  paso('Salir cierra la sesion; Nico vuelve a entrar (ya acepto, no se lo piden de nuevo)');
  await nico.getByRole('button', { name: 'Salir' }).click();
  await ingresar(nico, '+56 9 3333 3333');
  await nico.getByRole('heading', { name: 'Hola, Nico' }).waitFor();

  paso('Nico borra su cuenta: se confirma antes, y despues se va todo lo suyo');
  await abrirMas(nico);
  await nico.getByRole('button', { name: 'Borrar mis datos y salir' }).click();
  await nico.getByText('¿Seguro que quiere borrar todo?').waitFor();
  await foto(nico, '18-nico-confirmar-borrado', true);
  await nico.getByRole('button', { name: 'No, volver' }).click();
  console.log('  "No, volver" cancela y no borra nada:', await nico.getByRole('heading', { name: 'Hola, Nico' }).isVisible());
  await nico.getByRole('button', { name: 'Borrar mis datos y salir' }).click();
  await nico.getByRole('button', { name: 'Sí, borrar todo' }).click();
  await nico.getByRole('heading', { name: 'Sus datos fueron borrados' }).waitFor({ timeout: 15000 });
  await foto(nico, '19-nico-borrado');
  await rosa.reload();
  await rosa.getByRole('heading', { name: 'Hola, Rosa' }).waitFor();
  console.log('  Rosa ya no ve a Nico:', (await rosa.getByRole('button', { name: /Dice ser Nico/ }).count()) === 0, '| ve a Camila:', (await rosa.getByRole('button', { name: /Dice ser Camila/ }).count()) === 1);
  await rosa.getByRole('button', { name: /Dice ser Camila/ }).click();
  await rosa.getByRole('button', { name: /Verificar con el teléfono de Camila/ }).waitFor();
  await camila.reload();
  await camila.getByRole('heading', { name: 'Hola, Camila' }).waitFor();
  console.log('  La alerta que mencionaba a Nico tambien se borro:', (await camila.locator('.alerta').count()) === 0);
  // Nico vuelve a ingresar con el mismo numero: es una cuenta nueva y debe aceptar las condiciones otra vez
  await nico.getByRole('button', { name: 'Volver al inicio' }).click();
  await ingresar(nico, '+56 9 3333 3333');
  await nico.getByRole('heading', { name: 'Antes de empezar' }).waitFor();
  console.log('  Al volver a ingresar es una cuenta nueva: pide las condiciones de nuevo');

  console.log('Errores de consola:', errores.length ? errores : 'ninguno');
  await b.close(); srv.close();
  process.exit(errores.length ? 1 : 0);
})().catch(async e => {
  console.error('FALLO', e.message.split('\n')[0]);
  for (const [i, p] of paginas.entries()) console.error(`--- pantalla ${i + 1}:`, (await p.locator('main').innerText().catch(() => '?')).replace(/\n+/g, ' | ').slice(0, 300));
  console.error('--- errores de consola:', erroresGlobal.slice(0, 8));
  process.exit(1);
});
