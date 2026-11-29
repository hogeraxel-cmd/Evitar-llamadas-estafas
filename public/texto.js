// Tamaño de la letra: normal, grande o enorme. Se recuerda en este dispositivo y se aplica en todas las páginas.
const NIVELES = ['normal', 'grande', 'enorme'];
const leer = () => { try { return localStorage.getItem('texto'); } catch { return null; } };
const guardar = n => { try { localStorage.setItem('texto', n); } catch { /* sin almacenamiento */ } };

export function aplicar(nivel) {
  const n = NIVELES.includes(nivel) ? nivel : 'normal';
  document.documentElement.dataset.texto = n;
  guardar(n);
  return n;
}
export const siguiente = () => aplicar(NIVELES[(NIVELES.indexOf(document.documentElement.dataset.texto) + 1) % NIVELES.length]);
export const nombreDe = n => ({ normal: 'normal', grande: 'grande', enorme: 'muy grande' })[n] ?? 'normal';

aplicar(leer());   // al cargar
