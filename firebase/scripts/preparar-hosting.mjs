// Copia ../public a ./hosting antes de publicar. Firebase solo publica carpetas DENTRO de firebase/
// ("../public is outside of project directory"), asi que se publica esta copia (no se guarda en git).
// Se ejecuta solo: firebase.json lo declara como "predeploy" de hosting. Funciona igual en Windows.
import { cp, rm, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const origen = fileURLToPath(new URL('../../public', import.meta.url));
const destino = fileURLToPath(new URL('../hosting', import.meta.url));

// Sin este archivo la app en modo Firebase no carga: se genera con `npm run build:web`.
await access(`${origen}/backend-firebase.js`).catch(() => {
  console.error('Falta public/backend-firebase.js. Ejecute: npm run build:web');
  process.exit(1);
});
await rm(destino, { recursive: true, force: true });
await cp(origen, destino, { recursive: true, filter: ruta => !/[\\/]\.[^\\/]+$/.test(ruta) });   // sin archivos ocultos
console.log('Hosting: public/ copiado a firebase/hosting/');
