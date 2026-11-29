// Genera public/iconos.css: iconos como mascaras CSS que toman el color del texto (currentColor).
// Asi se ven bien en modo claro y oscuro y no hace falta dibujar SVG en cada pantalla.
// Uso (solo si se agrega o cambia un icono):  node scripts/generar-iconos-css.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Trazos en una cuadricula de 24x24, estilo lineal.
const ICONOS = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  alerta: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5"/><path d="M12 17.3v.1"/>',
  escudo: '<path d="M12 3l8 3v5.5c0 4.7-3.2 8-8 9.5-4.8-1.5-8-4.8-8-9.5V6z"/>',
  'escudo-ok': '<path d="M12 3l8 3v5.5c0 4.7-3.2 8-8 9.5-4.8-1.5-8-4.8-8-9.5V6z"/><path d="M8.5 12l2.5 2.5L15.5 9.5"/>',
  campana: '<path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21h4"/>',
  telefono: '<path d="M5.5 4h3.2l1.6 4-2 1.3a11 11 0 0 0 5.4 5.4l1.3-2 4 1.6v3.2a2 2 0 0 1-2 2A15.5 15.5 0 0 1 3.5 6a2 2 0 0 1 2-2z"/>',
  'persona-mas': '<path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/><path d="M2.5 20.5a6.5 6.5 0 0 1 13 0"/><path d="M18 8v6"/><path d="M15 11h6"/>',
  basura: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  flecha: '<path d="M9 5l7 7-7 7"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  candado: '<path d="M6 11h12v9H6z"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.6v.1"/>',
  cerrar: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
  ayuda: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.6a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7"/><path d="M12 17.2v.1"/>',
  salir: '<path d="M10 4H5v16h5"/><path d="M15 8l4 4-4 4"/><path d="M9 12h10"/>',
  mensaje: '<path d="M4 5h16v11H9l-5 4z"/>',
  ojo: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
};

const uri = interior => 'url("data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${interior.replaceAll('"', "'")}</svg>`
).replaceAll('(', '%28').replaceAll(')', '%29') + '")';

let css = '/* GENERADO por firebase/scripts/generar-iconos-css.mjs. No editar a mano. */\n:root{\n';
for (const [n, i] of Object.entries(ICONOS)) css += `  --i-${n}:${uri(i)};\n`;
css += '}\n.ico{display:inline-block;width:1.3em;height:1.3em;flex:none;background:currentColor;-webkit-mask:var(--i) center/contain no-repeat;mask:var(--i) center/contain no-repeat;vertical-align:-.25em}\n';
for (const n of Object.keys(ICONOS)) css += `.ico-${n}{--i:var(--i-${n})}\n`;
writeFileSync(fileURLToPath(new URL('../../public/iconos.css', import.meta.url)), css);
console.log(`public/iconos.css: ${Object.keys(ICONOS).length} iconos, ${css.length} bytes`);
