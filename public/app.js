// App web. Todo el texto que viene del servidor se inserta con textContent (nunca innerHTML).
// Los datos pasan por `backend` (backend-local.js o backend-firebase.js): la pantalla no sabe cual es.
import { elegirModo, firebaseConfig, vapidKey } from '/config.js';
const modo = elegirModo();
const $app = document.getElementById('app');
const $quien = document.getElementById('quien');
const $salir = document.getElementById('salir');
let temporizadores = [];
let yo = null;

let backend;
try {
  backend = (await import(modo.firebase ? '/backend-firebase.js' : '/backend-local.js')).crear(firebaseConfig, { ...modo, vapidKey });
} catch (e) {
  $app.replaceChildren(Object.assign(document.createElement('p'), { className: 'estado mal', textContent: 'No se pudo cargar la app: ' + e.message }));
  throw e;
}
document.getElementById('salir').textContent = backend.etiquetaSalir;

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
function pantalla(...nodos) { limpiar(); $app.replaceChildren(...nodos); }
// `temporizadores` guarda intervalos (numeros) y funciones para dejar de escuchar (suscripciones).
const detener = t => (typeof t === 'function' ? t() : clearInterval(t));
function limpiar() { temporizadores.forEach(detener); temporizadores = []; alertasSub = null; }
function guardado(k, v) { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } }
// Bloquea un boton mientras espera la respuesta (evita dobles toques).
async function ocupado(boton, fn) {
  if (boton.disabled) return;
  boton.disabled = true;
  try { return await fn(); } finally { boton.disabled = false; }
}
const mostrar = nodo => requestAnimationFrame(() => nodo.scrollIntoView({ behavior: 'smooth', block: 'start' }));

// ---------- quien eres ----------
async function elegir() { // solo modo local: se elige a la persona (no hay login real)
  yo = null; $quien.hidden = true; $salir.hidden = true;
  const miembros = await backend.personas();
  pantalla(
    el('h1', {}, '¿Quién usa este teléfono?'),
    el('p', { class: 'muted' }, 'En el prototipo eliges a la persona. En la versión real se ingresa con su número y un código.'),
    el('div', { class: 'lista' }, miembros.map(m => el('button', { class: 'btn', type: 'button', onclick: () => entrar(backend.entrarComo(m)) }, m.nombre))),
  );
}
function entrar(m) {
  yo = m;
  $quien.textContent = m.nombre; $quien.hidden = false; $salir.hidden = false;
  backend.marcarVisto?.();
  (m.rol === 'adulto_mayor' ? vistaMayor : vistaFamiliar)();
}
$salir.addEventListener('click', async () => { limpiar(); await backend.salir(); inicio(); });

// ---------- Rosa (adulto mayor) ----------
const corto = m => m.nombre.replace(/\s*\(.*\)\s*$/, '');
// Botón para cortar y llamar al número de siempre (enlace tel:, lo abre el marcador del teléfono).
function botonLlamar(m, clase = 'btn primario') {
  if (!m.telefono) return el('p', { class: 'muted' }, `${corto(m)} todavía no guarda su número en la app.`);
  return el('a', { class: clase, href: 'tel:' + m.telefono.replace(/[^\d+]/g, '') }, `Llamar a ${corto(m)} · ${m.telefono}`);
}

async function vistaMayor() {
  const otros = (await backend.miembros()).filter(m => m.id !== yo.id);
  const zonaOpciones = el('div', { class: 'card', hidden: true });
  const zonaVerif = el('div', { class: 'card', hidden: true });
  const zonaPreguntas = el('div', { class: 'card' });
  const botones = otros.map(m => el('button', { class: 'btn primario', type: 'button', ariaPressed: 'false', onclick: e => {
    botones.forEach(b => { b.ariaPressed = String(b === e.currentTarget); });
    limpiarZonaTimers(); zonaVerif.hidden = true;
    opcionesPara(m, zonaOpciones, zonaVerif);
  } }, `Dice ser ${m.nombre}`));
  pantalla(
    el('h1', {}, `Hola, ${yo.nombre.split(' ')[0]}`),
    el('div', { class: 'card' },
      el('h2', {}, '¿Alguien dice ser de su familia y le pide dinero?'),
      el('p', {}, 'No transfiera nada. ¿Quién dice ser?'),
      el('div', { class: 'lista' }, botones),
    ),
    zonaOpciones, zonaVerif, zonaPreguntas, tarjetaAvisos(),
    ...(backend.invitar && yo.admin ? [tarjetaInvitar()] : []),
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
    const ver = el('button', { class: 'btn', type: 'button', onclick: () => { oculta.hidden = !oculta.hidden; ver.textContent = oculta.hidden ? 'Ver la palabra' : 'Ocultar la palabra'; } }, 'Ver la palabra');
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
      el('h3', {}, `1. Que lo confirme desde su teléfono`),
      el('p', {}, `A ${nombre} le llega un aviso. Si es de verdad, lo confirma.`),
      m.usaLaApp === false
        ? el('p', { class: 'estado pendiente' }, `${nombre} todavía no usa la app: es probable que no le llegue el aviso. Mejor use la palabra de la familia o llame a ${nombre}.`)
        : '',
      el('button', { class: 'btn primario', type: 'button', onclick: e => ocupado(e.currentTarget, () => verificar(m, zonaVerif)) }, `Verificar con el teléfono de ${nombre}`),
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
  catch (e) { zona.hidden = false; zona.replaceChildren(el('p', { class: 'estado mal' }, 'No se pudo conectar. Intente de nuevo.')); mostrar(zona); return; }
  const numero = el('div', { class: 'numero', ariaLabel: `Número ${sol.desafio}` }, sol.desafio);
  const msg = el('p', { class: 'estado pendiente grande' }, sol.mensaje);
  const reloj = el('p', { class: 'muted reloj' });
  const nombre = corto(objetivo);
  const pasos = el('ol', { class: 'pasos' },
    el('li', {}, 'Ponga el altavoz, para seguir escuchando mientras mira esta pantalla.'),
    el('li', {}, 'Dígale a quien la llama: ', el('q', {}, `Te llegó un aviso de Aló Seguro. Toca el número ${sol.desafio}.`)),
    el('li', {}, 'Espere aquí la respuesta.'),
  );
  const consejo = el('div', { class: 'consejo' },
    el('p', {}, el('b', {}, `Si dice que perdió su celular o que no puede tocarlo: `), `eso no lo confirma. Corte y llame a ${nombre} al número de siempre.`),
    el('p', {}, 'Si le cambia el tema o le pide que se apure, corte. No transfiera nada.'),
  );
  const llamar = el('div', { hidden: true }, botonLlamar(objetivo));
  zona.replaceChildren(el('h2', {}, `Verificando a ${nombre}`), numero, pasos, msg, reloj, consejo, llamar);
  zona.hidden = false;
  mostrar(zona);
  const tic = () => {
    const s = Math.max(0, Math.round((sol.expira - Date.now()) / 1000));
    reloj.textContent = `Quedan ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} para que responda.`;
  };
  tic();
  temporizadores.push(setInterval(tic, 1000));
  temporizadores.push(backend.seguirVerificacion(sol, v => {
    msg.textContent = v.mensaje;
    msg.className = 'estado grande ' + (v.estado === 'pendiente' ? 'pendiente' : v.estado === 'verificado' ? 'verificado' : 'mal');
    if (v.estado !== 'pendiente') {
      numero.hidden = pasos.hidden = reloj.hidden = consejo.hidden = true;
      llamar.hidden = v.estado === 'verificado'; // si no se confirmó, ofrecer llamar al número de siempre
      limpiarZonaTimers(); mostrar(zona);
    }
  }));
}
function limpiarZonaTimers() { // detiene el seguimiento de una verificacion, conserva el refresco de alertas
  temporizadores.filter(t => t !== alertasSub).forEach(detener);
  temporizadores = temporizadores.filter(t => t === alertasSub);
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
  const area = el('textarea', { id: 'texto', placeholder: 'Escriba lo que dijo quien llamó…' });
  const salida = el('div', { class: 'lista' });
  zona.replaceChildren(
    el('h2', {}, '¿Es una estafa?'),
    el('p', {}, 'Toque lo que le pasó en la llamada:'),
    el('div', { class: 'lista' }, toggles),
    el('details', {}, el('summary', {}, 'Prefiero escribirlo'),
      el('label', { htmlFor: 'texto', class: 'muted' }, 'Cuente con sus palabras qué le pidieron.'), area),
    el('button', { class: 'btn primario', type: 'button', onclick: e => ocupado(e.currentTarget, async () => {
      if (!marcadas.size && !area.value.trim()) {
        salida.replaceChildren(el('p', { class: 'estado pendiente' }, 'No marcó nada. Si igual tiene dudas, corte y llame a su familiar al número de siempre.'));
        mostrar(salida); return;
      }
      let r;
      try { r = await backend.analizar({ texto: area.value, marcadas: [...marcadas] }); }
      catch { salida.replaceChildren(el('p', { class: 'estado mal' }, 'No se pudo revisar. Intente de nuevo.')); return; }
      const titulo = { alto: 'Cuidado: parece una estafa.', medio: 'Tenga cuidado.', bajo: 'No vemos señales de estafa.' }[r.nivel];
      salida.replaceChildren(
        el('div', { class: 'estado grande ' + (r.nivel === 'alto' ? 'mal' : r.nivel === 'medio' ? 'pendiente' : 'verificado') },
          el('p', {}, titulo), el('p', { class: 'normal' }, r.recomendacion)),
        r.senales.length ? el('p', { class: 'muted' }, 'Lo que nos hizo dudar:') : '',
        el('div', { class: 'chips' }, r.senales.map(s => el('span', { class: 'chip' }, s.etiqueta))),
      );
      mostrar(salida);
    }) }, 'Revisar'),
    salida,
  );
}

// ---------- familiar (Nico, Camila) ----------
async function vistaFamiliar() {
  const zona = el('div', { class: 'lista' });
  const ajustes = el('details', { class: 'card' });
  pantalla(el('h1', {}, `Hola, ${yo.nombre.split(' ')[0]}`), zona, tarjetaAvisos(), el('div', { id: 'zalertas' }), ajustes,
    ...(backend.invitar && yo.admin ? [tarjetaInvitar()] : []));
  ajustesFamiliar(ajustes);
  let mostrando = null;
  temporizadores.push(backend.seguirPendientes(async pend => {
    const actual = pend[0]?.id ?? null;
    if (actual === mostrando) return;
    mostrando = actual;
    zona.replaceChildren(...(pend[0] ? [await tarjetaPendiente(pend[0], () => { mostrando = 'fin'; })] : [el('p', { class: 'muted' }, 'Nadie le ha pedido verificar una llamada.')]));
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
    el('summary', {}, 'Preparar la ayuda para la familia'),
    el('div', { class: 'lista' },
      el('label', { htmlFor: 'tel' }, el('b', {}, 'Tu número de siempre'), el('br'), el('span', { class: 'muted' }, 'Si alguien llama haciéndose pasar por ti, la app le dirá a tu familia que corte y te llame a este número.')),
      tel,
      el('button', { class: 'btn', type: 'button', onclick: e => ocupado(e.currentTarget, async () => {
        try { yo = await backend.definirTelefono(tel.value); tel.value = yo.telefono; msgTel.textContent = 'Número guardado.'; }
        catch (err) { msgTel.textContent = err.message; }
      }) }, 'Guardar número'),
      msgTel,
      el('label', { htmlFor: 'pal' }, el('b', {}, 'Palabra de la familia'), el('br'), el('span', { class: 'muted' }, 'Una palabra que solo sepa la familia. No la compartas por mensaje ni en redes: cuéntala en persona.')),
      pal,
      el('button', { class: 'btn', type: 'button', onclick: e => ocupado(e.currentTarget, async () => {
        try { await backend.definirPalabra(pal.value); pal.value = ''; msgPal.textContent = 'Palabra guardada. Cuéntasela a la familia en persona.'; }
        catch (err) { msgPal.textContent = err.message; }
      }) }, 'Guardar palabra'),
      msgPal,
    ),
  );
}

async function tarjetaPendiente(p, alTerminar) {
  const cont = el('div', { class: 'card' });
  const respuesta = async body => {
    cont.querySelectorAll('button').forEach(b => { b.disabled = true; });
    let r;
    try { r = await backend.responder(p.id, body); }
    catch {
      cont.querySelectorAll('button').forEach(b => { b.disabled = false; });
      cont.append(el('p', { class: 'estado mal' }, 'No se pudo enviar. Intente de nuevo.'));
      return;
    }
    alTerminar();
    const textos = { verificado: 'Gracias. Confirmado.', no_soy_yo: 'Listo. Avisamos a la familia.', expirado: 'Este pedido ya venció.' };
    cont.replaceChildren(el('p', { class: 'estado ' + (r.estado === 'verificado' ? 'verificado' : 'mal') }, textos[r.estado] ?? 'No coincidió el número. Avisamos a la familia.'));
  };
  const quien = p.solicitante ?? 'esa persona';
  const mostrarOpciones = () => cont.replaceChildren(
    el('h2', {}, p.mensaje),
    el('p', { class: 'respuesta-titulo' }, el('b', {}, 'Sí: '), `toca el número que ${quien} te dice.`),
    el('div', { class: 'opciones' }, p.opciones.map(o => el('button', { class: 'btn', type: 'button', onclick: () => respuesta({ eleccion: o }) }, o))),
    el('p', { class: 'respuesta-titulo' }, el('b', {}, 'No: '), `alguien se está haciendo pasar por ti.`),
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
  const campo = el('input', { type: 'password', inputMode: 'numeric', maxLength: 4, id: 'pin', autocomplete: 'off' });
  const error = el('p', { class: 'estado mal', hidden: true });
  cont.replaceChildren(
    el('h2', {}, 'Alguien pidió verificar una llamada'),
    el('label', { htmlFor: 'pin', class: 'muted' }, guardada ? 'Ingrese su PIN de 4 dígitos para ver el aviso.' : 'Cree un PIN de 4 dígitos para proteger estos avisos.'),
    campo, error,
    el('button', { class: 'btn primario', type: 'button', onclick: async () => {
      if (!/^\d{4}$/.test(campo.value)) { error.hidden = false; error.textContent = 'Use 4 números.'; return; }
      const h = await hash(campo.value);
      if (!guardada) { guardado('pin_' + yo.id, h); return continuar(); }
      if (h === guardada) return continuar();
      error.hidden = false; error.textContent = 'PIN incorrecto.';
    } }, 'Continuar'),
  );
}

// ---------- alertas de la familia ----------
let alertasSub = null;
function alertas() {
  const zona = document.getElementById('zalertas') ?? el('div');
  if (!zona.id) { zona.id = 'zalertas'; $app.append(zona); }
  let ultima = null;
  alertasSub = backend.seguirAlertas(lista => {
    // Solo redibuja si cambió: así no parpadea ni el lector de pantalla repite los avisos.
    const firma = lista.map(a => a.id).join();
    if (firma === ultima) return;
    ultima = firma;
    zona.replaceChildren(
      el('h2', {}, 'Avisos de la familia'),
      ...(lista.length ? lista.slice().reverse().map(a => el('div', { class: 'alerta ' + (a.gravedad === 'alta' ? 'alta' : '') },
        el('b', {}, a.gravedad === 'alta' ? 'Alerta alta' : 'Aviso'), el('p', {}, a.texto),
        el('small', {}, new Date(a.cuando).toLocaleTimeString('es-CL')))) : [el('p', { class: 'muted' }, 'Sin avisos por ahora.')]),
    );
  });
  temporizadores.push(alertasSub);
}

// ---------- ingreso con teléfono y familia (solo modo Firebase) ----------
const campo = (etiqueta, control, ayuda) => el('label', { class: 'campo' }, el('b', {}, etiqueta), ayuda ? el('span', { class: 'muted' }, ayuda) : '', control);
const mensajeError = err => el('p', { class: 'estado mal', role: 'alert' }, err.message);
function campoRol() {
  return el('select', { required: true },
    el('option', { value: '', selected: true, disabled: true }, 'Elija una opción'),
    el('option', { value: 'adulto_mayor' }, 'Soy adulto mayor'),
    el('option', { value: 'familiar' }, 'Soy familiar'));
}

function pantallaTelefono() {
  yo = null; $quien.hidden = true; $salir.hidden = true;
  const tel = el('input', { type: 'tel', autocomplete: 'tel', placeholder: '+56 9 1234 5678', required: true });
  const error = el('div');
  const boton = el('button', { class: 'btn primario', type: 'submit' }, 'Enviarme un código');
  pantalla(
    el('h1', {}, 'Aló Seguro'),
    el('p', {}, 'Proteja a su familia de las estafas telefónicas, incluso las que imitan la voz de un familiar.'),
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
        try { const m = await backend.confirmarCodigo(codigo.value); m ? entrar(m) : pantallaFamilia(); }
        catch (err) { error.replaceChildren(mensajeError(err)); }
      });
    } },
      campo('Código de 6 números', codigo, 'Le llegó por mensaje de texto.'),
      error, boton,
      el('button', { class: 'btn', type: 'button', onclick: pantallaTelefono }, 'Cambiar de número'),
    ),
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
      [campo('Nombre de la familia', famNombre), campo('Su nombre', miNombre1), campo('Usted es', rol1)], 'Crear familia',
      () => backend.crearFamilia({ nombreFamilia: famNombre.value, nombre: miNombre1.value, rol: rol1.value })),
    formulario('Unirme con un código', 'Pídale el código a quien creó la familia.',
      [campo('Código de invitación', codigo), campo('Su nombre', miNombre2), campo('Usted es', rol2)], 'Unirme',
      () => backend.unirse({ codigo: codigo.value, nombre: miNombre2.value, rol: rol2.value })),
  );
}

// Avisos en este teléfono (push): sin esto, quien debe confirmar solo ve el pedido con la app abierta.
function tarjetaAvisos() {
  const n = backend.notificaciones;
  if (!n) return '';
  const cont = el('div', { class: 'card', 'aria-live': 'polite' });
  const pintar = async () => {
    const estado = await n.estado();
    const boton = (texto, accion, clase = 'btn primario', repintar = true) => el('button', { class: clase, type: 'button', onclick: e => ocupado(e.currentTarget, async () => {
      try { await accion(); } catch (err) { cont.append(mensajeError(err)); return; }
      if (repintar) pintar();
    }) }, texto);
    const resultado = el('p', { class: 'muted', role: 'status' });   // un solo mensaje: se reemplaza, no se acumula
    const contenido = {
      activas: [el('h2', {}, 'Avisos activos en este teléfono'), el('p', { class: 'muted' }, 'Le sonará aunque la app esté cerrada.'),
        boton('Probar un aviso ahora', async () => { await n.probar(); resultado.textContent = 'Le enviamos un aviso de prueba. Si no lo ve, revise que el navegador y el sistema permitan las notificaciones.'; }, 'btn', false),
        boton('Desactivar avisos', n.desactivar, 'btn'), resultado],
      inactivas: [el('h2', {}, 'Reciba los avisos en este teléfono'),
        el('p', {}, 'Para que le suene cuando alguien le pida confirmar una llamada, aunque la app esté cerrada.'), boton('Activar avisos', n.activar)],
      bloqueadas: [el('h2', {}, 'Los avisos están bloqueados'),
        el('p', {}, 'Este navegador tiene bloqueados los avisos de esta página. Toque el candado junto a la dirección, permita las notificaciones y recargue la página.')],
      'no-soportado': [el('h2', {}, 'Avisos no disponibles aquí'),
        el('p', {}, 'Este navegador no permite avisos. En iPhone: toque Compartir, luego «Agregar a inicio de pantalla», y abra Aló Seguro desde su ícono.')],
    }[estado];
    cont.replaceChildren(...contenido);
  };
  pintar().catch(() => cont.replaceChildren());
  return cont;
}

// Solo quien creó la familia invita. El código sirve una vez y vence a las 24 horas.
function tarjetaInvitar() {
  const salida = el('div', { role: 'status' });
  return el('div', { class: 'card' },
    el('h2', {}, 'Invitar a un familiar'),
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

// ---------- inicio ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
async function inicio() {
  const m = await backend.iniciar();
  if (m) return entrar(m);
  if (backend.modo === 'local') return elegir();
  return backend.hayUsuario() ? pantallaFamilia() : pantallaTelefono();
}
inicio().catch(e => pantalla(el('p', { class: 'estado mal' }, 'No se pudo conectar: ' + e.message)));
