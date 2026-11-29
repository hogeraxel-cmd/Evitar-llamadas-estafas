// Textos y estados que ven las personas. Sin dependencias de Node: lo usan las funciones
// (functions/src/logica.js) y tambien la app en el navegador, para que ambos digan lo mismo.

export const ESTADOS = Object.freeze({
  PENDIENTE: 'pendiente', VERIFICADO: 'verificado', RECHAZADO: 'rechazado', NO_SOY_YO: 'no_soy_yo', EXPIRADO: 'expirado',
});

// "Rosa (abuela)" -> "Rosa", para frases mas naturales.
export const nombreCorto = n => String(n).replace(/\s*\(.*\)\s*$/, '');

// Lo que ve quien pidio la verificacion (Rosa). `v` trae estado, objetivo (nombre corto) y expira.
export function vistaSolicitante(v, desafio) {
  const textos = {
    [ESTADOS.PENDIENTE]: `Esperando que ${v.objetivo} toque el número ${desafio} en su teléfono…`,
    [ESTADOS.VERIFICADO]: `${v.objetivo} confirmó desde su teléfono. La llamada es de verdad.`,
    [ESTADOS.RECHAZADO]: 'No se pudo confirmar. No transfiera dinero ni entregue datos.',
    [ESTADOS.NO_SOY_YO]: `${v.objetivo} dice que no está llamando. Es una estafa: corte la llamada.`,
    [ESTADOS.EXPIRADO]: 'Se acabó el tiempo sin respuesta. Trate como no verificado y llame a su familiar al número de siempre.',
  };
  return { id: v.id, estado: v.estado, desafio, expira: v.expira, mensaje: textos[v.estado] };
}

// Lo que ve quien debe responder (Nico). Nunca incluye cual numero es el correcto.
export function vistaObjetivo(v) {
  return {
    id: v.id, estado: v.estado, expira: v.expira, solicitante: v.solicitante,
    mensaje: `${v.solicitante} está verificando una llamada. ¿Estás hablando con ${v.solicitante} ahora?`,
    opciones: v.opciones,
  };
}

// Si ya paso la hora de vencimiento pero la tarea programada aun no lo marco, la app lo trata como vencido.
export const estadoEfectivo = (v, ahora = Date.now()) =>
  v.estado === ESTADOS.PENDIENTE && ahora >= v.expira ? ESTADOS.EXPIRADO : v.estado;

// Version de las condiciones de uso y de privacidad que la persona acepta al ingresar. Si cambian, se sube
// este valor y todos deben volver a aceptarlas. Debe coincidir con lo que dice public/privacidad.html.
export const VERSION_CONSENTIMIENTO = '2026-11-piloto-1';
