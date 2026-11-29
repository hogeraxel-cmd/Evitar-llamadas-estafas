import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor, sembrarDemo } from '../src/server.js';
import { ServicioVerificacion } from '../src/verificacion.js';

async function levantar() {
  const servicio = new ServicioVerificacion();
  sembrarDemo(servicio);
  const srv = crearServidor(servicio);
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  return { base, cerrar: () => new Promise(ok => srv.close(ok)) };
}
const post = (base, ruta, body) => fetch(base + ruta, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('sirve la app y no deja salir de la carpeta public', async () => {
  const { base, cerrar } = await levantar();
  try {
    const home = await fetch(base + '/');
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-security-policy'), /default-src 'self'/);
    for (const p of ['/..%2fpackage.json', '/%2e%2e/package.json', '/../package.json']) {
      const r = await fetch(base + p);
      assert.equal(r.status, 404, p);
    }
  } finally { await cerrar(); }
});

test('flujo completo: Rosa pide, Nico ve el pendiente y responde', async () => {
  const { base, cerrar } = await levantar();
  try {
    const sol = await (await post(base, '/api/verificaciones', { solicitanteId: 'rosa', objetivoId: 'nico' })).json();
    const pend = await (await fetch(`${base}/api/pendientes?quien=nico`)).json();
    assert.equal(pend.length, 1);
    assert.equal(pend[0].opciones.length, 6);
    assert.equal((await (await fetch(`${base}/api/pendientes?quien=camila`)).json()).length, 0);
    const r = await (await post(base, `/api/verificaciones/${sol.id}/responder`, { quienId: 'nico', eleccion: sol.desafio })).json();
    assert.equal(r.estado, 'verificado');
    assert.equal((await (await fetch(`${base}/api/pendientes?quien=nico`)).json()).length, 0);
  } finally { await cerrar(); }
});

test('un tercero no puede responder por Nico', async () => {
  const { base, cerrar } = await levantar();
  try {
    const sol = await (await post(base, '/api/verificaciones', { solicitanteId: 'rosa', objetivoId: 'nico' })).json();
    const r = await post(base, `/api/verificaciones/${sol.id}/responder`, { quienId: 'camila', eleccion: sol.desafio });
    assert.equal(r.status, 403);
  } finally { await cerrar(); }
});

test('la politica de seguridad del servidor local es identica a la del hosting de Firebase', async () => {
  const { readFileSync } = await import('node:fs');
  const { politicaCSP } = await import('../src/server.js');
  const hosting = JSON.parse(readFileSync(new URL('../firebase/firebase.json', import.meta.url), 'utf8')).hosting;
  const csp = hosting.headers.flatMap(h => h.headers).find(h => h.key === 'Content-Security-Policy').value;
  assert.equal(csp, politicaCSP());
  assert.ok(!/127\.0\.0\.1|localhost/.test(csp), 'el hosting real no debe permitir los emuladores');
  assert.ok(politicaCSP({ emuladores: true }).includes('http://127.0.0.1:*'));
  assert.ok(!/script-src[^;]*'unsafe-inline'/.test(csp), 'los scripts no deben permitir codigo en linea');
});

test('la pagina de privacidad dice lo mismo que lo que se acepta y lo que el servidor hace', async () => {
  const { readFileSync } = await import('node:fs');
  const { VERSION_CONSENTIMIENTO } = await import('../firebase/functions/src/textos.js');
  const pagina = readFileSync(new URL('../public/privacidad.html', import.meta.url), 'utf8');
  assert.ok(pagina.includes(VERSION_CONSENTIMIENTO), 'la version de las condiciones debe coincidir con la que se acepta');
  const dias = Number(readFileSync(new URL('../firebase/functions/src/logica.js', import.meta.url), 'utf8').match(/DIAS_RETENCION = (\d+)/)[1]);
  assert.ok(pagina.includes(`${dias} días`), `la pagina debe decir ${dias} días, que es lo que borra el servidor`);
  assert.ok(!/<script(?![^>]*src=)/.test(pagina), 'sin scripts en linea (la CSP no los permite)');
});

test('las paginas de ayuda y privacidad se sirven y la app guarda para uso sin conexion solo archivos que existen', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const { base, cerrar } = await levantar();
  try {
    for (const ruta of ['/ayuda.html', '/privacidad.html', '/iconos.css', '/texto.js', '/fonts/atkinson-hyperlegible-latin-400-normal.woff2']) {
      assert.equal((await fetch(base + ruta)).status, 200, ruta);
    }
    const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
    const lista = [...sw.match(/const ARCHIVOS = \[(.*?)\];/s)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
    assert.ok(lista.length > 8);
    for (const f of lista) assert.ok(f === '/' || existsSync(new URL(`../public${f}`, import.meta.url)), `falta ${f}: sin el, la app no se instala`);
  } finally { await cerrar(); }
});
