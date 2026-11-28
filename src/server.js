// API HTTP minima (sin dependencias) + archivos de la app web. Datos en memoria.
// IMPORTANTE: sin autenticacion real (el "quien" lo declara el cliente). Solo para pruebas locales.
import http from 'node:http';
import os from 'node:os';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analizar, PREGUNTAS } from './riesgo.js';
import { ServicioVerificacion } from './verificacion.js';

const PUBLICO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
};
// Politica de seguridad del navegador. Solo se abre lo que Firebase necesita: su API, las funciones
// y el reCAPTCHA invisible del ingreso por telefono. Debe ser IGUAL a la de firebase/firebase.json
// (hosting); una prueba lo verifica. `emuladores` agrega los puertos locales y solo se usa al probar.
export function politicaCSP({ emuladores = false } = {}) {
  const emu = emuladores ? ' http://127.0.0.1:* http://localhost:*' : '';
  return [
    "default-src 'self'",
    "img-src 'self' data:",
    // reCAPTCHA agrega estilos en linea; no hay forma de evitarlo sin romper el ingreso por SMS.
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/",
    `connect-src 'self' https://*.googleapis.com https://*.cloudfunctions.net https://*.run.app${emu}`,
    'frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/ https://alo-seguro.firebaseapp.com',
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function sembrarDemo(servicio) {
  servicio.registrarMiembro({ id: 'rosa', nombre: 'Rosa (abuela)', familiaId: 'f1', rol: 'adulto_mayor' });
  // Números de ejemplo, no reales.
  servicio.registrarMiembro({ id: 'nico', nombre: 'Nico (nieto)', familiaId: 'f1', rol: 'familiar', telefono: '+56 9 1111 1111' });
  servicio.registrarMiembro({ id: 'camila', nombre: 'Camila (hija)', familiaId: 'f1', rol: 'familiar', telefono: '+56 9 2222 2222' });
}

export function crearServidor(servicio = new ServicioVerificacion(), { emuladores = false } = {}) {
  const csp = politicaCSP({ emuladores });
  const json = (res, code, body) => {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const leer = req => new Promise((ok, fail) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 100_000) { fail(new Error('Cuerpo muy grande')); req.destroy(); } });
    req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch { fail(new Error('JSON invalido')); } });
  });

  async function estatico(res, pathname) {
    const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
    const abs = path.resolve(PUBLICO, rel);
    if (abs !== PUBLICO && !abs.startsWith(PUBLICO + path.sep)) return json(res, 404, { error: 'No encontrado' });
    try {
      const data = await readFile(abs);
      res.writeHead(200, {
        'content-type': TIPOS[path.extname(abs)] ?? 'application/octet-stream',
        'content-security-policy': csp, 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache',
      });
      res.end(data);
    } catch { json(res, 404, { error: 'No encontrado' }); }
  }

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const ruta = url.pathname.split('/').filter(Boolean);
    try {
      if (ruta[0] !== 'api') {
        if (req.method !== 'GET') return json(res, 405, { error: 'Metodo no permitido' });
        return await estatico(res, url.pathname);
      }
      if (req.method === 'POST' && url.pathname === '/api/analizar') {
        const { texto, marcadas } = await leer(req);
        return json(res, 200, analizar({ texto, marcadas }));
      }
      if (req.method === 'GET' && url.pathname === '/api/preguntas') {
        return json(res, 200, PREGUNTAS);
      }
      if (ruta[1] === 'familias' && ruta[2] && ruta[3] === 'palabra') {
        if (req.method === 'GET') return json(res, 200, servicio.verPalabraClave(ruta[2], url.searchParams.get('quien')));
        if (req.method === 'POST') {
          const { quienId, palabra } = await leer(req);
          return json(res, 200, servicio.definirPalabraClave(ruta[2], quienId, palabra));
        }
      }
      if (req.method === 'POST' && ruta[1] === 'miembros' && ruta[2] && ruta[3] === 'telefono') {
        const { quienId, telefono } = await leer(req);
        return json(res, 200, servicio.definirTelefono(ruta[2], quienId, telefono));
      }
      if (req.method === 'POST' && url.pathname === '/api/miembros') {
        return json(res, 201, servicio.registrarMiembro(await leer(req)));
      }
      if (req.method === 'GET' && ruta[1] === 'familias' && ruta[2] && ruta[3] === 'miembros') {
        return json(res, 200, servicio.miembrosDe(ruta[2]));
      }
      if (req.method === 'GET' && url.pathname === '/api/pendientes') {
        const quien = url.searchParams.get('quien');
        servicio.marcarVisto(quien);
        return json(res, 200, servicio.pendientesDe(quien));
      }
      if (req.method === 'POST' && url.pathname === '/api/verificaciones') {
        return json(res, 201, servicio.crear(await leer(req)));
      }
      if (ruta[1] === 'verificaciones' && ruta[2]) {
        const id = ruta[2];
        const quien = url.searchParams.get('quien');
        if (req.method === 'GET' && ruta[3] === 'solicitante') return json(res, 200, servicio.verSolicitante(id, quien));
        if (req.method === 'GET' && ruta[3] === 'objetivo') return json(res, 200, servicio.verObjetivo(id, quien));
        if (req.method === 'POST' && ruta[3] === 'responder') {
          const { quienId, eleccion, noSoyYo } = await leer(req);
          return json(res, 200, servicio.responder(id, quienId, { eleccion, noSoyYo }));
        }
      }
      if (req.method === 'GET' && ruta[1] === 'alertas' && ruta[2]) {
        return json(res, 200, servicio.alertasDe(ruta[2]));
      }
      json(res, 404, { error: 'No encontrado' });
    } catch (e) {
      json(res, e.message === 'No autorizado' ? 403 : 400, { error: e.message });
    }
  });
}

if (process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1])) {
  const puerto = Number(process.env.PORT) || 3000;
  // --red (npm run red): acepta celulares del mismo Wi-Fi. Sin login real: usar solo en la red de la casa.
  const red = process.argv.includes('--red');
  const servicio = new ServicioVerificacion();
  if (!process.env.SIN_DEMO) sembrarDemo(servicio);
  crearServidor(servicio, { emuladores: process.env.EMULADORES === '1' }).listen(puerto, red ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`Aló Seguro (prototipo) en http://127.0.0.1:${puerto}`);
    if (red) {
      // Se omiten adaptadores virtuales (WSL, Hyper-V, Docker, VirtualBox): no los ven los celulares.
      const ips = Object.entries(os.networkInterfaces())
        .filter(([nombre]) => !/vethernet|wsl|docker|virtualbox|vmware|hyper-v/i.test(nombre))
        .flatMap(([, lista]) => lista)
        .filter(i => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
        .map(i => i.address);
      console.log('Desde un celular en el mismo Wi-Fi, abra:');
      for (const ip of ips) console.log(`  http://${ip}:${puerto}`);
      console.log('AVISO: sin login real. No lo deje abierto en redes públicas.');
    }
  });
}
