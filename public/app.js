// App web. Todo el texto que viene del servidor se inserta con textContent (nunca innerHTML).
// Los datos pasan por `backend` (backend-local.js o backend-firebase.js): la pantalla no sabe cual es.
// Tono: a quien recibe la llamada (adulto mayor) se le habla de "usted"; a los familiares, de "tú".
import { elegirModo, firebaseConfig, vapidKey } from '/config.js';
import { siguiente, nombreDe } from '/texto.js';
const modo = elegirModo();
const $app = document.getElementById('app');
const $quien = document.getElementById('quien');
const $salir = document.getElementById('salir');
const $texto = document.getElementById('texto');
let temporizadores = [];
let alertasSub = null;
let yo = null;
let aceptoCondiciones = false;   // solo mientras se crea o une a una familia

// ---------- utilidades de interfaz ----------
function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e[k] = v;
  }
  for (const h of hijos.flat()) e.append(h instanceof Node ? h : document.createTextNode(h ?? ''));
  return e;
}
const icono = nombre => el('span', { class: `ico ico-${nombre}`, ariaHidden: 'true' });
const ICONO_ESTADO = { pendiente: 'reloj', verificado: 'check', mal: 'alerta', info: 'info' };
// Aviso con color + ícono + texto (nunca solo color).
const estado = (clase, ...contenido) => el('div', { class: `estado ${clase}`, role: clase === 'mal' ? 'alert' : 'status' },
  icono(ICONO_ESTADO[clase]), el('div', { class: 'texto' }, ...contenido));
function cambiarEstado(banner, clase, texto) {
  banner.className = `estado grande ${clase}`;
  banner.querySelector('.ico').className = `ico ico-${ICONO_ESTADO[clase]}`;
  banner.querySelector('.texto').textContent = texto;
}
const mensajeError = err => estado('mal', err.message);

const detener = t => (typeof t === 'function' ? t() : clearInterval(t));
function limpiar() { temporizadores.forEach(detener); temporizadores = []; alertasSub = null; }
function limpiarZonaTimers() { // detiene el seguimiento de una verificacion, conserva el refresco de alertas
  temporizadores.filter(t => t !== alertasSub).forEach(detener);
  temporizadores = temporizadores.filter(t => t === alertasSub);
}
// Cambia de pantalla: el foco va al título (el lector de pantalla lo anuncia) y se vuelve arriba.
function pantalla(...nodos) {
  limpiar();
  $app.replaceChildren(...nodos);
  const h1 = $app.querySelector('h1');
  if (h1) { document.title = `${h1.textContent} · Aló Seguro`; h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
  window.scrollTo(0, 0);
}
function guardado(k, v) { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } }
// Bloquea un boton mientras espera la respuesta (evita dobles toques).
async function ocupado(boton, fn) {
  if (boton.disabled) return;
  boton.disabled = true;
  try { return await fn(); } finally { boton.disabled = false; }
}
const mostrar = nodo => requestAnimationFrame(() => nodo.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));

const corto = m => m.nombre.replace(/\s*\(.*\)\s*$/, '');
const primerNombre = m => corto(m).split(' ')[0];
const relacion = m => m.nombre.match(/\((.*)\)\s*$/)?.[1] ?? '';

// Tamaño de letra (para quien ve poco) y aviso de falta de conexión.
$texto.addEventListener('click', () => {
  const n = siguiente();
  $texto.setAttribute('aria-label', `Tamaño de la letra: ${nombreDe(n)}. Toque para cambiarlo.`);
});
const $sinRed = el('div', { class: 'sin-red', role: 'status', hidden: true }, 'Sin conexión a internet. Los avisos no llegarán hasta que vuelva.');
document.querySelector('header.barra').after($sinRed);
const actualizarRed = () => { $sinRed.hidden = navigator.onLine; };
addEventListener('online', actualizarRed); addEventListener('offline', actualizarRed); actualizarRed();

function pantallaError(mensaje, reintentar) {
  pantalla(el('h1', {}, 'No se pudo conectar'),
    el('section', { class: 'card' }, estado('mal', mensaje), el('button', { class: 'btn primario', type: 'button', onclick: reintentar }, 'Intentar de nuevo')));
}

let backend;
try {
  backend = (await import(modo.firebase ? '/backend-firebase.js' : '/backend-local.js')).crear(firebaseConfig, { ...modo, vapidKey });
} catch (e) {
  pantallaError('No se pudo cargar la aplicación. Revise su conexión e intente de nuevo.', () => location.reload());
  throw e;
}
$salir.textContent = backend.etiquetaSalir;

// ---------- modo local: elegir quién es (no hay ingreso real) ----------
async function elegir() {
  yo = null; $quien.hidden = true; $salir.hidden = true;
  const miembros = await backend.personas();
  pantalla(
    el('h1', {}, '¿Quién usa este teléfono?'),
    el('p', { class: 'muted' }, 'Es el modo de pruebas: aquí se elige a la persona. Con el ingreso real se usa el número de celular y un código.'),
    el('div', { class: 'lista' }, miembros.map(m => el('button', { class: 'persona', type: 'button', onclick: () => entrar(backend.entrarComo(m)) },
      el('span', { class: 'avatar', ariaHidden: 'true' }, primerNombre(m).charAt(0).toUpperCase()),
      el('span', { class: 'nombre' }, corto(m), relacion(m) ? el('small', {}, relacion(m)) : ''), icono('flecha')))),
  );
}
function entrar(m) {
  yo = m;
  $quien.textContent = m.nombre; $quien.hidden = false; $salir.hidden = false;
  // Quien ya tenía cuenta antes de las condiciones (o si cambian) debe aceptarlas.
  if (m.consentimientoOk === false) return pantallaCondiciones(async () => { await backend.aceptarCondiciones(); entrar({ ...m, consentimientoOk: true }); });
  backend.marcarVisto?.();
  (m.rol === 'adulto_mayor' ? vistaMayor : vistaFamiliar)();
}
$salir.addEventListener('click', async () => { limpiar(); await backend.salir(); aceptoCondiciones = false; inicio(); });

// ---------- Rosa (adulto mayor) ----------
// Botón para cortar y llamar al número de siempre (enlace tel:, lo abre el marcador del teléfono).
function botonLlamar(m, clase = 'btn primario') {
  if (!m.telefono) return estado('info', `${corto(m)} todavía no guarda su número en la app.`);
  return el('a', { class: clase, href: 'tel:' + m.telefono.replace(/[^\d+]/g, '') }, icono('telefono'), `Llamar a ${corto(m)} · ${m.telefono}`);
}

async function vistaMayor() {
  const otros = (await backend.miembros()).filter(m => m.id !== yo.id);
  const zonaOpciones = el('section', { class: 'card', hidden: true });
  const zonaVerif = el('section', { class: 'card', hidden: true });
  const zonaPreguntas = el('div', { class: 'contenido' });
  const detallePreguntas = el('details', { class: 'mas' }, el('summary', {}, icono('alerta'), '¿Fue una estafa? Revise una llamada', icono('flecha')), zonaPreguntas);
  const botones = otros.map(m => el('button', { class: 'persona', type: 'button', ariaPressed: 'false', onclick: e => {
    botones.forEach(b => { b.ariaPressed = String(b === e.currentTarget); });
    limpiarZonaTimers(); zonaVerif.hidden = true;
    opcionesPara(m, zonaOpciones, zonaVerif);
  } },
    el('span', { class: 'avatar', ariaHidden: 'true' }, primerNombre(m).charAt(0).toUpperCase()),
    el('span', { class: 'nombre' }, `Dice ser ${corto(m)}`, relacion(m) ? el('small', {}, relacion(m)) : ''), icono('flecha')));
  pantalla(
    el('h1', {}, `Hola, ${primerNombre(yo)}`),
    el('section', { class: 'card destacada' },
      el('h2', {}, '¿Le están pidiendo dinero o datos por teléfono?'),
      el('p', {}, 'No haga nada todavía. Primero compruebe quién la llama.'),
      otros.length
        ? [el('h3', {}, '¿Quién dice ser?'), el('div', { class: 'lista' }, botones)]
        : estado('info', 'Todavía no hay familiares en su familia. Pida a quien la creó que le envíe una invitación.')),
    zonaOpciones, zonaVerif, detallePreguntas,
    el('section', { id: 'zalertas', class: 'alertas' }),
    masOpciones('Más opciones', [tarjetaAvisos(true), ...(backend.invitar && yo.admin ? [tarjetaInvitar()] : []), tarjetaAyuda(), tarjetaCuenta()]),
  );
  preguntas(zonaPreguntas);
  alertas();
}

// Las tres formas de comprobar si de verdad es el familiar.
async function opcionesPara(elegido, zona, zonaVerif) {
  // Se vuelve a pedir: el familiar pudo haber guardado su número hace un rato.
  const [palabra, miembros] = await Promise.all([
    backend.palabra().catch(() => null),
    backend.miembros().catch(() => []),
  ]);
  const m = miembros.find(x => x.id === elegido.id) ?? elegido;
  const nombre = corto(m);
  let opcionPalabra;
  if (palabra) {
    const oculta = el('p', { class: 'palabra', hidden: true }, palabra);
    const ver = el('button', { class: 'btn', type: 'button', onclick: () => { oculta.hidden = !oculta.hidden; ver.lastChild.textContent = oculta.hidden ? 'Ver la palabra' : 'Ocultar la palabra'; } }, icono('ojo'), el('span', {}, 'Ver la palabra'));
    opcionPalabra = [
      el('p', {}, 'Pregúntele: ', el('q', {}, '¿Cuál es la palabra de la familia?')),
      el('p', { class: 'consejo' }, 'No la diga usted: que se la diga quien llama. Si no la sabe o se enoja, corte.'),
      ver, oculta,
    ];
  } else {
    opcionPalabra = [el('p', { class: 'muted' }, 'Su familia todavía no elige una palabra. Pídales que la elijan en la app.')];
  }
  zona.replaceChildren(
    el('h2', {}, `Dice ser ${nombre}. Compruébelo:`),
    el('section', { class: 'opcion' },
      el('h3', {}, '1. Que lo confirme desde su teléfono'),
      el('p', {}, `A ${nombre} le llega un aviso. Si es de verdad, lo confirma.`),
      m.usaLaApp === false
        ? estado('pendiente', `${nombre} todavía no usa la app: es probable que no le llegue el aviso. Mejor use la palabra de la familia o llame a ${nombre}.`)
        : '',
      el('button', { class: 'btn primario', type: 'button', onclick: e => ocupado(e.currentTarget, () => verificar(m, zonaVerif)) }, icono('mensaje'), `Verificar con el teléfono de ${nombre}`),
    ),
    el('section', { class: 'opcion' }, el('h3', {}, '2. La palabra de la familia'), ...opcionPalabra),
    el('section', { class: 'opcion segura' },
      el('h3', {}, `3. Cortar y llamar usted a ${nombre}`),
      el('p', {}, `Lo más seguro: corte y llame a ${nombre} al número de siempre.`),
      botonLlamar(m),
    ),
  );
  zona.hidden = false;
  mostrar(zona);
}

async function verificar(objetivo, zona) {
  limpiarZonaTimers();
  let sol;
  try { sol = await backend.crearVerificacion(objetivo.id); }
  catch (e) { zona.hidden = false; zona.replaceChildren(estado('mal', 'No se pudo conectar. Intente de nuevo.')); mostrar(zona); return; }
  const nombre = corto(objetivo);
  const numero = el('div', { class: 'numero', ariaLabel: `Número ${sol.desafio}` }, sol.desafio);
  const panel = el('div', { class: 'panel-numero' }, el('span', { class: 'insignia' }, `Número que debe tocar ${nombre}`), numero);
  const msg = estado('pendiente', sol.mensaje); msg.classList.add('grande');
  const barra = el('i'); const tiempo = el('div', { class: 'tiempo', ariaHidden: 'true' }, barra);
  const reloj = el('p', { class: 'muted reloj' });
  const pasos = el('ol', { class: 'pasos' },
    el('li', {}, 'Ponga el altavoz, para seguir escuchando mientras mira esta pantalla.'),
    el('li', {}, 'Dígale a quien la llama: ', el('q', {}, `Te llegó un aviso de Aló Seguro. Toca el número ${sol.desafio}.`)),
    el('li', {}, 'Espere aquí la respuesta.'),
  );
  const consejo = el('div', { class: 'consejo' },
    el('p', {}, el('b', {}, 'Si dice que perdió su celular o que no puede tocarlo: '), `eso no lo confirma. Corte y llame a ${nombre} al número de siempre.`),
    el('p', {}, 'Si le cambia el tema o le pide que se apure, corte. No transfiera nada.'),
  );
  const llamar = el('div', { hidden: true }, botonLlamar(objetivo));
  zona.replaceChildren(el('h2', {}, `Verificando a ${nombre}`), panel, tiempo, reloj, pasos, msg, consejo, llamar);
  zona.hidden = false;
  mostrar(zona);
  const total = Math.max(1, sol.expira - Date.now());
  const tic = () => {
    const resto = Math.max(0, sol.expira - Date.now());
    const s = Math.round(resto / 1000);
    reloj.textContent = `Quedan ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} para que responda.`;
    barra.style.width = `${Math.min(100, resto / total * 100)}%`;
    tiempo.classList.toggle('poco', s <= 30);
  };
  tic();
  temporizadores.push(setInterval(tic, 1000));
  temporizadores.push(backend.seguirVerificacion(sol, v => {
    cambiarEstado(msg, v.estado === 'pendiente' ? 'pendiente' : v.estado === 'verificado' ? 'verificado' : 'mal', v.mensaje);
    if (v.estado !== 'pendiente') {
      panel.hidden = tiempo.hidden = pasos.hidden = reloj.hidden = consejo.hidden = true;
      llamar.hidden = v.estado === 'verificado'; // si no se confirmó, ofrecer llamar al número de siempre
      limpiarZonaTimers(); mostrar(zona);
    }
  }));
}

// "¿Es una estafa?": preguntas de Sí/No con botones grandes; escribir queda como opción.
async function preguntas(zona) {
  const lista = await Promise.resolve(backend.preguntas()).catch(() => []);
  const marcadas = new Set();
  const toggles = lista.map(p => el('button', { class: 'btn toggle', type: 'button', ariaPressed: 'false', onclick: e => {
    const b = e.currentTarget;
    marcadas.has(p.id) ? marcadas.delete(p.id) : marcadas.add(p.id);
    b.ariaPressed = String(marcadas.has(p.id));
    b.querySelector('.marca').textContent = marcadas.has(p.id) ? 'Sí' : '';
  } }, el('span', { class: 'marca', ariaHidden: 'true' }), p.texto));
  const area = el('textarea', { id: 'texto-libre', placeholder: 'Escriba lo que dijo quien llamó…' });
  const salida = el('div', { class: 'lista', 'aria-live': 'polite' });
  zona.replaceChildren(
    el('p', {}, 'Si ya cortó, o tiene dudas de una llamada, toque lo que le pasó:'),
    el('div', { class: 'lista' }, toggles),
    el('details', {}, el('summary', {}, 'Prefiero escribirlo'),
      el('label', { htmlFor: 'texto-libre', class: 'muted' }, 'Cuente con sus palabras qué le pidieron.'), area,
      el('p', { class: 'muted' }, 'Lo que toque o escriba aquí se queda en su teléfono: no se envía a ninguna parte.')),
    el('button', { class: 'btn primario', type: 'button', onclick: e => ocupado(e.currentTarget, async () => {
      if (!marcadas.size && !area.value.trim()) {
        salida.replaceChildren(estado('pendiente', 'No marcó nada. Si igual tiene dudas, corte y llame a su familiar al número de siempre.'));
        mostrar(salida); return;
      }
      let r;
      try { r = await backend.analizar({ texto: area.value, marcadas: [...marcadas] }); }
      catch { salida.replaceChildren(estado('mal', 'No se pudo revisar. Intente de nuevo.')); return; }
      const titulo = { alto: 'Cuidado: parece una estafa.', medio: 'Tenga cuidado.', bajo: 'No vemos señales de estafa.' }[r.nivel];
      const banner = estado(r.nivel === 'alto' ? 'mal' : r.nivel === 'medio' ? 'pendiente' : 'verificado', el('span', {}, titulo), el('span', { class: 'normal' }, r.recomendacion));
      banner.classList.add('grande');
      salida.replaceChildren(banner,
        r.senales.length ? el('p', { class: 'muted' }, 'Lo que nos hizo dudar:') : '',
        el('div', { class: 'chips' }, r.senales.map(s => el('span', { class: 'chip' }, s.etiqueta))));
      mostrar(salida);
    }) }, 'Revisar'),
    salida,
  );
}

// ---------- familiar (Nico, Camila) ----------
async function vistaFamiliar() {
  const sinPedidos = () => estado('info', el('b', {}, 'Todo tranquilo.'), el('span', { class: 'normal' }, 'Nadie le ha pedido verificar una llamada. Si alguien lo hace, aparecerá aquí y le llegará un aviso.'));
  const zona = el('div', { class: 'lista' }, sinPedidos());   // se muestra de inmediato; lo reemplaza un pedido real
  const ajustes = el('details', { class: 'mas' });
  pantalla(
    el('h1', {}, `Hola, ${primerNombre(yo)}`), zona, tarjetaAvisos(false),
    el('section', { id: 'zalertas', class: 'alertas' }), ajustes,
    masOpciones('Más opciones', [...(backend.invitar && yo.admin ? [tarjetaInvitar()] : []), tarjetaAyuda(), tarjetaCuenta()]),
  );
  ajustesFamiliar(ajustes);
  let mostrando = null;
  temporizadores.push(backend.seguirPendientes(async pend => {
    const actual = pend[0]?.id ?? null;
    if (actual === mostrando) return;
    mostrando = actual;
    zona.replaceChildren(pend[0] ? await tarjetaPendiente(pend[0], () => { mostrando = 'fin'; }) : sinPedidos());
  }));
  alertas();
}

// Lo que un familiar deja preparado para ayudar a Rosa: su número de siempre y la palabra de la familia.
async function ajustesFamiliar(cont) {
  const palabra = await backend.palabra().catch(() => null);
  const tel = el('input', { type: 'tel', id: 'tel', value: yo.telefono ?? '', autocomplete: 'tel', placeholder: '+56 9 …' });
  const pal = el('input', { type: 'text', id: 'pal', autocomplete: 'off', placeholder: palabra ? 'Escribe una nueva para cambiarla' : 'Ej.: una comida o un apodo familiar' });
  const msgTel = el('p', { class: 'muted', role: 'status' });
  const msgPal = el('p', { class: 'muted', role: 'status' }, palabra ? 'Tu familia ya tiene una palabra.' : 'Tu familia todavía no tiene una palabra.');
  cont.open = !yo.telefono || !palabra; // abierto si falta algo por configurar
  cont.replaceChildren(
    el('summary', {}, icono('escudo'), 'Preparar la ayuda para la familia', icono('flecha')),
    el('div', { class: 'contenido' },
      el('div', { class: 'campo' },
        el('label', { htmlFor: 'tel' }, el('b', {}, 'Tu número de siempre')),
        el('span', { class: 'muted' }, 'Si alguien llama haciéndose pasar por ti, la app le dirá a tu familia que corte y te llame a este número.'),
        tel,
        el('button', { class: 'btn', type: 'button', onclick: e => ocupado(e.currentTarget, async () => {
          try { yo = await backend.definirTelefono(tel.value); tel.value = yo.telefono; msgTel.textContent = 'Número guardado.'; }
          catch (err) { msgTel.textContent = err.message; }
        }) }, 'Guardar número'), msgTel),
      el('div', { class: 'campo' },
        el('label', { htmlFor: 'pal' }, el('b', {}, 'Palabra de la familia')),
        el('span', { class: 'muted' }, 'Una palabra que solo sepa la familia. No la compartas por mensaje ni en redes: cuéntala en persona.'),
        pal,
        el('button', { class: 'btn', type: 'button', onclick: e => ocupado(e.currentTarget, async () => {
          try { await backend.definirPalabra(pal.value); pal.value = ''; msgPal.textContent = 'Palabra guardada. Cuéntasela a la familia en persona.'; }
          catch (err) { msgPal.textContent = err.message; }
        }) }, 'Guardar palabra'), msgPal),
    ),
  );
}

async function tarjetaPendiente(p, alTerminar) {
  const cont = el('section', { class: 'card destacada' });
  const respuesta = async body => {
    cont.querySelectorAll('button').forEach(b => { b.disabled = true; });
    let r;
    try { r = await backend.responder(p.id, body); }
    catch {
      cont.querySelectorAll('button').forEach(b => { b.disabled = false; });
      cont.append(estado('mal', 'No se pudo enviar. Intenta de nuevo.'));
      return;
    }
    alTerminar();
    const textos = { verificado: 'Gracias. Confirmado.', no_soy_yo: 'Listo. Avisamos a la familia.', expirado: 'Este pedido ya venció.' };
    cont.replaceChildren(estado(r.estado === 'verificado' ? 'verificado' : 'mal', textos[r.estado] ?? 'No coincidió el número. Avisamos a la familia.'));
  };
  const quien = p.solicitante ?? 'esa persona';
  const mostrarOpciones = () => cont.replaceChildren(
    el('h2', {}, p.mensaje),
    el('p', { class: 'respuesta-titulo' }, el('b', {}, 'Sí: '), `toca el número que ${quien} te dice.`),
    el('div', { class: 'opciones' }, p.opciones.map(o => el('button', { class: 'btn', type: 'button', onclick: () => respuesta({ eleccion: o }) }, o))),
    el('p', { class: 'respuesta-titulo' }, el('b', {}, 'No: '), 'alguien se está haciendo pasar por ti.'),
    el('button', { class: 'btn peligro', type: 'button', onclick: () => respuesta({ noSoyYo: true }) }, `No estoy hablando con ${quien}`),
  );
  await compuertaPin(cont, mostrarOpciones);
  return cont;
}

// PIN local para abrir el aviso. Es una proteccion basica del prototipo:
// en la version real se usa huella/rostro del telefono (WebAuthn).
async function hash(pin) {
  const texto = `${yo.id}:${pin}`;
  if (globalThis.crypto?.subtle) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  // Sin HTTPS (celular entrando por http://192.168...) el navegador no ofrece crypto.subtle.
  // Solo para el prototipo en la red de la casa: hash simple FNV-1a.
  let h = 0x811c9dc5;
  for (const c of texto) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return 'fnv:' + h.toString(16);
}
async function compuertaPin(cont, continuar) {
  const guardada = guardado('pin_' + yo.id);
  const campoPin = el('input', { type: 'password', inputMode: 'numeric', maxLength: 4, id: 'pin', autocomplete: 'off' });
  const error = el('div');
  cont.replaceChildren(
    el('h2', {}, 'Alguien pidió verificar una llamada'),
    el('label', { htmlFor: 'pin', class: 'muted' }, guardada ? 'Ingresa tu PIN de 4 dígitos para ver el aviso.' : 'Crea un PIN de 4 dígitos para proteger estos avisos.'),
    campoPin, error,
    el('button', { class: 'btn primario', type: 'button', onclick: async () => {
      error.replaceChildren();
      if (!/^\d{4}$/.test(campoPin.value)) { error.append(estado('mal', 'Usa 4 números.')); return; }
      const h = await hash(campoPin.value);
      if (!guardada) { guardado('pin_' + yo.id, h); return continuar(); }
      if (h === guardada) return continuar();
      error.append(estado('mal', 'PIN incorrecto.'));
    } }, 'Continuar'),
  );
}

// ---------- avisos de la familia (solo los recientes) ----------
const DIAS_RECIENTES = 14, MAX_VISIBLES = 5;
function hace(ts) {
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return 'ahora mismo';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`;
  return new Date(ts).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });
}
function alertas() {
  const zona = document.getElementById('zalertas');
  let datos = [], ultima = null, todas = false;
  const dibujar = () => {
    const recientes = datos.filter(a => Date.now() - a.cuando < DIAS_RECIENTES * 86400000).reverse();   // la mas nueva primero
    const lista = todas ? datos.slice().reverse() : recientes.slice(0, MAX_VISIBLES);
    const ocultas = (todas ? 0 : Math.max(0, datos.length - lista.length));
    zona.replaceChildren(
      el('h2', {}, icono('campana'), 'Avisos de la familia'),
      ...(lista.length ? lista.map(a => el('article', { class: `alerta ${a.gravedad === 'alta' ? 'alta' : ''}` },
        icono(a.gravedad === 'alta' ? 'alerta' : 'info'),
        el('div', { class: 'cuerpo' }, el('b', {}, a.gravedad === 'alta' ? 'Alerta' : 'Aviso'), el('p', {}, a.texto),
          el('small', { title: new Date(a.cuando).toLocaleString('es-CL') }, hace(a.cuando)))))
        : [el('p', { class: 'muted' }, datos.length ? `Sin avisos en los últimos ${DIAS_RECIENTES} días.` : 'Sin avisos por ahora. Si algo pasa, aparecerá aquí.')]),
      ocultas ? el('button', { class: 'btn discreto', type: 'button', onclick: () => { todas = true; dibujar(); } }, `Ver avisos anteriores (${ocultas})`) : '',
    );
  };
  const parar = backend.seguirAlertas(lista => {
    // Solo redibuja si cambió: así no parpadea ni el lector de pantalla repite los avisos.
    const firma = lista.map(a => a.id).join();
    if (firma === ultima) return;
    ultima = firma; datos = lista; dibujar();
  });
  const reloj = setInterval(() => datos.length && dibujar(), 60000);   // "hace 5 min" se mantiene al día
  alertasSub = () => { parar(); clearInterval(reloj); };
  temporizadores.push(alertasSub);
}

// ---------- secciones comunes ----------
function masOpciones(titulo, tarjetas) {
  return el('details', { class: 'mas' }, el('summary', {}, icono('campana'), titulo, icono('flecha')), el('div', { class: 'contenido' }, ...tarjetas.filter(Boolean)));
}

// Avisos en este teléfono (push): sin esto, quien debe confirmar solo ve el pedido con la app abierta.
function tarjetaAvisos(suave) {
  const n = backend.notificaciones;
  if (!n) return '';
  const cont = el('div', { class: suave ? 'card suave' : 'card', 'aria-live': 'polite' });
  const pintar = async () => {
    const e = await n.estado();
    const boton = (texto, accion, clase = 'btn primario', repintar = true) => el('button', { class: clase, type: 'button', onclick: ev => ocupado(ev.currentTarget, async () => {
      try { await accion(); } catch (err) { cont.append(mensajeError(err)); return; }
      if (repintar) pintar();
    }) }, texto);
    const resultado = el('p', { class: 'muted', role: 'status' });   // un solo mensaje: se reemplaza, no se acumula
    const contenido = {
      activas: [el('h2', {}, icono('campana'), 'Avisos activos en este teléfono'), el('p', { class: 'muted' }, 'Le sonará aunque la app esté cerrada.'),
        boton('Probar un aviso ahora', async () => { await n.probar(); resultado.textContent = 'Le enviamos un aviso de prueba. Si no lo ve, revise que el navegador y el sistema permitan las notificaciones.'; }, 'btn', false),
        boton('Desactivar avisos', n.desactivar, 'btn discreto'), resultado],
      inactivas: [el('h2', {}, icono('campana'), 'Reciba los avisos en este teléfono'),
        el('p', {}, 'Para que le suene cuando alguien le pida confirmar una llamada, aunque la app esté cerrada.'), boton('Activar avisos', n.activar)],
      bloqueadas: [el('h2', {}, icono('campana'), 'Los avisos están bloqueados'),
        el('p', {}, 'Este navegador tiene bloqueados los avisos de esta página. Toque el candado junto a la dirección, permita las notificaciones y recargue la página.')],
      'no-soportado': [el('h2', {}, icono('campana'), 'Avisos no disponibles aquí'),
        el('p', {}, 'Este navegador no permite avisos. En iPhone: toque Compartir, luego «Agregar a inicio de pantalla», y abra Aló Seguro desde su ícono.')],
    }[e];
    cont.replaceChildren(...contenido);
  };
  pintar().catch(() => cont.replaceChildren());
  return cont;
}

// Solo quien creó la familia invita. El código sirve una vez y vence a las 24 horas.
function tarjetaInvitar() {
  const salida = el('div', { role: 'status', class: 'lista' });
  return el('div', { class: 'card suave' },
    el('h2', {}, icono('persona-mas'), 'Invitar a un familiar'),
    el('p', { class: 'muted' }, 'Crea un código de un solo uso, válido por 24 horas. Entrégueselo en persona o por mensaje privado.'),
    el('button', { class: 'btn', type: 'button', onclick: e => ocupado(e.currentTarget, async () => {
      try {
        const r = await backend.invitar();
        salida.replaceChildren(
          el('p', { class: 'numero codigo' }, r.codigo),
          el('p', { class: 'muted' }, `Vence el ${new Date(r.vence).toLocaleString('es-CL')}`),
          el('p', { class: 'muted' }, 'La otra persona abre la app, ingresa con su número y elige «Unirme con un código».'));
      } catch (err) { salida.replaceChildren(mensajeError(err)); }
    }) }, 'Crear código de invitación'),
    salida,
  );
}

const tarjetaAyuda = () => el('div', { class: 'card suave' },
  el('h2', {}, icono('ayuda'), '¿Cómo se usa?'),
  el('p', { class: 'muted' }, 'Una guía corta, con letra grande, para quien recibe las llamadas y para la familia.'),
  el('a', { class: 'btn', href: '/ayuda.html' }, 'Ver la guía'));

// Borrar la cuenta y los datos (derecho de supresión). Pide confirmar antes de hacer nada.
function tarjetaCuenta() {
  if (!backend.eliminarCuenta) return '';
  const zona = el('div', { class: 'lista' });
  const pedir = () => zona.replaceChildren(
    estado('mal', el('b', {}, '¿Seguro que quiere borrar todo?'),
      el('span', { class: 'normal' }, 'Se borrarán su cuenta, sus avisos y las verificaciones en las que participó. Si es la última persona de la familia, la familia también se borra. No se puede deshacer.')),
    el('button', { class: 'btn peligro', type: 'button', onclick: e => ocupado(e.currentTarget, async () => {
      try { await backend.eliminarCuenta(); }
      catch (err) { zona.replaceChildren(mensajeError(err), el('button', { class: 'btn', type: 'button', onclick: inicio }, 'Volver')); return; }
      limpiar(); yo = null; $quien.hidden = true; $salir.hidden = true; aceptoCondiciones = false;
      pantalla(el('h1', {}, 'Sus datos fueron borrados'),
        el('section', { class: 'card' }, estado('verificado', 'Se eliminó su cuenta y la información que tenía en Aló Seguro. Gracias por haber participado.'),
          el('button', { class: 'btn primario', type: 'button', onclick: inicio }, 'Volver al inicio')));
    }) }, 'Sí, borrar todo'),
    el('button', { class: 'btn', type: 'button', onclick: () => zona.replaceChildren() }, 'No, volver'));
  return el('div', { class: 'card suave' },
    el('h2', {}, icono('candado'), 'Mi cuenta'),
    el('p', { class: 'muted' }, 'Puede salir de la familia y borrar sus datos cuando quiera.'),
    el('button', { class: 'btn discreto', type: 'button', onclick: pedir }, icono('basura'), 'Borrar mis datos y salir'),
    zona);
}

// ---------- ingreso con teléfono y familia (solo modo Firebase) ----------
const campo = (etiqueta, control, ayuda) => el('label', { class: 'campo' }, el('b', {}, etiqueta), ayuda ? el('span', { class: 'muted' }, ayuda) : '', control);
function campoRol() {
  return el('select', { required: true },
    el('option', { value: '', selected: true, disabled: true }, 'Elija una opción'),
    el('option', { value: 'adulto_mayor' }, 'Soy adulto mayor'),
    el('option', { value: 'familiar' }, 'Soy familiar'));
}
const esIphone = /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalada = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

function pantallaTelefono() {
  yo = null; $quien.hidden = true; $salir.hidden = true;
  const tel = el('input', { type: 'tel', autocomplete: 'tel', placeholder: '+56 9 1234 5678', required: true });
  const error = el('div');
  const boton = el('button', { class: 'btn primario', type: 'submit' }, 'Enviarme un código');
  pantalla(
    el('div', { class: 'hero' }, icono('escudo-ok'),
      el('h1', {}, 'Compruebe quién la llama'),
      el('p', {}, 'Aló Seguro le ayuda a saber si quien dice ser su familiar lo es de verdad, y avisa a su familia si es una estafa.')),
    el('form', { class: 'card', onsubmit: e => {
      e.preventDefault();
      ocupado(boton, async () => {
        error.replaceChildren();
        try { await backend.enviarCodigo(tel.value); pantallaCodigo(); }
        catch (err) { error.replaceChildren(mensajeError(err)); }
      });
    } },
      campo('Su número de celular', tel, 'Le enviaremos un código por mensaje de texto.'),
      error, boton,
      el('div', { id: 'recaptcha' }), // verificación anti-abuso de Google (invisible)
    ),
    el('ul', { class: 'card suave lista-iconos' },
      el('li', {}, icono('check'), el('span', {}, 'No escucha sus llamadas ni lee sus mensajes.')),
      el('li', {}, icono('check'), el('span', {}, 'Lo que usted toca para saber si fue una estafa se queda en su teléfono.'))),
    ...(esIphone && !instalada ? [estado('info', el('b', {}, 'En iPhone, primero instale la app.'),
      el('span', { class: 'normal' }, 'Toque Compartir y luego «Agregar a inicio de pantalla». Ábrala desde ese ícono: es la única forma de recibir avisos.'))] : []),
  );
}

function pantallaCodigo() {
  const codigo = el('input', { type: 'text', inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 6, required: true });
  const error = el('div');
  const boton = el('button', { class: 'btn primario', type: 'submit' }, 'Entrar');
  pantalla(
    el('h1', {}, 'Escriba el código'),
    el('form', { class: 'card', onsubmit: e => {
      e.preventDefault();
      ocupado(boton, async () => {
        error.replaceChildren();
        try {
          const m = await backend.confirmarCodigo(codigo.value);
          if (m) return entrar(m);
          pantallaCondiciones(() => { aceptoCondiciones = true; pantallaFamilia(); });
        } catch (err) { error.replaceChildren(mensajeError(err)); }
      });
    } },
      campo('Código de 6 números', codigo, 'Le llegó por mensaje de texto.'),
      error, boton,
      el('button', { class: 'btn discreto', type: 'button', onclick: pantallaTelefono }, 'Cambiar de número'),
    ),
  );
}

// Antes de usar la app: qué datos se guardan y para qué, en palabras simples. El texto completo está en /privacidad.html.
function pantallaCondiciones(alAceptar) {
  $salir.hidden = false;
  const acepto = el('input', { type: 'checkbox', id: 'acepto' });
  const boton = el('button', { class: 'btn primario', type: 'button', disabled: true }, 'Continuar');
  const error = el('div');
  acepto.addEventListener('change', () => { boton.disabled = !acepto.checked; });
  boton.addEventListener('click', () => ocupado(boton, async () => {
    error.replaceChildren();
    try { await alAceptar(); } catch (err) { error.replaceChildren(mensajeError(err)); }
  }));
  pantalla(
    el('h1', {}, 'Antes de empezar'),
    el('section', { class: 'card' },
      el('p', {}, 'Esto es lo que debe saber sobre sus datos:'),
      el('ul', { class: 'lista-iconos' },
        el('li', {}, icono('candado'), el('span', {}, 'Guardamos su nombre, su número de teléfono y a qué familia pertenece.')),
        el('li', {}, icono('persona-mas'), el('span', {}, 'Su familia verá su nombre y su teléfono, para poder llamarla si hace falta.')),
        el('li', {}, icono('telefono'), el('span', {}, 'Aló Seguro no escucha sus llamadas, no lee sus mensajes y no ve sus contactos.')),
        el('li', {}, icono('basura'), el('span', {}, 'Puede borrar todos sus datos cuando quiera, desde la propia app.'))),
      el('a', { href: '/privacidad.html', target: '_blank', rel: 'noopener' }, 'Leer la política de privacidad completa'),
      el('label', { class: 'marcar', htmlFor: 'acepto' }, acepto, el('span', {}, 'Entiendo y acepto estas condiciones. Soy mayor de 18 años.')),
      error, boton),
  );
}

// Primera vez: crear la familia (queda como administrador) o unirse con un código de invitación.
function pantallaFamilia() {
  $quien.hidden = true; $salir.hidden = false;
  const formulario = (titulo, intro, campos, textoBoton, enviar) => {
    const error = el('div');
    const boton = el('button', { class: 'btn primario', type: 'submit' }, textoBoton);
    return el('form', { class: 'card', onsubmit: e => {
      e.preventDefault();
      ocupado(boton, async () => {
        error.replaceChildren();
        try { entrar(await enviar()); } catch (err) { error.replaceChildren(mensajeError(err)); }
      });
    } }, el('h2', {}, titulo), el('p', { class: 'muted' }, intro), ...campos, error, boton);
  };
  const famNombre = el('input', { type: 'text', maxLength: 60, required: true, autocomplete: 'off' });
  const miNombre1 = el('input', { type: 'text', maxLength: 60, required: true, autocomplete: 'name', placeholder: 'Ej.: Camila (hija)' });
  const rol1 = campoRol();
  const codigo = el('input', { type: 'text', maxLength: 12, required: true, autocomplete: 'off', autocapitalize: 'characters' });
  const miNombre2 = el('input', { type: 'text', maxLength: 60, required: true, autocomplete: 'name', placeholder: 'Ej.: Rosa (abuela)' });
  const rol2 = campoRol();
  pantalla(
    el('h1', {}, 'Su familia'),
    formulario('Crear una familia', 'Usted será quien invite a los demás.',
      [campo('Nombre de la familia', famNombre), campo('Su nombre', miNombre1, 'Si quiere, agregue entre paréntesis quién es para los demás.'), campo('Usted es', rol1)], 'Crear familia',
      () => backend.crearFamilia({ nombreFamilia: famNombre.value, nombre: miNombre1.value, rol: rol1.value, aceptoCondiciones })),
    formulario('Unirme con un código', 'Pídale el código a quien creó la familia.',
      [campo('Código de invitación', codigo), campo('Su nombre', miNombre2), campo('Usted es', rol2)], 'Unirme',
      () => backend.unirse({ codigo: codigo.value, nombre: miNombre2.value, rol: rol2.value, aceptoCondiciones })),
  );
}

// ---------- inicio ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
async function inicio() {
  const m = await backend.iniciar();
  if (m) return entrar(m);
  if (backend.modo === 'local') return elegir();
  return backend.hayUsuario() ? pantallaCondiciones(() => { aceptoCondiciones = true; pantallaFamilia(); }) : pantallaTelefono();
}
inicio().catch(() => pantallaError('No se pudo conectar. Revise su conexión a internet.', () => { pantalla(el('div', { class: 'cargando' }, el('div', { class: 'giro' }))); inicio().catch(() => pantallaError('Sigue sin conexión. Intente más tarde.', () => location.reload())); }));
