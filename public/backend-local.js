// Backend del prototipo local: habla con src/server.js por HTTP. Sin login real (cada uno elige quien es).
// Mismo contrato que backend-firebase.js, para que la pantalla no sepa con cual esta hablando.
const FAMILIA = 'f1';
const leer = k => { try { return localStorage.getItem(k); } catch { return null; } };
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };

async function api(ruta, opciones) {
  const r = await fetch('/api' + ruta, opciones && { ...opciones, headers: { 'content-type': 'application/json' }, body: JSON.stringify(opciones.body) });
  const datos = await r.json();
  if (!r.ok) throw new Error(datos.error || 'Error');
  return datos;
}
const post = (ruta, body) => api(ruta, { method: 'POST', body });

// Llama a `leer` cada `ms` y entrega el resultado a `cb`; devuelve la funcion que lo detiene.
function sondear(ms, leerDatos, cb) {
  let activo = true;
  const tic = async () => { try { const d = await leerDatos(); if (activo && d != null) cb(d); } catch { /* reintenta en el siguiente ciclo */ } };
  tic();
  const id = setInterval(tic, ms);
  return () => { activo = false; clearInterval(id); };
}

export function crear() {
  let yo = null;
  return {
    modo: 'local',
    etiquetaSalir: 'Cambiar persona',
    async iniciar() {
      const id = leer('yo');
      if (!id) return null;
      yo = (await api(`/familias/${FAMILIA}/miembros`)).find(x => x.id === id) ?? null;
      return yo;
    },
    personas: () => api(`/familias/${FAMILIA}/miembros`),
    entrarComo(m) { yo = m; guardar('yo', m.id); return m; },
    async salir() { yo = null; },

    miembros: () => api(`/familias/${FAMILIA}/miembros`),
    palabra: async () => (await api(`/familias/${FAMILIA}/palabra?quien=${encodeURIComponent(yo.id)}`)).palabra,
    definirPalabra: palabra => post(`/familias/${FAMILIA}/palabra`, { quienId: yo.id, palabra }),
    async definirTelefono(telefono) { yo = await post(`/miembros/${yo.id}/telefono`, { quienId: yo.id, telefono }); return yo; },

    crearVerificacion: objetivoId => post('/verificaciones', { solicitanteId: yo.id, objetivoId }),
    seguirVerificacion: (sol, cb) => sondear(1500, () => api(`/verificaciones/${sol.id}/solicitante?quien=${encodeURIComponent(yo.id)}`), cb),
    seguirPendientes: cb => sondear(2000, () => api(`/pendientes?quien=${encodeURIComponent(yo.id)}`), cb),
    seguirAlertas: cb => sondear(3000, () => api(`/alertas/${FAMILIA}`), cb),
    responder: (id, cuerpo) => post(`/verificaciones/${id}/responder`, { quienId: yo.id, ...cuerpo }),

    preguntas: () => api('/preguntas'),
    analizar: datos => post('/analizar', datos),
  };
}
